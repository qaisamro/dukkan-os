# dukkan-os

[![CI](https://github.com/qaisamro/dukkan-os/actions/workflows/ci.yml/badge.svg)](https://github.com/qaisamro/dukkan-os/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Offline-first Arabic point-of-sale and inventory core for small shops.**
Barcodes, cash/card/tab checkout, the customer debt ledger (دفتر الديون),
daily Z-report, and an append-only event log that syncs when the internet
comes back. Zero dependencies, plain ESM JavaScript with TypeScript
declarations, Node >= 18.

![dukkan-os](docs/demo.svg)

[العربية](README.ar.md) · [Architecture](docs/architecture.md) · [Demo](https://qaisamro.github.io/dukkan-os/demo/)

## Why

Small neighborhood shops run on three things: a till, a stock shelf, and a
paper notebook of who owes what. dukkan-os is that notebook plus the till,
as a library you can embed in a web, desktop or mobile app — and it keeps
working when the connection drops, because every sale is an event in a
local log first and a sync payload second.

## Features

- **Catalog** — products with barcodes, Arabic/English names and search,
  cost vs price, stock levels, low-stock alerts, inventory valuation.
- **Checkout** — cart with discounts and profit per line; payment by
  **cash** (tendered + change), **card**, or **tab** (on the customer's
  debt ledger). Stock is decremented atomically; overselling is rejected.
- **دفتر الديون** — customer tab ledger with charges, partial repayments,
  running balances and total outstanding debt.
- **Z-report** — daily sales by payment method, profit, tab repayments,
  expected drawer cash, and day-close variance vs counted cash.
- **Receipts** — plain-text Arabic/English receipts for thermal printers.
- **Offline event log** — append-only events, `pendingSync()` /
  `markSynced()` queue semantics, and `Store.fromEvents()` full replay.
- **Exact money** — integer minor units for ILS, JOD (3 decimals) and USD.
  No floats anywhere near an amount.

## Quick start

```js
import { Store, formatMoney, receiptText } from 'dukkan-os';

const store = new Store({ currency: 'ILS' });

store.addProduct({
  barcode: '7290001', name: 'Milk 1L', nameAr: 'حليب 1 لتر',
  priceMinor: 650, costMinor: 500, stock: 20, // ₪6.50, cost ₪5.00
});

const sale = store.checkout(
  store.createCart().add('7290001', 2),
  { payment: 'cash', tenderedMinor: 2000 },
);
console.log(receiptText(sale, { lang: 'ar', shopName: 'دكان الحي' }));

// On tab (دفتر الديون)
const customer = store.addCustomer({ name: 'Abu Samer' });
store.checkout(store.createCart().add('7290001'), { payment: 'tab', customerId: customer.id });
store.payTab(customer.id, 300);
console.log(formatMoney(store.customerBalance(customer.id), 'ILS', 'ar')); // 3.50 شيكل

// Day close
const close = store.closeDay({ countedCashMinor: 1600 });
console.log(close.cashExpectedMinor, close.varianceMinor, close.balanced);

// Offline sync
const pending = store.pendingSync();       // ship these to your server…
store.markSynced(pending.at(-1).seq);      // …then acknowledge
const rebuilt = Store.fromEvents(store.exportEvents()); // identical state
```

Run the full example:

```bash
npm run example
npm test
```

Open the [live demo](https://qaisamro.github.io/dukkan-os/demo/) in a browser for a self-contained RTL Arabic demo
till with localStorage persistence — no build step, works offline.

## Design notes

State is a pure fold over the event log; validation happens before an
event is appended, so the log only contains legal facts. See
[docs/architecture.md](docs/architecture.md).

## License

MIT © Qais Ahmad Amro
