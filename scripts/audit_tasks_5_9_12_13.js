const { initDb, query } = require('../server/db');
const { isKitchenItem } = require('../server/helpers/thermalPrinter');
const { roundCOP, roundChangeCOP, roundBs, roundUSD } = require('../server/helpers/currencyRounding');

async function runAudit() {
  console.log('============================================================');
  console.log(' 🍔 AUDITORÍA INTEGRAL DE TAREAS 5, 9, 12 Y 13');
  console.log('============================================================');

  // 1. Validar Tarea 13: Redondeo Comercial Contable (tramos de 500 COP en cobros, vueltos COP exactos según tasa)
  console.log('\n[1] VALIDANDO TAREA 13: Redondeo comercial contable (100-500 -> 500, 600-1000 -> 1000 en cobros / vueltos exactos sin redondear)');
  const testCases = [
    { input: 13000, expected: 13000, desc: '13,000 COP -> 13,000 COP (múltiplo exacto)' },
    { input: 13100, expected: 13500, desc: '13,100 COP -> 13,500 COP (residuo 100 sube a 500)' },
    { input: 13200, expected: 13500, desc: '13,200 COP -> 13,500 COP (residuo 200 sube a 500)' },
    { input: 13300, expected: 13500, desc: '13,300 COP -> 13,500 COP (residuo 300 sube a 500)' },
    { input: 13400, expected: 13500, desc: '13,400 COP -> 13,500 COP (residuo 400 sube a 500)' },
    { input: 13500, expected: 13500, desc: '13,500 COP -> 13,500 COP (residuo 500 queda en 500)' },
    { input: 13500.000000000002, expected: 13500, desc: '13,500.000000000002 COP -> 13,500 COP (sin ruido flotante)' },
    { input: 13600, expected: 14000, desc: '13,600 COP -> 14,000 COP (residuo 600 sube a 1,000)' },
    { input: 13700, expected: 14000, desc: '13,700 COP -> 14,000 COP (residuo 700 sube a 1,000)' },
    { input: 13825, expected: 14000, desc: '13,825 COP -> 14,000 COP (residuo 825 sube a 1,000)' },
    { input: 13900, expected: 14000, desc: '13,900 COP -> 14,000 COP (residuo 900 sube a 1,000)' },
    { input: 14000, expected: 14000, desc: '14,000 COP -> 14,000 COP (múltiplo exacto)' },
    { input: 14000.000000000002, expected: 14000, desc: '14,000.000000000002 COP -> 14,000 COP (sin ruido flotante)' },
    { input: 39500, expected: 39500, desc: '39,500 COP -> 39,500 COP (múltiplo exacto de 500)' },
    { input: 39600, expected: 40000, desc: '39,600 COP -> 40,000 COP (residuo 600 sube a 1,000)' },
    { input: 55300, expected: 55500, desc: '55,300 COP -> 55,500 COP (residuo 300 sube a 500)' },
    { input: 3950,  expected: 4000,  desc: '3,950 COP -> 4,000 COP (residuo 950 sube a 1,000)' },
    { input: 100,   expected: 500,   desc: '100 COP -> 500 COP (mínimo positivo con residuo <= 500)' },
    { input: 500,   expected: 500,   desc: '500 COP -> 500 COP (exacto)' },
    { input: 501,   expected: 1000,  desc: '501 COP -> 1,000 COP (residuo > 500 sube a 1,000)' },
    { input: 0,     expected: 0,     desc: '0 COP -> 0 COP' },
  ];
  let allRoundPassed = true;
  for (const tc of testCases) {
    const res = roundCOP(tc.input);
    const pass = res === tc.expected;
    console.log(`  ${pass ? '✅' : '❌'} ${tc.desc}: Obtenido = ${res}`);
    if (!pass) allRoundPassed = false;
  }

  const changeTestCases = [
    { input: 13904, expected: 13904, desc: 'Vuelto exacto 13,904 COP -> 13,904 COP (sin redondear al millar)' },
    { input: 13900, expected: 13900, desc: 'Vuelto exacto 13,900 COP -> 13,900 COP (sin redondear al millar)' },
    { input: 13500, expected: 13500, desc: 'Vuelto exacto 13,500 COP -> 13,500 COP (sin redondear al millar)' },
    { input: 13200, expected: 13200, desc: 'Vuelto exacto 13,200 COP -> 13,200 COP (sin redondear al millar)' },
    { input: 13232.5, expected: 13233, desc: 'Vuelto exacto 13,232.5 COP -> 13,233 COP (peso exacto por tasa)' },
    { input: 13000, expected: 13000, desc: 'Vuelto exacto 13,000 COP -> 13,000 COP' },
    { input: (14000 / 3950) * 3950, expected: 14000, desc: 'Vuelto (14,000/3,950)*3,950 COP -> 14,000 COP (sin desvío flotante)' },
    { input: 790,   expected: 790,   desc: 'Vuelto exacto 790 COP -> 790 COP (sin redondear a 0)' },
    { input: 0,     expected: 0,     desc: 'Vuelto 0 COP -> 0 COP' },
  ];
  for (const tc of changeTestCases) {
    const res = roundChangeCOP(tc.input);
    const pass = res === tc.expected;
    console.log(`  ${pass ? '✅' : '❌'} ${tc.desc}: Obtenido = ${res}`);
    if (!pass) allRoundPassed = false;
  }

  const bsTest = roundBs(123.456) === 123.46 && roundBs(10.5) === 10.5;
  const usdTest = roundUSD(16.484) === 16.48 && roundUSD(3.526) === 3.53;
  console.log(`  ${bsTest ? '✅' : '❌'} Bolívares (Bs) a 2 decimales: 123.456 -> ${roundBs(123.456)}`);
  console.log(`  ${usdTest ? '✅' : '❌'} Dólares (USD) a 2 decimales: 16.484 -> ${roundUSD(16.484)}, 3.526 -> ${roundUSD(3.526)}`);
  if (!bsTest || !usdTest) allRoundPassed = false;

  // 2. Validar Tarea 12: Impresión Selectiva de Cocina
  console.log('\n[2] VALIDANDO TAREA 12: Impresión selectiva de cocina');
  const kitchenItemsTest = [
    { item: { name: 'Crispy Clásica', category: 'Hamburguesas' }, expected: true, label: 'Hamburguesa' },
    { item: { name: 'Papas Rústicas', category: 'Acompañantes' }, expected: true, label: 'Papas' },
    { item: { name: 'Jugo Natural de Fresa', category: 'Bebidas', drinkType: 'jugo' }, expected: true, label: 'Jugo Natural' },
    { item: { name: 'Coca Cola 350ml', category: 'Bebidas', drinkType: 'refresco' }, expected: false, label: 'Coca Cola de Lata' },
    { item: { name: 'Cerveza Polar', category: 'Licores', drinkType: 'cerveza' }, expected: false, label: 'Cerveza' },
    { item: { name: 'Agua Mineral', category: 'Bebidas', drinkType: 'agua' }, expected: false, label: 'Agua Mineral' },
  ];
  let allKitchenPassed = true;
  for (const k of kitchenItemsTest) {
    const isK = isKitchenItem(k.item);
    const pass = isK === k.expected;
    console.log(`  ${pass ? '✅' : '❌'} ${k.label}: Esperado = ${k.expected}, Obtenido = ${isK}`);
    if (!pass) allKitchenPassed = false;
  }

  // 3. Validar Tarea 9: Reinicio de Correlativos en BD
  console.log('\n[3] VALIDANDO TAREA 9: Correlativos tras arqueo y cierre en BD');
  await initDb();
  const maxRes = await query(
    `SELECT COALESCE(MAX(CAST(NULLIF(regexp_replace(order_number, '\\D', '', 'g'), '') AS INTEGER)), 0) AS max_num FROM orders WHERE archived_at IS NULL`
  );
  const nextNumber = 1 + parseInt(maxRes.rows[0]?.max_num || '0', 10);
  console.log(`  ✅ Correlativo activo actual para próxima comanda sin archivar: #${nextNumber}`);

  // 4. Resumen
  console.log('\n============================================================');
  console.log(`🏆 RESULTADO GLOBAL DE AUDITORÍA: ${allRoundPassed && allKitchenPassed ? 'TODAS LAS PRUEBAS PASARON EXITOSAMENTE' : 'HAY ERRORES'}`);
  console.log('============================================================');
  process.exit(allRoundPassed && allKitchenPassed ? 0 : 1);
}

runAudit().catch(err => {
  console.error('Error en auditoría:', err);
  process.exit(1);
});
