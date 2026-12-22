/**
 * Test script: test-payment-change-and-currency-guards.js
 * Valida los 3 casos reportados por el jefe de la hamburguesería:
 * 1. Bug A: Permitir eliminar un pago con vuelto pendiente directamente desde la ventana de cobro sin haber cerrado la comanda.
 * 2. Bug B: Si el cajero sale de la ventana de cobro con vuelto pendiente (sin anular el pago), la comanda NO debe aparecer como "PAGADO" bloqueada, sino permitir re-entrar a dar los vueltos.
 * 3. Bug C: Bloquear montos en Pesos (ej. 5000) ingresados por error con la moneda en Dólares (USD) tanto en pagos como en vueltos y movimientos manuales de caja chica.
 */

const { initDb, query } = require('../server/db');
const { fetchAllOrders } = require('../server/helpers/fetchAll');
const { roundCOP, roundChangeCOP } = require('../server/helpers/currencyRounding');
const http = require('http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');

async function runTests() {
  console.log('======================================================================');
  console.log('🧪 PRUEBA AUTOMATIZADA: VUELTOS PENDIENTES, ANULACIÓN Y GUARDAS USD/COP');
  console.log('======================================================================\n');

  await initDb();

  const app = express();
  app.use(cors());
  app.use(express.json());

  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: '*' } });

  const cajaUser = { username: 'cajero_test', role: 'caja', shift: 'ambos' };
  app.use((req, res, next) => {
    req.user = cajaUser;
    next();
  });

  const ordersRouter = require('../server/routes/orders')(io);
  const paymentsRouter = require('../server/routes/payments')(io);
  const cajaRouter = require('../server/routes/caja')(io);
  const authRouter = require('../server/routes/auth')(io);
  app.use('/api/orders', ordersRouter);
  app.use('/api/orders', paymentsRouter);
  app.use('/api/caja-chica', cajaRouter);
  app.use('/api/auth', authRouter);

  const PORT = 3098;
  await new Promise((resolve) => server.listen(PORT, resolve));
  const baseUrl = `http://localhost:${PORT}/api`;

  let passed = 0;
  let total = 0;
  function assert(cond, msg) {
    total++;
    if (cond) {
      console.log(`   ✅ [PASS] ${msg}`);
      passed++;
    } else {
      console.error(`   ❌ [FAIL] ${msg}`);
      throw new Error(`Fallo en prueba: ${msg}`);
    }
  }

  let createdOrderId = null;
  let deliveryOrderId = null;
  let pickupOrderId = null;
  let binanceOrderId = null;
  let zelleOrderId = null;
  const extraOrderIds = [];
  try {
    await query(`UPDATE tables_config SET status = 'libre' WHERE number = 7`);

    console.log('\n📝 1. Creando comanda de prueba en Mesa #7 ($14.00 USD)...');
    const createRes = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'mesa',
        tableNumber: 7,
        customerName: 'Cliente Prueba Vueltos',
        items: [
          { productId: 'prod-bistro', productName: 'BISTRO', price: 7, quantity: 2 },
        ],
        totalUSD: 14,
      }),
    });
    const order = await createRes.json();
    createdOrderId = order.id;
    assert(createRes.status === 201 && createdOrderId, 'Comanda creada exitosamente ($14.00 USD)');

    console.log('\n🚫 1.B Validando que NO se permite marcar como ENTREGADA sin haber cobrado ni con abono parcial...');
    const deliverUnpaidRes = await fetch(`${baseUrl}/orders/${createdOrderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    assert(deliverUnpaidRes.status === 409, 'Bloqueado (HTTP 409) intento de entregar comanda sin pago');

    // Registrar abono parcial ($5.00 USD de $14.00 USD) y minimizar con X
    const partialRes = await fetch(`${baseUrl}/orders/${createdOrderId}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'payment',
        currency: 'USD',
        amountLocal: 5,
        paymentMethod: 'Efectivo USD',
        payerName: 'Cliente Prueba Vueltos',
      }),
    });
    const orderAfterPartial = await partialRes.json();
    assert(partialRes.status === 200 && orderAfterPartial.paymentStatus === 'parcial', 'Abono parcial de $5.00 USD registrado (estado parcial)');

    const deliverPartialRes = await fetch(`${baseUrl}/orders/${createdOrderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    assert(deliverPartialRes.status === 409, 'Bloqueado (HTTP 409) intento de entregar comanda con abono parcial ($9.00 USD pendientes)');

    // Limpiar el abono parcial para continuar con la prueba de pago con excedente
    const partialPayId = orderAfterPartial.paymentHistory[0]?.id;
    await fetch(`${baseUrl}/orders/${createdOrderId}/payments/${partialPayId}`, { method: 'DELETE' });

    console.log('\n💵 2. [CASO A & B] Registrando pago con dinero de más ($20.00 Efectivo USD para dar $6.00 de vuelto)...');
    const payExcessRes = await fetch(`${baseUrl}/orders/${createdOrderId}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'payment',
        currency: 'USD',
        amountLocal: 20,
        paymentMethod: 'Efectivo USD',
        payerName: 'Cliente Prueba Vueltos',
      }),
    });
    const orderAfterExcess = await payExcessRes.json();
    assert(payExcessRes.status === 200, 'Pago de $20.00 USD registrado (HTTP 200)');
    assert(
      orderAfterExcess.paymentStatus !== 'pagado',
      `Comanda con vuelto pendiente ($6.00 USD) NO se marca como 'pagado' prematuramente (estado actual: '${orderAfterExcess.paymentStatus}')`
    );

    const deliverWithPendingChangeRes = await fetch(`${baseUrl}/orders/${createdOrderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    assert(
      deliverWithPendingChangeRes.status === 409,
      'Bloqueado (HTTP 409) intento de entregar comanda mientras tenga vuelto pendiente ($6.00 USD) — jamás desaparece en un limbo'
    );

    const allOrdersSync = await fetchAllOrders(cajaUser);
    const syncedOrder = allOrdersSync.find((o) => o.id === createdOrderId);
    assert(
      syncedOrder && syncedOrder.paymentStatus !== 'pagado',
      `Al salir de la ventana de cobro, fetchAllOrders mantiene paymentStatus='${syncedOrder?.paymentStatus}' (NO aparece bloqueada como PAGADA, permitiendo volver a entrar a dar vuelto)`
    );

    console.log('\n🗑️ 3. [CASO A] Eliminando el pago equivocado en Efectivo USD directamente sin haber cerrado la comanda...');
    const wrongPaymentId = orderAfterExcess.paymentHistory[0]?.id;
    assert(Boolean(wrongPaymentId), 'ID del movimiento de pago obtenido');

    const delRes = await fetch(`${baseUrl}/orders/${createdOrderId}/payments/${wrongPaymentId}`, {
      method: 'DELETE',
    });
    const orderAfterDelete = await delRes.json();
    assert(delRes.status === 200, 'Movimiento de pago eliminado directamente por cajero (HTTP 200)');
    assert(orderAfterDelete.paymentHistory.length === 0, 'Historial de pagos quedó limpio (0 movimientos)');
    assert(orderAfterDelete.paymentStatus === 'no_pagado', 'Estado de pago volvió a no_pagado');
    assert(orderAfterDelete.paidAmountUSD === 0, 'Monto pagado volvió a $0.00 USD');

    console.log('\n🛡️ 4. [CASO C] Validando bloqueo de 5000 USD ingresados por error cuando eran Pesos (COP)...');
    const badUsdPaymentRes = await fetch(`${baseUrl}/orders/${createdOrderId}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'payment',
        currency: 'USD',
        amountLocal: 5000,
        paymentMethod: 'Efectivo USD',
        payerName: 'Cliente Prueba Vueltos',
      }),
    });
    const badUsdPaymentBody = await badUsdPaymentRes.json();
    assert(
      badUsdPaymentRes.status === 400 && badUsdPaymentBody.error.includes('PESOS (COP)'),
      `Pago de $5,000 USD rechazado correctamente (HTTP 400): "${badUsdPaymentBody.error}"`
    );

    // Ahora registrar un pago real en Pesos con excedente para generar vuelto pendiente:
    // $14 USD * 3950 = 55,300 COP -> redondeo comercial tramo 500 = 55,500 COP.
    // El cliente entrega 70,000 COP (vuelto pendiente: 14,500 COP ≈ $3.67 USD).
    const validCopPaymentRes = await fetch(`${baseUrl}/orders/${createdOrderId}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'payment',
        currency: 'COP',
        amountLocal: 70000,
        paymentMethod: 'Efectivo COP',
        payerName: 'Cliente Prueba Vueltos',
      }),
    });
    const orderAfterCopPay = await validCopPaymentRes.json();
    assert(validCopPaymentRes.status === 200, 'Pago válido de 70,000 COP registrado correctamente');
    assert(orderAfterCopPay.paymentStatus === 'parcial', 'Orden queda en estado parcial mientras falte entregar los 14,500 COP de vuelto');

    // Intentar registrar 5000 de vuelto dejando por error la moneda en USD:
    const badUsdChangeRes = await fetch(`${baseUrl}/orders/${createdOrderId}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'change',
        currency: 'USD',
        amountLocal: 5000,
        paymentMethod: 'Efectivo USD',
        payerName: 'Cliente Prueba Vueltos',
      }),
    });
    const badUsdChangeBody = await badUsdChangeRes.json();
    assert(
      badUsdChangeRes.status === 400 && badUsdChangeBody.error.includes('PESOS (COP)'),
      `Vuelto de $5,000 USD rechazado correctamente (HTTP 400): "${badUsdChangeBody.error}"`
    );

    // Intentar registrar 5000 USD en Caja Chica manual:
    const badManualCajaRes = await fetch(`${baseUrl}/caja-chica/transaction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'egreso',
        amountUSD: 5000,
        amountCOP: 0,
        amountBs: 0,
        paymentMethod: 'Efectivo USD',
        description: 'Vuelto equivocado',
      }),
    });
    const badManualCajaBody = await badManualCajaRes.json();
    assert(
      badManualCajaRes.status === 400 && badManualCajaBody.error.includes('COP'),
      `Movimiento manual de $5,000 USD en Caja Chica rechazado correctamente (HTTP 400): "${badManualCajaBody.error}"`
    );

    console.log('\n✅ 5. Registrando el vuelto correcto en Pesos (14,500 COP) y finalizando comanda...');
    const validCopChangeRes = await fetch(`${baseUrl}/orders/${createdOrderId}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'change',
        currency: 'COP',
        amountLocal: 14500,
        paymentMethod: 'Efectivo COP',
        payerName: 'Cliente Prueba Vueltos',
      }),
    });
    assert(validCopChangeRes.status === 200, 'Vuelto de 14,500 COP registrado exitosamente (HTTP 200)');

    const finalizeRes = await fetch(`${baseUrl}/orders/${createdOrderId}/finalize`, {
      method: 'POST',
    });
    const finalizedOrder = await finalizeRes.json();
    assert(finalizeRes.status === 200, 'Comanda finalizada exitosamente tras entregar el vuelto (HTTP 200)');
    assert(finalizedOrder.paymentStatus === 'pagado' && finalizedOrder.status === 'entregada', 'Comanda quedó pagada y entregada');

    // Verificar contabilidad en caja_chica_transactions
    const { rows: cajaRows } = await query(`SELECT * FROM caja_chica_transactions WHERE order_id = $1`, [createdOrderId]);
    const ingresosCOP = cajaRows.filter((r) => r.type === 'ingreso').reduce((s, r) => s + Number(r.amount_cop), 0);
    const egresosCOP = cajaRows.filter((r) => r.type === 'egreso').reduce((s, r) => s + Number(r.amount_cop), 0);
    assert(ingresosCOP === 70000 && egresosCOP === 14500 && (ingresosCOP - egresosCOP) === 55500, 'Contabilidad en Caja Chica exacta: +70,000 COP ingreso, -14,500 COP vuelto = +55,500 COP netos (tramo 500 COP exacto)');

    console.log('\n🔄 6. Probando Reactivación de Mesa #7 ya cuadrada y cierre con botón Entregar...');
    const reopenRes = await fetch(`${baseUrl}/orders/${createdOrderId}/reopen`, {
      method: 'POST',
    });
    const reopenedOrder = await reopenRes.json();
    assert(reopenRes.status === 200 && reopenedOrder.status === 'preparada' && reopenedOrder.paymentStatus === 'pagado', 'Mesa #7 reactivada correctamente manteniendo su cuenta cuadrada (pagado)');

    const deliverReopenedRes = await fetch(`${baseUrl}/orders/${createdOrderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    const deliveredAgainOrder = await deliverReopenedRes.json();
    assert(deliverReopenedRes.status === 200 && deliveredAgainOrder.status === 'entregada' && deliveredAgainOrder.paymentStatus === 'pagado', 'Al estar cuadrada, el botón Entregar cierra la Mesa #7 reactivada y la devuelve a Histórico');

    console.log('\n🛵 7. Probando Delivery y PickUp: bloqueo de Entregar sin cuadrar y éxito al cuadrar...');
    const createDelRes = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'delivery',
        customerName: 'Delivery Test',
        deliveryFeeUSD: 1,
        items: [{ productId: 'prod-bistro', productName: 'BISTRO', price: 9, quantity: 1 }],
        totalUSD: 10,
      }),
    });
    const delOrd = await createDelRes.json();
    deliveryOrderId = delOrd.id;
    assert(createDelRes.status === 201 && Boolean(deliveryOrderId), 'Orden Delivery creada exitosamente ($10.00 USD)');

    await new Promise((r) => setTimeout(r, 15));
    const createPickRes = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'pickup',
        customerName: 'PickUp Test',
        items: [{ productId: 'prod-bistro', productName: 'BISTRO', price: 8, quantity: 1 }],
        totalUSD: 8,
      }),
    });
    const pickOrd = await createPickRes.json();
    pickupOrderId = pickOrd.id;
    assert(createPickRes.status === 201 && Boolean(pickupOrderId), 'Orden PickUp creada exitosamente ($8.00 USD)');

    // Intento de entregar Delivery sin pagar -> 409
    const delFail1 = await fetch(`${baseUrl}/orders/${deliveryOrderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    assert(delFail1.status === 409, 'Delivery sin pagar NO permite Entregar (HTTP 409)');

    // Pago con vuelto pendiente en Delivery ($20 para $10) -> 409 al intentar entregar
    await fetch(`${baseUrl}/orders/${deliveryOrderId}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'payment',
        currency: 'USD',
        amountLocal: 20,
        paymentMethod: 'Efectivo USD',
        payerName: 'Delivery Test',
      }),
    });
    const delFail2 = await fetch(`${baseUrl}/orders/${deliveryOrderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    assert(delFail2.status === 409, 'Delivery con vuelto pendiente ($10 USD) NO permite Entregar (HTTP 409)');

    // Registrar el vuelto de $10 USD en Delivery -> ahora SÍ permite Entregar
    await fetch(`${baseUrl}/orders/${deliveryOrderId}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'change',
        currency: 'USD',
        amountLocal: 10,
        paymentMethod: 'Efectivo USD',
        payerName: 'Delivery Test',
      }),
    });
    const delOk = await fetch(`${baseUrl}/orders/${deliveryOrderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    const delFinal = await delOk.json();
    assert(delOk.status === 200 && delFinal.status === 'entregada' && delFinal.paymentStatus === 'pagado', 'Delivery 100% cuadrado en cobro y vuelto permite Entregar y pasa a Histórico');

    // PickUp con abono parcial ($3 de $8) -> 409 al intentar entregar
    await fetch(`${baseUrl}/orders/${pickupOrderId}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'payment',
        currency: 'USD',
        amountLocal: 3,
        paymentMethod: 'Zelle',
        payerName: 'PickUp Test',
      }),
    });
    const pickFail = await fetch(`${baseUrl}/orders/${pickupOrderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    assert(pickFail.status === 409, 'PickUp con abono parcial ($3 de $8) NO permite Entregar (HTTP 409)');

    // Completar los $5 restantes en PickUp -> ahora SÍ permite Entregar
    await fetch(`${baseUrl}/orders/${pickupOrderId}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'payment',
        currency: 'USD',
        amountLocal: 5,
        paymentMethod: 'Efectivo USD',
        payerName: 'PickUp Test',
      }),
    });
    const pickOk = await fetch(`${baseUrl}/orders/${pickupOrderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    const pickFinal = await pickOk.json();
    assert(pickOk.status === 200 && pickFinal.status === 'entregada' && pickFinal.paymentStatus === 'pagado', 'PickUp 100% cuadrado permite Entregar y pasa a Histórico');

    console.log('\n🟡 8. [BINANCE CON EXCEDENTE] Registrando pago de $20 USD vía Binance para comanda de $14 USD...');
    const createBinanceRes = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'pickup',
        customerName: 'Cliente Binance Excess',
        items: [{ productId: 'prod-bistro', productName: 'BISTRO', price: 7, quantity: 2 }],
        totalUSD: 14,
      }),
    });
    const binanceOrd = await createBinanceRes.json();
    binanceOrderId = binanceOrd.id;
    assert(createBinanceRes.status === 201 && Boolean(binanceOrderId), 'Orden para Binance creada ($14.00 USD)');

    // Pagar $20 USD con Binance (genera $6 USD de vuelto pendiente)
    const binancePayRes = await fetch(`${baseUrl}/orders/${binanceOrderId}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'payment',
        currency: 'USD',
        amountLocal: 20,
        paymentMethod: 'Binance',
        payerName: 'Cliente Binance Excess',
      }),
    });
    const orderAfterBinance = await binancePayRes.json();
    assert(binancePayRes.status === 200, 'Pago con excedente en Binance ($20 USD para deuda de $14 USD) aceptado exitosamente (HTTP 200)');
    assert(orderAfterBinance.paymentStatus === 'parcial', 'Comanda queda en estado "parcial" mientras exista vuelto pendiente de $6 USD');
    assert(orderAfterBinance.pendingChangeUSD === 6, 'Vuelto pendiente en Binance calculado exactamente en $6.00 USD');

    // Intentar entregar sin registrar el vuelto -> debe bloquear
    const deliverBinanceBlocked = await fetch(`${baseUrl}/orders/${binanceOrderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    assert(deliverBinanceBlocked.status === 409, 'Bloqueado (HTTP 409) intento de entregar comanda de Binance con vuelto pendiente');

    // Registrar el vuelto de $6 USD en Efectivo USD
    const binanceChangeRes = await fetch(`${baseUrl}/orders/${binanceOrderId}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'change',
        currency: 'USD',
        amountLocal: 6,
        paymentMethod: 'Efectivo USD',
        payerName: 'Cliente Binance Excess',
      }),
    });
    const orderAfterBinanceChange = await binanceChangeRes.json();
    assert(binanceChangeRes.status === 200, 'Vuelto de $6 USD registrado en Efectivo USD exitosamente');
    assert(orderAfterBinanceChange.paymentStatus === 'pagado', 'Comanda de Binance queda completamente saldada (paymentStatus = "pagado")');

    // Finalizar comanda de Binance
    const finalizeBinanceRes = await fetch(`${baseUrl}/orders/${binanceOrderId}/finalize`, {
      method: 'POST',
    });
    assert(finalizeBinanceRes.status === 200, 'Comanda de Binance finalizada exitosamente tras devolver vuelto');

    // Entregar comanda de Binance (al estar cuadrada, pasa a entregada y postea contabilidad a caja chica)
    const deliverBinanceRes = await fetch(`${baseUrl}/orders/${binanceOrderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    assert(deliverBinanceRes.status === 200, 'Comanda de Binance entregada exitosamente (HTTP 200)');

    // Verificar contabilidad en Caja Chica para Binance + Efectivo USD
    const { rows: binanceCajaRows } = await query(`SELECT * FROM caja_chica_transactions WHERE order_id = $1`, [binanceOrderId]);
    const binanceIngreso = binanceCajaRows.find((r) => r.type === 'ingreso' && r.payment_method === 'Binance');
    const cashEgreso = binanceCajaRows.find((r) => r.type === 'egreso' && r.payment_method === 'Efectivo USD');
    assert(
      Boolean(binanceIngreso) && Number(binanceIngreso.amount_usd) === 20,
      'Caja Chica registró ingreso exacto de +$20 USD en Binance'
    );
    assert(
      Boolean(cashEgreso) && Number(cashEgreso.amount_usd) === 6,
      'Caja Chica registró egreso exacto de -$6 USD en Efectivo USD (caja física)'
    );

    console.log('\n🔵 9. [ZELLE CON EXCEDENTE Y VUELTO EN COP] Registrando pago de $50 USD vía Zelle con vuelto en Pesos...');
    const createZelleRes = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'delivery',
        customerName: 'Cliente Zelle Excess',
        deliveryFeeUSD: 2,
        items: [{ productId: 'prod-bistro', productName: 'BISTRO', price: 28, quantity: 1 }],
        totalUSD: 30,
      }),
    });
    const zelleOrd = await createZelleRes.json();
    zelleOrderId = zelleOrd.id;
    assert(createZelleRes.status === 201 && Boolean(zelleOrderId), 'Orden para Zelle creada ($30.00 USD)');

    // Pagar $50 USD con Zelle ($20 USD de vuelto pendiente = 79,000 COP a tasa 3950)
    const zellePayRes = await fetch(`${baseUrl}/orders/${zelleOrderId}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'payment',
        currency: 'USD',
        amountLocal: 50,
        paymentMethod: 'Zelle',
        payerName: 'Cliente Zelle Excess',
      }),
    });
    const orderAfterZelle = await zellePayRes.json();
    assert(zellePayRes.status === 200, 'Pago con excedente en Zelle ($50 USD para deuda de $30 USD) aceptado exitosamente');
    assert(orderAfterZelle.pendingChangeUSD === 20, 'Vuelto pendiente en Zelle calculado exactamente en $20.00 USD');

    // Registrar vuelto en PESOS COP (79,000 COP)
    const zelleCopChangeRes = await fetch(`${baseUrl}/orders/${zelleOrderId}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'change',
        currency: 'COP',
        amountLocal: 79000,
        paymentMethod: 'Efectivo COP',
        payerName: 'Cliente Zelle Excess',
      }),
    });
    const orderAfterZelleCopChange = await zelleCopChangeRes.json();
    assert(zelleCopChangeRes.status === 200, 'Vuelto de $20 USD entregado en Efectivo COP (79,000 COP) registrado exitosamente');
    assert(orderAfterZelleCopChange.paymentStatus === 'pagado', 'Comanda de Zelle queda 100% saldada tras dar vuelto en COP');

    // Finalizar comanda de Zelle
    const finalizeZelleRes = await fetch(`${baseUrl}/orders/${zelleOrderId}/finalize`, {
      method: 'POST',
    });
    assert(finalizeZelleRes.status === 200, 'Comanda de Zelle finalizada exitosamente');

    // Entregar comanda de Zelle
    const deliverZelleRes = await fetch(`${baseUrl}/orders/${zelleOrderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    assert(deliverZelleRes.status === 200, 'Comanda de Zelle entregada exitosamente (HTTP 200)');

    // Verificar contabilidad en Caja Chica para Zelle + Efectivo COP
    const { rows: zelleCajaRows } = await query(`SELECT * FROM caja_chica_transactions WHERE order_id = $1`, [zelleOrderId]);
    const zelleIngreso = zelleCajaRows.find((r) => r.type === 'ingreso' && r.payment_method === 'Zelle');
    const copEgreso = zelleCajaRows.find((r) => r.type === 'egreso' && r.payment_method === 'Efectivo COP');
    assert(
      Boolean(zelleIngreso) && Number(zelleIngreso.amount_usd) === 50,
      'Caja Chica registró ingreso exacto de +$50 USD en Zelle'
    );
    assert(
      Boolean(copEgreso) && Number(copEgreso.amount_cop) === 79000,
      'Caja Chica registró egreso exacto de -79,000 COP en Efectivo COP'
    );

    console.log('\n🔐 10. [PIN DE SEGURIDAD 6 CARACTERES / ALFANUMÉRICO] Validando verificación y actualización...');
    // Verificación con PIN inicial de 6 dígitos ('123456')
    const verifyInitPinRes = await fetch(`${baseUrl}/auth/verify-admin-pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '123456' }),
    });
    const verifyInitBody = await verifyInitPinRes.json();
    assert(verifyInitPinRes.status === 200 && verifyInitBody.valid === true, 'PIN por defecto de 6 caracteres "123456" verificado exitosamente');

    // Rechazo de PIN antiguo de 4 dígitos
    const verifyOldPinRes = await fetch(`${baseUrl}/auth/verify-admin-pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '1234' }),
    });
    assert(verifyOldPinRes.status === 401, 'PIN antiguo de 4 dígitos "1234" rechazado correctamente (HTTP 401)');

    // Rechazo de actualización de PIN con longitud distinta de 6
    const badLengthPinRes = await fetch(`${baseUrl}/auth/admin-pin`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '9999' }),
    });
    assert(badLengthPinRes.status === 400, 'Intento de actualizar PIN a 4 caracteres rechazado (HTTP 400)');

    const badLengthPinRes2 = await fetch(`${baseUrl}/auth/admin-pin`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '1234567' }),
    });
    assert(badLengthPinRes2.status === 400, 'Intento de actualizar PIN a 7 caracteres rechazado (HTTP 400)');

    // Actualización a clave alfanumérica de 6 caracteres
    const updateAlphanumericPinRes = await fetch(`${baseUrl}/auth/admin-pin`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: 'CRIS#1' }),
    });
    assert(updateAlphanumericPinRes.status === 200, 'Actualización a PIN/clave alfanumérica de 6 caracteres "CRIS#1" aceptada exitosamente');

    // Verificación con nueva clave alfanumérica
    const verifyAlphanumericRes = await fetch(`${baseUrl}/auth/verify-admin-pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: 'CRIS#1' }),
    });
    const verifyAlphanumericBody = await verifyAlphanumericRes.json();
    assert(verifyAlphanumericRes.status === 200 && verifyAlphanumericBody.valid === true, 'Clave alfanumérica "CRIS#1" verificada correctamente');

    // Restaurar PIN por defecto '123456'
    await fetch(`${baseUrl}/auth/admin-pin`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '123456' }),
    });
    console.log('   PIN restablecido a "123456" para operación estándar');

    console.log('\n💰 11. [REDONDEO COP EN CUENTAS Y VUELTOS EXACTOS SIN REDONDEAR EN TODAS LAS MONEDAS] Validando contabilidad completa...');
    const { rows: activeRateRows } = await query(`SELECT cop_rate, bs_rate FROM shift_exchange_rates WHERE shift = 'ambos'`);
    const activeCopRate = Number(activeRateRows[0]?.cop_rate) || 3950;
    const activeBsRate = Number(activeRateRows[0]?.bs_rate) || 36.5;

    // 11A: Tramos de 500 COP en cobros: ~13,200 -> 13,500 COP, 13,500 -> 13,500 COP, ~13,700 -> 14,000 COP
    const usd13200 = Number((13200 / activeCopRate).toFixed(2));
    const usd13700 = Number((13700 / activeCopRate).toFixed(2));
    assert(roundCOP(usd13200 * activeCopRate) === 13500, `Cuenta ~13,200 COP ($${usd13200} USD * ${activeCopRate}) redondea a 13,500 COP`);
    assert(roundCOP(13500) === 13500, 'Cuenta 13,500 COP se mantiene en 13,500 COP');
    assert(roundCOP(usd13700 * activeCopRate) === 14000, `Cuenta ~13,700 COP ($${usd13700} USD * ${activeCopRate}) redondea a 14,000 COP`);

    const createCop500Res = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'pickup',
        customerName: 'Cliente COP 500 Step 13200',
        items: [{ productId: 'prod-bistro', productName: 'BISTRO', price: usd13200, quantity: 1 }],
        totalUSD: usd13200,
      }),
    });
    const cop500Ord = await createCop500Res.json();
    extraOrderIds.push(cop500Ord.id);
    assert(createCop500Res.status === 201 && Boolean(cop500Ord.id), `Orden de $${usd13200} USD (~13,200 COP) creada`);

    const pay13500Res = await fetch(`${baseUrl}/orders/${cop500Ord.id}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'payment',
        currency: 'COP',
        amountLocal: 13500,
        paymentMethod: 'Efectivo COP',
        payerName: 'Cliente COP 500 Step 13200',
      }),
    });
    const cop500AfterPay = await pay13500Res.json();
    assert(pay13500Res.status === 200 && cop500AfterPay.paymentStatus === 'pagado' && cop500AfterPay.pendingChangeUSD === 0,
      'Pagar 13,500 COP cubre al 100% la cuenta (~13,200 COP -> 13,500 COP) sin vuelto pendiente');

    const deliver500Res = await fetch(`${baseUrl}/orders/${cop500Ord.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    assert(deliver500Res.status === 200, 'Comanda ~13,200 COP pagada en 13,500 COP entregada sin errores');
    const { rows: step500CajaRows } = await query(`SELECT * FROM caja_chica_transactions WHERE order_id = $1`, [cop500Ord.id]);
    assert(
      step500CajaRows.length === 1 && step500CajaRows[0].type === 'ingreso' && Number(step500CajaRows[0].amount_cop) === 13500,
      'Caja Chica registró ingreso exacto de +13,500 COP'
    );

    const createCop1kCeilRes = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'pickup',
        customerName: 'Cliente COP Ceil 13700',
        items: [{ productId: 'prod-bistro', productName: 'BISTRO', price: usd13700, quantity: 1 }],
        totalUSD: usd13700,
      }),
    });
    const cop1kCeilOrd = await createCop1kCeilRes.json();
    extraOrderIds.push(cop1kCeilOrd.id);
    assert(createCop1kCeilRes.status === 201 && Boolean(cop1kCeilOrd.id), `Orden de $${usd13700} USD (~13,700 COP) creada`);

    const pay14kRes = await fetch(`${baseUrl}/orders/${cop1kCeilOrd.id}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'payment',
        currency: 'COP',
        amountLocal: 14000,
        paymentMethod: 'Efectivo COP',
        payerName: 'Cliente COP Ceil 13700',
      }),
    });
    const cop1kCeilAfterPay = await pay14kRes.json();
    assert(pay14kRes.status === 200 && cop1kCeilAfterPay.paymentStatus === 'pagado' && cop1kCeilAfterPay.pendingChangeUSD === 0,
      'Pagar 14,000 COP cubre al 100% la cuenta (~13,700 COP -> 14,000 COP) sin vuelto pendiente');

    const deliver1kCeilRes = await fetch(`${baseUrl}/orders/${cop1kCeilOrd.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    assert(deliver1kCeilRes.status === 200, 'Comanda ~13,700 COP pagada en 14,000 COP entregada sin errores');
    const { rows: ceilCajaRows } = await query(`SELECT * FROM caja_chica_transactions WHERE order_id = $1`, [cop1kCeilOrd.id]);
    assert(
      ceilCajaRows.length === 1 && ceilCajaRows[0].type === 'ingreso' && Number(ceilCajaRows[0].amount_cop) === 14000,
      'Caja Chica registró ingreso exacto de +14,000 COP'
    );

    // 11B: Pago en USD ($20) con vuelto exacto ~13,904 COP -> SIN redondeo; dar solo 13,000 NO cierra; entregar los 904 restantes SÍ cierra y asienta exacto
    const usdFor13900Change = Number((20 - (13900 / activeCopRate)).toFixed(2));
    const expectedExactChange13900 = roundChangeCOP((20 - usdFor13900Change) * activeCopRate);
    assert(expectedExactChange13900 > 13500 && expectedExactChange13900 < 14000,
      `Vuelto exacto calculado según tasa (${expectedExactChange13900} COP) conserva los pesos exactos sin redondear`);

    const createUsdCopChange1Res = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'pickup',
        customerName: 'Cliente Vuelto Exacto 13904 COP',
        items: [{ productId: 'prod-bistro', productName: 'BISTRO', price: usdFor13900Change, quantity: 1 }],
        totalUSD: usdFor13900Change,
      }),
    });
    const usdCopOrd1 = await createUsdCopChange1Res.json();
    extraOrderIds.push(usdCopOrd1.id);
    assert(createUsdCopChange1Res.status === 201 && Boolean(usdCopOrd1.id), `Orden de $${usdFor13900Change} USD creada para vuelto exacto ${expectedExactChange13900} COP`);

    await fetch(`${baseUrl}/orders/${usdCopOrd1.id}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'payment',
        currency: 'USD',
        amountLocal: 20,
        paymentMethod: 'Efectivo USD',
        payerName: 'Cliente Vuelto Exacto 13904 COP',
      }),
    });

    const overChangeRes = await fetch(`${baseUrl}/orders/${usdCopOrd1.id}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'change',
        currency: 'COP',
        amountLocal: expectedExactChange13900 + 500,
        paymentMethod: 'Efectivo COP',
        payerName: 'Cliente Vuelto Exacto 13904 COP',
      }),
    });
    assert(overChangeRes.status === 400, `Bloqueado (HTTP 400) intentar dar vuelto mayor al exacto (${expectedExactChange13900 + 500} > ${expectedExactChange13900} COP)`);

    const partialChangeRes = await fetch(`${baseUrl}/orders/${usdCopOrd1.id}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'change',
        currency: 'COP',
        amountLocal: 13000,
        paymentMethod: 'Efectivo COP',
        payerName: 'Cliente Vuelto Exacto 13904 COP',
      }),
    });
    const afterPartialChange = await partialChangeRes.json();
    const restChangeCOP = expectedExactChange13900 - 13000;
    assert(partialChangeRes.status === 200 && afterPartialChange.paymentStatus === 'parcial' && afterPartialChange.pendingChangeUSD > 0.05,
      `Entregar 13,000 COP mantiene "parcial" exigiendo los ${restChangeCOP} COP exactos restantes`);

    const restChangeRes = await fetch(`${baseUrl}/orders/${usdCopOrd1.id}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'change',
        currency: 'COP',
        amountLocal: restChangeCOP,
        paymentMethod: 'Efectivo COP',
        payerName: 'Cliente Vuelto Exacto 13904 COP',
      }),
    });
    const afterExactChange1 = await restChangeRes.json();
    assert(restChangeRes.status === 200 && afterExactChange1.paymentStatus === 'pagado' && afterExactChange1.pendingChangeUSD === 0,
      `Completar los ${restChangeCOP} COP exactos (${expectedExactChange13900} COP total) salda la orden a "pagado" sin vuelto pendiente`);

    const finalizeExact1 = await fetch(`${baseUrl}/orders/${usdCopOrd1.id}/finalize`, { method: 'POST' });
    assert(finalizeExact1.status === 200, 'Orden finalizada correctamente con vuelto COP exacto');
    const deliverExact1 = await fetch(`${baseUrl}/orders/${usdCopOrd1.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    assert(deliverExact1.status === 200, 'Orden entregada correctamente tras vuelto COP exacto');

    const { rows: exact1CajaRows } = await query(`SELECT * FROM caja_chica_transactions WHERE order_id = $1`, [usdCopOrd1.id]);
    const exact1Ing = exact1CajaRows.find((r) => r.type === 'ingreso' && r.payment_method === 'Efectivo USD');
    const exact1EgrSum = exact1CajaRows
      .filter((r) => r.type === 'egreso' && r.payment_method === 'Efectivo COP')
      .reduce((s, r) => s + Number(r.amount_cop), 0);
    assert(
      Boolean(exact1Ing) && Number(exact1Ing.amount_usd) === 20 && exact1EgrSum === expectedExactChange13900,
      `Caja Chica registró completo +$20.00 USD ingreso y -${expectedExactChange13900} COP vuelto exacto`
    );

    // 11C: Pago en USD ($20) con vuelto exacto ~13,200 COP en un solo movimiento
    const usdFor13200Change = Number((20 - (13200 / activeCopRate)).toFixed(2));
    const expectedExactChange13200 = roundChangeCOP((20 - usdFor13200Change) * activeCopRate);
    assert(expectedExactChange13200 > 13000 && expectedExactChange13200 < 13500, `Vuelto exacto ~13,200 COP = ${expectedExactChange13200} COP`);

    const createUsdCopChange2Res = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'pickup',
        customerName: 'Cliente Vuelto Exacto 13200 COP',
        items: [{ productId: 'prod-bistro', productName: 'BISTRO', price: usdFor13200Change, quantity: 1 }],
        totalUSD: usdFor13200Change,
      }),
    });
    const usdCopOrd2 = await createUsdCopChange2Res.json();
    extraOrderIds.push(usdCopOrd2.id);

    await fetch(`${baseUrl}/orders/${usdCopOrd2.id}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'payment',
        currency: 'USD',
        amountLocal: 20,
        paymentMethod: 'Efectivo USD',
        payerName: 'Cliente Vuelto Exacto 13200 COP',
      }),
    });
    const exactChangeRes2 = await fetch(`${baseUrl}/orders/${usdCopOrd2.id}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'change',
        currency: 'COP',
        amountLocal: expectedExactChange13200,
        paymentMethod: 'Efectivo COP',
        payerName: 'Cliente Vuelto Exacto 13200 COP',
      }),
    });
    const afterExactChange2 = await exactChangeRes2.json();
    assert(exactChangeRes2.status === 200 && afterExactChange2.paymentStatus === 'pagado' && afterExactChange2.pendingChangeUSD === 0,
      `Vuelto exacto ${expectedExactChange13200} COP entregado en una sola línea salda a "pagado"`);
    const deliverExact2 = await fetch(`${baseUrl}/orders/${usdCopOrd2.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    assert(deliverExact2.status === 200, 'Orden con vuelto exacto ~13,200 COP entregada correctamente');
    const { rows: exact2CajaRows } = await query(`SELECT * FROM caja_chica_transactions WHERE order_id = $1`, [usdCopOrd2.id]);
    assert(
      exact2CajaRows.some((r) => r.type === 'ingreso' && Number(r.amount_usd) === 20) &&
      exact2CajaRows.some((r) => r.type === 'egreso' && Number(r.amount_cop) === expectedExactChange13200),
      `Caja Chica registró exacto +$20 USD y -${expectedExactChange13200} COP`
    );

    // 11E: Vuelto de 1,000 COP (pagar 20,000 COP sobre cuenta redondeada a 19,000 COP) NO se pierde por tolerancia
    const usdFor19k = Number((18600 / activeCopRate).toFixed(2));
    assert(roundCOP(usdFor19k * activeCopRate) === 19000, 'Cuenta de prueba redondea a 19,000 COP');
    const create1kRes = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'pickup',
        customerName: 'Cliente Vuelto 1000 COP',
        items: [{ productId: 'prod-bistro', productName: 'BISTRO', price: usdFor19k, quantity: 1 }],
        totalUSD: usdFor19k,
      }),
    });
    const ord1k = await create1kRes.json();
    extraOrderIds.push(ord1k.id);

    const pay20kRes = await fetch(`${baseUrl}/orders/${ord1k.id}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'payment',
        currency: 'COP',
        amountLocal: 20000,
        paymentMethod: 'Efectivo COP',
        payerName: 'Cliente Vuelto 1000 COP',
      }),
    });
    const afterPay20k = await pay20kRes.json();
    assert(pay20kRes.status === 200 && afterPay20k.paymentStatus === 'parcial' && afterPay20k.pendingChangeUSD > 0,
      'Pagar 20,000 COP sobre 19,000 COP exige el vuelto exacto de 1,000 COP (sin tragarlo)');

    const deliverFail1k = await fetch(`${baseUrl}/orders/${ord1k.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    assert(deliverFail1k.status === 409, 'Bloqueado (HTTP 409) entregar orden mientras deba 1,000 COP de vuelto');

    const pay1kChange = await fetch(`${baseUrl}/orders/${ord1k.id}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'change',
        currency: 'COP',
        amountLocal: 1000,
        paymentMethod: 'Efectivo COP',
        payerName: 'Cliente Vuelto 1000 COP',
      }),
    });
    const after1kChange = await pay1kChange.json();
    assert(pay1kChange.status === 200 && after1kChange.paymentStatus === 'pagado' && after1kChange.pendingChangeUSD === 0,
      'Vuelto exacto de 1,000 COP salda la orden a "pagado"');

    const deliver1kOk = await fetch(`${baseUrl}/orders/${ord1k.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregada' }),
    });
    assert(deliver1kOk.status === 200, 'Orden entregada tras devolver los 1,000 COP exactos');
    const { rows: caja1kRows } = await query(`SELECT * FROM caja_chica_transactions WHERE order_id = $1`, [ord1k.id]);
    assert(
      caja1kRows.some((r) => r.type === 'ingreso' && Number(r.amount_cop) === 20000) &&
      caja1kRows.some((r) => r.type === 'egreso' && Number(r.amount_cop) === 1000),
      'Caja Chica registró exacto +20,000 COP ingreso y -1,000 COP vuelto (+19,000 COP netos)'
    );

    // 11D: USD y Bolívares mantienen decimales exactos sin alteración
    const bsOrderRes = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'pickup',
        customerName: 'Cliente Bs Decimales Exactos',
        items: [{ productId: 'prod-bistro', productName: 'BISTRO', price: 10, quantity: 1 }],
        totalUSD: 10,
      }),
    });
    const bsOrd = await bsOrderRes.json();
    extraOrderIds.push(bsOrd.id);

    const paidBs = Number((10 * activeBsRate + 25.37).toFixed(2));
    await fetch(`${baseUrl}/orders/${bsOrd.id}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'payment',
        currency: 'Bs',
        amountLocal: paidBs,
        paymentMethod: 'Pago Móvil',
        payerName: 'Cliente Bs Decimales Exactos',
      }),
    });
    const bsChangeRes = await fetch(`${baseUrl}/orders/${bsOrd.id}/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType: 'change',
        currency: 'Bs',
        amountLocal: 25.37,
        paymentMethod: 'Pago Móvil',
        payerName: 'Cliente Bs Decimales Exactos',
      }),
    });
    const afterBsChange = await bsChangeRes.json();
    assert(bsChangeRes.status === 200 && afterBsChange.paymentStatus === 'pagado', 'Vuelto exacto con 2 decimales en Bolívares (25.37 Bs) cuadra al 100% sin alteración');

    console.log(`\n🎉 TODAS LAS PRUEBAS PASARON EXITOSAMENTE (${passed}/${total})`);
  } finally {
    for (const oid of [createdOrderId, deliveryOrderId, pickupOrderId, binanceOrderId, zelleOrderId, ...extraOrderIds].filter(Boolean)) {
      await query(`DELETE FROM caja_chica_transactions WHERE order_id = $1`, [oid]);
      await query(`DELETE FROM order_edits WHERE order_id = $1`, [oid]);
      await query(`DELETE FROM order_payments WHERE order_id = $1`, [oid]);
      await query(`DELETE FROM order_items WHERE order_id = $1`, [oid]);
      await query(`DELETE FROM orders WHERE id = $1`, [oid]);
    }
    await query(`UPDATE tables_config SET status = 'libre' WHERE number = 7`);
    server.close();
  }
}

runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\n❌ ERROR EN LA PRUEBA:', err.message);
    process.exit(1);
  });
