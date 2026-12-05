// Report Service - Generador de Reportes Auditables en PDF e Impresión Profesional para Crispy Burger POS

import { Order, CajaChicaTransaction, ExchangeRates } from '../data/mockData';
import { ReporteIntervaloData } from './excelExportService';
import { roundCOP } from '../utils/currencyRounding';
import { isSalsaItem } from '../utils/productClassifier';

export class ReportService {
  private openPrintWindow(title: string, htmlContent: string, isNarrowTicket: boolean = false) {
    const printWin = window.open('', '_blank', isNarrowTicket ? 'width=450,height=750' : 'width=1050,height=850');
    if (!printWin) {
      alert('Por favor habilite las ventanas emergentes (popups) para ver e imprimir los reportes PDF.');
      return;
    }

    const fullDoc = isNarrowTicket
      ? `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8">
        <title>${title} - Crispy Burger POS</title>
        <style>
          @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800;900&display=swap');
          @page {
            size: 80mm auto;
            margin: 3mm;
          }
          * { box-sizing: border-box; }
          body {
            font-family: 'Plus Jakarta Sans', sans-serif;
            margin: 0 auto;
            padding: 0;
            width: 74mm;
            color: #111827;
            background: #ffffff;
            font-size: 9.5px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            margin-bottom: 8px;
            font-size: 10.5px;
            word-break: break-word;
          }
          th {
            background-color: #f3f4f6;
            color: #1f2937;
            font-weight: 900;
            text-transform: uppercase;
            font-size: 9.5px;
            padding: 5px 4px;
            text-align: left;
            border-bottom: 1.5px solid #6b7280;
          }
          td {
            padding: 4px;
            border-bottom: 1px solid #e5e7eb;
            color: #1f2937;
            vertical-align: top;
          }
          .total-box {
            background-color: #fffbeb;
            border: 1.5px solid #facc15;
            border-radius: 6px;
            padding: 8px;
            margin-top: 8px;
          }
          .no-print {
            position: fixed;
            bottom: 12px;
            right: 12px;
            background: #10b981;
            color: white;
            padding: 9px 12px;
            border: none;
            border-radius: 6px;
            font-weight: 900;
            font-size: 11px;
            cursor: pointer;
            box-shadow: 0 4px 12px rgba(16, 185, 129, 0.4);
          }
          @media print {
            .no-print { display: none; }
            body { width: 74mm; font-size: 10px; }
          }
        </style>
      </head>
      <body>
        ${htmlContent}
        <button class="no-print" onclick="window.print()">🖨️ IMPRIMIR PRE-CUENTA</button>
      </body>
      </html>
      `
      : `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${title} - Crispy Burger POS</title>
        <style>
          @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800;900&display=swap');
          @page {
            size: letter portrait;
            margin: 10mm 12mm;
          }
          *, *::before, *::after {
            box-sizing: border-box;
          }
          html, body {
            margin: 0;
            padding: 0;
            width: 100%;
            overflow-x: hidden;
            background-color: #f1f5f9;
            color: #0f172a;
            font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            font-size: 11px;
            line-height: 1.45;
            -webkit-font-smoothing: antialiased;
          }
          body {
            padding: 12px 10px 85px 10px;
          }
          .report-container {
            width: 100%;
            max-width: 980px;
            margin: 0 auto;
            background: #ffffff;
            padding: 20px 22px;
            border-radius: 12px;
            box-shadow: 0 4px 20px -2px rgba(0, 0, 0, 0.08), 0 2px 6px -1px rgba(0, 0, 0, 0.04);
            border: 1px solid #e2e8f0;
            box-sizing: border-box;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            border-bottom: 2.5px solid #0f172a;
            padding-bottom: 12px;
            margin-bottom: 18px;
            gap: 16px;
          }
          .logo-title {
            font-size: 20px;
            font-weight: 900;
            color: #0f172a;
            letter-spacing: -0.01em;
          }
          .logo-sub {
            font-size: 11px;
            color: #64748b;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            margin-top: 2px;
          }
          .doc-meta {
            text-align: right;
            font-size: 10.5px;
            color: #475569;
            background: #f8fafc;
            padding: 8px 12px;
            border-radius: 8px;
            border: 1px solid #e2e8f0;
            line-height: 1.5;
          }
          .doc-meta strong {
            color: #0f172a;
          }
          .section-title {
            font-size: 12px;
            font-weight: 900;
            text-transform: uppercase;
            letter-spacing: 0.02em;
            color: #0f172a;
            margin-top: 20px;
            margin-bottom: 8px;
            padding: 6px 10px;
            background: #f8fafc;
            border-left: 4px solid #f59e0b;
            border-radius: 0 6px 6px 0;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            margin-bottom: 14px;
            font-size: 11px;
            box-sizing: border-box;
          }
          th {
            background-color: #f8fafc;
            color: #334155;
            font-weight: 800;
            text-transform: uppercase;
            font-size: 9.5px;
            letter-spacing: 0.01em;
            padding: 7px 6px;
            border-top: 1px solid #cbd5e1;
            border-bottom: 2px solid #94a3b8;
            text-align: left;
            vertical-align: middle;
            box-sizing: border-box;
            white-space: normal;
            word-wrap: break-word;
          }
          td {
            padding: 7px 6px;
            border-bottom: 1px solid #e2e8f0;
            color: #1e293b;
            vertical-align: top;
            box-sizing: border-box;
            word-wrap: break-word;
            overflow-wrap: break-word;
            word-break: break-word;
          }
          tr:nth-child(even) td {
            background-color: #fafbfc;
          }
          .total-box {
            background-color: #ecfdf5;
            border: 1.5px solid #a7f3d0;
            border-radius: 8px;
            padding: 12px 16px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            flex-wrap: wrap;
            gap: 10px;
            margin-top: 14px;
            box-sizing: border-box;
          }
          .total-label {
            font-size: 10.5px;
            font-weight: 900;
            color: #065f46;
            text-transform: uppercase;
            letter-spacing: 0.02em;
          }
          .total-val {
            font-size: 18px;
            font-weight: 900;
            color: #047857;
          }
          .print-actions {
            position: fixed;
            bottom: 20px;
            right: 24px;
            z-index: 1000;
          }
          .btn-print {
            background: #0f172a;
            color: #ffffff;
            padding: 11px 20px;
            border: none;
            border-radius: 8px;
            font-weight: 800;
            font-size: 12px;
            cursor: pointer;
            box-shadow: 0 4px 15px rgba(0, 0, 0, 0.25);
            display: flex;
            align-items: center;
            gap: 8px;
            transition: all 0.2s ease;
          }
          .btn-print:hover {
            background: #1e293b;
            transform: translateY(-1px);
          }
          @media print {
            .no-print, .print-actions { display: none !important; }
            html, body {
              background: #ffffff !important;
              padding: 0 !important;
              margin: 0 !important;
              color: #000000 !important;
              font-size: 9.5pt !important;
              overflow: visible !important;
            }
            .report-container {
              max-width: 100% !important;
              width: 100% !important;
              margin: 0 !important;
              padding: 0 !important;
              border: none !important;
              box-shadow: none !important;
              border-radius: 0 !important;
            }
            th {
              background-color: #f1f5f9 !important;
              color: #000000 !important;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            td {
              color: #000000 !important;
            }
            .total-box {
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            tr {
              page-break-inside: avoid;
            }
          }
        </style>
      </head>
      <body>
        <div class="report-container">
          <div class="header">
            <div>
              <div class="logo-title">🍔 CRISPY BURGER</div>
              <div class="logo-sub">Sistema de Gestión & Auditoría de Ventas</div>
            </div>
            <div class="doc-meta">
              <div><strong>DOCUMENTO:</strong> ${title.replace(/_/g, ' ')}</div>
              <div><strong>FECHA EMISIÓN:</strong> ${new Date().toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' })}</div>
              <div><strong>HORA:</strong> ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
            </div>
          </div>

          ${htmlContent}
        </div>

        <div class="print-actions no-print">
          <button class="btn-print" onclick="window.print()">🖨️ IMPRIMIR / GUARDAR EN PDF</button>
        </div>

        <script>
          window.scrollTo(0, 0);
        </script>
      </body>
      </html>
    `;

    printWin.document.write(fullDoc);
    printWin.document.close();
    try {
      printWin.scrollTo(0, 0);
    } catch (e) {}
  }

  private reportDate(value: string) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString('es-VE', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  }

  private reportDateWithSeconds(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    const dStr = date.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const tStr = date.toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    return `<div style="font-weight:700; font-size:10px; white-space:nowrap;">${dStr}</div><div style="font-size:9px; color:#64748b; font-family:monospace; margin-top:1px; white-space:nowrap;">${tStr}</div>`;
  }

