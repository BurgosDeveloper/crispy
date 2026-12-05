const fs = require('fs');
const path = require('path');
const express = require('express');
const { initDb, query } = require('../server/db');
const { createSession, requireSession } = require('../server/helpers/sessionAuth');
const { buildHistoricalSearchTicket } = require('../server/helpers/thermalPrinter');

const PRINTER_CONFIG_PATH = path.join(__dirname, '../server/config/thermal-printer.json');

async function getDbFingerprints() {
  const res = await query(`
    SELECT
      (SELECT MD5(COALESCE(STRING_AGG(id || total_usd || paid_amount_usd || status || payment_status || COALESCE(archived_at::text, ''), ',' ORDER BY id), 'empty')) FROM orders) AS orders_hash,
      (SELECT MD5(COALESCE(STRING_AGG(id || order_id || price || quantity, ',' ORDER BY id), 'empty')) FROM order_items) AS items_hash,
      (SELECT MD5(COALESCE(STRING_AGG(id || order_id || amount_paid_usd || payment_method, ',' ORDER BY id), 'empty')) FROM order_payments) AS payments_hash,
      (SELECT MD5(COALESCE(STRING_AGG(id || amount_usd || description, ',' ORDER BY id), 'empty')) FROM caja_chica_transactions) AS caja_hash,
      (SELECT MD5(COALESCE(STRING_AGG(id || number || status, ',' ORDER BY id), 'empty')) FROM tables_config) AS tables_hash
  `);
  return res.rows[0];
}

