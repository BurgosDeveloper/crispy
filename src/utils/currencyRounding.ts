/**
 * Redondeo Comercial Contable para Crispy Burger POS
 *
 * Reglas de Moneda:
 * - COP (Pesos Colombianos):
 *   - Cobros / Precios / Cuentas (`roundCOP`): Todo residuo distinto de cero (1 a 999 COP)
 *     se redondea SIEMPRE hacia arriba al siguiente múltiplo exacto de 1.000 COP
 *     (ej. 13.200 -> 14.000, 13.500 -> 14.000, 13.000 -> 13.000).
 *   - Vueltos en COP (`roundChangeCOP`): Todo residuo (1 a 999 COP) se redondea
 *     SIEMPRE hacia abajo al múltiplo exacto de 1.000 COP inferior
 *     (ej. 13.900 -> 13.000, 13.200 -> 13.000, 13.000 -> 13.000, < 1.000 -> 0).
 * - Bs (Bolívares Digitales / Físicos): Precisión contable estricta de 2 decimales.
 * - USD (Dólares Estadounidenses): Precisión contable estricta de 2 decimales.
 */

export function roundCOP(amountCOP: number): number {
  const num = Number(amountCOP);
  if (!num || num <= 0 || Number.isNaN(num)) return 0;
  const clean = Math.round(num * 100) / 100;
  if (clean <= 0) return 0;
  return Math.ceil(clean / 1000) * 1000;
}

export function roundChangeCOP(amountCOP: number): number {
  const num = Number(amountCOP);
  if (!num || num <= 0 || Number.isNaN(num)) return 0;
  const clean = Math.round(num * 100) / 100;
  if (clean <= 0) return 0;
  return Math.floor(clean / 1000) * 1000;
}

export function roundBs(amountBs: number): number {
  if (!amountBs || amountBs <= 0 || isNaN(amountBs)) return 0;
  return Math.round(amountBs * 100) / 100;
}

export function roundUSD(amountUSD: number): number {
  if (!amountUSD || amountUSD <= 0 || isNaN(amountUSD)) return 0;
  return Math.round(amountUSD * 100) / 100;
}

export function formatCOP(amountCOP: number): string {
  return roundCOP(amountCOP).toLocaleString('es-CO');
}

export function formatBs(amountBs: number): string {
  return roundBs(amountBs).toFixed(2);
}

export function formatUSD(amountUSD: number): string {
  return roundUSD(amountUSD).toFixed(2);
}
