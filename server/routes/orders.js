const express = require('express');
const router = express.Router();
const { query, getClient } = require('../db');
const { fetchAllOrders, fetchAllTables, fetchAllStandbyOrders, safeJsonParse, safeJsonParseObj } = require('../helpers/fetchAll');
const { postCompletedOrderCashMovements } = require('../helpers/cashLedger');
const { paymentHistoryTotals } = require('../helpers/paymentLedger');
const { requireRole } = require('../helpers/sessionAuth');
const { assertShiftAccess } = require('../helpers/shiftScope');
const { getRatesForShift } = require('../helpers/exchangeRates');
const { printKitchenTicket, printKitchenAdditionTicket, printReceiptTicket, printHistoricalSearchTicket, isKitchenItem, areProteinsDefault } = require('../helpers/thermalPrinter');

async function assertOrderAccess(executor, user, orderId) {
  const { rows } = await executor.query(`SELECT shift FROM orders WHERE id = $1`, [orderId]);
  if (!rows[0]) {
    const error = new Error('Comanda no encontrada.');
    error.statusCode = 404;
    throw error;
  }
  assertShiftAccess(user, rows[0].shift);
}

module.exports = function(io) {
  router.delete('/purge-all', requireRole('admin'), async (req, res) => {
    try {
      const pgTables = [
        'order_payments',
        'order_items',
        'order_edits',
        'orders',
        'caja_chica_transactions',
        'caja_chica_cierres',
        'caja_chica_apertura',
        'exchange_rate_history',
        'standby_orders',
      ];
      for (const t of pgTables) {
        await query(`TRUNCATE TABLE ${t} CASCADE`);
      }
      await query("UPDATE tables_config SET status = 'libre'");
      io.emit('orders:sync', []);
      io.emit('tables:sync', await fetchAllTables());
      io.emit('standby:sync', []);
      io.emit('caja:updated');
      res.json({ message: 'Todos los datos de comandas, pagos, caja y mesas han sido purgados exitosamente.' });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error al purgar los datos del sistema' });
    }
  });

  router.get('/', async (req, res) => {
    try {
      const orders = await fetchAllOrders(req.user);
      res.json(orders);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error al obtener comandas' });
    }
  });

  router.get('/historico-search', requireRole('caja', 'admin'), async (req, res) => {
    try {
      const { from, to, orderNumber, search, type, paymentMethod, paymentStatus, limit = 100 } = req.query;

      const conditions = [];
      const params = [];

      // 1. Filtro por número de comanda
      if (orderNumber && String(orderNumber).trim()) {
        const cleanNum = String(orderNumber).trim().replace(/^#+/, '');
        params.push(`%${cleanNum}%`);
        const pIdx1 = params.length;
        params.push(cleanNum);
        const pIdx2 = params.length;
        conditions.push(`(orders.order_number ILIKE $${pIdx1} OR regexp_replace(orders.order_number, '\\D', '', 'g') = $${pIdx2})`);
      }

      // 2. Filtro por búsqueda de texto (cliente, deudor, mesero, notas)
      if (search && String(search).trim()) {
        const searchStr = `%${String(search).trim()}%`;
        params.push(searchStr);
        const pIdx = params.length;
        conditions.push(`(orders.customer_name ILIKE $${pIdx} OR orders.debtor_name ILIKE $${pIdx} OR orders.waiter_name ILIKE $${pIdx} OR orders.kitchen_notes ILIKE $${pIdx} OR orders.notes ILIKE $${pIdx})`);
      }

      // 3. Filtro de fechas (Desde / Hasta)
      if (from && String(from).trim()) {
        let fromClean = String(from).trim().replace('T', ' ');
        if (/^\d{4}-\d{2}-\d{2}$/.test(fromClean)) fromClean += ' 00:00:00';
        else if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(fromClean)) fromClean += ':00';
        params.push(fromClean);
        conditions.push(`orders.created_at >= $${params.length}`);
      }

      if (to && String(to).trim()) {
        let toClean = String(to).trim().replace('T', ' ');
        if (/^\d{4}-\d{2}-\d{2}$/.test(toClean)) toClean += ' 23:59:59.999';
        else if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(toClean)) toClean += ':59.999';
        else if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(toClean)) toClean += '.999';
        params.push(toClean);
        conditions.push(`orders.created_at <= $${params.length}`);
      }

      // 4. Filtro por Tipo de Servicio
      if (type && type !== 'all') {
        params.push(type);
        conditions.push(`orders.type = $${params.length}`);
      }

      // 4b. Filtro por Método de Pago (evaluando pagos reales en order_payments, excluyendo vueltos/change)
      if (paymentMethod && String(paymentMethod).trim()) {
        const normalizedPm = String(paymentMethod)
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');

        if (normalizedPm !== 'all' && normalizedPm !== 'todos') {
          const paymentRowPredicate = `(COALESCE(op.amount_paid_usd, 0) > 0 OR COALESCE(op.cash_tendered_usd, 0) > 0 OR COALESCE(op.cash_tendered_cop, 0) > 0 OR COALESCE(op.cash_tendered_bs, 0) > 0)`;
          if (normalizedPm === 'mixto') {
            conditions.push(`(
              translate(LOWER(TRIM(COALESCE(orders.payment_method, ''))), 'áéíóúü', 'aeiouu') = 'mixto'
              OR (
                SELECT COUNT(DISTINCT translate(LOWER(TRIM(op.payment_method)), 'áéíóúü', 'aeiouu'))
                FROM order_payments op
                WHERE op.order_id = orders.id AND ${paymentRowPredicate}
              ) > 1
            )`);
          } else if (normalizedPm === 'credito') {
            conditions.push(`(
              orders.payment_status = 'credito'
              OR translate(LOWER(TRIM(COALESCE(orders.payment_method, ''))), 'áéíóúü', 'aeiouu') = 'credito'
              OR EXISTS (
                SELECT 1 FROM order_payments op
                WHERE op.order_id = orders.id
                  AND translate(LOWER(TRIM(op.payment_method)), 'áéíóúü', 'aeiouu') = 'credito'
              )
            )`);
          } else {
            params.push(normalizedPm);
            const pmIdx = params.length;
            conditions.push(`(
              EXISTS (
                SELECT 1 FROM order_payments op
                WHERE op.order_id = orders.id
                  AND ${paymentRowPredicate}
                  AND translate(LOWER(TRIM(op.payment_method)), 'áéíóúü', 'aeiouu') = $${pmIdx}
              )
              OR (
                NOT EXISTS (SELECT 1 FROM order_payments op2 WHERE op2.order_id = orders.id)
                AND translate(LOWER(TRIM(COALESCE(orders.payment_method, ''))), 'áéíóúü', 'aeiouu') = $${pmIdx}
              )
            )`);
          }
        }
      }

      // 5. Filtro por Estado de Pago / Cancelado
      if (paymentStatus && paymentStatus !== 'all') {
        if (paymentStatus === 'cancelado') {
          conditions.push(`orders.status = 'cancelado'`);
        } else if (paymentStatus === 'pagado') {
          conditions.push(`(orders.payment_status = 'pagado' OR (CAST(orders.paid_amount_usd AS NUMERIC) >= (CAST(orders.total_usd AS NUMERIC) - 0.05) AND CAST(orders.paid_amount_usd AS NUMERIC) > 0 AND orders.payment_status NOT IN ('credito', 'parcial'))) AND orders.status != 'cancelado'`);
        } else {
          params.push(paymentStatus);
          conditions.push(`orders.payment_status = $${params.length} AND orders.status != 'cancelado'`);
        }
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 500);
      params.push(safeLimit);
      const limitIdx = params.length;

      const { rows: orderRows } = await query(
        `SELECT orders.* 
         FROM orders 
         ${whereClause} 
         ORDER BY orders.created_at DESC 
         LIMIT $${limitIdx}`,
        params
      );

      if (orderRows.length === 0) {
        return res.json([]);
      }

      const orderIds = orderRows.map((o) => o.id);

      // Obtener ítems completos con productos
      const { rows: itemRows } = await query(
        `SELECT oi.*, p.default_proteins 
         FROM order_items oi 
         LEFT JOIN products p ON (oi.product_id = p.id OR LOWER(oi.product_name) = LOWER(p.name))
         WHERE oi.order_id = ANY($1::text[])`,
        [orderIds]
      );

      // Obtener historial de pagos
      const { rows: paymentRows } = await query(
        `SELECT * FROM order_payments 
         WHERE order_id = ANY($1::text[]) 
         ORDER BY created_at ASC`,
        [orderIds]
      );

      // Obtener historial forense de modificaciones si las hubo
      const { rows: editRows } = await query(
        `SELECT * FROM order_edits 
         WHERE order_id = ANY($1::text[]) 
         ORDER BY created_at ASC`,
        [orderIds]
      );

      // Mapear al modelo Order completo de Crispy POS
      const mappedOrders = orderRows.map((ord) => {
        const orderItems = itemRows
          .filter((it) => it.order_id === ord.id)
          .map((it) => ({
            id: it.id,
            productId: it.product_id,
            productName: it.product_name,
            price: parseFloat(it.price) || 0,
            quantity: it.quantity,
            size: it.size || 'Estándar',
            isHalfHalf: !!it.is_half_half,
            halfDetails: safeJsonParseObj(it.half_details),
            removedIngredients: it.removed_ingredients || [],
            proteins: it.proteins || [],
            defaultProteins: it.default_proteins || [],
            extras: safeJsonParse(it.extras_json),
            sugarPreference: it.sugar_preference || undefined,
            drinkType: it.drink_type || undefined,
            flavor: it.flavor || undefined,
            category: it.category || undefined,
            isTakeaway: !!it.is_takeaway,
            isDelivery: !!it.is_delivery,
            isCut: !!it.is_cut,
            cutPreference: it.cut_preference || (it.is_cut ? 'Picada' : 'Entera'),
            notes: it.notes || '',
            isNewOrModified: !!it.is_new_or_modified,
            isPaidIndividually: !!it.is_paid_individually,
            paidByName: it.paid_by_name || undefined,
          }));

        const orderPayments = paymentRows
          .filter((pm) => pm.order_id === ord.id)
          .map((pm) => ({
            id: pm.id,
            orderId: pm.order_id,
            payerName: pm.payer_name || 'Cliente General',
            paymentMethod: pm.payment_method,
            method: pm.payment_method,
            entryType: (parseFloat(pm.change_given_usd || 0) > 0 || parseFloat(pm.change_given_cop || 0) > 0 || parseFloat(pm.change_given_bs || 0) > 0) ? 'change' : 'payment',
            currency: (parseFloat(pm.cash_tendered_cop || 0) > 0 || parseFloat(pm.change_given_cop || 0) > 0 || (pm.payment_method && (pm.payment_method.includes('COP') || pm.payment_method.includes('Bancolombia') || pm.payment_method.includes('Nequi'))))
              ? 'COP'
              : (parseFloat(pm.cash_tendered_bs || 0) > 0 || parseFloat(pm.change_given_bs || 0) > 0 || (pm.payment_method && (pm.payment_method.includes('Bs') || pm.payment_method.includes('Movil') || pm.payment_method.includes('Debito') || pm.payment_method.includes('Tarjeta de Crédito'))))
              ? 'Bs'
              : 'USD',
            amountPaidUSD: parseFloat(pm.amount_paid_usd) || 0,
            cashTenderedUSD: parseFloat(pm.cash_tendered_usd) || 0,
            cashTenderedCOP: parseFloat(pm.cash_tendered_cop) || 0,
            cashTenderedBs: parseFloat(pm.cash_tendered_bs) || 0,
            changeGivenUSD: parseFloat(pm.change_given_usd) || 0,
            changeGivenCOP: parseFloat(pm.change_given_cop) || 0,
            changeGivenBs: parseFloat(pm.change_given_bs) || 0,
            copRate: parseFloat(pm.cop_rate) || parseFloat(ord.cop_rate_at_payment) || 3950,
            bsRate: parseFloat(pm.bs_rate) || parseFloat(ord.bs_rate_at_payment) || 36.5,
            itemIds: pm.item_ids || [],
            createdAt: pm.created_at,
          }));

        const orderEdits = editRows
          .filter((ed) => ed.order_id === ord.id)
          .map((ed) => ({
            id: ed.id,
            orderId: ed.order_id,
            orderNumber: ed.order_number,
            editedBy: ed.edited_by || 'admin',
            editType: ed.edit_type || 'modificacion',
            editDetails: ed.edit_details || '',
            createdAt: ed.created_at,
          }));

        const rawOrderPayments = paymentRows.filter((pm) => pm.order_id === ord.id);
        const totals = paymentHistoryTotals(rawOrderPayments);
        const totalUSD = parseFloat(ord.total_usd) || 0;
        const rawPaidUSD = parseFloat(ord.paid_amount_usd) || 0;
        const copRateOrd = parseFloat(ord.cop_rate_at_payment) || 3950;
        const hasCop = rawOrderPayments.some((p) => Number(p.cash_tendered_cop) > 0 || Number(p.change_given_cop) > 0);
        const maxChangeToleranceUSD = Math.max(0.05, hasCop && copRateOrd > 0 ? 1000 / copRateOrd : 0.05);
        const isAlreadyClosedPaid = Boolean(ord.archived_at) || (ord.status === 'entregada' && ord.payment_status === 'pagado');
        const pendingChangeUSD = isAlreadyClosedPaid ? 0 : Math.max(0, totals.tenderedUSD - totalUSD - totals.changeGivenUSD);
        const hasPendingChange = !isAlreadyClosedPaid && pendingChangeUSD > maxChangeToleranceUSD;
        const isCovered = rawPaidUSD > 0 && (rawPaidUSD >= totalUSD - 0.05) && !hasPendingChange;
        const resolvedPaymentStatus = ord.payment_status === 'credito'
          ? 'credito'
          : hasPendingChange
          ? (rawPaidUSD > 0.05 ? 'parcial' : 'no_pagado')
          : (isCovered ? 'pagado' : ord.payment_status);
        const paidAmountUSD = rawPaidUSD || (resolvedPaymentStatus === 'pagado' || resolvedPaymentStatus === 'credito' ? totalUSD : 0);

        return {
          id: ord.id,
          orderNumber: ord.order_number,
          type: ord.type,
          tableNumber: ord.table_number,
          customerName: ord.customer_name,
          status: ord.status,
          paymentStatus: resolvedPaymentStatus,
          paymentMethod: ord.payment_method,
          totalUSD,
          paidAmountUSD,
          pendingChangeUSD: hasPendingChange ? Number(pendingChangeUSD.toFixed(2)) : 0,
          copRateAtPayment: parseFloat(ord.cop_rate_at_payment) || 3950,
          bsRateAtPayment: parseFloat(ord.bs_rate_at_payment) || 36.5,
          waiterName: ord.waiter_name || 'Mesero',
          kitchenNotes: ord.kitchen_notes,
          notes: ord.notes || undefined,
          debtorName: ord.debtor_name || undefined,
          isEdited: !!ord.is_edited,
          mergedFromOrders: ord.merged_from_orders || [],
          deliveryFeeUSD: parseFloat(ord.delivery_fee_usd) || 0,
          shift: ord.shift || 'ambos',
          archivedAt: ord.archived_at || null,
          createdAt: ord.created_at,
          updatedAt: ord.updated_at,
          items: orderItems,
          paymentHistory: orderPayments,
          edits: orderEdits,
        };
      });

      const finalOrders = paymentStatus === 'pagado'
        ? mappedOrders.filter((o) => o.paymentStatus === 'pagado' && o.status !== 'cancelado')
        : mappedOrders;

      res.json(finalOrders);
    } catch (err) {
      console.error('Error buscando comandas históricas:', err);
      res.status(500).json({ error: 'Error al buscar comandas en el histórico.' });
    }
  });

  router.post('/historico-search/imprimir', requireRole('caja', 'admin'), async (req, res) => {
    try {
      const { orders, filters, exchangeRates, targetPrinter = 'cocina' } = req.body || {};
      if (!Array.isArray(orders) || orders.length === 0) {
        return res.status(400).json({ error: 'No hay comandas en la búsqueda para imprimir.' });
      }

      const result = await printHistoricalSearchTicket({ orders, filters, exchangeRates }, targetPrinter);
      if (!result.printed) {
        return res.status(409).json({
          error: 'La impresión térmica 80mm no se pudo completar (verifique que la impresora 80mm esté activa y conectada).',
        });
      }

      return res.json({ success: true, copies: result.copies, results: result.results });
    } catch (err) {
      const status = err.statusCode || 502;
      console.error('Error imprimiendo listado de búsqueda histórica:', err);
      return res.status(status).json({ error: err.message || 'No se pudo imprimir el listado de búsqueda.' });
    }
  });

  router.post('/', requireRole('mesero', 'caja', 'admin'), async (req, res) => {
    let client;
    try {
      const { type, tableNumber, customerName, kitchenNotes, items, totalUSD, deliveryFeeUSD, targetPrinter, standbyDraftId } = req.body;
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'La comanda debe incluir al menos un ítem.' });
      }

      if (type === 'delivery') {
        if (!customerName || !customerName.trim()) {
          return res.status(400).json({ error: 'Para órdenes Delivery es obligatorio ingresar el nombre del cliente.' });
        }
        if (!deliveryFeeUSD || Number(deliveryFeeUSD) <= 0) {
          return res.status(400).json({ error: 'Para órdenes Delivery es obligatorio ingresar el monto del servicio de delivery mayor a $0.' });
        }
      }

      if (type === 'pickup') {
        if (!customerName || !customerName.trim()) {
          return res.status(400).json({ error: 'Para órdenes PickUp / Para Llevar es obligatorio ingresar el nombre o referencia del cliente.' });
        }
      }

      client = await getClient();
      await client.query('BEGIN');

      // Si viene de un borrador en espera (Standby), consumirlo atómicamente primero.
      // Si otra terminal o doble clic ya lo consumió, rowCount será 0 y abortamos
      // evitando cualquier duplicación de comanda o cobro.
      if (standbyDraftId) {
        const deleteRes = await client.query('DELETE FROM standby_orders WHERE id = $1', [standbyDraftId]);
        if (deleteRes.rowCount === 0) {
          await client.query('ROLLBACK');
          client.release();
          client = null;
          return res.status(409).json({ error: 'Este pedido en espera ya fue procesado o eliminado por otro terminal.' });
        }
      }

      const orderId = `ord-${Date.now()}`;

      let nextNum = 1;
      try {
        const maxRes = await client.query(
          `SELECT COALESCE(MAX(CAST(NULLIF(regexp_replace(order_number, '\\D', '', 'g'), '') AS INTEGER)), 0) AS max_num FROM orders WHERE archived_at IS NULL`
        );
        nextNum = 1 + parseInt(maxRes.rows[0]?.max_num || '0', 10);
      } catch (e) {
        const countRes = await client.query(`SELECT COUNT(*) FROM orders WHERE archived_at IS NULL`);
        nextNum = 1 + parseInt(countRes.rows[0]?.count || '0', 10);
      }
      const orderNumber = `#${nextNum}`;

      const isPickupOrDelivery = type === 'delivery' || type === 'pickup';
      const requiresKitchen = isPickupOrDelivery || (items || []).some(it => isKitchenItem(it));
      const initialStatus = requiresKitchen ? 'en_preparacion' : 'preparada';

      console.log(`📝 [COMANDA RECIBIDA] ${orderNumber} (${(type || 'mesa').toUpperCase()}) | Cliente: ${customerName || 'N/A'} | Items: ${items?.length || 0} | Total: $${totalUSD} | Requiere Cocina: ${requiresKitchen}`);

      await client.query(
        `INSERT INTO orders (id, order_number, type, table_number, customer_name, kitchen_notes, status, payment_status, total_usd, waiter_name, shift, delivery_fee_usd)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'no_pagado', $8, 'Mesero', 'ambos', $9)`,
        [orderId, orderNumber, type || 'mesa', tableNumber || null, customerName || null, kitchenNotes || null, initialStatus, totalUSD || 0, deliveryFeeUSD || 0]
      );

      for (const item of items) {
        const itemId = `it-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
        await client.query(
          `INSERT INTO order_items (id, order_id, product_id, product_name, price, quantity, size, is_half_half, half_details, removed_ingredients, extras_json, sugar_preference, is_takeaway, is_delivery, notes, drink_type, category, proteins, is_cut, cut_preference, flavor)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)`,
          [
            itemId,
            orderId,
            item.productId || 'prod-custom',
            item.productName || 'Producto',
            item.price || 0,
            item.quantity || 1,
            item.size || 'Grande',
            !!item.isHalfHalf,
            JSON.stringify(item.halfDetails || null),
            item.removedIngredients || [],
            JSON.stringify(item.extras || []),
            item.sugarPreference || null,
            !!item.isTakeaway,
            !!(item.isDelivery || item.is_delivery),
            item.notes || '',
            item.drinkType || item.drink_type || null,
            item.category || null,
            areProteinsDefault(item.productName || item.name, item.proteins, item.defaultProteins) ? [] : (item.proteins || []),
            !!(item.isCut || item.is_cut || item.cutPreference === 'Picada'),
            item.cutPreference || item.cut_preference || (item.isCut ? 'Picada' : 'Entera'),
            item.flavor || null,
          ]
        );
      }

      if (type === 'mesa' && tableNumber) {
        await client.query("UPDATE tables_config SET status = 'ocupada' WHERE number = $1", [tableNumber]);
      }

      await client.query('COMMIT');
      client.release();
      client = null;

      const allOrders = await fetchAllOrders(req.user);
      const allTables = await fetchAllTables(req.user);
      const createdOrder = allOrders.find((o) => o.id === orderId) || {
        id: orderId,
        orderNumber,
        type,
        tableNumber,
        customerName,
        kitchenNotes,
        status: initialStatus,
        paymentStatus: 'no_pagado',
        totalUSD,
        deliveryFeeUSD,
        shift: req.user.shift || 'ambos',
        createdAt: new Date().toISOString(),
        items: items || []
      };

      io.emit('order:created', createdOrder);
      io.emit('orders:sync', allOrders);
      io.emit('tables:sync', allTables);

      if (standbyDraftId) {
        const allStandby = await fetchAllStandbyOrders();
        io.emit('standby:sync', allStandby);
      }

      console.log(`✅ [COMANDA REGISTRADA OK] ${createdOrder.orderNumber} enviada a WebSocket`);
      if (requiresKitchen && targetPrinter !== 'ninguna') {
        void printKitchenTicket(createdOrder, targetPrinter || 'cocina', io)
          .then((result) => {
            if (result.fallback) {
              console.log(`🚨 [RESPALDO EN CAJA] Comanda ${createdOrder.orderNumber} impresa en CAJA con alerta para cocina`);
            } else if (result.printed) {
              console.log(`🖨️ [COMANDA IMPRESA] ${createdOrder.orderNumber} en ${targetPrinter || 'cocina'} (${result.copies} copia${result.copies === 1 ? '' : 's'})`);
            } else if (!result.printed && result.reason !== 'no_kitchen_items') {
              console.error(`⚠️ [IMPRESIÓN FALLIDA] ${createdOrder.orderNumber}: ${result.reason || 'no_printer_available'}`);
              io.emit('order:print_failed', {
                orderId: createdOrder.id,
                orderNumber: createdOrder.orderNumber,
                message: result.reason || 'No se pudo imprimir en cocina ni en caja',
              });
            }
          })
          .catch((printError) => {
            console.error(`⚠️ [IMPRESIÓN PENDIENTE] ${createdOrder.orderNumber}: ${printError.message}`);
            io.emit('order:print_failed', {
              orderId: createdOrder.id,
              orderNumber: createdOrder.orderNumber,
              message: printError.message,
            });
          });
      }
      res.status(201).json(createdOrder);
    } catch (err) {
      if (client) {
        try { await client.query('ROLLBACK'); } catch (rollbackError) {}
        client.release();
      }
      console.error('❌ Error general al crear comanda:', err);
      res.status(500).json({ error: 'Error al crear la comanda en el servidor' });
    }
  });

  router.patch('/:id/status', requireRole('cocina', 'caja', 'admin'), async (req, res) => {
    let client;
    try {
      const { id } = req.params;
      const { status } = req.body;
      if (!['en_preparacion', 'preparada', 'entregada', 'cancelado'].includes(status)) {
        return res.status(400).json({ error: 'El estado de comanda no es válido.' });
      }

      client = await getClient();
      await client.query('BEGIN');
      await assertOrderAccess(client, req.user, id);
      const { rows: currentOrd } = await client.query(
        'SELECT id, total_usd, payment_status, paid_amount_usd, cop_rate_at_payment FROM orders WHERE id = $1',
        [id]
      );
      if (currentOrd.length === 0) {
        await client.query('ROLLBACK');
        client.release();
        client = null;
        return res.status(404).json({ error: 'Comanda no encontrada.' });
      }

      const ord = currentOrd[0];
      if (status === 'entregada' && ord.payment_status !== 'credito') {
        const { rows: paymentRows } = await client.query('SELECT * FROM order_payments WHERE order_id = $1', [id]);
        const totals = paymentHistoryTotals(paymentRows);
        const totalUSD = Number(ord.total_usd) || 0;
        const currentPaidUSD = Number(ord.paid_amount_usd) || 0;
        const effectivePaid = Math.max(totals.paidUSD, currentPaidUSD);
        const copRateOrd = Number(ord.cop_rate_at_payment) || 3950;
        const hasCop = paymentRows.some((p) => Number(p.cash_tendered_cop) > 0 || Number(p.change_given_cop) > 0);
        const maxChangeToleranceUSD = Math.max(0.05, hasCop && copRateOrd > 0 ? 1000 / copRateOrd : 0.05);
        const pendingDebtUSD = Math.max(0, totalUSD - effectivePaid);
        const pendingChangeUSD = Math.max(0, totals.tenderedUSD - totalUSD - totals.changeGivenUSD);

        if (pendingDebtUSD > 0.05 || (totalUSD > 0 && effectivePaid <= 0)) {
          await client.query('ROLLBACK');
          client.release();
          client = null;
          return res.status(409).json({
            error: `No se puede entregar la comanda porque aún tiene saldo pendiente por cobrar ($${pendingDebtUSD.toFixed(2)} USD). Primero debe cuadrarse el pago completo.`
          });
        }

        if (pendingChangeUSD > maxChangeToleranceUSD) {
          await client.query('ROLLBACK');
          client.release();
          client = null;
          return res.status(409).json({
            error: `No se puede entregar la comanda porque aún tiene vuelto pendiente por entregar ($${pendingChangeUSD.toFixed(2)} USD). Primero debe registrarse el vuelto completo.`
          });
        }

        await client.query(
          `UPDATE orders SET status = 'entregada', payment_status = 'pagado', paid_amount_usd = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
          [Math.min(effectivePaid, totalUSD), id]
        );
      } else {
        await client.query(
          `UPDATE orders SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
          [status, id]
        );
      }

      if (status === 'entregada' || status === 'cancelado') {
        const { rows: ordRows } = await client.query('SELECT table_number, type FROM orders WHERE id = $1', [id]);
        if (ordRows[0]?.type === 'mesa' && ordRows[0]?.table_number) {
          const { rows: otherOrders } = await client.query(
            `SELECT id FROM orders WHERE type = 'mesa' AND table_number = $1 AND id != $2 AND status NOT IN ('cancelado', 'fusionada') AND payment_status != 'credito' AND archived_at IS NULL AND NOT (status = 'entregada' AND payment_status = 'pagado')`,
            [ordRows[0].table_number, id]
          );
          if (otherOrders.length === 0) {
            await client.query(`UPDATE tables_config SET status = 'libre' WHERE number = $1`, [ordRows[0].table_number]);
          }
        }
      } else if (status === 'en_preparacion' || status === 'preparada') {
        const { rows: ordRows } = await client.query('SELECT table_number, type FROM orders WHERE id = $1', [id]);
        if (ordRows[0]?.type === 'mesa' && ordRows[0]?.table_number) {
          await client.query(`UPDATE tables_config SET status = 'ocupada' WHERE number = $1`, [ordRows[0].table_number]);
        }
      }

      if (status === 'cancelado') {
        const { rows: ordRows } = await client.query('SELECT order_number, total_usd, customer_name FROM orders WHERE id = $1', [id]);
        const ord = ordRows[0];
        const editId = `edit-canc-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
        await client.query(
          `INSERT INTO order_edits (id, order_id, order_number, edited_by, edit_type, edit_details) VALUES ($1, $2, $3, $4, 'cancelacion_comanda', $5)`,
          [
            editId,
            id,
            ord?.order_number || '',
            req.user.username || 'caja',
            `Comanda #${ord?.order_number} (${ord?.customer_name || 'Sin cliente'}, Total: $${Number(ord?.total_usd || 0).toFixed(2)} USD) fue marcada como CANCELADA.`
          ]
        );
      }

      const cashLedgerResult = await postCompletedOrderCashMovements(client, id);
      await client.query('COMMIT');
      client.release();
      client = null;

      const allOrders = await fetchAllOrders(req.user);
      const allTables = await fetchAllTables(req.user);
      const updatedOrder = allOrders.find((o) => o.id === id);

      io.emit('order:status_updated', updatedOrder);
      
      if (status === 'preparada') {
        io.emit('order:prepared_sound', updatedOrder);
      }

      io.emit('orders:sync', allOrders);
      io.emit('tables:sync', allTables);
      if (cashLedgerResult.posted || cashLedgerResult.removed) io.emit('caja:updated');

      res.json(updatedOrder);
    } catch (err) {
      if (client) {
        try { await client.query('ROLLBACK'); } catch (rollbackError) {}
        client.release();
      }
      console.error(err);
      res.status(500).json({ error: 'Error al actualizar estado de comanda' });
    }
  });

  router.delete('/:id', requireRole('caja', 'admin'), async (req, res) => {
    let client;
    try {
      const { id } = req.params;
      client = await getClient();
      await client.query('BEGIN');
      await assertOrderAccess(client, req.user, id);

      const { rows: orderRows } = await client.query(
        `SELECT id, order_number, customer_name, total_usd, table_number, shift FROM orders WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (orderRows.length === 0) {
        await client.query('ROLLBACK');
        client.release();
        client = null;
        return res.status(404).json({ error: 'Comanda no encontrada.' });
      }
      const order = orderRows[0];

      // Consultar ítems y pagos antes de borrar para registro inmutable de auditoría
      const { rows: itemsRows } = await client.query(
        `SELECT product_name, quantity, price FROM order_items WHERE order_id = $1`,
        [id]
      );
      const { rows: paymentsRows } = await client.query(
        `SELECT payment_method, amount_paid_usd, payer_name FROM order_payments WHERE order_id = $1`,
        [id]
      );
      const itemsList = itemsRows
        .map((it) => `${it.quantity}x ${it.product_name} ($${(Number(it.price) * (Number(it.quantity) || 1)).toFixed(2)})`)
        .join(', ') || 'Sin ítems';
      const paymentsList = paymentsRows
        .map((pm) => `$${Number(pm.amount_paid_usd).toFixed(2)} USD (${pm.payment_method}) [${pm.payer_name || 'Cliente'}]`)
        .join(', ') || 'Sin pagos registrados';

      const editId = `edit-del-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
      await client.query(
        `INSERT INTO order_edits (id, order_id, order_number, edited_by, edit_type, edit_details) VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          editId,
          id,
          order.order_number || '',
          req.user.username || 'caja',
          'eliminacion_comanda',
          `Comanda #${order.order_number} (${order.customer_name || 'Cliente general'}, Mesa ${order.table_number || 'N/A'}, Total: $${Number(order.total_usd || 0).toFixed(2)} USD) fue ELIMINADA del sistema. Ítems que contenía: [${itemsList}]. Cobros que tenía: [${paymentsList}].`
        ]
      );

      // 1. Eliminar transacciones de caja chica vinculadas a la comanda
      await client.query(`DELETE FROM caja_chica_transactions WHERE order_id = $1`, [id]);

      // 2. CONSERVAR order_edits (NO se borra) para auditoría forense del administrador

      // 3. Eliminar pagos de la comanda
      await client.query(`DELETE FROM order_payments WHERE order_id = $1`, [id]);

      // 4. Eliminar ítems de la comanda
      await client.query(`DELETE FROM order_items WHERE order_id = $1`, [id]);

      // 5. Eliminar la comanda de la tabla orders
      await client.query(`DELETE FROM orders WHERE id = $1`, [id]);

      // 6. Liberar la mesa si corresponde
      if (order.table_number) {
        await client.query(`UPDATE tables_config SET status = 'libre' WHERE number = $1`, [order.table_number]);
      }

      await client.query('COMMIT');
      client.release();
      client = null;

      const allOrders = await fetchAllOrders(req.user);
      const allTables = await fetchAllTables();

      io.emit('order:deleted', { id, orderNumber: order.order_number });
      io.emit('orders:sync', allOrders);
      io.emit('tables:sync', allTables);
      io.emit('caja:updated');

      console.log(`🗑️ [COMANDA ANULADA/ELIMINADA] ${order.order_number} (${id}) eliminada completamente del sistema por ${req.user.username}`);
      res.json({ success: true, message: `Comanda ${order.order_number} eliminada del sistema.`, deletedId: id });
    } catch (err) {
      if (client) {
        try { await client.query('ROLLBACK'); } catch (rollbackError) {}
        client.release();
      }
      console.error('Error al anular/eliminar comanda:', err);
      res.status(500).json({ error: 'Error al anular la comanda en el servidor: ' + (err.message || err) });
    }
  });

  router.patch('/:id/cancel', requireRole('mesero', 'caja', 'admin'), async (req, res) => {
    let client;
    try {
      const { id } = req.params;

      client = await getClient();
      await client.query('BEGIN');
      await assertOrderAccess(client, req.user, id);
      const { rows } = await client.query(
        `UPDATE orders SET status = 'cancelado', updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING id`,
        [id]
      );
      if (rows.length === 0) {
        await client.query('ROLLBACK');
        client.release();
        client = null;
        return res.status(404).json({ error: 'Comanda no encontrada.' });
      }

      const { rows: ordRows } = await client.query('SELECT order_number, total_usd, customer_name, table_number, type FROM orders WHERE id = $1', [id]);
      const ord = ordRows[0];
      if (ord?.type === 'mesa' && ord?.table_number) {
        const { rows: otherOrders } = await client.query(
          `SELECT id FROM orders WHERE type = 'mesa' AND table_number = $1 AND id != $2 AND status NOT IN ('entregada', 'cancelado', 'fusionada') AND payment_status != 'credito' AND archived_at IS NULL`,
          [ord.table_number, id]
        );
        if (otherOrders.length === 0) {
          await client.query(`UPDATE tables_config SET status = 'libre' WHERE number = $1`, [ord.table_number]);
        }
      }

      const editId = `edit-canc-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
      await client.query(
        `INSERT INTO order_edits (id, order_id, order_number, edited_by, edit_type, edit_details) VALUES ($1, $2, $3, $4, 'cancelacion_comanda', $5)`,
        [
          editId,
          id,
          ord?.order_number || '',
          req.user.username || 'caja',
          `Comanda #${ord?.order_number} (${ord?.customer_name || 'Sin cliente'}, Total: $${Number(ord?.total_usd || 0).toFixed(2)} USD) fue CANCELADA.`
        ]
      );

      const cashLedgerResult = await postCompletedOrderCashMovements(client, id);
      await client.query('COMMIT');
      client.release();
      client = null;

      const allOrders = await fetchAllOrders(req.user);
      const allTables = await fetchAllTables(req.user);
      const cancelledOrder = allOrders.find((o) => o.id === id);

      io.emit('order:cancelled', cancelledOrder);
      io.emit('order:cancelled_sound', cancelledOrder);
      io.emit('orders:sync', allOrders);
      io.emit('tables:sync', allTables);
      if (cashLedgerResult.posted || cashLedgerResult.removed) io.emit('caja:updated');

      console.log(`🚫 [COMANDA CANCELADA] ${cancelledOrder?.orderNumber || id} - Alerta sonora enviada a Cocina`);
      res.json({ success: true, order: cancelledOrder });
    } catch (err) {
      if (client) {
        try { await client.query('ROLLBACK'); } catch (rollbackError) {}
        client.release();
      }
      console.error('Error al cancelar comanda:', err);
      res.status(500).json({ error: 'Error al cancelar la comanda' });
    }
  });

  router.patch('/:id/edit', requireRole('caja', 'admin'), async (req, res) => {
    let client;
    try {
      const { id } = req.params;
      const { items, kitchenNotes, totalUSD, deliveryFeeUSD, customerName, tableNumber, type, paymentStatus } = req.body;
      if (req.user.role !== 'admin' && req.user.role !== 'caja') return res.status(403).json({ error: 'Solo un administrador o usuario de caja puede editar una comanda.' });

      client = await getClient();
      await client.query('BEGIN');

      await assertOrderAccess({ query: (text, params) => client.query(text, params) }, req.user, id);

      const { rows: orderRows } = await client.query(
        `SELECT id, paid_amount_usd, type, table_number, delivery_fee_usd FROM orders WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (!orderRows[0]) {
        await client.query('ROLLBACK');
        client.release();
        client = null;
        return res.status(404).json({ error: 'Comanda no encontrada.' });
      }

      if (Array.isArray(items)) {
        const { rows: paymentRows } = await client.query(
          `SELECT id FROM order_payments WHERE order_id = $1 LIMIT 1`,
          [id]
        );
        if (paymentRows.length > 0 || Number(orderRows[0].paid_amount_usd) > 0) {
          await client.query('ROLLBACK');
          client.release();
          client = null;
          return res.status(409).json({ error: 'Anula primero todos los pagos y vueltos antes de modificar los productos de la comanda.' });
        }
      }

      const oldType = orderRows[0]?.type;
      const oldTableNumber = orderRows[0]?.table_number;
      const finalType = type !== undefined ? type : oldType;
      const finalTableNumber = finalType === 'mesa'
        ? (tableNumber !== undefined ? (tableNumber ? parseInt(tableNumber, 10) : null) : oldTableNumber)
        : null;
      const finalDeliveryFee = finalType === 'delivery'
        ? (deliveryFeeUSD !== undefined ? Number(deliveryFeeUSD) || 0 : Number(orderRows[0]?.delivery_fee_usd) || 0)
        : 0;

      await client.query(
        `UPDATE orders SET 
           kitchen_notes = COALESCE($1, kitchen_notes), 
           total_usd = COALESCE($2, total_usd), 
           delivery_fee_usd = $3,
           customer_name = COALESCE($4, customer_name),
           table_number = $5,
           type = $6,
           payment_status = COALESCE($7, payment_status),
           is_edited = true, 
           updated_at = CURRENT_TIMESTAMP 
         WHERE id = $8`,
        [kitchenNotes ?? null, totalUSD ?? null, finalDeliveryFee, customerName ?? null, finalTableNumber, finalType, paymentStatus ?? null, id]
      );

      let oldItemsSummary = '';
      if (items && Array.isArray(items)) {
        const { rows: oldItemsRows } = await client.query(
          `SELECT product_name, quantity, price FROM order_items WHERE order_id = $1`,
          [id]
        );
        oldItemsSummary = oldItemsRows.map((it) => `${it.quantity}x ${it.product_name}`).join(', ');

        await client.query(`DELETE FROM order_items WHERE order_id = $1`, [id]);

        for (const item of items) {
          const itemId = `it-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
          await client.query(
            `INSERT INTO order_items (id, order_id, product_id, product_name, price, quantity, size, is_half_half, half_details, removed_ingredients, extras_json, sugar_preference, is_takeaway, is_delivery, is_new_or_modified, notes, drink_type, category, proteins, is_cut, cut_preference, flavor)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)`,
            [
              itemId,
              id,
              item.productId || 'prod-custom',
              item.productName || 'Producto',
              item.price || 0,
              item.quantity || 1,
              item.size || 'Grande',
              !!item.isHalfHalf,
              JSON.stringify(item.halfDetails || null),
              item.removedIngredients || [],
              JSON.stringify(item.extras || []),
              item.sugarPreference || null,
              !!item.isTakeaway,
              !!(item.isDelivery || item.is_delivery),
              item.isNewOrModified !== false,
              item.notes || '',
              item.drinkType || item.drink_type || null,
              item.category || null,
              areProteinsDefault(item.productName || item.name, item.proteins, item.defaultProteins) ? [] : (item.proteins || []),
              !!(item.isCut || item.is_cut || item.cutPreference === 'Picada'),
              item.cutPreference || item.cut_preference || (item.isCut ? 'Picada' : 'Entera'),
              item.flavor || null,
            ]
          );
        }
      }

      // Registrar edición en historial con detalle forense
      const editDetails = [];
      if (items && Array.isArray(items)) {
        const newItemsSummary = items.map((it) => `${it.quantity || 1}x ${it.productName || 'Producto'}`).join(', ');
        editDetails.push(`Ítems modificados: Antes [${oldItemsSummary || 'Vacío'}] ➔ Ahora [${newItemsSummary || 'Vacío'}]`);
      }
      if (kitchenNotes !== undefined) editDetails.push(`Notas de cocina: "${kitchenNotes}"`);
      if (totalUSD !== undefined) editDetails.push(`Total: $${Number(totalUSD).toFixed(2)} USD`);
      if (customerName !== undefined) editDetails.push(`Cliente: ${customerName}`);
      if (tableNumber !== undefined) editDetails.push(`Mesa: ${tableNumber}`);
      if (type !== undefined) editDetails.push(`Tipo: ${type}`);
      if (deliveryFeeUSD !== undefined) editDetails.push(`Delivery fee: $${deliveryFeeUSD}`);
      const editId = `edit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
      try {
        const { rows: orderForEdit } = await client.query(`SELECT order_number FROM orders WHERE id = $1`, [id]);
        await client.query(
          `INSERT INTO order_edits (id, order_id, order_number, edited_by, edit_type, edit_details) VALUES ($1, $2, $3, $4, $5, $6)`,
          [editId, id, orderForEdit[0]?.order_number || '', req.user.username || 'caja', 'modificacion', editDetails.join('; ') || 'Edición general']
        );
      } catch (editErr) {
        console.warn('Aviso: No se pudo registrar edición en historial:', editErr.message);
      }

      // Sincronizar estado de mesas si cambió la mesa o el tipo de servicio
      if (finalType === 'mesa' && finalTableNumber) {
        await client.query("UPDATE tables_config SET status = 'ocupada' WHERE number = $1", [finalTableNumber]);
      }
      if (oldType === 'mesa' && oldTableNumber && (oldTableNumber !== finalTableNumber || finalType !== 'mesa')) {
        const { rows: otherOrders } = await client.query(
          "SELECT id FROM orders WHERE type = 'mesa' AND table_number = $1 AND id != $2 AND status NOT IN ('cancelado', 'fusionada') AND payment_status != 'pagado' AND archived_at IS NULL",
          [oldTableNumber, id]
        );
        if (otherOrders.length === 0) {
          await client.query("UPDATE tables_config SET status = 'libre' WHERE number = $1", [oldTableNumber]);
        }
      }

      await client.query('COMMIT');
      client.release();
      client = null;

      const allOrders = await fetchAllOrders(req.user);
      const allTables = await fetchAllTables(req.user);
      const updatedOrder = allOrders.find((o) => o.id === id);

      io.emit('order:edited', updatedOrder);
      io.emit('orders:sync', allOrders);
      io.emit('tables:sync', allTables);

      console.log(`✏️ [COMANDA EDITADA] ${updatedOrder?.orderNumber} actualizada`);
      res.json(updatedOrder);
    } catch (err) {
      if (client) {
        try { await client.query('ROLLBACK'); } catch (_) {}
        try { client.release(); } catch (_) {}
      }
      console.error('Error al editar comanda:', err);
      res.status(500).json({ error: 'Error al editar la comanda' });
    }
  });

  router.post('/:id/reopen', requireRole('cocina', 'caja', 'admin'), async (req, res) => {
    let client;
    try {
      const { id } = req.params;

      client = await getClient();
      await client.query('BEGIN');
      await assertOrderAccess(client, req.user, id);

      const { rows: orderRows } = await client.query(
        `SELECT id, order_number, type, table_number, payment_status, total_usd, shift, paid_amount_usd, cop_rate_at_payment FROM orders WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (orderRows.length === 0) {
        await client.query('ROLLBACK');
        client.release();
        client = null;
        return res.status(404).json({ error: 'Comanda no encontrada.' });
      }
      const ord = orderRows[0];

      const isCreditOrder = ord.payment_status === 'credito' || ord.type === 'credito';

      // Consultar pagos registrados para preservar el estado contable real y no destruir pagos previos
      const { rows: paymentRows } = await client.query('SELECT * FROM order_payments WHERE order_id = $1', [id]);
      const totals = paymentHistoryTotals(paymentRows);
      const totalUSD = Number(ord.total_usd) || 0;
      const currentPaid = Number(ord.paid_amount_usd) || 0;
      const effectivePaid = Math.max(totals.paidUSD, currentPaid);

      let nextPaymentStatus = 'no_pagado';
      let nextPaidAmount = 0;

      if (isCreditOrder) {
        // Al reactivar una comanda que estaba a crédito, su tipo pasa a ser 'credito' permanente sin ocupar mesa física
        await client.query(
          `UPDATE orders SET
            status = 'preparada',
            payment_status = 'no_pagado',
            type = 'credito',
            table_number = NULL,
            updated_at = CURRENT_TIMESTAMP
           WHERE id = $1`,
          [id]
        );
      } else {
        const pendingChangeUSD = Math.max(0, totals.tenderedUSD - totalUSD - totals.changeGivenUSD);
        const hasCop = paymentRows.some((p) => Number(p.cash_tendered_cop) > 0 || Number(p.change_given_cop) > 0);
        const copRateOrd = Number(ord.cop_rate_at_payment) || Number(paymentRows[paymentRows.length - 1]?.cop_rate) || 3950;
        const maxChangeToleranceUSD = Math.max(0.05, hasCop && copRateOrd > 0 ? 1000 / copRateOrd : 0.05);
        if (effectivePaid >= (totalUSD - 0.05) && effectivePaid > 0 && pendingChangeUSD <= maxChangeToleranceUSD) {
          nextPaymentStatus = 'pagado';
          nextPaidAmount = Math.min(effectivePaid, totalUSD);
        } else if (effectivePaid > 0.05) {
          nextPaymentStatus = 'parcial';
          nextPaidAmount = effectivePaid;
        }

        await client.query(
          `UPDATE orders SET
            status = 'preparada',
            payment_status = $1,
            paid_amount_usd = $2,
            updated_at = CURRENT_TIMESTAMP
           WHERE id = $3`,
          [nextPaymentStatus, nextPaidAmount, id]
        );

        // Si es comanda de mesa normal, marcar la mesa como ocupada
        if (ord.type === 'mesa' && ord.table_number) {
          await client.query(`UPDATE tables_config SET status = 'ocupada' WHERE number = $1`, [ord.table_number]);
        }
      }

      const cashLedgerResult = await postCompletedOrderCashMovements(client, id);
      await client.query('COMMIT');
      client.release();
      client = null;

      const updatedOrdersList = await fetchAllOrders(req.user);
      const updatedTablesList = await fetchAllTables(req.user);
      const updatedTarget = updatedOrdersList.find((o) => o.id === id);

      io.emit('orders:sync', updatedOrdersList);
      io.emit('tables:sync', updatedTablesList);
      if (updatedTarget) {
        io.emit('order:status_updated', updatedTarget);
      }
      if (cashLedgerResult.posted || cashLedgerResult.removed) io.emit('caja:updated');

      console.log(`🔄 [REAPERTURA DE COMANDA] Comanda ${ord.order_number || id} reactivada exitosamente por ${req.user.username}`);
      res.json(updatedTarget || { success: true });
    } catch (err) {
      if (client) {
        try { await client.query('ROLLBACK'); } catch (rollbackError) {}
        client.release();
      }
      console.error('Error al reabrir comanda:', err);
      res.status(500).json({ error: 'Error interno al reabrir la comanda' });
    }
  });

  router.post('/merge', requireRole('admin'), async (req, res) => {
    try {
      const { targetOrderId, sourceOrderIds } = req.body;

      if (!targetOrderId || !sourceOrderIds || !Array.isArray(sourceOrderIds) || sourceOrderIds.length === 0) {
        return res.status(400).json({ error: 'Debe especificar la comanda principal y las comandas a fusionar.' });
      }

      let mergedOrderNumber = '';
      const allOrders = await fetchAllOrders();
      const targetOrder = allOrders.find((o) => o.id === targetOrderId);
      if (!targetOrder) {
        return res.status(404).json({ error: 'Comanda principal no encontrada.' });
      }

      const sourceOrders = allOrders.filter((o) => sourceOrderIds.includes(o.id));
      if (sourceOrders.length !== sourceOrderIds.length || sourceOrderIds.includes(targetOrderId)) {
        return res.status(403).json({ error: 'Solo puedes fusionar comandas distintas y accesibles en tu turno.' });
      }
      const allInvolved = [targetOrder, ...sourceOrders];

      const hasAnyPayment = allInvolved.some(
        (o) => (o.paidAmountUSD || 0) > 0 || o.paymentStatus === 'pagado' || (o.paymentHistory && o.paymentHistory.length > 0)
      );

      if (hasAnyPayment) {
        return res.status(400).json({
          error: 'No se pueden unificar comandas que ya tengan abonos o estén pagadas. La única forma de unificar comandas es si ninguna tiene pagos registrados.'
        });
      }
      mergedOrderNumber = targetOrder.orderNumber;
      const sourceNumbers = sourceOrders.map((o) => o.orderNumber).join(', ');

      await query(`UPDATE order_payments SET order_id = $1 WHERE order_id = ANY($2::text[])`, [targetOrderId, sourceOrderIds]);
      await query(`UPDATE order_items SET order_id = $1 WHERE order_id = ANY($2::text[])`, [targetOrderId, sourceOrderIds]);

      const { rows: allTargetItems } = await query(`SELECT price, quantity FROM order_items WHERE order_id = $1`, [targetOrderId]);
      let newTotalUSD = 0;
      for (const it of allTargetItems) {
        const itemPrice = parseFloat(it.price || 0);
        const qty = parseInt(it.quantity) || 1;
        newTotalUSD += itemPrice * qty;
      }

      const totalDeliveryFeeUSD = allInvolved.reduce((sum, o) => sum + (parseFloat(o.deliveryFeeUSD || o.delivery_fee_usd) || 0), 0);
      newTotalUSD += totalDeliveryFeeUSD;

      const { rows: sumPayments } = await query(`SELECT COALESCE(SUM(amount_paid_usd), 0) as paid FROM order_payments WHERE order_id = $1`, [targetOrderId]);
      const newPaidUSD = parseFloat(sumPayments[0]?.paid || 0);
      const newPaymentStatus = newPaidUSD >= (newTotalUSD - 0.01) ? 'pagado' : 'no_pagado';

      const updatedNotes = `${targetOrder.kitchenNotes || ''} (Fusionada con comandas ${sourceNumbers})`.trim();
      await query(
        `UPDATE orders SET total_usd = $1, paid_amount_usd = $2, payment_status = $3, kitchen_notes = $4, merged_from_orders = $5, delivery_fee_usd = $6, updated_at = CURRENT_TIMESTAMP WHERE id = $7`,
        [newTotalUSD, newPaidUSD, newPaymentStatus, updatedNotes, sourceOrders.map((o) => o.orderNumber), totalDeliveryFeeUSD, targetOrderId]
      );

      await query(
        `UPDATE orders SET status = 'fusionada', kitchen_notes = $1, updated_at = CURRENT_TIMESTAMP WHERE id = ANY($2::text[])`,
        [`Fusionada en Comanda ${targetOrder.orderNumber}`, sourceOrderIds]
      );

      const updatedOrdersList = await fetchAllOrders(req.user);
      const updatedTarget = updatedOrdersList.find((o) => o.id === targetOrderId);

      io.emit('orders:sync', updatedOrdersList);
      io.emit('order:status_updated', updatedTarget);

      console.log(`🔗 [FUSIÓN DE COMANDAS] Comandas ${sourceNumbers} unificadas en Comanda ${mergedOrderNumber}`);
      res.json(updatedTarget);
    } catch (err) {
      console.error('Error al fusionar comandas:', err);
      res.status(500).json({ error: 'Error al fusionar comandas' });
    }
  });

  // Imprimir comanda completa / pre-cuenta en impresora térmica
  router.post('/:id/print-receipt', async (req, res) => {
    try {
      const { id } = req.params;
      const { targetPrinter = 'caja' } = req.body || {};
      const allOrders = await fetchAllOrders(req.user);
      const targetOrder = allOrders.find((o) => o.id === id);

      if (!targetOrder) {
        return res.status(404).json({ error: 'Comanda no encontrada.' });
      }

      // Obtener tasas del sistema / turno (o priorizar las recibidas desde el cliente POS)
      let rates = req.body.rates;
      if (!rates || !rates.COP || !rates.Bs) {
        const orderShift = targetOrder.shift || req.user?.shift || 'manana';
        rates = await getRatesForShift({ query }, orderShift);
      }

      const result = await printReceiptTicket(targetOrder, rates, targetPrinter);
      console.log(`🧾 [PRE-CUENTA IMPRESA] Comanda #${targetOrder.orderNumber} ➔ Destino: ${targetPrinter.toUpperCase()} | Tasas: COP ${rates.COP}, Bs ${rates.Bs}`);
      res.json({ success: true, printed: result.printed, copies: result.copies, results: result.results });
    } catch (err) {
      console.error('Error al imprimir pre-cuenta térmica:', err);
      res.status(500).json({ error: err.message || 'Error al imprimir ticket' });
    }
  });

  // Cambiar mesa de una comanda de salón
  router.patch('/:id/change-table', requireRole('mesero', 'caja', 'admin'), async (req, res) => {
    let client;
    try {
      const { id } = req.params;
      const { newTableNumber } = req.body;
      const parsedTableNumber = parseInt(newTableNumber, 10);

      if (!parsedTableNumber || parsedTableNumber <= 0) {
        return res.status(400).json({ error: 'Debe especificar un número de mesa válido.' });
      }

      client = await getClient();
      await client.query('BEGIN');

      const { rows: orderRows } = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [id]);
      if (!orderRows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Comanda no encontrada.' });
      }
      const order = orderRows[0];
      assertShiftAccess(req.user, order.shift);

      if (order.type !== 'mesa') {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Solo se puede cambiar la mesa a comandas de salón (tipo mesa).' });
      }

      const oldTableNumber = order.table_number;
      if (oldTableNumber === parsedTableNumber) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'La comanda ya se encuentra en la mesa seleccionada.' });
      }

      // Actualizar mesa en la orden
      await client.query('UPDATE orders SET table_number = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [
        parsedTableNumber,
        id
      ]);

      // Marcar nueva mesa como ocupada
      await client.query("UPDATE tables_config SET status = 'ocupada' WHERE number = $1", [parsedTableNumber]);

      // Verificar si la mesa anterior todavía tiene otras órdenes activas
      if (oldTableNumber) {
        const { rows: otherOrders } = await client.query(
          "SELECT id FROM orders WHERE table_number = $1 AND id != $2 AND status NOT IN ('cancelado', 'fusionada') AND payment_status != 'pagado' AND archived_at IS NULL",
          [oldTableNumber, id]
        );
        if (otherOrders.length === 0) {
          await client.query("UPDATE tables_config SET status = 'libre' WHERE number = $1", [oldTableNumber]);
        }
      }

      await client.query('COMMIT');

      const updatedOrdersList = await fetchAllOrders(req.user);
      const allTables = await fetchAllTables(req.user);
      const updatedOrder = updatedOrdersList.find((o) => o.id === id);

      io.emit('orders:sync', updatedOrdersList);
      io.emit('tables:sync', allTables);
      io.emit('order:status_updated', updatedOrder);

      console.log(`🔄 [CAMBIO DE MESA] Comanda #${order.order_number} reubicada: Mesa #${oldTableNumber} ➔ Mesa #${parsedTableNumber}`);
      res.json(updatedOrder);
    } catch (err) {
      if (client) await client.query('ROLLBACK');
      console.error('Error al cambiar mesa:', err);
      res.status(500).json({ error: err.message || 'Error al cambiar mesa' });
    } finally {
      if (client) client.release();
    }
  });

  // Transferir o cambiar servicio / mesa de una comanda (Mesa <-> PickUp <-> Delivery)
  router.patch('/:id/transfer-service', requireRole('mesero', 'caja', 'admin'), async (req, res) => {
    let client;
    try {
      const { id } = req.params;
      const { action, newTableNumber, customerName, deliveryFeeUSD, selectedItemIds } = req.body;

      if (!action || !['change-table', 'to-mesa', 'to-delivery', 'to-pickup', 'assign-delivery-items'].includes(action)) {
        return res.status(400).json({ error: 'Acción de transferencia no válida.' });
      }

      client = await getClient();
      await client.query('BEGIN');

      const { rows: orderRows } = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [id]);
      if (!orderRows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Comanda no encontrada.' });
      }
      const order = orderRows[0];
      assertShiftAccess(req.user, order.shift);

      if (order.status === 'cancelado' || order.status === 'fusionada') {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'No se puede modificar una comanda cancelada o fusionada.' });
      }

      const oldTableNumber = order.table_number;

      // Obtener subtotal real de los ítems actuales
      const { rows: itemsRows } = await client.query(
        'SELECT price, quantity FROM order_items WHERE order_id = $1',
        [id]
      );
      let itemsSubtotal = 0;
      for (const it of itemsRows) {
        const p = Number(it.price) || 0;
        itemsSubtotal += p * (Number(it.quantity) || 1);
      }
      itemsSubtotal = Number(itemsSubtotal.toFixed(2));

      if (action === 'change-table' || action === 'to-mesa') {
        const parsedTable = parseInt(newTableNumber, 10);
        if (!parsedTable || parsedTable <= 0) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'Debe seleccionar una mesa válida.' });
        }
        if (action === 'change-table' && oldTableNumber === parsedTable) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'La comanda ya está en esa mesa.' });
        }

        // Mantener delivery_fee_usd si la comanda tiene ítems marcados para delivery, de lo contrario 0
        const { rows: delItemRows } = await client.query(
          'SELECT COUNT(*) as count FROM order_items WHERE order_id = $1 AND is_delivery = true',
          [id]
        );
        const hasDeliveryItems = Number(delItemRows[0]?.count || 0) > 0;
        const currentFee = hasDeliveryItems ? (Number(order.delivery_fee_usd) || 0) : 0;
        const newTotal = Number((itemsSubtotal + currentFee).toFixed(2));

        await client.query(
          `UPDATE orders SET type = 'mesa', table_number = $1, delivery_fee_usd = $2, total_usd = $3, updated_at = CURRENT_TIMESTAMP WHERE id = $4`,
          [parsedTable, currentFee, newTotal, id]
        );

        await client.query("UPDATE tables_config SET status = 'ocupada' WHERE number = $1", [parsedTable]);

        if (oldTableNumber && oldTableNumber !== parsedTable) {
          const { rows: otherOrders } = await client.query(
            "SELECT id FROM orders WHERE table_number = $1 AND id != $2 AND status NOT IN ('cancelado', 'fusionada') AND payment_status != 'pagado' AND archived_at IS NULL",
            [oldTableNumber, id]
          );
          if (otherOrders.length === 0) {
            await client.query("UPDATE tables_config SET status = 'libre' WHERE number = $1", [oldTableNumber]);
          }
        }
      } else if (action === 'to-delivery') {
        const fee = deliveryFeeUSD !== undefined ? Number(deliveryFeeUSD) : (Number(order.delivery_fee_usd) || 0);
        const finalCustName = customerName ? customerName.trim() : (order.customer_name || 'Cliente Delivery');
        const newTotal = Number((itemsSubtotal + fee).toFixed(2));

        await client.query(
          `UPDATE orders SET type = 'delivery', table_number = NULL, customer_name = $1, delivery_fee_usd = $2, total_usd = $3, updated_at = CURRENT_TIMESTAMP WHERE id = $4`,
          [finalCustName, fee, newTotal, id]
        );

        if (oldTableNumber) {
          const { rows: otherOrders } = await client.query(
            "SELECT id FROM orders WHERE table_number = $1 AND id != $2 AND status NOT IN ('cancelado', 'fusionada') AND payment_status != 'pagado' AND archived_at IS NULL",
            [oldTableNumber, id]
          );
          if (otherOrders.length === 0) {
            await client.query("UPDATE tables_config SET status = 'libre' WHERE number = $1", [oldTableNumber]);
          }
        }
      } else if (action === 'to-pickup') {
        const newTotal = itemsSubtotal;
        await client.query(
          `UPDATE orders SET type = 'pickup', table_number = NULL, delivery_fee_usd = 0, total_usd = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
          [newTotal, id]
        );

        if (oldTableNumber) {
          const { rows: otherOrders } = await client.query(
            "SELECT id FROM orders WHERE table_number = $1 AND id != $2 AND status NOT IN ('cancelado', 'fusionada') AND payment_status != 'pagado' AND archived_at IS NULL",
            [oldTableNumber, id]
          );
          if (otherOrders.length === 0) {
            await client.query("UPDATE tables_config SET status = 'libre' WHERE number = $1", [oldTableNumber]);
          }
        }
      } else if (action === 'assign-delivery-items') {
        // Asignar servicio delivery a ítems específicos dentro de la comanda
        const targetIds = Array.isArray(selectedItemIds) ? selectedItemIds : [];
        await client.query(
          'UPDATE order_items SET is_delivery = (id = ANY($2::text[])) WHERE order_id = $1',
          [id, targetIds]
        );
        const fee = deliveryFeeUSD !== undefined ? Number(deliveryFeeUSD) : (Number(order.delivery_fee_usd) || 0);
        const newTotal = Number((itemsSubtotal + fee).toFixed(2));
        await client.query(
          `UPDATE orders SET delivery_fee_usd = $1, total_usd = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3`,
          [fee, newTotal, id]
        );
      }

      await client.query('COMMIT');

      const updatedOrdersList = await fetchAllOrders(req.user);
      const allTables = await fetchAllTables(req.user);
      const updatedOrder = updatedOrdersList.find((o) => o.id === id);

      io.emit('orders:sync', updatedOrdersList);
      io.emit('tables:sync', allTables);
      io.emit('order:status_updated', updatedOrder);

      console.log(`🔄 [TRASLADO DE SERVICIO] Comanda #${order.order_number}: Acción ${action} procesada`);
      res.json(updatedOrder);
    } catch (err) {
      if (client) await client.query('ROLLBACK');
      console.error('Error al transferir servicio:', err);
      res.status(500).json({ error: err.message || 'Error al transferir servicio' });
    } finally {
      if (client) client.release();
    }
  });

  // Expandir ítems con cantidad > 1 a filas individuales de 1x para cobro por persona / cuenta separada
  router.post('/:id/expand-split-items', requireRole('caja', 'admin', 'mesero'), async (req, res) => {
    const { id } = req.params;
    let client = null;
    try {
      client = await getClient();
      await client.query('BEGIN');

      const { rows: orderRows } = await client.query(
        `SELECT id, order_number, shift FROM orders WHERE id = $1 FOR UPDATE`,
        [id]
      );

      if (orderRows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Comanda no encontrada.' });
      }

      assertShiftAccess(req.user, orderRows[0].shift);

      const { rows: items } = await client.query(
        `SELECT * FROM order_items WHERE order_id = $1 AND quantity > 1 FOR UPDATE`,
        [id]
      );

      let expandedCount = 0;
      for (const it of items) {
        const qty = parseInt(it.quantity, 10) || 1;
        if (qty <= 1) continue;

        // Actualizar la fila existente para que tenga quantity = 1
        await client.query(
          `UPDATE order_items SET quantity = 1 WHERE id = $1`,
          [it.id]
        );

        const extrasJsonVal = typeof it.extras_json === 'string'
          ? it.extras_json
          : (it.extras_json ? JSON.stringify(it.extras_json) : null);
        const halfDetailsVal = typeof it.half_details === 'string'
          ? it.half_details
          : (it.half_details ? JSON.stringify(it.half_details) : null);

        // Insertar (qty - 1) copias idénticas, cada una con quantity = 1 y su propio id único
        for (let i = 1; i < qty; i++) {
          const newId = `it-${Date.now()}-${i}-${Math.random().toString(36).substr(2, 6)}`;
          await client.query(
            `INSERT INTO order_items (
              id, order_id, product_id, product_name, price, quantity,
              size, is_half_half, half_details, removed_ingredients, extras_json,
              sugar_preference, is_takeaway, is_delivery, is_new_or_modified,
              notes, drink_type, category, proteins, is_cut, cut_preference, flavor,
              is_paid_individually, paid_by_name
            ) VALUES (
              $1, $2, $3, $4, $5, 1,
              $6, $7, $8, $9, $10,
              $11, $12, $13, $14,
              $15, $16, $17, $18, $19, $20, $21,
              $22, $23
            )`,
            [
              newId,
              it.order_id,
              it.product_id,
              it.product_name,
              it.price,
              it.size,
              it.is_half_half,
              halfDetailsVal,
              it.removed_ingredients,
              extrasJsonVal,
              it.sugar_preference,
              it.is_takeaway,
              it.is_delivery,
              it.is_new_or_modified,
              it.notes,
              it.drink_type,
              it.category,
              it.proteins,
              it.is_cut,
              it.cut_preference,
              it.flavor,
              it.is_paid_individually || false,
              it.paid_by_name || null
            ]
          );
          expandedCount++;
        }
      }

      await client.query('COMMIT');
      client.release();
      client = null;

      const updatedOrders = await fetchAllOrders(req.user);
      const updatedOrder = updatedOrders.find((o) => o.id === id);

      if (expandedCount > 0) {
        io.emit('orders:sync', updatedOrders);
        console.log(`👥 [CUENTA SEPARADA] Comanda #${orderRows[0].order_number}: expandidos ${expandedCount} ítem(s) para cobro individual.`);
      }

      return res.json({ success: true, order: updatedOrder, expandedCount });
    } catch (err) {
      if (client) {
        try { await client.query('ROLLBACK'); } catch (_) {}
        client.release();
      }
      console.error('Error al expandir ítems para división:', err);
      return res.status(500).json({ error: err.message || 'Error al preparar ítems para división.' });
    }
  });

  // Adicionar productos a una comanda abierta (Mesero, Caja, Admin)
  router.post('/:id/append-items', requireRole('mesero', 'caja', 'admin'), async (req, res) => {
    const { id } = req.params;
    const { addedItems = [], removedItemIds = [], targetPrinter = 'cocina', customerName, kitchenNotes } = req.body;

    if (!Array.isArray(addedItems) && !Array.isArray(removedItemIds)) {
      return res.status(400).json({ error: 'Debes proporcionar los ítems a adicionar o remover.' });
    }

    if (addedItems.length === 0 && removedItemIds.length === 0) {
      return res.status(400).json({ error: 'No se indicaron cambios de adición ni eliminación.' });
    }

    let client = null;
    try {
      client = await getClient();
      await client.query('BEGIN');

      const { rows: orderRows } = await client.query(
        `SELECT id, order_number, type, table_number, customer_name, waiter_name, status, payment_status, total_usd, delivery_fee_usd, shift FROM orders WHERE id = $1 FOR UPDATE`,
        [id]
      );

      if (orderRows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Comanda no encontrada.' });
      }

      const order = orderRows[0];
      assertShiftAccess(req.user, order.shift);

      if (order.status === 'cancelado' || order.status === 'fusionada') {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'No se pueden adicionar productos a una comanda cancelada o fusionada.' });
      }

      // Si se indicaron ítems a remover
      if (Array.isArray(removedItemIds) && removedItemIds.length > 0) {
        await client.query(
          `DELETE FROM order_items WHERE order_id = $1 AND id = ANY($2::text[])`,
          [id, removedItemIds]
        );
      }

      // Insertar nuevos ítems adicionados
      if (Array.isArray(addedItems) && addedItems.length > 0) {
        for (const item of addedItems) {
          const itemId = item.id || `it-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
          await client.query(
            `INSERT INTO order_items (id, order_id, product_id, product_name, price, quantity, size, is_half_half, half_details, removed_ingredients, extras_json, sugar_preference, is_takeaway, is_delivery, is_new_or_modified, notes, drink_type, category, proteins, is_cut, cut_preference, flavor)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, TRUE, $15, $16, $17, $18, $19, $20, $21)`,
            [
              itemId,
              id,
              item.productId || 'prod-custom',
              item.productName || 'Producto',
              Number(item.price) || 0,
              Number(item.quantity) || 1,
              item.size || 'Grande',
              !!item.isHalfHalf,
              JSON.stringify(item.halfDetails || null),
              item.removedIngredients || [],
              JSON.stringify(item.extras || []),
              item.sugarPreference || null,
              !!item.isTakeaway,
              !!(item.isDelivery || item.is_delivery),
              item.notes || '',
              item.drinkType || item.drink_type || null,
              item.category || null,
              areProteinsDefault(item.productName || item.name, item.proteins, item.defaultProteins) ? [] : (item.proteins || []),
              !!(item.isCut || item.is_cut || item.cutPreference === 'Picada'),
              item.cutPreference || item.cut_preference || (item.isCut ? 'Picada' : 'Entera'),
              item.flavor || null,
            ]
          );
        }
      }

      // Recalcular total_usd de la orden sumando items actuales (incluyendo extras)
      const { rows: currentItems } = await client.query(
        `SELECT price, quantity FROM order_items WHERE order_id = $1`,
        [id]
      );

      let itemsTotalUSD = 0;
      for (const it of currentItems) {
        const itemPrice = Number(it.price) || 0;
        const qty = Number(it.quantity) || 1;
        itemsTotalUSD += itemPrice * qty;
      }

      const deliveryFee = (req.body.deliveryFeeUSD !== undefined ? Number(req.body.deliveryFeeUSD) : Number(order.delivery_fee_usd)) || 0;
      const newTotalUSD = Number((itemsTotalUSD + deliveryFee).toFixed(2));

      // Si la orden estaba como lista o entregada pero se le añadieron ítems de cocina (o cualquier ítem en delivery/pickup), reabrir a 'en_preparacion'
      const isPickupOrDelivery = order.type === 'delivery' || order.type === 'pickup';
      const kitchenItemsAdded = isPickupOrDelivery ? (addedItems || []) : (addedItems || []).filter(isKitchenItem);

      let nextStatus = order.status;
      if (kitchenItemsAdded.length > 0 && (order.status === 'preparada' || order.status === 'lista')) {
        nextStatus = 'en_preparacion';
      }

      const updateFields = ['total_usd = $1', 'status = $2', 'delivery_fee_usd = $3', 'updated_at = CURRENT_TIMESTAMP'];
      const updateValues = [newTotalUSD, nextStatus, deliveryFee, id];
      let paramIdx = 5;

      if (customerName && customerName.trim()) {
        updateFields.push(`customer_name = $${paramIdx++}`);
        updateValues.push(customerName.trim());
      }
      if (kitchenNotes !== undefined && kitchenNotes !== null) {
        updateFields.push(`kitchen_notes = $${paramIdx++}`);
        updateValues.push(kitchenNotes.trim());
      }

      await client.query(
        `UPDATE orders SET ${updateFields.join(', ')} WHERE id = $4`,
        updateValues
      );

      // Registrar auditoría de edición en order_edits
      const editDetails = [];
      if (addedItems.length > 0) {
        editDetails.push(`Adicionados ${addedItems.length} ítem(s): ${addedItems.map(it => it.productName || it.name || 'Producto').join(', ')}`);
      }
      if (removedItemIds.length > 0) {
        editDetails.push(`Eliminados ${removedItemIds.length} ítem(s)`);
      }
      const editId = `edit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
      try {
        await client.query(
          `INSERT INTO order_edits (id, order_id, order_number, edited_by, edit_type, edit_details) VALUES ($1, $2, $3, $4, $5, $6)`,
          [editId, id, order.order_number || '', req.user.username || 'usuario', 'adicion_items', editDetails.join('; ')]
        );
      } catch (editErr) {
        console.warn('Aviso: No se pudo registrar auditoría de adición:', editErr.message);
      }

      await client.query('COMMIT');
      client.release();
      client = null;

      const updatedOrdersList = await fetchAllOrders(req.user);
      const updatedOrder = updatedOrdersList.find((o) => o.id === id);

      // Impresión térmica selectiva según destino
      if (kitchenItemsAdded.length > 0 && updatedOrder && targetPrinter !== 'ninguna') {
        try {
          const addResult = await printKitchenAdditionTicket(updatedOrder, addedItems, targetPrinter, io);
          if (addResult?.fallback) {
            console.log(`🚨 [RESPALDO EN CAJA] Ticket adición #${order.order_number} impreso en CAJA con alerta para cocina`);
          } else if (addResult?.printed) {
            console.log(`🖨️ [TICKET ADICIÓN] Impreso exitosamente para comanda #${order.order_number} en destino: ${targetPrinter}`);
          } else if (!addResult?.printed && addResult?.reason !== 'no_kitchen_items') {
            console.error(`⚠️ [TICKET ADICIÓN FALLIDO] #${order.order_number}: ${addResult?.reason || 'no_printer_available'}`);
            io.emit('order:print_failed', {
              orderId: id,
              orderNumber: order.order_number,
              message: addResult?.reason || 'Error al conectar con las impresoras',
            });
          }
        } catch (err) {
          console.warn(`⚠️ [IMPRESORA TÉRMICA] No se pudo imprimir ticket de adición: ${err.message}`);
        }
      }

      io.emit('orders:sync', updatedOrdersList);
      io.emit('order:status_updated', updatedOrder);

      console.log(`➕ [ADICIÓN A COMANDA] #${order.order_number} (${order.type.toUpperCase()}) | ${addedItems.length} ítems añadidos | Nuevo Total: $${newTotalUSD} USD`);
      res.json({ success: true, order: updatedOrder, newTotalUSD });
    } catch (err) {
      if (client) await client.query('ROLLBACK');
      console.error('Error al adicionar productos a comanda:', err);
      res.status(500).json({ error: err.message || 'Error al adicionar productos' });
    } finally {
      if (client) client.release();
    }
  });

  router.post('/:id/reprint-kitchen', requireRole('mesero', 'caja', 'admin'), async (req, res) => {
    try {
      const { id } = req.params;
      const { targetPrinter = 'cocina' } = req.body || {};
      const { rows: orderRows } = await query(`SELECT * FROM orders WHERE id = $1`, [id]);
      if (orderRows.length === 0) return res.status(404).json({ error: 'Comanda no encontrada' });
      const ord = orderRows[0];
      const { rows: items } = await query(
        `SELECT oi.*, p.default_proteins 
         FROM order_items oi 
         LEFT JOIN products p ON (oi.product_id = p.id OR LOWER(oi.product_name) = LOWER(p.name))
         WHERE oi.order_id = $1`,
        [id]
      );
      const fullOrder = {
        ...ord,
        orderNumber: ord.order_number,
        customerName: ord.customer_name,
        tableNumber: ord.table_number,
        waiterName: ord.waiter_name || 'Mesero',
        kitchenNotes: ord.kitchen_notes,
        createdAt: ord.created_at,
        type: ord.type,
        shiftType: ord.shift_type || 'noche',
        items: items.map((it) => ({
          ...it,
          productName: it.product_name,
          price: parseFloat(it.price) || 0,
          quantity: parseInt(it.quantity, 10) || 1,
          drinkType: it.drink_type,
          category: it.category,
          sugarPreference: it.sugar_preference,
          size: it.size,
          isHalfHalf: it.is_half_half,
          halfDetails: safeJsonParseObj(it.half_details),
          extras: safeJsonParse(it.extras_json),
          removedIngredients: Array.isArray(it.removed_ingredients) ? it.removed_ingredients : (safeJsonParse(it.removed_ingredients) || []),
          proteins: it.proteins || [],
          defaultProteins: it.default_proteins || [],
          isDelivery: !!it.is_delivery,
          flavor: it.flavor || undefined,
          notes: it.notes,
          isTakeaway: it.is_takeaway,
        }))
      };

      const printResult = await printKitchenTicket(fullOrder, targetPrinter, io);
      if (!printResult || printResult.printed === false) {
        if (printResult?.reason === 'no_kitchen_items') {
          return res.status(400).json({ error: 'Esta comanda no contiene ítems que requieran preparación en cocina.' });
        }
        return res.status(502).json({ error: 'No se pudo conectar con la impresora de cocina ni con la de caja.' });
      }
      const message = printResult.fallback
        ? 'Aviso: La impresora de cocina no respondió. La comanda se imprimió en CAJA como respaldo.'
        : 'Comanda de cocina reimpresa exitosamente.';
      return res.json({ success: true, message, fallback: !!printResult.fallback });
    } catch (err) {
      console.error('Error al reimprimir comanda:', err);
      return res.status(500).json({ error: 'Error al procesar la reimpresión de comanda.' });
    }
  });

  return router;
};
