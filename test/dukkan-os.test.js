import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  Store, money, addMoney, subtractMoney, multiplyMoney,
  parseMoney, formatMoney, receiptText,
} from '../src/index.js';

const fixedNow = () => '2026-12-30T10:00:00.000Z';

function seededStore() {
  const store = new Store({ now: fixedNow });
  store.addProduct({ barcode: '7290001', name: 'Milk 1L', nameAr: 'حليب 1 لتر', priceMinor: 650, costMinor: 500, stock: 20 });
  store.addProduct({ barcode: '7290002', name: 'Bread', nameAr: 'خبز', priceMinor: 400, costMinor: 300, stock: 3 });
  store.addProduct({ barcode: '7290003', name: 'Eggs 30', nameAr: 'بيض 30', priceMinor: 2200, costMinor: 1800, stock: 10 });
  return store;
}

// ---- money ---------------------------------------------------------------

test('money rejects floats and unknown currencies', () => {
  assert.throws(() => money(10.5), TypeError);
  assert.throws(() => money(100, 'EUR'), RangeError);
});

test('money arithmetic is integer-exact and currency-checked', () => {
  assert.equal(addMoney(money(650), money(400)).amountMinor, 1050);
  assert.equal(subtractMoney(money(1000), money(1)).amountMinor, 999);
  assert.equal(multiplyMoney(money(333), 3).amountMinor, 999);
  assert.throws(() => addMoney(money(1, 'ILS'), money(1, 'USD')), TypeError);
});

test('parseMoney uses string arithmetic, JOD has 3 decimals', () => {
  assert.equal(parseMoney('12.50', 'ILS').amountMinor, 1250);
  assert.equal(parseMoney('1.250', 'JOD').amountMinor, 1250);
  assert.equal(parseMoney('0.1', 'USD').amountMinor, 10);
  assert.equal(parseMoney('-3', 'ILS').amountMinor, -300);
  assert.throws(() => parseMoney('1.234', 'ILS'), RangeError);
  assert.throws(() => parseMoney('abc'), TypeError);
});

test('formatMoney groups thousands and localizes', () => {
  assert.equal(formatMoney(123456, 'ILS'), '₪1,234.56');
  assert.equal(formatMoney(1250, 'JOD'), 'د.أ1.250');
  assert.equal(formatMoney(-500, 'USD'), '-$5.00');
  assert.equal(formatMoney(650, 'ILS', 'ar'), '6.50 شيكل');
});

// ---- catalog -------------------------------------------------------------

test('addProduct validates and indexes barcodes', () => {
  const store = seededStore();
  assert.equal(store.findProduct('7290001').name, 'Milk 1L');
  assert.equal(store.findProduct('nope'), null);
  assert.throws(() => store.addProduct({ barcode: '7290001', name: 'X', priceMinor: 1 }), /Duplicate barcode/);
  assert.throws(() => store.addProduct({ name: 'X', priceMinor: 1.5 }), TypeError);
  assert.throws(() => store.addProduct({ name: 'X', priceMinor: -1 }), RangeError);
});

test('search matches English, Arabic and barcode', () => {
  const store = seededStore();
  assert.equal(store.searchProducts('milk').length, 1);
  assert.equal(store.searchProducts('خبز').length, 1);
  assert.equal(store.searchProducts('7290003').length, 1);
  assert.equal(store.searchProducts('').length, 3);
});

test('adjustStock and lowStock alerts', () => {
  const store = seededStore();
  assert.deepEqual(store.lowStock(5).map((p) => p.name), ['Bread']);
  store.adjustStock(store.findProduct('7290002').id, 10, 'delivery');
  assert.equal(store.lowStock(5).length, 0);
  assert.throws(() => store.adjustStock(store.findProduct('7290002').id, -99), RangeError);
});

test('inventory value at cost and retail', () => {
  const store = seededStore();
  const v = store.inventoryValueMinor();
  assert.equal(v.costMinor, 500 * 20 + 300 * 3 + 1800 * 10);
  assert.equal(v.retailMinor, 650 * 20 + 400 * 3 + 2200 * 10);
});

// ---- cart & checkout -----------------------------------------------------

test('cart totals include profit and discount', () => {
  const store = seededStore();
  const cart = store.createCart().add('7290001', 2).add('7290002');
  const totals = cart.totals(100);
  assert.equal(totals.subtotalMinor, 1700);
  assert.equal(totals.totalMinor, 1600);
  assert.equal(totals.profitMinor, 150 * 2 + 100 - 100);
  assert.throws(() => cart.totals(99999), RangeError);
});

