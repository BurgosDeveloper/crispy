/**
 * Redondeo Comercial Contable para Crispy Burger POS
 *
 * Reglas de Moneda:
 * - COP (Pesos Colombianos):
 *   - Cobros / Precios / Cuentas (`roundCOP`): Redondeo comercial en tramos de 500 COP:
 *     - Residuo 1 a 500 COP -> sube hasta 500 COP (ej. 13.100..13.500 -> 13.500).
 *     - Residuo > 500 COP -> sube hasta 1.000 COP (ej. 13.600..14.000 -> 14.000).
 *     - Múltiplos exactos de 500 y 1.000 se mantienen iguales (ej. 13.000, 13.500, 14.000).
 *   - Vueltos en COP (`roundChangeCOP`): Sin redondeo; devuelve el valor exacto en pesos
 *     calculado según la tasa (ej. 13.904 -> 13.904, 13.232,5 -> 13.233, 790 -> 790).
 * - Bs (Bolívares Digitales / Físicos): Precisión contable estricta de 2 decimales.
 * - USD (Dólares Estadounidenses): Precisión contable estricta de 2 decimales.
 */

export function roundCOP(amountCOP: number): number {
  const num = Number(amountCOP);
  if (!num || num <= 0 || Number.isNaN(num)) return 0;
  const clean = Math.round(num * 100) / 100;
  if (clean <= 0) return 0;
  return Math.ceil(clean / 500) * 500;
}

export function roundChangeCOP(amountCOP: number): number {
  const num = Number(amountCOP);
  if (!num || num <= 0 || Number.isNaN(num)) return 0;
  return Math.round(num);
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
