// Plain-text receipts (thermal-printer friendly) in Arabic or English.

import { formatMoney } from './money.js';

const LABELS = {
  ar: {
    receipt: 'فاتورة بيع', sale: 'رقم العملية', date: 'التاريخ',
    subtotal: 'المجموع', discount: 'الخصم', total: 'الإجمالي',
    payment: 'طريقة الدفع', tendered: 'المستلم', change: 'الباقي',
    thanks: 'شكراً لزيارتكم', tab: 'على الحساب (دفتر الديون)',
    cash: 'نقداً', card: 'بطاقة',
  },
  en: {
    receipt: 'Sales receipt', sale: 'Sale', date: 'Date',
    subtotal: 'Subtotal', discount: 'Discount', total: 'Total',
    payment: 'Payment', tendered: 'Tendered', change: 'Change',
    thanks: 'Thank you for shopping', tab: 'On tab (debt ledger)',
    cash: 'Cash', card: 'Card',
  },
};

/**
 * Render a sale (as returned by store.checkout) as a text receipt.
 * options: { lang: 'ar'|'en', shopName, customerName, width }
 */
export function receiptText(sale, { lang = 'ar', shopName = 'Dukkan', customerName = null, width = 32 } = {}) {
  const t = LABELS[lang] ?? LABELS.en;
  const money = (minor) => formatMoney(minor, sale.currency ?? 'ILS', lang);
  const line = '-'.repeat(width);
  const rows = [shopName, t.receipt, line, `${t.sale}: ${sale.id}`, `${t.date}: ${sale.at ?? ''}`];
  if (customerName) rows.push(`${lang === 'ar' ? 'الزبون' : 'Customer'}: ${customerName}`);
  rows.push(line);
  for (const l of sale.lines) {
    const name = lang === 'ar' && l.nameAr ? l.nameAr : l.name;
    rows.push(`${name} x${l.quantity}`);
    rows.push(`  ${money(l.unitPriceMinor)}  =  ${money(l.lineTotalMinor)}`);
  }
  rows.push(line);
  rows.push(`${t.subtotal}: ${money(sale.subtotalMinor)}`);
  if (sale.discountMinor > 0) rows.push(`${t.discount}: -${money(sale.discountMinor)}`);
  rows.push(`${t.total}: ${money(sale.totalMinor)}`);
  rows.push(`${t.payment}: ${t[sale.payment] ?? sale.payment}`);
  if (sale.payment === 'cash' && sale.tenderedMinor !== null && sale.tenderedMinor !== undefined) {
    rows.push(`${t.tendered}: ${money(sale.tenderedMinor)}`);
    rows.push(`${t.change}: ${money(sale.changeMinor ?? 0)}`);
  }
  rows.push(line, t.thanks);
  return rows.join('\n');
}