test('cash checkout decrements stock and computes change', () => {
  const store = seededStore();
  const cart = store.createCart().add('7290001', 2);
  const sale = store.checkout(cart, { payment: 'cash', tenderedMinor: 2000 });
  assert.equal(sale.totalMinor, 1300);
  assert.equal(sale.changeMinor, 700);
  assert.equal(store.findProduct('7290001').stock, 18);
  assert.equal(cart.isEmpty, true);
});

test('checkout rejects insufficient stock, tender and empty cart', () => {
  const store = seededStore();
  assert.throws(() => store.checkout(store.createCart()), /empty cart/);
  assert.throws(
    () => store.checkout(store.createCart().add('7290002', 99)),
    /Insufficient stock/,
  );
  assert.throws(
    () => store.checkout(store.createCart().add('7290001'), { tenderedMinor: 100 }),
    RangeError,
  );
  // failed checkouts must not decrement stock or record sales
  assert.equal(store.findProduct('7290002').stock, 3);
  assert.equal(store.listSales().length, 0);
});

test('card checkout records payment without tender', () => {
  const store = seededStore();
  const sale = store.checkout(store.createCart().add('7290003'), { payment: 'card' });
  assert.equal(sale.payment, 'card');
  assert.equal(sale.changeMinor, 0);
});

// ---- tab ledger ----------------------------------------------------------

test('tab checkout charges the customer ledger', () => {
  const store = seededStore();
  const customer = store.addCustomer({ name: 'Abu Samer (fictional)' });
  const sale = store.checkout(store.createCart().add('7290003'), {
    payment: 'tab', customerId: customer.id,
  });
  assert.equal(sale.payment, 'tab');
  assert.equal(store.customerBalance(customer.id), 2200);
  assert.equal(store.totalOutstandingMinor(), 2200);
});

test('tab checkout requires a known customer', () => {
  const store = seededStore();
  assert.throws(
    () => store.checkout(store.createCart().add('7290001'), { payment: 'tab' }),
    /requires customerId/,
  );
  assert.throws(
    () => store.checkout(store.createCart().add('7290001'), { payment: 'tab', customerId: 'ghost' }),
    /Unknown customer/,
  );
});

test('tab payments reduce balance and cannot overpay', () => {
  const store = seededStore();
  const c = store.addCustomer({ name: 'Um Layla (fictional)' });
  store.checkout(store.createCart().add('7290003'), { payment: 'tab', customerId: c.id });
  const result = store.payTab(c.id, 1000);
  assert.equal(result.balanceMinor, 1200);
  assert.throws(() => store.payTab(c.id, 1201), RangeError);
  store.payTab(c.id, 1200, { method: 'card' });
  assert.equal(store.customerBalance(c.id), 0);
});

test('tab ledger shows running balance', () => {
  const store = seededStore();
  const c = store.addCustomer({ name: 'Fictional Customer' });
  store.checkout(store.createCart().add('7290001'), { payment: 'tab', customerId: c.id });
  store.checkout(store.createCart().add('7290002'), { payment: 'tab', customerId: c.id });
  store.payTab(c.id, 500);
  const ledger = store.tabLedger(c.id);
  assert.deepEqual(ledger.map((e) => e.balanceAfterMinor), [650, 1050, 550]);
  assert.deepEqual(ledger.map((e) => e.kind), ['charge', 'charge', 'payment']);
});

// ---- Z-report ------------------------------------------------------------

test('zReport aggregates the day by payment method', () => {
  const store = seededStore();
  const c = store.addCustomer({ name: 'Fictional' });
  store.checkout(store.createCart().add('7290001', 2), { payment: 'cash', tenderedMinor: 2000 });
  store.checkout(store.createCart().add('7290003'), { payment: 'card' });
  store.checkout(store.createCart().add('7290002'), { payment: 'tab', customerId: c.id });
  store.payTab(c.id, 400, { method: 'cash' });
  const z = store.zReport('2026-12-30');
  assert.equal(z.salesCount, 3);
  assert.equal(z.netMinor, 1300 + 2200 + 400);
  assert.equal(z.byPayment.cash, 1300);
  assert.equal(z.byPayment.card, 2200);
  assert.equal(z.byPayment.tab, 400);
  assert.equal(z.cashExpectedMinor, 1300 + 400);
  assert.equal(z.profitMinor, 300 + 400 + 100);
  assert.equal(z.outstandingTabMinor, 0);
});