  private escapeHtml(value: unknown) {
    return String(value ?? '').replace(/[&<>'"]/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;',
    }[character] || character));
  }

  private paymentMethodLabel(method: string) {
    const labels: Record<string, string> = {
      'Efectivo USD': 'Divisas efectivo',
      Binance: 'Binance USD',
      Zelle: 'Zelle',
      'Efectivo COP': 'COP efectivo',
      Bancolombia: 'Bancolombia',
      Nequi: 'Nequi',
      'Binance COP': 'Binance COP',
      'Pago Móvil': 'Pago Móvil',
      'Tarjeta de Débito': 'Tarjeta Débito',
      'Tarjeta de Crédito': 'Tarjeta Crédito',
      Crédito: 'Crédito',
    };
    return labels[method] || method || 'Sin método';
  }

  private paymentCurrency(method: string): 'USD' | 'COP' | 'Bs' {
    if (['Efectivo COP', 'Bancolombia', 'Nequi', 'Binance COP'].includes(method)) return 'COP';
    if (['Pago Móvil', 'Tarjeta de Débito', 'Tarjeta de Crédito'].includes(method)) return 'Bs';
    return 'USD';
  }

  private registeredPaymentAmounts(payment: ReporteIntervaloData['payments'][number]) {
    let usd = payment.cashTenderedUSD || 0;
    let cop = payment.cashTenderedCOP || 0;
    let bs = payment.cashTenderedBs || 0;
    const curr = this.paymentCurrency(payment.paymentMethod);
    if (usd === 0 && cop === 0 && bs === 0 && payment.amountPaidUSD > 0) {
      if (curr === 'USD') usd = payment.amountPaidUSD;
      if (curr === 'COP') cop = payment.amountPaidUSD * payment.copRate;
      if (curr === 'Bs') bs = payment.amountPaidUSD * payment.bsRate;
    }
    const nativeAmount = curr === 'USD' ? usd : curr === 'COP' ? cop : bs;
    return {
      currency: curr,
      nativeAmount,
      usd,
      cop,
      bs,
      equivalentUSD: usd + (cop / (payment.copRate || 3950)) + (bs / (payment.bsRate || 36.5)),
    };
  }

  private registeredSaleAmounts(payment: ReporteIntervaloData['payments'][number]) {
    const paidUSD = Number(payment.amountPaidUSD) || 0;
    const curr = this.paymentCurrency(payment.paymentMethod);
    const tenderUSD = Number(payment.cashTenderedUSD) || 0;
    const tenderCOP = Number(payment.cashTenderedCOP) || 0;
    const tenderBs = Number(payment.cashTenderedBs) || 0;
    const changeUSD = Number(payment.changeGivenUSD) || 0;
    const changeCOP = Number(payment.changeGivenCOP) || 0;
    const changeBs = Number(payment.changeGivenBs) || 0;

    let usd = 0;
    let cop = 0;
    let bs = 0;

    if (curr === 'USD') {
      usd = tenderUSD > 0 ? (tenderUSD - changeUSD) : (changeUSD > 0 ? -changeUSD : paidUSD);
    } else if (curr === 'COP') {
      cop = tenderCOP > 0 ? (tenderCOP - changeCOP) : (changeCOP > 0 ? -changeCOP : (paidUSD * (payment.copRate || 3950)));
    } else if (curr === 'Bs') {
      bs = tenderBs > 0 ? (tenderBs - changeBs) : (changeBs > 0 ? -changeBs : (paidUSD * (payment.bsRate || 36.5)));
    }

    const nativeAmount = curr === 'USD' ? usd : curr === 'COP' ? cop : bs;
    const equivalentUSD = paidUSD > 0
      ? paidUSD
      : (curr === 'USD'
        ? -changeUSD
        : curr === 'COP'
          ? -changeCOP / (payment.copRate || 3950)
          : -changeBs / (payment.bsRate || 36.5));
    return {
      currency: curr,
      nativeAmount,
      usd,
      cop,
      bs,
      equivalentUSD,
    };
  }

  private intervalTitle(data: ReporteIntervaloData) {
    return `Desde ${this.reportDate(data.dateRange.from)} hasta ${this.reportDate(data.dateRange.to)}`;
  }

  // Normaliza y unifica el nombre del producto base para reportes (agrupando todos los sabores de una bebida bajo su producto base)
  public getReportBaseProductName(it: any): string {
    let raw = (it.productName || it.name || 'Producto').trim();
    raw = raw.replace(/\s*\((Grande|Pequeña|Mediana|Familiar|Estándar|Modificada|Modificado)\)/gi, '').trim();

    if (it.flavor) {
      const escaped = String(it.flavor).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      raw = raw.replace(new RegExp(`\\s*\\(${escaped}\\)\\s*$`, 'i'), '').trim();
    }

    const cat = (it.category || '').toLowerCase();
    const isDrink = cat.includes('bebida') || cat.includes('drink') || cat.includes('refresco') || cat.includes('jugo') || cat.includes('licor') || cat.includes('cerveza') || cat.includes('agua') || !!it.drinkType || !!it.flavor;
    if (isDrink) {
      raw = raw.replace(/\s*\([^)]+\)\s*$/g, '').trim();
    }
    return raw || (it.productName || it.name || 'Producto').trim();
  }

  // 1. Reporte de Hamburguesas e Ítems Vendidos
  generateProductsSoldReport(orders: Order[], rates: ExchangeRates) {
    const paidOrders = orders.filter((o) => o.paymentStatus === 'pagado' || o.paymentStatus === 'credito');
    const tally: Record<string, { qty: number; revenueUSD: number; category: string }> = {};

    paidOrders.forEach((o) => {
      // 1. Productos y Adicionales
      o.items.forEach((it) => {
        const catLower = (it.category || '').toLowerCase();
        const cleanName = this.getReportBaseProductName(it);
        const isBurger = catLower.includes('burger') || catLower.includes('hamburguesa') || cleanName.toLowerCase().includes('burger') || cleanName.toLowerCase().includes('crispy');
        const displayName = cleanName;
        const itQty = it.quantity || 1;

        // Extraer adicionales pagos
        const extrasList: any[] = [];
        if (Array.isArray(it.extras)) extrasList.push(...it.extras);
        else if ((it as any).extrasJson && Array.isArray((it as any).extrasJson)) extrasList.push(...(it as any).extrasJson);
        else if (typeof (it as any).extrasJson === 'string') {
          try {
            const parsed = JSON.parse((it as any).extrasJson);
            if (Array.isArray(parsed)) extrasList.push(...parsed);
          } catch (e) {}
        }

        let paidExtrasUnitCost = 0;
        extrasList.forEach((extra) => {
          const price = Number(extra.price) || 0;
          const exQty = Number(extra.quantity) || 1;
          const rawName = (extra.name || 'Adicional').trim();
          const cleanBaseName = rawName.replace(/^\d+x\s*/i, '').trim();
          if (price > 0) {
            paidExtrasUnitCost += price;
            const extraDisplayName = `ADD ${cleanBaseName}`;
            if (!tally[extraDisplayName]) {
              tally[extraDisplayName] = {
                qty: 0,
                revenueUSD: 0,
                category: 'Adicionales',
              };
            }
            tally[extraDisplayName].qty += itQty * exQty;
            tally[extraDisplayName].revenueUSD += price * itQty;
          }
        });

        // Producto a precio base
        const rawPrice = Number(it.price) || 0;
        const baseUnitPrice = Math.max(0, rawPrice - paidExtrasUnitCost);
        if (!tally[displayName]) {
          tally[displayName] = {
            qty: 0,
            revenueUSD: 0,
            category: isBurger ? 'Hamburguesas' : (it.category || 'Bebidas/Otros'),
          };
        }
        tally[displayName].qty += itQty;
        tally[displayName].revenueUSD += baseUnitPrice * itQty;
      });

      // 2. Servicios de Delivery Facturados (tanto pedidos Delivery como mesas con delivery)
      const deliveryFee = Number(o.deliveryFeeUSD) || 0;
      if (deliveryFee > 0 || o.type === 'delivery') {
        const dName = deliveryFee > 0 ? `Servicio Delivery ($${deliveryFee.toFixed(2)})` : 'Servicio Delivery';
        if (!tally[dName]) {
          tally[dName] = {
            qty: 0,
            revenueUSD: 0,
            category: 'Delivery',
          };
        }
        tally[dName].qty += 1;
        tally[dName].revenueUSD += deliveryFee;
      }
    });

    const entries = Object.entries(tally).sort((a, b) => b[1].qty - a[1].qty);
    const totalItems = entries.reduce((sum, e) => sum + e[1].qty, 0);
    const totalRevenueUSD = entries.reduce((sum, e) => sum + e[1].revenueUSD, 0);

    const rows = entries
      .map(
        ([name, data], idx) => `
      <tr>
        <td>#${idx + 1}</td>
        <td><strong>${name}</strong></td>
        <td><span style="background:#f3f4f6; padding:2px 8px; border-radius:6px; font-weight:700;">${data.category}</span></td>
        <td style="text-align:center;"><strong>${data.qty}</strong> u.</td>
        <td style="text-align:right; font-weight:700;">$${data.revenueUSD.toFixed(2)}</td>
      </tr>
    `
      )
      .join('');

    const content = `
      <div class="section-title">DESGLOSE DE HAMBURGUESAS E ÍTEMS VENDIDOS</div>
      <table>
        <thead>
          <tr>
            <th style="width:8%;">#</th>
            <th style="width:42%;">Producto / Especialidad</th>
            <th style="width:20%;">Categoría</th>
            <th style="width:14%; text-align:center;">Unidades</th>
            <th style="width:16%; text-align:right;">Subtotal USD</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length > 0 ? rows : '<tr><td colspan="5" style="text-align:center; color:#9ca3af;">No se registran productos facturados en el sistema aún.</td></tr>'}
        </tbody>
      </table>

      <div class="total-box">
        <div>
          <div class="total-label">TOTAL UNIDADES VENDIDAS:</div>
          <div style="font-size: 14px; font-weight: 800;">${totalItems} Unidades</div>
        </div>
        <div style="text-align:right; margin-top:5px;">
          <div class="total-label">RECAUDACIÓN TOTAL PRODUCTOS:</div>
          <div class="total-val">$${totalRevenueUSD.toFixed(2)} USD</div>
        </div>
      </div>
    `;

    this.openPrintWindow('Reporte_Ventas_Hamburguesas', content);
  }

  // Alias para retrocompatibilidad
  generatePizzasSoldReport(orders: Order[], rates: ExchangeRates) {
    return this.generateProductsSoldReport(orders, rates);
  }

  // 2. Reporte de Ingresos y Cobros
  generateIncomeReport(orders: Order[], rates: ExchangeRates) {
    const paidOrders = orders.filter((o) => o.paymentStatus === 'pagado');
    const creditOrders = orders.filter((o) => o.paymentStatus === 'credito');
    const totalUSD = paidOrders.reduce((sum, o) => sum + o.totalUSD, 0);
    const totalCreditUSD = creditOrders.reduce((sum, o) => sum + o.totalUSD, 0);

    const byCurrency: Record<string, number> = {
      USD: 0,
      COP: 0,
      Bs: 0,
    };

    paidOrders.forEach((o) => {
      if (o.paymentHistory && o.paymentHistory.length > 0) {
        o.paymentHistory.forEach((p) => {
          const pCurr = this.paymentCurrency(p.paymentMethod);
          const tenderUSD = Number(p.cashTenderedUSD) || 0;
          const tenderCOP = Number(p.cashTenderedCOP) || 0;
          const tenderBs = Number(p.cashTenderedBs) || 0;
          const changeUSD = Number(p.changeGivenUSD) || 0;
          const changeCOP = Number(p.changeGivenCOP) || 0;
          const changeBs = Number(p.changeGivenBs) || 0;
          const pUSD = Number(p.amountPaidUSD) || 0;

          if (pCurr === 'USD') {
            byCurrency.USD += tenderUSD > 0 ? (tenderUSD - changeUSD) : (changeUSD > 0 ? -changeUSD : pUSD);
          } else if (pCurr === 'COP') {
            byCurrency.COP += tenderCOP > 0 ? (tenderCOP - changeCOP) : (changeCOP > 0 ? -changeCOP : (pUSD * (p.copRate || rates.COP)));
          } else if (pCurr === 'Bs') {
            byCurrency.Bs += tenderBs > 0 ? (tenderBs - changeBs) : (changeBs > 0 ? -changeBs : (pUSD * (p.bsRate || rates.Bs)));
          }
        });
      } else {
        const curr = this.paymentCurrency(o.paymentMethod || 'Efectivo USD');
        if (curr === 'USD') byCurrency.USD += o.totalUSD;
        if (curr === 'COP') byCurrency.COP += o.totalUSD * (o.copRateAtPayment || rates.COP);
        if (curr === 'Bs') byCurrency.Bs += o.totalUSD * (o.bsRateAtPayment || rates.Bs);
      }
    });

    const rows = paidOrders
      .map((o) => {
        let orderCOP = 0;
        let orderBs = 0;
        let orderUSD = 0;
        const methodsUsed: string[] = [];

        if (o.paymentHistory && o.paymentHistory.length > 0) {
          o.paymentHistory.forEach((p) => {
            const pCurr = this.paymentCurrency(p.paymentMethod);
            const tenderUSD = Number(p.cashTenderedUSD) || 0;
            const tenderCOP = Number(p.cashTenderedCOP) || 0;
            const tenderBs = Number(p.cashTenderedBs) || 0;
            const changeUSD = Number(p.changeGivenUSD) || 0;
            const changeCOP = Number(p.changeGivenCOP) || 0;
            const changeBs = Number(p.changeGivenBs) || 0;
            const pUSD = Number(p.amountPaidUSD) || 0;

            if (pCurr === 'USD') {
              orderUSD += tenderUSD > 0 ? (tenderUSD - changeUSD) : (changeUSD > 0 ? -changeUSD : pUSD);
            } else if (pCurr === 'COP') {
              orderCOP += tenderCOP > 0 ? (tenderCOP - changeCOP) : (changeCOP > 0 ? -changeCOP : (pUSD * (p.copRate || rates.COP)));
            } else if (pCurr === 'Bs') {
              orderBs += tenderBs > 0 ? (tenderBs - changeBs) : (changeBs > 0 ? -changeBs : (pUSD * (p.bsRate || rates.Bs)));
            }
            if (p.paymentMethod && !methodsUsed.includes(p.paymentMethod)) {
              methodsUsed.push(p.paymentMethod);
            }
          });
        } else {
          const curr = this.paymentCurrency(o.paymentMethod || 'Efectivo USD');
          if (curr === 'USD') orderUSD = o.totalUSD;
          if (curr === 'COP') orderCOP = o.totalUSD * (o.copRateAtPayment || rates.COP);
          if (curr === 'Bs') orderBs = o.totalUSD * (o.bsRateAtPayment || rates.Bs);
          if (o.paymentMethod) methodsUsed.push(o.paymentMethod);
        }

        const methodStr = methodsUsed.join(' + ') || o.paymentMethod || 'Efectivo USD';
        const displayParts: string[] = [];
        if (Math.abs(orderUSD) > 0.001) displayParts.push(`$${orderUSD.toFixed(2)} USD`);
        if (Math.abs(orderCOP) > 0.001) displayParts.push(`$${Math.round(orderCOP).toLocaleString()} COP`);
        if (Math.abs(orderBs) > 0.001) displayParts.push(`Bs ${orderBs.toFixed(2)}`);
        const formattedAmount = displayParts.length > 0 ? displayParts.join(' / ') : `$${o.totalUSD.toFixed(2)}`;

        const mainCurr = orderCOP > 0 && orderUSD <= 0 && orderBs <= 0 ? 'COP' : orderBs > 0 && orderUSD <= 0 && orderCOP <= 0 ? 'Bs' : orderUSD > 0 && orderCOP <= 0 && orderBs <= 0 ? 'USD' : 'MIXTO';

        return `
        <tr>
          <td><strong>${o.orderNumber}</strong></td>
          <td>${(o.type || 'mesa').toUpperCase()}</td>
          <td>${this.escapeHtml(o.customerName || 'Cliente General')}</td>
          <td>${this.escapeHtml(methodStr)}</td>
          <td>${mainCurr}</td>
          <td style="text-align:right; font-weight:700;">${formattedAmount}</td>
        </tr>
      `;
      })
      .join('');

    const content = `
      <div class="section-title">TOTALES POR MONEDA</div>
      <table>
        <thead>
          <tr>
            <th style="width:60%;">Moneda</th>
            <th style="width:40%; text-align:right;">Monto Recibido</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>💵 Dólares (USD)</td>
            <td style="text-align:right; font-weight:900; color:#047857;">$${byCurrency.USD.toFixed(2)}</td>
          </tr>
          <tr>
            <td>🇨🇴 Pesos Colombianos (COP)</td>
            <td style="text-align:right; font-weight:700;">$${Math.round(byCurrency.COP).toLocaleString()} COP</td>
          </tr>
          <tr>
            <td>🇻🇪 Bolívares (Bs)</td>
            <td style="text-align:right; font-weight:700;">Bs ${byCurrency.Bs.toFixed(2)}</td>
          </tr>
        </tbody>
      </table>

      <div class="section-title">DETALLE DE COMANDAS COBRADAS</div>
      <table>
        <thead>
          <tr>
            <th style="width:15%;">Comanda</th>
            <th style="width:14%;">Tipo</th>
            <th style="width:25%;">Cliente</th>
            <th style="width:18%;">Método</th>
            <th style="width:12%;">Moneda</th>
            <th style="width:16%; text-align:right;">Monto</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length > 0 ? rows : '<tr><td colspan="6" style="text-align:center; color:#9ca3af;">No hay cobros registrados.</td></tr>'}
        </tbody>
      </table>

      ${creditOrders.length > 0 ? `
        <div class="section-title">DESGLOSE DE CRÉDITOS Y CUENTAS POR COBRAR</div>
        <table>
          <thead>
            <tr>
              <th style="width:20%;">Comanda</th>
              <th style="width:50%;">Cliente / Deudor</th>
              <th style="width:30%; text-align:right;">Monto Deuda USD</th>
            </tr>
          </thead>
          <tbody>
            ${creditOrders.map((o) => `<tr><td><strong>#${o.orderNumber}</strong></td><td>${this.escapeHtml(o.customerName || 'Deudor')}</td><td style="text-align:right; font-weight:900; color:#b45309;">$${o.totalUSD.toFixed(2)}</td></tr>`).join('')}
          </tbody>
        </table>
      ` : ''}

      <div class="total-box">
        <div class="total-label">TOTAL BRUTO RECAUDADO (CONTADO):</div>
        <div class="total-val">$${totalUSD.toFixed(2)} USD</div>
        ${totalCreditUSD > 0 ? `<div style="font-size:11px; font-weight:800; color:#b45309; margin-top:4px;">Total cuentas a crédito: $${totalCreditUSD.toFixed(2)} USD</div>` : ''}
      </div>
    `;

    this.openPrintWindow('Reporte_Ingresos_y_Cobros', content);
  }

  // 3. Reporte de Vueltos y Egresos de Caja Chica
  generateExpensesReport(transactions: CajaChicaTransaction[]) {
    const egresos = transactions.filter((t) => t.type === 'egreso');
    const totalEgresosUSD = egresos.reduce((sum, t) => sum + t.amountUSD, 0);

    const rows = egresos
      .map((t) => {
        const curr = t.amountUSD > 0 ? 'USD' : t.amountCOP > 0 ? 'COP' : 'Bs';
        const amount = curr === 'USD' ? `$${t.amountUSD.toFixed(2)}` : curr === 'COP' ? `$${Math.round(t.amountCOP).toLocaleString()}` : `Bs ${t.amountBs.toFixed(2)}`;
        return `
        <tr>
          <td>${new Date(t.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
          <td><strong>${t.description}</strong></td>
          <td>${t.paymentMethod}</td>
          <td>${curr}</td>
          <td style="text-align:right; color:#dc2626; font-weight:800;">-${amount}</td>
        </tr>
      `;
      })
      .join('');

    const content = `
      <div class="section-title">HISTORIAL DE VUELTOS Y EGRESOS DE CAJA CHICA</div>
      <table>
        <thead>
          <tr>
            <th style="width:16%;">Hora</th>
            <th style="width:40%;">Descripción / Motivo</th>
            <th style="width:18%;">Método</th>
            <th style="width:12%;">Moneda</th>
            <th style="width:14%; text-align:right;">Monto</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length > 0 ? rows : '<tr><td colspan="5" style="text-align:center; color:#9ca3af;">No hay egresos o vueltos registrados.</td></tr>'}
        </tbody>
      </table>

      <div class="total-box" style="background:#fef2f2; border-color:#fecaca;">
        <div class="total-label" style="color:#991b1b;">TOTAL EGRESOS / VUELTOS:</div>
        <div class="total-val" style="color:#dc2626;">-$${totalEgresosUSD.toFixed(2)} USD</div>
      </div>
    `;

    this.openPrintWindow('Reporte_Vueltos_y_Egresos', content);
  }

  // 4. Reporte de Hamburguesas e Ítems Vendidos por Intervalo
  generateProductsSoldIntervalReport(data: ReporteIntervaloData) {
    const tally: Record<string, { category: string; name: string; quantity: number; totalUSD: number }> = {};
    data.items.forEach((item) => {
      const catLower = (item.category || '').toLowerCase();
      const cleanName = this.getReportBaseProductName(item);
      const isBurger = catLower.includes('burger') || catLower.includes('hamburguesa') || cleanName.toLowerCase().includes('burger') || cleanName.toLowerCase().includes('crispy');
      const category = isBurger ? 'Hamburguesas' : (item.category || 'Sin categoría');
      const displayName = cleanName;
      const key = `${category}|${displayName}`;
      if (!tally[key]) tally[key] = { category, name: displayName, quantity: 0, totalUSD: 0 };
      tally[key].quantity += item.quantity;
      tally[key].totalUSD += item.price * item.quantity;
    });
    const rows = Object.entries(tally).sort((a, b) => a[1].category.localeCompare(b[1].category) || a[0].localeCompare(b[0]))
      .map(([, item]) => `<tr><td>${this.escapeHtml(item.category)}</td><td><strong>${this.escapeHtml(item.name)}</strong></td><td style="text-align:right;">${item.quantity}</td><td style="text-align:right;">$${item.totalUSD.toFixed(2)}</td></tr>`).join('');
    const totalUnits = data.items.reduce((total, item) => total + item.quantity, 0);
    const totalRevenueUSD = Object.values(tally).reduce((sum, it) => sum + it.totalUSD, 0);
    this.openPrintWindow('Hamburguesas_Vendidas_Intervalo', `
      <div class="section-title">HAMBURGUESAS E ÍTEMS VENDIDOS POR TIPO Y UNIDADES</div>
      <p style="font-size:12px; color:#4b5563;">${this.intervalTitle(data)}</p>
      <table><thead><tr><th style="width:30%;">Categoría</th><th style="width:40%;">Ítem</th><th style="width:15%; text-align:right;">Unidades</th><th style="width:15%; text-align:right;">Total USD</th></tr></thead><tbody>${rows || '<tr><td colspan="4" style="text-align:center;">Sin ítems facturados en el intervalo.</td></tr>'}</tbody></table>
      <div class="total-box"><div><div class="total-label">UNIDADES FACTURADAS</div><strong>${totalUnits}</strong></div><div><div class="total-label">TOTAL FACTURADO PRODUCTOS</div><strong style="color:#047857; font-size:14px;">$${totalRevenueUSD.toFixed(2)} USD</strong></div></div>
    `);
  }

  // Alias para retrocompatibilidad
  generatePizzasSoldIntervalReport(data: ReporteIntervaloData) {
    return this.generateProductsSoldIntervalReport(data);
  }

  // 5. Reporte de Ingresos y Cobros por Intervalo
  generateIncomeIntervalReport(data: ReporteIntervaloData) {
    const orderIncomes = (data.payments || []).filter((payment) => (payment.amountPaidUSD > 0 || payment.cashTenderedUSD > 0 || payment.cashTenderedCOP > 0 || payment.cashTenderedBs > 0) && payment.paymentMethod !== 'Crédito');
    const manualIncomes = (data.transactions || []).filter((t) => t.type === 'ingreso' && !t.orderId);

    const totals = { usd: 0, cop: 0, bs: 0 };

    const orderRows = orderIncomes.map((payment) => {
      const amounts = this.registeredPaymentAmounts(payment);
      totals.usd += amounts.usd;
      totals.cop += amounts.cop;
      totals.bs += amounts.bs;
      const formattedAmount = amounts.currency === 'USD' ? `$${amounts.usd.toFixed(2)}` : amounts.currency === 'COP' ? `$${Math.round(amounts.cop).toLocaleString()}` : `Bs ${amounts.bs.toFixed(2)}`;
      return `<tr><td>${this.reportDate(payment.createdAt)}</td><td>#${this.escapeHtml(payment.orderNumber)}</td><td>${this.escapeHtml(this.paymentMethodLabel(payment.paymentMethod))}</td><td>${this.escapeHtml(payment.payerName)}</td><td>${amounts.currency}</td><td style="text-align:right; font-weight:700; color:#047857;">+${formattedAmount}</td></tr>`;
    });

    const manualRows = manualIncomes.map((t) => {
      const curr = t.amountUSD > 0 ? 'USD' : t.amountCOP > 0 ? 'COP' : 'Bs';
      if (curr === 'USD') totals.usd += t.amountUSD;
      if (curr === 'COP') totals.cop += t.amountCOP;
      if (curr === 'Bs') totals.bs += t.amountBs;
      const formattedAmount = curr === 'USD' ? `$${t.amountUSD.toFixed(2)}` : curr === 'COP' ? `$${Math.round(t.amountCOP).toLocaleString()}` : `Bs ${t.amountBs.toFixed(2)}`;
      return `<tr><td>${this.reportDate(t.timestamp)}</td><td>Ingreso Manual</td><td>${this.escapeHtml(t.paymentMethod || 'Efectivo')}</td><td>${this.escapeHtml(t.description || 'Caja Chica')}</td><td>${curr}</td><td style="text-align:right; font-weight:700; color:#047857;">+${formattedAmount}</td></tr>`;
    });

    const allRows = [...orderRows, ...manualRows].join('');

    this.openPrintWindow('Ingresos_y_Cobros_Intervalo', `
      <div class="section-title">INGRESOS Y COBROS POR MÉTODO DE PAGO</div>
      <p style="font-size:12px; color:#4b5563;">${this.intervalTitle(data)}</p>
      <table><thead><tr><th style="width:20%;">Fecha / Hora</th><th style="width:18%;">Comanda / Origen</th><th style="width:18%;">Método</th><th style="width:20%;">Pagador / Concepto</th><th style="width:10%;">Moneda</th><th style="width:14%; text-align:right;">Monto</th></tr></thead><tbody>${allRows || '<tr><td colspan="6" style="text-align:center;">Sin cobros ni ingresos en el intervalo.</td></tr>'}</tbody></table>
      <div class="total-box" style="background:#ecfdf5; border-color:#a7f3d0; margin-top:16px;">
        <div style="font-size:11px; font-weight:900; color:#065f46; margin-bottom:6px;">TOTAL INGRESOS RECIBIDOS:</div>
        <div style="display:flex; flex-wrap:wrap; gap:16px; font-size:13px; font-weight:900; color:#047857;">
          ${totals.usd > 0 ? `<span>💵 $${totals.usd.toFixed(2)} USD</span>` : ''}
          ${totals.cop > 0 ? `<span>🇨🇴 $${Math.round(totals.cop).toLocaleString()} COP</span>` : ''}
          ${totals.bs > 0 ? `<span>🇻🇪 Bs ${totals.bs.toFixed(2)}</span>` : ''}
          ${totals.usd === 0 && totals.cop === 0 && totals.bs === 0 ? '<span>$0.00</span>' : ''}
        </div>
      </div>
    `);
  }

  // 6. Reporte de Vueltos y Egresos por Intervalo
  generateExpensesIntervalReport(data: ReporteIntervaloData) {
    const expenses = (data.transactions || []).filter((transaction) => transaction.type === 'egreso');
    const totals = { usd: 0, cop: 0, bs: 0 };
    const rows = expenses.map((transaction) => {
      const curr = transaction.amountUSD > 0 ? 'USD' : transaction.amountCOP > 0 ? 'COP' : 'Bs';
      if (curr === 'USD') totals.usd += transaction.amountUSD;
      if (curr === 'COP') totals.cop += transaction.amountCOP;
      if (curr === 'Bs') totals.bs += transaction.amountBs;
      const amount = curr === 'USD' ? `$${transaction.amountUSD.toFixed(2)}` : curr === 'COP' ? `$${Math.round(transaction.amountCOP).toLocaleString()}` : `Bs ${transaction.amountBs.toFixed(2)}`;
      return `<tr><td>${this.reportDate(transaction.timestamp)}</td><td>${this.escapeHtml(transaction.description)}</td><td>${this.escapeHtml(this.paymentMethodLabel(transaction.paymentMethod))}</td><td>${curr}</td><td style="text-align:right; color:#dc2626; font-weight:700;">-${amount}</td></tr>`;
    }).join('');

    this.openPrintWindow('Vueltos_y_Egresos_Intervalo', `
      <div class="section-title">VUELTOS Y EGRESOS DE CAJA CHICA</div>
      <p style="font-size:12px; color:#4b5563;">${this.intervalTitle(data)}</p>
      <table><thead><tr><th style="width:20%;">Fecha / Hora</th><th style="width:35%;">Descripción</th><th style="width:18%;">Método</th><th style="width:12%;">Moneda</th><th style="width:15%; text-align:right;">Monto</th></tr></thead><tbody>${rows || '<tr><td colspan="5" style="text-align:center;">Sin egresos en el intervalo.</td></tr>'}</tbody></table>
      <div class="total-box" style="background:#fef2f2; border-color:#fecaca; margin-top:16px;">
        <div style="font-size:11px; font-weight:900; color:#991b1b; margin-bottom:6px;">TOTAL VUELTOS Y EGRESOS ENTREGADOS:</div>
        <div style="display:flex; flex-wrap:wrap; gap:16px; font-size:13px; font-weight:900; color:#dc2626;">
          ${totals.usd > 0 ? `<span>💵 $${totals.usd.toFixed(2)} USD</span>` : ''}
          ${totals.cop > 0 ? `<span>🇨🇴 $${Math.round(totals.cop).toLocaleString()} COP</span>` : ''}
          ${totals.bs > 0 ? `<span>🇻🇪 Bs ${totals.bs.toFixed(2)}</span>` : ''}
          ${totals.usd === 0 && totals.cop === 0 && totals.bs === 0 ? '<span>$0.00</span>' : ''}
        </div>
      </div>
    `);
  }

  // 7. Reporte de Cocina y Preparación por Intervalo
  generateKitchenTimesIntervalReport(data: ReporteIntervaloData) {
    const rows = data.orders.map((order) => `<tr><td><strong>#${this.escapeHtml(order.orderNumber)}</strong></td><td>${this.escapeHtml(order.type)}</td><td>${this.reportDate(order.createdAt)}</td><td>${this.escapeHtml(order.status)}</td><td style="text-align:center;">Completada</td></tr>`).join('');
    this.openPrintWindow('Tiempos_Cocina_Intervalo', `
      <div class="section-title">TIEMPOS COCINA Y AUDITORÍA DE PREPARACIÓN</div>
      <p style="font-size:12px; color:#4b5563;">${this.intervalTitle(data)}</p>
      <table><thead><tr><th style="width:18%;">Comanda</th><th style="width:18%;">Tipo</th><th style="width:28%;">Hora recibida</th><th style="width:18%;">Estado</th><th style="width:18%; text-align:center;">Preparación</th></tr></thead><tbody>${rows || '<tr><td colspan="5" style="text-align:center;">Sin comandas facturadas en el intervalo.</td></tr>'}</tbody></table>
    `);
  }

  // 8. Reporte Forense de Data Eliminada, Ediciones y Movimientos de Caja
  generateAuditDeletedIntervalReport(data: ReporteIntervaloData) {
    const edits = data.edits || [];

    // Contadores de KPIs
    let deletedOrdersCount = 0;
    let cancelledOrdersCount = 0;
    let modifiedOrdersCount = 0;
    let annulledPaymentsCount = 0;
    let manualExpensesCount = 0;
    let manualIncomesCount = 0;

    edits.forEach((e) => {
      if (e.editType === 'eliminacion_comanda') deletedOrdersCount++;
      else if (e.editType === 'cancelacion_comanda') cancelledOrdersCount++;
      else if (e.editType === 'anulacion_pago') annulledPaymentsCount++;
      else if (e.editType === 'egreso_caja') manualExpensesCount++;
      else if (e.editType === 'ingreso_caja') manualIncomesCount++;
      else modifiedOrdersCount++;
    });

    const getBadge = (type: string) => {
      const badgeStyle = 'display:inline-block; max-width:100%; box-sizing:border-box; text-align:center; padding:3px 6px; border-radius:4px; font-weight:800; font-size:9.5px; line-height:1.2;';
      switch (type) {
        case 'eliminacion_comanda':
          return `<span style="${badgeStyle} background:#fee2e2; color:#991b1b; border:1px solid #f87171;">🗑️ COMANDA ELIMINADA</span>`;
        case 'cancelacion_comanda':
          return `<span style="${badgeStyle} background:#ffedd5; color:#9a3412; border:1px solid #fb923c;">🚫 COMANDA CANCELADA</span>`;
        case 'anulacion_pago':
          return `<span style="${badgeStyle} background:#fef3c7; color:#92400e; border:1px solid #fcd34d;">💳 PAGO ANULADO</span>`;
        case 'egreso_caja':
          return `<span style="${badgeStyle} background:#fce7f3; color:#9d174d; border:1px solid #f472b6;">📉 EGRESO CAJA</span>`;
        case 'ingreso_caja':
          return `<span style="${badgeStyle} background:#dcfce7; color:#166534; border:1px solid #86efac;">📈 INGRESO CAJA</span>`;
        case 'adicion_items':
          return `<span style="${badgeStyle} background:#f3e8ff; color:#6b21a8; border:1px solid #d8b4fe;">➕ ÍTEMS ADICIONADOS</span>`;
        default:
          return `<span style="${badgeStyle} background:#e0f2fe; color:#075985; border:1px solid #7dd3fc;">✏️ MODIFICACIÓN</span>`;
      }
    };

    const rows = edits.map((e) => {
      const orderRef = (e.orderNumber && e.orderNumber !== 'Caja Chica' && e.orderNumber !== 'Sin #')
        ? `#${this.escapeHtml(e.orderNumber.replace(/^#+/, ''))}`
        : (e.orderNumber === 'Caja Chica' ? 'Caja Chica' : (e.orderId ? this.escapeHtml(e.orderId) : 'Caja Chica'));
      return `<tr>
        <td style="vertical-align:top;">${this.reportDateWithSeconds(e.createdAt)}</td>
        <td style="font-weight:700; color:#111827; vertical-align:top;">${this.escapeHtml(e.editedBy || 'caja')}</td>
        <td style="vertical-align:top; text-align:center;">${getBadge(e.editType)}</td>
        <td style="font-weight:700; color:#4b5563; vertical-align:top; text-align:center;">${orderRef}</td>
        <td style="line-height:1.45; color:#1f2937; word-break:break-word; vertical-align:top;">${this.escapeHtml(e.editDetails || 'Sin detalles registrados')}</td>
      </tr>`;
    }).join('');

    this.openPrintWindow('Auditoria_Data_Eliminada_Intervalo', `
      <div class="section-title" style="border-left-color:#dc2626; color:#991b1b;">
        🛡️ AUDITORÍA FORENSE DE DATA ELIMINADA, EDICIONES Y MOVIMIENTOS
      </div>
      <p style="font-size:12px; color:#4b5563; margin-bottom:12px;">${this.intervalTitle(data)}</p>

      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(110px, 1fr)); gap:8px; margin-bottom:14px; box-sizing:border-box;">
        <div style="background:#fef2f2; border:1.5px solid #fecaca; border-radius:8px; padding:8px 6px; text-align:center;">
          <div style="font-size:9.5px; font-weight:800; color:#991b1b; text-transform:uppercase;">Comandas Eliminadas</div>
          <div style="font-size:20px; font-weight:900; color:#dc2626;">${deletedOrdersCount}</div>
        </div>
        <div style="background:#fff7ed; border:1.5px solid #ffedd5; border-radius:8px; padding:8px 6px; text-align:center;">
          <div style="font-size:9.5px; font-weight:800; color:#9a3412; text-transform:uppercase;">Comandas Canceladas</div>
          <div style="font-size:20px; font-weight:900; color:#ea580c;">${cancelledOrdersCount}</div>
        </div>
        <div style="background:#fefce8; border:1.5px solid #fef08a; border-radius:8px; padding:8px 6px; text-align:center;">
          <div style="font-size:9.5px; font-weight:800; color:#854d0e; text-transform:uppercase;">Pagos Anulados</div>
          <div style="font-size:20px; font-weight:900; color:#ca8a04;">${annulledPaymentsCount}</div>
        </div>
        <div style="background:#f0f9ff; border:1.5px solid #bae6fd; border-radius:8px; padding:8px 6px; text-align:center;">
          <div style="font-size:9.5px; font-weight:800; color:#075985; text-transform:uppercase;">Comandas Modificadas</div>
          <div style="font-size:20px; font-weight:900; color:#0284c7;">${modifiedOrdersCount}</div>
        </div>
        <div style="background:#fdf2f8; border:1.5px solid #fbcfe8; border-radius:8px; padding:8px 6px; text-align:center;">
          <div style="font-size:9.5px; font-weight:800; color:#9d174d; text-transform:uppercase;">Egresos de Caja</div>
          <div style="font-size:20px; font-weight:900; color:#db2777;">${manualExpensesCount}</div>
        </div>
        <div style="background:#f0fdf4; border:1.5px solid #bbf7d0; border-radius:8px; padding:8px 6px; text-align:center;">
          <div style="font-size:9.5px; font-weight:800; color:#166534; text-transform:uppercase;">Ingresos de Caja</div>
          <div style="font-size:20px; font-weight:900; color:#16a34a;">${manualIncomesCount}</div>
        </div>
      </div>

      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:8px 12px; margin-bottom:14px; font-size:10.5px; color:#475569; box-sizing:border-box;">
        <strong>ℹ️ Registro Inmutable de Seguridad:</strong> Este reporte audita todas las modificaciones, anulaciones y eliminaciones registradas con fecha exacta al segundo y usuario responsable, incluso si la comanda fue borrada físicamente de la base de datos.
      </div>

      <table>
        <thead>
          <tr>
            <th style="width:15%;">Fecha y Hora</th>
            <th style="width:12%;">Usuario</th>
            <th style="width:21%; text-align:center;">Tipo de Acción</th>
            <th style="width:9%; text-align:center;">Ref #</th>
            <th style="width:43%;">Detalle Forense de la Operación</th>
          </tr>
        </thead>
        <tbody>
          ${rows || '<tr><td colspan="5" style="text-align:center; padding:18px; color:#6b7280; font-weight:bold;">No se registraron eliminaciones, anulaciones ni modificaciones en este intervalo.</td></tr>'}
        </tbody>
      </table>
    `);
  }

  // 8. Reporte Contable Consolidado con Desglose de Monedas y Créditos
  generateReporteContable(data: ReporteIntervaloData) {
    const methodNames = ['Efectivo USD', 'Binance', 'Zelle', 'Efectivo COP', 'Bancolombia', 'Nequi', 'Binance COP', 'Pago Móvil', 'Tarjeta de Débito', 'Tarjeta de Crédito', 'Crédito'];
    const methodTotals = new Map(methodNames.map((method) => [
      method,
      {
        currency: this.paymentCurrency(method),
        incomeNative: 0,
        changeNative: 0,
        netNative: 0,
        netUSD: 0,
        count: 0,
      }
    ]));

    const billedTotals = { usd: 0, cop: 0, bs: 0 };
    const paymentsByOrder = new Map<string, ReporteIntervaloData['payments']>();

    data.payments.forEach((payment) => {
      const method = payment.paymentMethod || 'Efectivo USD';
      const curr = this.paymentCurrency(method);
      const cRate = Number(payment.copRate) || Number(data.exchangeRates?.COP) || 3950;
      const bRate = Number(payment.bsRate) || Number(data.exchangeRates?.Bs) || 36.5;

      const paidUSD = Number(payment.amountPaidUSD) || 0;
      let tenderUSD = Number(payment.cashTenderedUSD) || 0;
      let tenderCOP = Number(payment.cashTenderedCOP) || 0;
      let tenderBs = Number(payment.cashTenderedBs) || 0;

      // Si es un pago y no vino el efectivo recibido explícito, calcular según el método
      if (tenderUSD === 0 && tenderCOP === 0 && tenderBs === 0 && paidUSD > 0) {
        if (curr === 'USD') tenderUSD = paidUSD;
        else if (curr === 'COP') tenderCOP = paidUSD * cRate;
        else if (curr === 'Bs') tenderBs = paidUSD * bRate;
      }

      // Obtener vueltos registrados en este movimiento
      const changeUSD = Number(payment.changeGivenUSD) || 0;
      const changeCOP = Number(payment.changeGivenCOP) || 0;
      const changeBs = Number(payment.changeGivenBs) || 0;

      // 1. Acumular Ingresos al método
      const totals = methodTotals.get(method) || {
        currency: curr,
        incomeNative: 0,
        changeNative: 0,
        netNative: 0,
        netUSD: 0,
        count: 0,
      };

      if (curr === 'USD') {
        totals.incomeNative += tenderUSD;
        billedTotals.usd += tenderUSD;
      } else if (curr === 'COP') {
        totals.incomeNative += tenderCOP;
        billedTotals.cop += tenderCOP;
      } else if (curr === 'Bs') {
        totals.incomeNative += tenderBs;
        billedTotals.bs += tenderBs;
      }

      if (paidUSD > 0 || tenderUSD > 0 || tenderCOP > 0 || tenderBs > 0) {
        totals.count += 1;
      }
      methodTotals.set(method, totals);

      // 2. Descontar Vueltos estrictamente en su moneda nativa y método
      if (changeUSD > 0 || changeCOP > 0 || changeBs > 0) {
        if (paidUSD === 0) {
          // Fila de vuelto dedicada: descontar de su método registrado
          if (changeUSD > 0) {
            totals.changeNative += changeUSD;
            billedTotals.usd -= changeUSD;
          }
          if (changeCOP > 0) {
            totals.changeNative += changeCOP;
            billedTotals.cop -= changeCOP;
          }
          if (changeBs > 0) {
            totals.changeNative += changeBs;
            billedTotals.bs -= changeBs;
          }
          methodTotals.set(method, totals);
        } else {
          // Fila mixta (cobro con excedente y vuelto en una sola fila)
          if (changeUSD > 0) {
            const usdM = methodTotals.get('Efectivo USD');
            if (usdM) { usdM.changeNative += changeUSD; methodTotals.set('Efectivo USD', usdM); }
            billedTotals.usd -= changeUSD;
          }
          if (changeCOP > 0) {
            const copM = methodTotals.get('Efectivo COP');
            if (copM) { copM.changeNative += changeCOP; methodTotals.set('Efectivo COP', copM); }
            billedTotals.cop -= changeCOP;
          }
          if (changeBs > 0) {
            const bsM = methodTotals.get('Pago Móvil');
            if (bsM) { bsM.changeNative += changeBs; methodTotals.set('Pago Móvil', bsM); }
            billedTotals.bs -= changeBs;
          }
        }
      }

      paymentsByOrder.set(payment.orderId, [...(paymentsByOrder.get(payment.orderId) || []), payment]);
    });

    // Calcular Venta Neta por método y equivalente USD
    const copRateGlobal = Number(data.exchangeRates?.COP) || 3950;
    const bsRateGlobal = Number(data.exchangeRates?.Bs) || 36.5;

    methodTotals.forEach((val) => {
      val.netNative = val.incomeNative - val.changeNative;
      if (val.currency === 'USD') val.netUSD = val.netNative;
      else if (val.currency === 'COP') val.netUSD = val.netNative / copRateGlobal;
      else if (val.currency === 'Bs') val.netUSD = val.netNative / bsRateGlobal;
    });


    // Separación Estricta de Contado y Crédito
    const creditOrders = data.orders.filter((order) => order.paymentStatus === 'credito' || order.paymentMethod === 'Crédito');
    const cashOrders = data.orders.filter((order) => order.paymentStatus === 'pagado' && order.paymentMethod !== 'Crédito');
    const billedOrders = data.orders.filter((order) => order.paymentStatus === 'pagado' || order.paymentStatus === 'credito');
    const billedOrderIds = new Set(billedOrders.map((o) => o.id));
    const cashItems = data.items.filter((item) => billedOrderIds.has(item.orderId));

    // Desglose de Deliverys de Comandas Facturadas
    const deliveryTierMap = new Map<number, number>();
    billedOrders.forEach((ord) => {
      const fee = Number(ord.deliveryFeeUSD) || 0;
      if (ord.type === 'delivery' || fee > 0) {
        deliveryTierMap.set(fee, (deliveryTierMap.get(fee) || 0) + 1);
      }
    });

    // Extracción de Adicionales Pagos, Toppings Gratis y Productos Base categorizados
    const paidExtrasMap = new Map<string, { name: string; quantity: number; subtotalUSD: number; unitPrice: number }>();
    let freeToppingsCount = 0;
    const foodMap = new Map<string, { name: string; quantity: number; subtotalUSD: number }>();
    const drinkMap = new Map<string, { name: string; quantity: number; subtotalUSD: number }>();
    const othersProductMap = new Map<string, { name: string; quantity: number; subtotalUSD: number }>();

    cashItems.forEach((it: any) => {
      const itQty = Number(it.quantity) || 1;
      const cleanName = this.getReportBaseProductName(it);

      const extrasList: any[] = [];
      if (Array.isArray(it.extras)) {
        extrasList.push(...it.extras);
      } else if (it.extrasJson && Array.isArray(it.extrasJson)) {
        extrasList.push(...it.extrasJson);
      } else if (typeof it.extrasJson === 'string') {
        try {
          const parsed = JSON.parse(it.extrasJson);
          if (Array.isArray(parsed)) extrasList.push(...parsed);
        } catch (e) {}
      }

      let paidExtrasUnitCost = 0;
      extrasList.forEach((extra) => {
        const price = Number(extra.price) || 0;
        const exQty = Number(extra.quantity) || 1;
        const rawName = (extra.name || 'Adicional').trim();
        const cleanBaseName = rawName.replace(/^\d+x\s*/i, '').trim();
        if (price > 0) {
          paidExtrasUnitCost += price;
          const unitPrice = extra.unitPrice || (price / exQty);
          const current = paidExtrasMap.get(cleanBaseName) || { name: `ADD ${cleanBaseName}`, quantity: 0, subtotalUSD: 0, unitPrice };
          current.quantity += itQty * exQty;
          current.subtotalUSD += price * itQty;
          paidExtrasMap.set(cleanBaseName, current);
        } else {
          freeToppingsCount += itQty * exQty;
        }
      });

      const rawPrice = Number(it.price) || 0;
      const baseUnitPrice = Math.max(0, rawPrice - paidExtrasUnitCost);
      const baseSubtotal = baseUnitPrice * itQty;

      const catLower = (it.category || '').toLowerCase().trim();
      const rawLower = (it.productName || it.name || '').toLowerCase().trim();
      const isDrink =
        catLower.includes('bebida') ||
        catLower.includes('drink') ||
        catLower.includes('refresco') ||
        catLower.includes('jugo') ||
        catLower.includes('licor') ||
        catLower.includes('cerveza') ||
        catLower.includes('agua') ||
        catLower.includes('trago') ||
        catLower.includes('coctel') ||
        catLower.includes('cóctel') ||
        catLower.includes('vino') ||
        catLower.includes('café') ||
        catLower.includes('cafe') ||
        catLower.includes('malta') ||
        Boolean(it.drinkType) ||
        Boolean(it.flavor) ||
        rawLower.includes('refresco') ||
        rawLower.includes('jugo') ||
        rawLower.includes('agua') ||
        rawLower.includes('cerveza') ||
        rawLower.includes('nestea') ||
        rawLower.includes('granizado') ||
        rawLower.includes('soda') ||
        rawLower.includes('malta') ||
        rawLower.includes('licor') ||
        rawLower.includes('ron') ||
        rawLower.includes('vodka') ||
        rawLower.includes('whisky') ||
        rawLower.includes('mojito') ||
        rawLower.includes('té') ||
        rawLower.includes('te ') ||
        rawLower.endsWith(' te');

      const isOther =
        catLower.includes('delivery') ||
        catLower.includes('servicio') ||
        catLower.includes('otro') ||
        rawLower.includes('delivery') ||
        rawLower.includes('servicio');

      const targetMap = isDrink ? drinkMap : isOther ? othersProductMap : foodMap;
      const prevProd = targetMap.get(cleanName) || { name: cleanName, quantity: 0, subtotalUSD: 0 };
      prevProd.quantity += itQty;
      prevProd.subtotalUSD += baseSubtotal;
      targetMap.set(cleanName, prevProd);
    });

    const totalVentaFacturadaUSD = billedTotals.usd + (billedTotals.cop / copRateGlobal) + (billedTotals.bs / bsRateGlobal);

    const firstOrder = data.orders[0]?.orderNumber || 'N/A';
    const lastOrder = data.orders[data.orders.length - 1]?.orderNumber || 'N/A';

    // Desglose por Tipo de Pago (Columna de Moneda y Monto Facturado Neto)
    const methodRows = Array.from(methodTotals.entries())
      .filter(([, totals]) => totals.count > 0 || totals.netNative !== 0)
      .map(([method, totals]) => {
        const formattedAmount = totals.currency === 'USD'
          ? `$${totals.netNative.toFixed(2)}`
          : totals.currency === 'COP'
          ? `$${Math.round(totals.netNative).toLocaleString()} COP`
          : `Bs ${totals.netNative.toFixed(2)}`;
        return `
          <tr>
            <td><strong>${this.escapeHtml(this.paymentMethodLabel(method))}</strong></td>
            <td>${totals.currency}</td>
            <td style="text-align:center;">${totals.count}</td>
            <td style="text-align:right; font-weight:700;">${formattedAmount}</td>
          </tr>
        `;
      }).join('');

    // Desglose de Créditos y Cuentas por Cobrar
    const totalCreditUSD = creditOrders.reduce((sum, o) => sum + (o.totalUSD || 0), 0);
    const creditRows = creditOrders.map((ord) => {
      const orderItems = data.items
        .filter((it) => it.orderId === ord.id)
        .map((it) => `${it.quantity}x ${this.escapeHtml(it.productName.replace(/\s*\((Grande|Pequeña|Mediana|Familiar|Estándar)\)/gi, '').trim())}`)
        .join(', ');
      const copEquiv = roundCOP(ord.totalUSD * (ord.copRateAtPayment || copRateGlobal)).toLocaleString();
      const bsEquiv = (ord.totalUSD * (ord.bsRateAtPayment || bsRateGlobal)).toFixed(2);
      return `
        <tr>
          <td><strong>#${this.escapeHtml(ord.orderNumber)}</strong></td>
          <td>${this.reportDate(ord.createdAt)}</td>
          <td><strong>${this.escapeHtml(ord.customerName || 'Cliente Deudor')}</strong></td>
          <td style="font-size:11px; color:#374151;">${orderItems || 'Consumo general'}</td>
          <td style="text-align:right; font-weight:900; color:#b45309;">
            $${ord.totalUSD.toFixed(2)} USD
            <div style="font-size:9.5px; color:#78350f; font-weight:700; margin-top:2px;">(${copEquiv} COP / ${bsEquiv} Bs)</div>
          </td>
        </tr>
      `;
    }).join('');

    // Construcción estructurada en 4 Secciones: COMIDAS, BEBIDAS, ADICIONALES, OTROS
    // 1. COMIDAS (Hamburguesas, Platos, Raciones, etc.)
    const comidasItems: Array<{ name: string; quantity: number; subtotalUSD: number }> = Array.from(foodMap.values())
      .filter((p) => p.quantity > 0)
      .sort((a, b) => a.name.localeCompare(b.name));

    // 2. BEBIDAS (Refrescos, Jugos, Granizados, Cervezas, Té, Aguas)
    const bebidasItems: Array<{ name: string; quantity: number; subtotalUSD: number }> = Array.from(drinkMap.values())
      .filter((p) => p.quantity > 0)
      .sort((a, b) => a.name.localeCompare(b.name));

    // 3. ADICIONALES (Adicionales Pagos y Toppings Gratis)
    const adicionalesItems: Array<{ name: string; quantity: number; subtotalUSD: number }> = [];
    const sortedExtras = Array.from(paidExtrasMap.values()).sort((a, b) => a.name.localeCompare(b.name));
    sortedExtras.forEach((extra) => {
      if (extra.quantity > 0) {
        adicionalesItems.push({
          name: extra.name,
          quantity: extra.quantity,
          subtotalUSD: extra.subtotalUSD,
        });
      }
    });
    if (freeToppingsCount > 0) {
      adicionalesItems.push({
        name: 'Toppings Gratis',
        quantity: freeToppingsCount,
        subtotalUSD: 0,
      });
    }

    // 4. OTROS (Deliverys por tarifa y conceptos varios)
    const otrosItems: Array<{ name: string; quantity: number; subtotalUSD: number }> = [];
    const sortedFees = Array.from(deliveryTierMap.keys()).sort((a, b) => a - b);
    sortedFees.forEach((fee) => {
      const count = deliveryTierMap.get(fee) || 0;
      if (fee > 0 && count > 0) {
        otrosItems.push({
          name: `Delivery ($${fee.toFixed(2)})`,
          quantity: count,
          subtotalUSD: fee * count,
        });
      }
    });
    Array.from(othersProductMap.values())
      .filter((p) => p.quantity > 0)
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach((p) => otrosItems.push(p));

    const unifiedItems = [...comidasItems, ...bebidasItems, ...adicionalesItems, ...otrosItems];
    const totalItemsUSD = unifiedItems.reduce((sum, it) => sum + it.subtotalUSD, 0);

    const renderCategoryRows = (items: Array<{ name: string; quantity: number; subtotalUSD: number }>, emptyMsg: string) => {
      if (items.length === 0) {
        return `<tr><td colspan="3" style="text-align:center; color:#9ca3af; padding:5px;">${emptyMsg}</td></tr>`;
      }
      return items.map((item) => `
        <tr>
          <td><strong>${this.escapeHtml(item.name)}</strong></td>
          <td style="text-align:center;">${item.quantity}</td>
          <td style="text-align:right; font-weight:700;">$${item.subtotalUSD.toFixed(2)}</td>
        </tr>
      `).join('');
    };

    const comidasRows = renderCategoryRows(comidasItems, 'Sin comidas facturadas en el intervalo.');
    const bebidasRows = renderCategoryRows(bebidasItems, 'Sin bebidas facturadas en el intervalo.');
    const adicionalesRows = renderCategoryRows(adicionalesItems, 'Sin adicionales facturados en el intervalo.');
    const otrosRows = renderCategoryRows(otrosItems, 'Sin otros conceptos facturados en el intervalo.');

    // Historial por Método de Pago (Moneda y Monto Facturado) - Excluye Efectivo USD, Efectivo COP y Crédito (este último ya detallado en Sección 4)
    const historyByMethod = Array.from(methodTotals.keys())
      .filter((method) => method !== 'Efectivo COP' && method !== 'Efectivo USD' && method !== 'Efectivo' && method !== 'Crédito')
      .map((method) => {
      const entries = data.payments.filter((payment) => payment.paymentMethod === method && (payment.amountPaidUSD > 0 || payment.changeGivenUSD > 0 || payment.changeGivenCOP > 0 || payment.changeGivenBs > 0));
      if (entries.length === 0) return '';
      return `
        <h4 style="font-size:10px; font-weight:900; margin:12px 0 4px; padding:3px 6px; background:#f3f4f6;">${this.escapeHtml(this.paymentMethodLabel(method))}</h4>
        <table>
          <thead>
            <tr>
              <th style="width:22%;">Fecha / Hora</th>
              <th style="width:16%;">Comanda</th>
              <th style="width:26%;">Pagador</th>
              <th style="width:14%;">Moneda</th>
              <th style="width:22%; text-align:right;">Monto Facturado</th>
            </tr>
          </thead>
          <tbody>
            ${entries.map((payment) => {
              const amounts = this.registeredSaleAmounts(payment);
              const changeAmounts = {
                usd: Number(payment.changeGivenUSD) || 0,
                cop: Number(payment.changeGivenCOP) || 0,
                bs: Number(payment.changeGivenBs) || 0,
              };
              const isChangeOnly = (payment.amountPaidUSD || 0) === 0 && (changeAmounts.usd > 0 || changeAmounts.cop > 0 || changeAmounts.bs > 0);
              let formatted = '';
              if (isChangeOnly) {
                if (changeAmounts.usd > 0) formatted = `-$${changeAmounts.usd.toFixed(2)} (Vuelto)`;
                else if (changeAmounts.cop > 0) formatted = `-$${Math.round(changeAmounts.cop).toLocaleString()} COP (Vuelto)`;
                else if (changeAmounts.bs > 0) formatted = `-Bs ${changeAmounts.bs.toFixed(2)} (Vuelto)`;
              } else {
                formatted = amounts.currency === 'USD'
                  ? `$${amounts.usd.toFixed(2)}`
                  : amounts.currency === 'COP'
                  ? `$${Math.round(amounts.cop).toLocaleString()} COP`
                  : `Bs ${amounts.bs.toFixed(2)}`;
              }
              return `
                <tr>
                  <td>${this.reportDate(payment.createdAt)}</td>
                  <td>#${this.escapeHtml(payment.orderNumber)}</td>
                  <td>${this.escapeHtml(payment.payerName)}</td>
                  <td>${amounts.currency}</td>
                  <td style="text-align:right; font-weight:700; ${isChangeOnly ? 'color:#dc2626;' : ''}">${formatted}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;
    }).join('');

    const content = `
      <div class="section-title">SECCIÓN 1 — DATOS DEL INTERVALO</div>
      <table>
        <tbody>
          <tr><td><strong>Rango Fecha / Hora:</strong></td><td>${this.intervalTitle(data)}</td></tr>
          <tr><td><strong>Comanda inicial:</strong></td><td>#${this.escapeHtml(firstOrder)}</td></tr>
          <tr><td><strong>Comanda final:</strong></td><td>#${this.escapeHtml(lastOrder)}</td></tr>
        </tbody>
      </table>

      <div class="section-title">SECCIÓN 2 — TOTAL FACTURADO POR MONEDA</div>
      <table>
        <thead>
          <tr>
            <th style="width:60%;">Moneda</th>
            <th style="width:40%; text-align:right;">Monto Facturado</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Dólares (USD)</td>
            <td style="text-align:right; font-weight:900; color:#047857;">$${billedTotals.usd.toFixed(2)}</td>
          </tr>
          <tr>
            <td>Pesos Colombianos (COP)</td>
            <td style="text-align:right; font-weight:700;">$${Math.round(billedTotals.cop).toLocaleString()} COP</td>
          </tr>
          <tr>
            <td>Bolívares (Bs)</td>
            <td style="text-align:right; font-weight:700;">Bs ${billedTotals.bs.toFixed(2)}</td>
          </tr>
          <tr style="background:#ecfdf5; border-top:2px solid #059669;">
            <td><strong style="color:#065f46; font-size:11.5px;">TOTAL FACTURADO (VENDIDO):</strong></td>
            <td style="text-align:right; font-weight:900; color:#047857; font-size:13px;">$${totalVentaFacturadaUSD.toFixed(2)} USD</td>
          </tr>
          <tr style="background:#f9fafb;">
            <td><strong>Total Comandas Atendidas:</strong></td>
            <td style="text-align:right;"><strong>${data.orders.length}</strong></td>
          </tr>
          <tr>
            <td>Comandas al Contado:</td>
            <td style="text-align:right;">${cashOrders.length}</td>
          </tr>
          <tr>
            <td>Comandas a Crédito (Cuentas por Cobrar):</td>
            <td style="text-align:right; font-weight:700; color:#b45309;">${creditOrders.length}</td>
          </tr>
        </tbody>
      </table>

      <div class="section-title">SECCIÓN 3 — DESGLOSE POR TIPO DE PAGO</div>
      <table>
        <thead>
          <tr>
            <th style="width:40%;">Método de Pago</th>
            <th style="width:20%;">Moneda</th>
            <th style="width:15%; text-align:center;">Mov.</th>
            <th style="width:25%; text-align:right;">Monto Facturado</th>
          </tr>
        </thead>
        <tbody>
          ${methodRows || '<tr><td colspan="4" style="text-align:center; color:#9ca3af;">Sin cobros registrados.</td></tr>'}
        </tbody>
      </table>

      ${creditOrders.length > 0 ? `
        <div class="section-title">SECCIÓN 4 — DESGLOSE DE CRÉDITOS Y CUENTAS POR COBRAR</div>
        <table>
          <thead>
            <tr>
              <th style="width:15%;">Comanda</th>
              <th style="width:20%;">Fecha / Hora</th>
              <th style="width:22%;">Cliente / Deudor</th>
              <th style="width:23%;">Ítems</th>
              <th style="width:20%; text-align:right;">Monto Deuda</th>
            </tr>
          </thead>
          <tbody>
            ${creditRows}
          </tbody>
        </table>
        <div class="total-box" style="background:#fffbeb; border-color:#fde68a;">
          <div class="total-label" style="color:#92400e;">TOTAL CUENTAS A CRÉDITO POR COBRAR:</div>
          <div class="total-val" style="color:#b45309;">$${totalCreditUSD.toFixed(2)} USD</div>
        </div>
      ` : `
        <div class="section-title">SECCIÓN 4 — DESGLOSE DE CRÉDITOS Y CUENTAS POR COBRAR</div>
        <table>
          <tbody>
            <tr><td style="text-align:center; color:#9ca3af; padding:8px;">Sin comandas a crédito en el intervalo.</td></tr>
          </tbody>
        </table>
      `}

      <div class="section-title">SECCIÓN 5 — HISTORIAL POR MÉTODO DE PAGO</div>
      ${historyByMethod || '<p style="font-size:10px; color:#6b7280; text-align:center;">Sin pagos en el intervalo.</p>'}

      <div class="section-title">SECCIÓN 6 — ÍTEMS FACTURADOS POR CATEGORÍA</div>

      <!-- 6.1 COMIDAS -->
      <div style="font-size:11px; font-weight:900; margin:14px 0 4px; padding:4px 10px; background:#fef3c7; color:#92400e; border-left:4px solid #f59e0b; border-radius:0 4px 4px 0;">
        6.1 COMIDAS (Hamburguesas, Raciones y Acompañantes)
      </div>
      <table>
        <thead>
          <tr>
            <th style="width:65%;">Producto</th>
            <th style="width:15%; text-align:center;">Cant.</th>
            <th style="width:20%; text-align:right;">Total USD</th>
          </tr>
        </thead>
        <tbody>
          ${comidasRows}
        </tbody>
      </table>

      <!-- 6.2 BEBIDAS -->
      <div style="font-size:11px; font-weight:900; margin:16px 0 4px; padding:4px 10px; background:#e0f2fe; color:#075985; border-left:4px solid #0284c7; border-radius:0 4px 4px 0;">
        6.2 BEBIDAS (Refrescos, Jugos, Cervezas, Granizados, Aguas)
      </div>
      <table>
        <thead>
          <tr>
            <th style="width:65%;">Producto (Unificado)</th>
            <th style="width:15%; text-align:center;">Cant.</th>
            <th style="width:20%; text-align:right;">Total USD</th>
          </tr>
        </thead>
        <tbody>
          ${bebidasRows}
        </tbody>
      </table>

      <!-- 6.3 ADICIONALES -->
      <div style="font-size:11px; font-weight:900; margin:16px 0 4px; padding:4px 10px; background:#f3e8ff; color:#6b21a8; border-left:4px solid #9333ea; border-radius:0 4px 4px 0;">
        6.3 ADICIONALES (Adicionales Pagos y Toppings Gratis)
      </div>
      <table>
        <thead>
          <tr>
            <th style="width:65%;">Concepto</th>
            <th style="width:15%; text-align:center;">Cant.</th>
            <th style="width:20%; text-align:right;">Total USD</th>
          </tr>
        </thead>
        <tbody>
          ${adicionalesRows}
        </tbody>
      </table>

      <!-- 6.4 OTROS -->
      <div style="font-size:11px; font-weight:900; margin:16px 0 4px; padding:4px 10px; background:#f1f5f9; color:#334155; border-left:4px solid #64748b; border-radius:0 4px 4px 0;">
        6.4 OTROS (Servicios de Delivery y Otros Conceptos)
      </div>
      <table>
        <thead>
          <tr>
            <th style="width:65%;">Concepto</th>
            <th style="width:15%; text-align:center;">Cant.</th>
            <th style="width:20%; text-align:right;">Total USD</th>
          </tr>
        </thead>
        <tbody>
          ${otrosRows}
        </tbody>
      </table>

      <div class="total-box" style="margin-top:16px; background:#ecfdf5; border-color:#059669;">
        <div class="total-label" style="color:#065f46; font-size:12px;">TOTAL GENERAL FACTURADO EN ÍTEMS:</div>
        <div class="total-val" style="color:#047857; font-size:18px;">$${totalItemsUSD.toFixed(2)} USD</div>
      </div>
    `;

    this.openPrintWindow('Reporte_Contable_Intervalo', content);
  }

  public generatePreCuentaTicket(order: Order, rates: ExchangeRates) {
    const copRate = order.copRateAtPayment || rates.COP;
    const bsRate = order.bsRateAtPayment || rates.Bs;
    const totalUSD = order.totalUSD || 0;
    const totalCOP = roundCOP(totalUSD * copRate);
    const totalBs = (totalUSD * bsRate).toFixed(2);
    const cleanOrderNumber = (order.orderNumber || '').toString().replace(/^#+/, '');

    // Renderizar cada ítem del pedido de forma sencilla y directa (excluyendo salsas, que no van en pre-cuenta)
    const billableItems = (order.items || []).filter((it) => !isSalsaItem(it));
    const itemsHtml = billableItems.map((it) => {
      const qty = it.quantity || 1;
      const cleanName = (it.productName || 'Producto')
        .replace(/\s*\((Grande|Pequeña|Mediana|Familiar|Estándar|Modificada|Modificado)\)/gi, '')
        .trim();
      const lineTotalUSD = (Number(it.price) || 0) * qty;

      let extrasDetail = '';
      const extrasList: any[] = [];
      if (Array.isArray(it.extras)) extrasList.push(...it.extras);
      else if ((it as any).extrasJson && Array.isArray((it as any).extrasJson)) extrasList.push(...(it as any).extrasJson);
      else if (typeof (it as any).extrasJson === 'string') {
        try {
          const parsed = JSON.parse((it as any).extrasJson);
          if (Array.isArray(parsed)) extrasList.push(...parsed);
        } catch (e) {}
      }

      const paidExtras = extrasList.filter((e) => Number(e.price) > 0);
      if (paidExtras.length > 0) {
        extrasDetail = `<div style="font-size: 10px; color: #4b5563; font-weight: 600; padding-left: 6px;">` +
          paidExtras.map((e) => {
            const q = Number(e.quantity) || 1;
            const cleanName = (e.name || 'Adicional').replace(/^\d+x\s*/i, '').trim();
            const label = q > 1 ? `${q}x ${cleanName}` : cleanName;
            return `+ ADD ${this.escapeHtml(label)} (€${(Number(e.price) * qty).toFixed(2)})`;
          }).join(', ') +
          `</div>`;
      }

      let flavorDetail = '';
      if (it.flavor && !cleanName.toLowerCase().includes(String(it.flavor).toLowerCase())) {
        flavorDetail = `<div style="font-size: 10px; color: #b45309; font-weight: 700; padding-left: 6px;">🍹 Sabor: ${this.escapeHtml(it.flavor)}</div>`;
      }

      let deliveryBadge = '';
      if (order.type !== 'delivery') {
        if ((it as any).isDelivery) {
          deliveryBadge = ` <span style="background: #dbeafe; color: #1e40af; font-size: 10px; padding: 1px 4px; border-radius: 4px;">🛵 Delivery</span>`;
        } else if ((it as any).isTakeaway) {
          const hasSalon = (order.items || []).some(item => !(item as any).isTakeaway && !(item as any).isDelivery);
          if (order.type === 'mesa' || (order.type === 'pickup' && hasSalon)) {
            deliveryBadge = ` <span style="background: #fef3c7; color: #92400e; font-size: 10px; padding: 1px 4px; border-radius: 4px;">🛍️ Llevar</span>`;
          }
        }
      }

      return `
        <tr>
          <td style="padding: 4px 0; font-weight: 800; font-size: 12px; color: #111827; border-bottom: 1px dashed #e5e7eb;">
            ${qty}x ${this.escapeHtml(cleanName)}${deliveryBadge}
            ${flavorDetail}
            ${extrasDetail}
          </td>
          <td style="padding: 4px 0; text-align: right; font-weight: 800; font-size: 12px; vertical-align: top; border-bottom: 1px dashed #e5e7eb;">
            €${lineTotalUSD.toFixed(2)}
          </td>
        </tr>
      `;
    }).join('');

    const deliveryFee = Number(order.deliveryFeeUSD) || 0;
    const deliveryHtml = deliveryFee > 0 ? `
      <tr>
        <td style="padding: 4px 0; font-weight: 800; font-size: 12px; color: #111827; border-bottom: 1px dashed #e5e7eb;">1x Servicio Delivery</td>
        <td style="padding: 4px 0; text-align: right; font-weight: 800; font-size: 12px; border-bottom: 1px dashed #e5e7eb;">€${deliveryFee.toFixed(2)}</td>
      </tr>
    ` : '';

    const content = `
      <div class="header" style="text-align: center; border-bottom: 2px solid #111827; padding-bottom: 4px;">
        <div class="logo-title" style="font-size: 16px; font-weight: 900; color: #111827;">CRISPY BURGER</div>
        <div style="font-size: 11px; font-weight: 900; color: #b45309; margin-top: 1px;">PRE-CUENTA / CONSUMO</div>
      </div>

      <div class="meta-card" style="font-size: 11px; margin: 6px 0; padding: 6px; background: #f9fafb; border: 1.5px solid #d1d5db; border-radius: 6px;">
        <div style="display: flex; justify-content: space-between; font-weight: 900; color: #111827; font-size: 12px;">
          <span>COMANDA: #${cleanOrderNumber}</span>
          <span style="background: #fef08a; padding: 1px 6px; border-radius: 4px; border: 1px solid #facc15; font-size: 10px;">
            ${order.type === 'mesa' ? `MESA #${order.tableNumber}` : order.type === 'delivery' ? 'DELIVERY' : 'PICKUP'}
          </span>
        </div>
        <div style="margin-top: 4px; font-weight: 700; font-size: 11px;"><strong>Cliente:</strong> ${this.escapeHtml(order.customerName || (order.type === 'mesa' ? `Mesa #${order.tableNumber}` : 'Cliente General'))}</div>
        <div style="font-size: 10px; color: #4b5563;"><strong>Fecha:</strong> ${new Date(order.createdAt).toLocaleString('es-VE')}</div>
      </div>

      <div class="section-title" style="font-size: 11px; font-weight: 900; border-bottom: 1.5px solid #111827; padding-bottom: 2px; margin-bottom: 4px;">DETALLE DE CONSUMO</div>
      <table style="width: 100%; border-collapse: collapse;">
        <thead>
          <tr style="border-bottom: 1px solid #9ca3af; font-size: 10px; color: #4b5563;">
            <th style="text-align: left; padding-bottom: 2px;">DESCRIPCIÓN</th>
            <th style="text-align: right; padding-bottom: 2px;">TOTAL EUR (€)</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHtml}
          ${deliveryHtml}
        </tbody>
      </table>

      <!-- CAJA TOTALIZADORA CON LAS 3 MONEDAS SIMULTÁNEAS -->
      <div class="total-box" style="margin-top: 12px; padding: 10px; background: #fffbeb; border: 2px solid #facc15; border-radius: 8px;">
        <div style="font-size: 11px; font-weight: 900; color: #78350f; text-transform: uppercase;">TOTAL A PAGAR:</div>
        <div style="font-size: 24px; font-weight: 900; color: #111827; text-align: right; line-height: 1.1;">
          €${totalUSD.toFixed(2)} <span style="font-size: 12px; font-weight: 800;">EUR</span>
        </div>
        <div style="display: flex; justify-content: space-between; font-size: 12px; font-weight: 900; margin-top: 8px; padding-top: 6px; border-top: 1.5px dashed #facc15;">
          <span style="color: #0369a1;">🇨🇴 COP: $${totalCOP.toLocaleString()}</span>
          <span style="color: #111827;">🇻🇪 Bs: ${totalBs}</span>
        </div>
      </div>

      <div class="footer" style="text-align: center; margin-top: 12px; border-top: 1px dashed #9ca3af; padding-top: 8px; font-size: 10px; font-weight: 900;">
        ¡GRACIAS POR SU PREFERENCIA!<br>
        <span style="font-size: 8.5px; font-weight: 700; color: #4b5563;">CRISPY BURGER POS</span>
      </div>
    `;

    this.openPrintWindow(`PreCuenta_Comanda_${order.orderNumber}`, content, true);
  }

  private summarizeOrderForSearchReport(order: Order, exchangeRates: ExchangeRates) {
    const totalUSD = Number(order.totalUSD) || 0;
    const copRateOrd = Number(order.copRateAtPayment) || Number(exchangeRates?.COP) || 3950;
    const bsRateOrd = Number(order.bsRateAtPayment) || Number(exchangeRates?.Bs) || 36.5;

    if (order.status === 'cancelado') {
      return {
        methodLabel: 'CANCELADA',
        currencyLabel: 'USD',
        nativeText: '$0.00',
        usdTotal: 0,
        rowUSD: 0,
        rowCOP: 0,
        rowBs: 0,
        creditUSD: 0,
        isCancelled: true,
        isCredit: false,
      };
    }

    if (order.paymentStatus === 'credito') {
      return {
        methodLabel: 'Crédito',
        currencyLabel: 'USD',
        nativeText: `$${totalUSD.toFixed(2)}`,
        usdTotal: totalUSD,
        rowUSD: 0,
        rowCOP: 0,
        rowBs: 0,
        creditUSD: totalUSD,
        isCancelled: false,
        isCredit: true,
      };
    }

    const history = Array.isArray(order.paymentHistory) ? order.paymentHistory : [];
    const hasChanges = history.some(
      (p) =>
        p.entryType === 'change' ||
        (Number(p.changeGivenUSD) || 0) > 0 ||
        (Number(p.changeGivenCOP) || 0) > 0 ||
        (Number(p.changeGivenBs) || 0) > 0
    );
    const realPaidRows = history.filter(
      (p) =>
        p.entryType !== 'change' &&
        ((Number(p.amountPaidUSD) || 0) > 0 ||
          (Number(p.cashTenderedUSD) || 0) > 0 ||
          (Number(p.cashTenderedCOP) || 0) > 0 ||
          (Number(p.cashTenderedBs) || 0) > 0)
    );

    if (realPaidRows.length > 0) {
      const methods = Array.from(new Set(realPaidRows.map((p) => p.paymentMethod).filter(Boolean)));
      const currencies = new Set<'USD' | 'COP' | 'Bs'>();
      let rowUSD = 0;
      let rowCOP = 0;
      let rowBs = 0;

      for (const p of realPaidRows) {
        const curr = this.paymentCurrency(p.paymentMethod);
        currencies.add(curr);
        const cRate = Number(p.copRate) || copRateOrd;
        const bRate = Number(p.bsRate) || bsRateOrd;
        const paidU = Number(p.amountPaidUSD) || 0;
        const tenderU = Number(p.cashTenderedUSD) || 0;
        const tenderC = Number(p.cashTenderedCOP) || 0;
        const tenderB = Number(p.cashTenderedBs) || 0;

        if (curr === 'COP') {
          rowCOP += !hasChanges && tenderC > 0 ? tenderC : roundCOP(paidU * cRate);
        } else if (curr === 'Bs') {
          rowBs += !hasChanges && tenderB > 0 ? tenderB : Number((paidU * bRate).toFixed(2));
        } else {
          rowUSD += paidU > 0 ? paidU : tenderU;
        }
      }

      const currencyLabel = currencies.size === 1 ? Array.from(currencies)[0] : 'MIXTO';
      const parts: string[] = [];
      if (rowUSD > 0) parts.push(`$${rowUSD.toFixed(2)} USD`);
      if (rowCOP > 0) parts.push(`${Math.round(rowCOP).toLocaleString('en-US')} COP`);
      if (rowBs > 0) parts.push(`${rowBs.toFixed(2)} Bs`);

      return {
        methodLabel: methods.join(' + ') || order.paymentMethod || 'Sin método',
        currencyLabel,
        nativeText: parts.join(' + ') || `$${totalUSD.toFixed(2)} USD`,
        usdTotal: totalUSD,
        rowUSD,
        rowCOP,
        rowBs,
        creditUSD: 0,
        isCancelled: false,
        isCredit: false,
      };
    }

    const fallbackMethod = order.paymentMethod || (order.paymentStatus === 'pagado' ? 'Pagada' : 'Pendiente');
    const fallbackCurr = order.paymentMethod ? this.paymentCurrency(order.paymentMethod) : 'USD';
    let rowUSD = 0;
    let rowCOP = 0;
    let rowBs = 0;
    let nativeText = `$${totalUSD.toFixed(2)} USD`;

    if (fallbackCurr === 'COP') {
      rowCOP = roundCOP(totalUSD * copRateOrd);
      nativeText = `${Math.round(rowCOP).toLocaleString('en-US')} COP`;
    } else if (fallbackCurr === 'Bs') {
      rowBs = Number((totalUSD * bsRateOrd).toFixed(2));
      nativeText = `${rowBs.toFixed(2)} Bs`;
    } else {
      rowUSD = totalUSD;
    }

    return {
      methodLabel: fallbackMethod,
      currencyLabel: fallbackCurr,
      nativeText,
      usdTotal: totalUSD,
      rowUSD,
      rowCOP,
      rowBs,
      creditUSD: 0,
      isCancelled: false,
      isCredit: false,
    };
  }

  // 10. Listado Compacto de Búsqueda de Comandas (Sin ítems, optimizado para impresión y PDF)
  generateHistoricalOrdersSearchReport(
    orders: Order[],
    filters: {
      from?: string;
      to?: string;
      orderNumber?: string;
      search?: string;
      type?: string;
      paymentMethod?: string;
      paymentStatus?: string;
    },
    exchangeRates: ExchangeRates
  ) {
    const sortedOrders = [...orders].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );

    const filterChips: string[] = [];
    if (filters.from) filterChips.push(`Desde: ${this.reportDate(filters.from)}`);
    if (filters.to) filterChips.push(`Hasta: ${this.reportDate(filters.to)}`);
    if (filters.type && filters.type !== 'all') filterChips.push(`Servicio: ${filters.type.toUpperCase()}`);
    if (filters.paymentMethod && filters.paymentMethod !== 'all') filterChips.push(`Método: ${filters.paymentMethod}`);
    if (filters.paymentStatus && filters.paymentStatus !== 'all') filterChips.push(`Estado: ${filters.paymentStatus.toUpperCase()}`);
    if (filters.orderNumber) filterChips.push(`N° Comanda: ${filters.orderNumber}`);
    if (filters.search) filterChips.push(`Cliente/Ref: ${filters.search}`);

    let totalUSD = 0;
    let totalCOP = 0;
    let totalBs = 0;
    let totalCreditUSD = 0;
    let totalGeneralUSD = 0;
    let validCount = 0;
    let cancelledCount = 0;

    const rowsHtml = sortedOrders.map((ord) => {
      const cleanNum = String(ord.orderNumber || '').replace(/^#+/, '') || '?';
      const summary = this.summarizeOrderForSearchReport(ord, exchangeRates);

      if (summary.isCancelled) {
        cancelledCount += 1;
      } else {
        validCount += 1;
        totalGeneralUSD += summary.usdTotal;
        if (summary.isCredit) {
          totalCreditUSD += summary.creditUSD;
        } else {
          totalUSD += summary.rowUSD;
          totalCOP += summary.rowCOP;
          totalBs += summary.rowBs;
        }
      }

      const currBg =
        summary.currencyLabel === 'USD'
          ? 'background:#dcfce7; color:#166534; border:1px solid #86efac;'
          : summary.currencyLabel === 'COP'
          ? 'background:#e0f2fe; color:#075985; border:1px solid #7dd3fc;'
          : summary.currencyLabel === 'Bs'
          ? 'background:#fef3c7; color:#92400e; border:1px solid #fcd34d;'
          : 'background:#f3e8ff; color:#6b21a8; border:1px solid #d8b4fe;';

      return `
        <tr>
          <td style="padding:3.5px 5px; font-size:9.5px; font-weight:900; color:#0f172a; white-space:nowrap;">#${this.escapeHtml(cleanNum)}</td>
          <td style="padding:3.5px 5px; font-size:9.5px; color:#334155; white-space:nowrap;">${this.escapeHtml(this.reportDate(ord.createdAt))}</td>
          <td style="padding:3.5px 5px; font-size:9.5px; font-weight:700; color:#0f172a;">${this.escapeHtml(summary.methodLabel)}</td>
          <td style="padding:3.5px 5px; font-size:9px; text-align:center;">
            <span style="display:inline-block; padding:1px 5px; border-radius:4px; font-weight:900; ${currBg}">${this.escapeHtml(summary.currencyLabel)}</span>
          </td>
          <td style="padding:3.5px 5px; font-size:9.5px; font-weight:800; color:#0f172a; text-align:right; white-space:nowrap;">${this.escapeHtml(summary.nativeText)}</td>
          <td style="padding:3.5px 5px; font-size:9.5px; font-weight:900; color:#0f172a; text-align:right; white-space:nowrap;">$${summary.usdTotal.toFixed(2)}</td>
        </tr>
      `;
    }).join('');

    const html = `
      <div class="section-title" style="margin-top:0; display:flex; justify-content:space-between; align-items:center;">
        <span>🔍 LISTADO COMPACTO DE BÚSQUEDA DE COMANDAS (${sortedOrders.length})</span>
        <span style="font-size:10px; font-weight:800; color:#475569;">Orden cronológico</span>
      </div>

      <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:7px 10px; margin-bottom:10px; font-size:10px; color:#1e293b;">
        <strong>Filtros aplicados:</strong>
        ${filterChips.length > 0 ? filterChips.map((c) => `<span style="display:inline-block; background:#ffffff; border:1px solid #cbd5e1; border-radius:4px; padding:1px 6px; margin:2px 4px 2px 0; font-weight:700;">${this.escapeHtml(c)}</span>`).join('') : '<span style="font-weight:700;">Todos los registros (sin filtros restrictivos)</span>'}
      </div>

      <table style="margin-bottom:10px;">
        <thead>
          <tr>
            <th style="width:9%; padding:5px;">N°</th>
            <th style="width:21%; padding:5px;">Fecha / Hora</th>
            <th style="width:27%; padding:5px;">Método de Pago</th>
            <th style="width:11%; padding:5px; text-align:center;">Moneda</th>
            <th style="width:19%; padding:5px; text-align:right;">Monto</th>
            <th style="width:13%; padding:5px; text-align:right;">Total USD</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="6" style="text-align:center; padding:14px; font-weight:700; color:#64748b;">No hay comandas en la búsqueda.</td></tr>'}
        </tbody>
      </table>

      <div style="background:#f8fafc; border:1.5px solid #0f172a; border-radius:8px; padding:10px 12px; page-break-inside:avoid;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div style="font-size:10px; color:#334155; font-weight:700; line-height:1.6;">
            <div><strong>Comandas válidas:</strong> ${validCount}${cancelledCount > 0 ? ` &nbsp;|&nbsp; <strong>Canceladas:</strong> ${cancelledCount}` : ''}</div>
            <div>
              ${totalUSD > 0 ? `<span style="margin-right:10px;">💵 <strong>USD:</strong> $${totalUSD.toFixed(2)}</span>` : ''}
              ${totalCOP > 0 ? `<span style="margin-right:10px;">🇨🇴 <strong>COP:</strong> ${Math.round(totalCOP).toLocaleString('en-US')}</span>` : ''}
              ${totalBs > 0 ? `<span style="margin-right:10px;">🇻🇪 <strong>Bs:</strong> ${totalBs.toFixed(2)}</span>` : ''}
              ${totalCreditUSD > 0 ? `<span>🤝 <strong>Crédito:</strong> $${totalCreditUSD.toFixed(2)} USD</span>` : ''}
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:9px; font-weight:900; color:#475569; text-transform:uppercase;">Total General (USD)</div>
            <div style="font-size:17px; font-weight:900; color:#0f172a;">$${totalGeneralUSD.toFixed(2)} USD</div>
          </div>
        </div>
      </div>
    `;

    this.openPrintWindow('Listado_Busqueda_Comandas', html, false);
  }
}

export const reportService = new ReportService();
