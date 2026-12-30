// A fictional neighborhood shop day, fully offline.
import { Store, formatMoney, receiptText } from '../src/index.js';

const store = new Store({ currency: 'ILS', lowStockThreshold: 5 });

store.addProduct({ barcode: '7290001', name: 'Milk 1L', nameAr: 'حليب 1 لتر', priceMinor: 650, costMinor: 500, stock: 20 });
store.addProduct({ barcode: '7290002', name: 'Bread', nameAr: 'خبز', priceMinor: 400, costMinor: 300, stock: 3 });
store.addProduct({ barcode: '7290003', name: 'Eggs 30', nameAr: 'بيض 30', priceMinor: 2200, costMinor: 1800, stock: 10 });

const customer = store.addCustomer({ name: 'Abu Samer (fictional)' });

// Cash sale with change
const cashSale = store.checkout(
  store.createCart().add('7290001', 2).add('7290002'),
  { payment: 'cash', tenderedMinor: 2000 },
);
console.log(receiptText(cashSale, { lang: 'ar', shopName: 'دكان الحي (تجريبي)' }));
console.log('');

// Tab sale (دفتر الديون), then a partial repayment
store.checkout(store.createCart().add('7290003'), { payment: 'tab', customerId: customer.id });
store.payTab(customer.id, 1000);
console.log(`Tab balance for ${customer.name}: ${formatMoney(store.customerBalance(customer.id), 'ILS', 'ar')}`);

// Low stock + day close
console.log('Low stock:', store.lowStock().map((p) => `${p.nameAr} (${p.stock})`).join(', '));
const close = store.closeDay({ countedCashMinor: 1700 + 1000 });
console.log(`Z-report: ${close.salesCount} sales, net ${formatMoney(close.netMinor)}, profit ${formatMoney(close.profitMinor)}, cash expected ${formatMoney(close.cashExpectedMinor)}, variance ${close.varianceMinor}`);

// Offline sync queue: ship pending events, then mark them synced
const pending = store.pendingSync();
console.log(`Pending sync events: ${pending.length}`);
store.markSynced(pending.at(-1).seq);
console.log(`After sync ack, pending: ${store.pendingSync().length}`);

// Replay rebuilds the same shop from the log alone
const rebuilt = Store.fromEvents(store.exportEvents());
console.log(`Replay check: products=${rebuilt.listProducts().length}, sales=${rebuilt.listSales().length}, outstanding=${formatMoney(rebuilt.totalOutstandingMinor())}`);