test('zReport for another day is empty', () => {
  const store = seededStore();
  store.checkout(store.createCart().add('7290001'));
  const z = store.zReport('2026-12-29');
  assert.equal(z.salesCount, 0);
  assert.equal(z.cashExpectedMinor, 0);
});

test('closeDay reports drawer variance', () => {
  const store = seededStore();
  store.checkout(store.createCart().add('7290001', 2), { tenderedMinor: 2000 });
  const balanced = store.closeDay({ countedCashMinor: 1300, date: '2026-12-30' });
  assert.equal(balanced.balanced, true);
  const short = store.closeDay({ countedCashMinor: 1250, date: '2026-12-30' });
  assert.equal(short.varianceMinor, -50);
  assert.equal(short.balanced, false);
});

// ---- offline event log ---------------------------------------------------

test('event log replays to identical state', () => {
  const store = seededStore();
  const c = store.addCustomer({ name: 'Fictional' });
  store.checkout(store.createCart().add('7290001', 2), { tenderedMinor: 2000 });
  store.checkout(store.createCart().add('7290003'), { payment: 'tab', customerId: c.id });
  store.payTab(c.id, 500);
  store.adjustStock(store.findProduct('7290002').id, 7, 'delivery');

  const rebuilt = Store.fromEvents(store.exportEvents(), { now: fixedNow });
  assert.deepEqual(rebuilt.listProducts(), store.listProducts());
  assert.deepEqual(rebuilt.listSales(), store.listSales());
  assert.equal(rebuilt.customerBalance(c.id), store.customerBalance(c.id));
  assert.deepEqual(rebuilt.zReport('2026-12-30'), store.zReport('2026-12-30'));
});

test('sync queue tracks pending events until marked', () => {
  const store = seededStore();
  const pending = store.pendingSync();
  assert.equal(pending.length, 3);
  assert.equal(store.markSynced(2), 2);
  assert.deepEqual(store.pendingSync().map((e) => e.seq), [3]);
  store.checkout(store.createCart().add('7290001'));
  assert.deepEqual(store.pendingSync().map((e) => e.seq), [3, 4]);
  assert.equal(store.markSynced(4), 2);
  assert.equal(store.pendingSync().length, 0);
});

test('replayed store keeps generating fresh ids', () => {
  const store = seededStore();
  store.checkout(store.createCart().add('7290001'));
  const rebuilt = Store.fromEvents(store.exportEvents(), { now: fixedNow });
  const sale = rebuilt.checkout(rebuilt.createCart().add('7290001'));
  assert.equal(sale.id, 'sale-2');
  const product = rebuilt.addProduct({ name: 'Tea', priceMinor: 900, stock: 5 });
  assert.equal(product.id, 'prod-4');
});

// ---- receipts ------------------------------------------------------------

test('Arabic receipt contains items, total and change', () => {
  const store = seededStore();
  const sale = store.checkout(store.createCart().add('7290001', 2), { tenderedMinor: 2000 });
  const text = receiptText(sale, { lang: 'ar', shopName: 'دكان الحي' });
  assert.match(text, /دكان الحي/);
  assert.match(text, /حليب 1 لتر x2/);
  assert.match(text, /الإجمالي: 13\.00 شيكل/);
  assert.match(text, /الباقي: 7\.00 شيكل/);
});

test('English tab receipt names the debt ledger', () => {
  const store = seededStore();
  const c = store.addCustomer({ name: 'Fictional Customer' });
  const sale = store.checkout(store.createCart().add('7290002'), { payment: 'tab', customerId: c.id });
  const text = receiptText(sale, { lang: 'en', customerName: c.name });
  assert.match(text, /On tab \(debt ledger\)/);
  assert.match(text, /Total: ₪4\.00/);
});

// ---- currencies ----------------------------------------------------------

test('JOD store keeps 3-decimal amounts exact end to end', () => {
  const store = new Store({ currency: 'JOD', now: fixedNow });
  store.addProduct({ barcode: '1', name: 'Coffee', priceMinor: 1250, costMinor: 900, stock: 5 });
  const sale = store.checkout(store.createCart().add('1', 3), { tenderedMinor: 5000 });
  assert.equal(sale.totalMinor, 3750);
  assert.equal(sale.changeMinor, 1250);
  assert.match(receiptText(sale, { lang: 'en' }), /د\.أ3\.750/);
});