async function runTests() {
  console.log('======================================================================');
  console.log('🧪 PRUEBAS: IMPRESORAS EN CAJA, DATA ELIMINADA E IMPRESIÓN BÚSQUEDA 80MM');
  console.log('======================================================================\n');

  await initDb();
  const hashBefore = await getDbFingerprints();

  const hadOriginalPrinterFile = fs.existsSync(PRINTER_CONFIG_PATH);
  const originalPrinterFileContent = hadOriginalPrinterFile
    ? fs.readFileSync(PRINTER_CONFIG_PATH, 'utf8')
    : null;

  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use(requireSession);

  const dummyIo = { emit: () => {} };
  app.use('/api/printers', require('../server/routes/printers')(dummyIo));
  app.use('/api/orders', require('../server/routes/orders')(dummyIo));
  app.use('/api/caja', require('../server/routes/reporteIntervalo')(dummyIo));

  const server = app.listen(3096);
  const BASE = 'http://localhost:3096';

  const cajaToken = createSession({ id: 'usr-caja', username: 'caja', role: 'caja', shift: 'ambos' });
  const adminToken = createSession({ id: 'usr-admin', username: 'admin', role: 'admin', shift: 'ambos' });
  const meseroToken = createSession({ id: 'usr-mesero', username: 'mesero', role: 'mesero', shift: 'ambos' });

  let totalTests = 0;
  let passedTests = 0;

  function assert(condition, name, detail = '') {
    totalTests++;
    if (condition) {
      passedTests++;
      console.log(`   ✅ [PASS] ${name}${detail ? ` (${detail})` : ''}`);
    } else {
      console.error(`   ❌ [FAIL] ${name}${detail ? ` - ${detail}` : ''}`);
    }
  }

  try {
    // 1. Permisos de Configuración de Impresoras para Caja y bloqueo a Mesero
    console.log('🖨️ 1. CONFIGURACIÓN DE IMPRESORAS DESDE USUARIO CAJA:');
    const rGetCaja = await fetch(`${BASE}/api/printers/config`, {
      headers: { Authorization: `Bearer ${cajaToken}` },
    });
    const cfgCaja = await rGetCaja.json();
    assert(rGetCaja.status === 200 && cfgCaja && cfgCaja.cocina && cfgCaja.caja, 'GET /api/printers/config con rol caja', '200 OK');

    const testModifiedConfig = {
      cocina: { ...cfgCaja.cocina, name: 'Test Cocina CajaRole', paperWidth: '80mm', enabled: true },
      caja: { ...cfgCaja.caja, name: 'Test Caja 58mm', paperWidth: '58mm', enabled: true },
    };
    const rPostCaja = await fetch(`${BASE}/api/printers/config`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cajaToken}`,
      },
      body: JSON.stringify(testModifiedConfig),
    });
    const savedResp = await rPostCaja.json();
    assert(
      rPostCaja.status === 200 && savedResp.success === true && savedResp.config?.cocina?.name === 'Test Cocina CajaRole',
      'POST /api/printers/config autorizado y persistido por rol caja',
      '200 OK'
    );

    const rPostMesero = await fetch(`${BASE}/api/printers/config`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${meseroToken}`,
      },
      body: JSON.stringify(testModifiedConfig),
    });
    assert(rPostMesero.status === 403, 'POST /api/printers/config bloqueado para rol mesero', `Status ${rPostMesero.status}`);

    // 2. Acceso del rol Caja al reporte DATA ELIMINADA (edits) en reporte-intervalo
    console.log('\n🛡️ 2. REPORTE DATA ELIMINADA ACCESIBLE PARA USUARIO CAJA:');
    const rRepCaja = await fetch(`${BASE}/api/caja/reporte-intervalo?from=2026-09-01&to=2026-12-31`, {
      headers: { Authorization: `Bearer ${cajaToken}` },
    });
    const repData = await rRepCaja.json();
    assert(
      rRepCaja.status === 200 && Array.isArray(repData.edits) && Array.isArray(repData.orders),
      'GET /api/caja/reporte-intervalo como rol caja devuelve arreglo edits para Data Eliminada',
      `${repData.edits?.length ?? 0} eventos forenses`
    );

    // 3. Generación de ticket térmico compacto 80mm de búsqueda (sin ítems)
    console.log('\n🧾 3. TICKET TÉRMICO 80MM Y VALIDACIONES DE BÚSQUEDA COMPACTA:');
    const rSearch = await fetch(`${BASE}/api/orders/historico-search?limit=30`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const searchOrders = await rSearch.json();
    assert(rSearch.status === 200 && Array.isArray(searchOrders) && searchOrders.length > 0, 'Carga de comandas reales para probar listado', `${searchOrders.length} comandas`);

    const ticketBuf = buildHistoricalSearchTicket({
      orders: searchOrders,
      filters: { from: '2026-09-01', type: 'mesa', paymentMethod: 'Efectivo USD' },
      exchangeRates: { COP: 3950, Bs: 36.5 },
    });
    const ticketText = ticketBuf.toString('ascii');

    assert(
      Buffer.isBuffer(ticketBuf) && ticketText.includes('LISTADO BUSQUEDA DE COMANDAS') && ticketText.includes('TOTAL GENERAL USD:'),
      'buildHistoricalSearchTicket genera estructura ESC/POS válida con cabecera y totales'
    );

    const hasMethodsAndCurrencies =
      ticketText.includes('Metodo:') &&
      (ticketText.includes('USD') || ticketText.includes('COP') || ticketText.includes('Bs'));
    assert(hasMethodsAndCurrencies, 'Ticket incluye método de pago, moneda y monto');

    // Verificar orden cronológico ascendente en el ticket
    const sorted = [...searchOrders].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    let orderPositionsAsc = true;
    let lastPos = -1;
    for (const o of sorted) {
      const cleanNum = `#${String(o.orderNumber || '').replace(/^#+/, '')}`;
      const pos = ticketText.indexOf(cleanNum, Math.max(0, lastPos));
      if (pos === -1 || pos < lastPos) {
        orderPositionsAsc = false;
        break;
      }
      lastPos = pos;
    }
    assert(orderPositionsAsc, 'Comandas listadas en orden cronológico ascendente');

    // Verificar explícitamente que NO se listen nombres de productos/ítems
    const uniqueNonHeaderItemNames = Array.from(
      new Set(
        searchOrders
          .flatMap((o) => (o.items || []).map((it) => String(it.productName || '').trim()))
          .filter((n) => n.length >= 4 && !/crispy|burger|delivery|metodo|total|credito/i.test(n))
          .filter((n) => !searchOrders.some((o) => String(o.customerName || '').toLowerCase().includes(n.toLowerCase())))
      )
    );
    const leakedItems = uniqueNonHeaderItemNames.filter((itemName) =>
      ticketText.toLowerCase().includes(itemName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())
    );
    assert(
      leakedItems.length === 0,
      'Listado compacto omite 100% los ítems/productos para optimizar espacio',
      `${uniqueNonHeaderItemNames.length} productos verificados, 0 filtrados`
    );

    // 4. Regla estricta solo 80mm en endpoint de impresión de búsqueda
    console.log('\n📏 4. VALIDACIÓN ESTRICTA DE IMPRESORA SOLO 80MM:');
    const rReject58 = await fetch(`${BASE}/api/orders/historico-search/imprimir`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cajaToken}`,
      },
      body: JSON.stringify({
        orders: searchOrders,
        filters: { type: 'all' },
        exchangeRates: { COP: 3950, Bs: 36.5 },
        targetPrinter: 'caja', // configurada arriba como 58mm
      }),
    });
    const err58 = await rReject58.json();
    assert(
      rReject58.status === 400 && String(err58.error || '').includes('80mm'),
      'POST /api/orders/historico-search/imprimir rechaza impresora configurada en 58mm',
      `Status ${rReject58.status}: ${err58.error}`
    );

    const rEmpty = await fetch(`${BASE}/api/orders/historico-search/imprimir`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cajaToken}`,
      },
      body: JSON.stringify({
        orders: [],
        filters: {},
        exchangeRates: { COP: 3950, Bs: 36.5 },
        targetPrinter: 'cocina',
      }),
    });
    assert(rEmpty.status === 400, 'POST /api/orders/historico-search/imprimir rechaza lista vacía', `Status ${rEmpty.status}`);

    // 5. Verificar inmutabilidad de BD
    const hashAfter = await getDbFingerprints();
    console.log('\n🔒 5. INTEGRIDAD CRIPTOGRÁFICA DE POSTGRESQL:');
    assert(hashBefore.orders_hash === hashAfter.orders_hash, 'Hash MD5 orders intacto', hashAfter.orders_hash);
    assert(hashBefore.items_hash === hashAfter.items_hash, 'Hash MD5 order_items intacto', hashAfter.items_hash);
    assert(hashBefore.payments_hash === hashAfter.payments_hash, 'Hash MD5 order_payments intacto', hashAfter.payments_hash);
    assert(hashBefore.caja_hash === hashAfter.caja_hash, 'Hash MD5 caja_chica intacto', hashAfter.caja_hash);
    assert(hashBefore.tables_hash === hashAfter.tables_hash, 'Hash MD5 tables_config intacto', hashAfter.tables_hash);

    console.log('\n======================================================================');
    console.log(`🎯 RESUMEN FINAL: ${passedTests} de ${totalTests} PRUEBAS PASARON EXITOSAMENTE`);
    console.log('======================================================================');
  } catch (err) {
    console.error('❌ Error inesperado en las pruebas:', err);
  } finally {
    if (hadOriginalPrinterFile && originalPrinterFileContent !== null) {
      fs.writeFileSync(PRINTER_CONFIG_PATH, originalPrinterFileContent, 'utf8');
      console.log('♻️ Configuración original de impresoras restaurada intacta.');
    } else if (!hadOriginalPrinterFile && fs.existsSync(PRINTER_CONFIG_PATH)) {
      fs.unlinkSync(PRINTER_CONFIG_PATH);
    }
    server.close(() => {
      process.exit(passedTests === totalTests && totalTests > 0 ? 0 : 1);
    });
  }
}

runTests();
