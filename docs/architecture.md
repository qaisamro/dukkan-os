# Architecture

dukkan-os is an event-sourced core for a small-shop till. It is deliberately
a library, not an app: you bring the UI, storage and sync transport.

## Modules

| File | Responsibility |
| --- | --- |
| `src/money.js` | Integer minor-unit money for ILS/JOD/USD, string-exact parsing and formatting. No floats. |
| `src/store.js` | `Store` + `Cart`: catalog, checkout, tab ledger, Z-report, event log. |
| `src/receipt.js` | Arabic/English plain-text receipts for thermal printers. |
| `index.d.ts` | TypeScript declarations for the whole public API. |
| `demo/index.html` | Self-contained RTL Arabic demo (localStorage persistence). |

## Event sourcing

Every mutation appends one event to an in-memory log and folds it into
state:

```
product.added · product.priceChanged · stock.adjusted
customer.added · sale.completed · tab.payment
```

State is a pure fold over the log, which gives three properties a shop
till needs:

1. **Offline-first** — selling never waits for a network. Persist
   `store.exportEvents()` wherever you like (localStorage, IndexedDB,
   SQLite, a file).
2. **Sync queue** — `store.pendingSync()` returns unacknowledged events in
   order; ship them to your server, then `store.markSynced(seq)`.
3. **Replay** — `Store.fromEvents(events)` rebuilds identical state,
   including id counters, so a restored till never reuses a sale number.

Validation (stock levels, tendered cash, tab overpayment, duplicate
barcodes) happens *before* an event is appended, so the log only ever
contains facts that were legal at the time.

## Money

Amounts are integer minor units everywhere: agorot for ILS, cents for USD,
fils for JOD (1000 per dinar). `parseMoney` uses string arithmetic, so
`"0.1"` is exactly 10 minor units. Cross-currency arithmetic throws;
conversion needs a rate only the shop can supply.

## Tab ledger (دفتر الديون)

A `tab` checkout charges the customer; `payTab` records repayments
(cash/card). Balances, per-customer ledgers with running totals, and total
outstanding debt are all derived from the same event log — the paper
notebook, but it cannot lose a page.

## Day close

`zReport(date)` aggregates sales by payment method, profit, tab repayments
and the cash that should physically be in the drawer.
`closeDay({ countedCashMinor })` compares counted vs expected and reports
the variance.
