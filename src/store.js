// Event-sourced offline-first shop core.
//
// Every mutation is an append-only event in a local log. State is a pure
// fold over that log, so a shop can work fully offline, then sync by
// shipping pending events to a server (or another till) and replaying.
// `Store.fromEvents(store.exportEvents())` rebuilds identical state.

import { assertMinor, currencyOf } from './money.js';

export const PAYMENT_METHODS = Object.freeze(['cash', 'card', 'tab']);

function assertNonNegativeMinor(value, label) {
  assertMinor(value, label);
  if (value < 0) throw new RangeError(`${label} must be >= 0, got ${value}`);
  return value;
}

function assertQty(value, label = 'quantity') {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive integer, got ${value}`);
  }
  return value;
}

export class Cart {
  #store;
  #lines = new Map(); // productId -> qty

  constructor(store) {
    this.#store = store;
  }

  add(barcodeOrId, quantity = 1) {
    assertQty(quantity);
    const product = this.#store.findProduct(barcodeOrId);
    if (!product) throw new Error(`Unknown product: ${barcodeOrId}`);
    this.#lines.set(product.id, (this.#lines.get(product.id) ?? 0) + quantity);
    return this;
  }

  setQuantity(barcodeOrId, quantity) {
    const product = this.#store.findProduct(barcodeOrId);
    if (!product) throw new Error(`Unknown product: ${barcodeOrId}`);
    if (quantity === 0) this.#lines.delete(product.id);
    else {
      assertQty(quantity);
      this.#lines.set(product.id, quantity);
    }
    return this;
  }

  remove(barcodeOrId) {
    const product = this.#store.findProduct(barcodeOrId);
    if (product) this.#lines.delete(product.id);
    return this;
  }

  clear() {
    this.#lines.clear();
    return this;
  }

  get isEmpty() {
    return this.#lines.size === 0;
  }

  /** Priced lines with integer minor-unit totals. */
  lines() {
    return [...this.#lines.entries()].map(([productId, quantity]) => {
      const p = this.#store.getProduct(productId);
      return {
        productId,
        barcode: p.barcode,
        name: p.name,
        nameAr: p.nameAr,
        quantity,
        unitPriceMinor: p.priceMinor,
        unitCostMinor: p.costMinor,
        lineTotalMinor: p.priceMinor * quantity,
        lineProfitMinor: (p.priceMinor - p.costMinor) * quantity,
      };
    });
  }

  totals(discountMinor = 0) {
    assertNonNegativeMinor(discountMinor, 'discountMinor');
    const lines = this.lines();
    const subtotalMinor = lines.reduce((s, l) => s + l.lineTotalMinor, 0);
    if (discountMinor > subtotalMinor) throw new RangeError('discountMinor exceeds cart subtotal');
    return {
      itemCount: lines.reduce((s, l) => s + l.quantity, 0),
      subtotalMinor,
      discountMinor,
      totalMinor: subtotalMinor - discountMinor,
      profitMinor: lines.reduce((s, l) => s + l.lineProfitMinor, 0) - discountMinor,
    };
  }
}

export class Store {
  #events = [];
  #products = new Map();
  #barcodeIndex = new Map();
  #customers = new Map();
  #sales = [];
  #tabEntries = []; // {customerId, kind: 'charge'|'payment', amountMinor, method?, saleId?, at}
  #counters = { product: 0, customer: 0, sale: 0 };
  #now;

  constructor({ currency = 'ILS', lowStockThreshold = 5, now = () => new Date().toISOString() } = {}) {
    currencyOf(currency);
    this.currency = currency;
    this.lowStockThreshold = lowStockThreshold;
    this.#now = now;
  }

  // ---- event log -------------------------------------------------------

  #append(type, payload, at) {
    const event = { seq: this.#events.length + 1, type, at: at ?? this.#now(), payload, synced: false };
    this.#apply(event);
    this.#events.push(event);
    return event;
  }

  #apply(event) {
    const p = event.payload;
    switch (event.type) {
      case 'product.added': {
        this.#products.set(p.id, { ...p });
        if (p.barcode) this.#barcodeIndex.set(p.barcode, p.id);
        this.#counters.product = Math.max(this.#counters.product, numericSuffix(p.id, 'prod-'));
        break;
      }
      case 'product.priceChanged': {
        const product = this.#mustProduct(p.id);
        if (p.priceMinor !== undefined) product.priceMinor = p.priceMinor;
        if (p.costMinor !== undefined) product.costMinor = p.costMinor;
        break;
      }
      case 'stock.adjusted': {
        this.#mustProduct(p.id).stock += p.delta;
        break;
      }
      case 'customer.added': {
        this.#customers.set(p.id, { ...p });
        this.#counters.customer = Math.max(this.#counters.customer, numericSuffix(p.id, 'cust-'));
        break;
      }
      case 'sale.completed': {
        for (const line of p.lines) this.#mustProduct(line.productId).stock -= line.quantity;
        this.#sales.push({ ...p, at: event.at });
        this.#counters.sale = Math.max(this.#counters.sale, numericSuffix(p.id, 'sale-'));
        if (p.payment === 'tab') {
          this.#tabEntries.push({
            customerId: p.customerId, kind: 'charge', amountMinor: p.totalMinor,
            saleId: p.id, at: event.at,
          });
        }
        break;
      }
      case 'tab.payment': {
        this.#tabEntries.push({
          customerId: p.customerId, kind: 'payment', amountMinor: p.amountMinor,
          method: p.method, at: event.at,
        });
        break;
      }
      default:
        throw new Error(`Unknown event type: ${event.type}`);
    }
  }

  /** Deep-copied event log, safe to persist (localStorage/IndexedDB/file). */
  exportEvents() {
    return structuredClone(this.#events);
  }

  /** Events not yet acknowledged by a sync target, in order. */
  pendingSync() {
    return structuredClone(this.#events.filter((e) => !e.synced));
  }

  /** Mark events up to and including `seq` as synced. Returns count marked. */
  markSynced(upToSeq) {
    let marked = 0;
    for (const e of this.#events) {
      if (e.seq <= upToSeq && !e.synced) {
        e.synced = true;
        marked += 1;
      }
    }
    return marked;
  }

  /** Rebuild a store by replaying an exported event log. */
  static fromEvents(events, options = {}) {
    const store = new Store(options);
    for (const event of events) {
      store.#apply(structuredClone(event));
      store.#events.push(structuredClone(event));
    }
    return store;
  }

  // ---- catalog ---------------------------------------------------------

  addProduct({ id, barcode = null, name, nameAr = null, priceMinor, costMinor = 0, stock = 0 } = {}) {
    if (!name || typeof name !== 'string') throw new TypeError('product name is required');
    assertNonNegativeMinor(priceMinor, 'priceMinor');
    assertNonNegativeMinor(costMinor, 'costMinor');
    if (!Number.isSafeInteger(stock) || stock < 0) throw new RangeError(`stock must be a non-negative integer, got ${stock}`);
    const productId = id ?? `prod-${this.#counters.product + 1}`;
    if (this.#products.has(productId)) throw new Error(`Duplicate product id: ${productId}`);
    if (barcode && this.#barcodeIndex.has(barcode)) throw new Error(`Duplicate barcode: ${barcode}`);
    this.#append('product.added', { id: productId, barcode, name, nameAr, priceMinor, costMinor, stock });
    return this.getProduct(productId);
  }

  changePrice(id, { priceMinor, costMinor } = {}) {
    this.#mustProduct(id);
    if (priceMinor !== undefined) assertNonNegativeMinor(priceMinor, 'priceMinor');
    if (costMinor !== undefined) assertNonNegativeMinor(costMinor, 'costMinor');
    this.#append('product.priceChanged', { id, priceMinor, costMinor });
    return this.getProduct(id);
  }

  adjustStock(id, delta, reason = null) {
    const product = this.#mustProduct(id);
    if (!Number.isSafeInteger(delta) || delta === 0) throw new RangeError(`delta must be a non-zero integer, got ${delta}`);
    if (product.stock + delta < 0) throw new RangeError(`Stock for ${id} would go negative (${product.stock} + ${delta})`);
    this.#append('stock.adjusted', { id, delta, reason });
    return this.getProduct(id);
  }

  #mustProduct(id) {
    const p = this.#products.get(id);
    if (!p) throw new Error(`Unknown product id: ${id}`);
    return p;
  }

  getProduct(id) {
    return { ...this.#mustProduct(id) };
  }

  findProduct(barcodeOrId) {
    const byId = this.#products.get(barcodeOrId);
    if (byId) return { ...byId };
    const id = this.#barcodeIndex.get(barcodeOrId);
    return id ? { ...this.#products.get(id) } : null;
  }

  listProducts() {
    return [...this.#products.values()].map((p) => ({ ...p }));
  }

  searchProducts(query) {
    const q = String(query).trim().toLowerCase();
    if (!q) return this.listProducts();
    return this.listProducts().filter(
      (p) => p.name.toLowerCase().includes(q)
        || (p.nameAr && p.nameAr.includes(q))
        || (p.barcode && p.barcode.includes(q)),
    );
  }

  lowStock(threshold = this.lowStockThreshold) {
    return this.listProducts()
      .filter((p) => p.stock <= threshold)
      .sort((a, b) => a.stock - b.stock);
  }

  inventoryValueMinor() {
    return this.listProducts().reduce(
      (acc, p) => ({
        costMinor: acc.costMinor + p.costMinor * p.stock,
        retailMinor: acc.retailMinor + p.priceMinor * p.stock,
      }),
      { costMinor: 0, retailMinor: 0 },
    );
  }

  // ---- customers & tab ledger (دفتر الديون) ----------------------------

  addCustomer({ id, name, phone = null } = {}) {
    if (!name || typeof name !== 'string') throw new TypeError('customer name is required');
    const customerId = id ?? `cust-${this.#counters.customer + 1}`;
    if (this.#customers.has(customerId)) throw new Error(`Duplicate customer id: ${customerId}`);
    this.#append('customer.added', { id: customerId, name, phone });
    return { ...this.#customers.get(customerId) };
  }

  getCustomer(id) {
    const c = this.#customers.get(id);
    if (!c) throw new Error(`Unknown customer id: ${id}`);
    return { ...c };
  }

  listCustomers() {
    return [...this.#customers.values()].map((c) => ({ ...c, balanceMinor: this.customerBalance(c.id) }));
  }

  /** Positive = customer owes the shop. */
  customerBalance(customerId) {
    this.getCustomer(customerId);
    return this.#tabEntries
      .filter((e) => e.customerId === customerId)
      .reduce((sum, e) => sum + (e.kind === 'charge' ? e.amountMinor : -e.amountMinor), 0);
  }

  tabLedger(customerId) {
    this.getCustomer(customerId);
    let running = 0;
    return this.#tabEntries
      .filter((e) => e.customerId === customerId)
      .map((e) => {
        running += e.kind === 'charge' ? e.amountMinor : -e.amountMinor;
        return { ...e, balanceAfterMinor: running };
      });
  }

  totalOutstandingMinor() {
    return [...this.#customers.keys()].reduce((s, id) => s + this.customerBalance(id), 0);
  }

  payTab(customerId, amountMinor, { method = 'cash' } = {}) {
    this.getCustomer(customerId);
    assertMinor(amountMinor);
    if (amountMinor <= 0) throw new RangeError('tab payment must be positive');
    if (!['cash', 'card'].includes(method)) throw new RangeError(`tab payment method must be cash or card, got ${method}`);
    const balance = this.customerBalance(customerId);
    if (amountMinor > balance) {
      throw new RangeError(`Payment ${amountMinor} exceeds outstanding balance ${balance} for ${customerId}`);
    }
    this.#append('tab.payment', { customerId, amountMinor, method });
    return { customerId, paidMinor: amountMinor, method, balanceMinor: this.customerBalance(customerId) };
  }

  // ---- selling -----------------------------------------------------------

  createCart() {
    return new Cart(this);
  }

  checkout(cart, { payment = 'cash', customerId = null, tenderedMinor = null, discountMinor = 0, at = null } = {}) {
    if (!(cart instanceof Cart)) throw new TypeError('checkout expects a Cart from store.createCart()');
    if (cart.isEmpty) throw new Error('Cannot checkout an empty cart');
    if (!PAYMENT_METHODS.includes(payment)) throw new RangeError(`payment must be one of ${PAYMENT_METHODS.join(', ')}`);
    if (payment === 'tab') {
      if (!customerId) throw new Error('Tab (debt) checkout requires customerId — دفتر الديون needs a name');
      this.getCustomer(customerId);
    }
    const lines = cart.lines();
    for (const line of lines) {
      const product = this.#mustProduct(line.productId);
      if (line.quantity > product.stock) {
        throw new Error(`Insufficient stock for ${product.name}: have ${product.stock}, need ${line.quantity}`);
      }
    }
    const totals = cart.totals(discountMinor);
    let changeMinor = 0;
    if (payment === 'cash' && tenderedMinor !== null) {
      assertNonNegativeMinor(tenderedMinor, 'tenderedMinor');
      if (tenderedMinor < totals.totalMinor) {
        throw new RangeError(`Tendered ${tenderedMinor} is less than total ${totals.totalMinor}`);
      }
      changeMinor = tenderedMinor - totals.totalMinor;
    }
    const sale = {
      id: `sale-${this.#counters.sale + 1}`,
      lines,
      ...totals,
      payment,
      customerId: payment === 'tab' ? customerId : customerId ?? null,
      tenderedMinor: payment === 'cash' ? tenderedMinor : null,
      changeMinor,
      currency: this.currency,
    };
    const event = this.#append('sale.completed', sale, at ?? undefined);
    cart.clear();
    return { ...structuredClone(sale), at: event.at };
  }

  listSales() {
    return structuredClone(this.#sales);
  }

  // ---- day close / Z-report ----------------------------------------------

  /**
   * Z-report for one calendar day (YYYY-MM-DD, matched against event
   * timestamps). cashExpectedMinor is what should physically be in the
   * drawer from today's cash sales + cash tab payments.
   */
  zReport(date = this.#now().slice(0, 10)) {
    const sales = this.#sales.filter((s) => s.at.startsWith(date));
    const tabPayments = this.#tabEntries.filter((e) => e.kind === 'payment' && e.at.startsWith(date));
    const byPayment = { cash: 0, card: 0, tab: 0 };
    for (const s of sales) byPayment[s.payment] += s.totalMinor;
    const tabPaymentsByMethod = { cash: 0, card: 0 };
    for (const e of tabPayments) tabPaymentsByMethod[e.method] += e.amountMinor;
    return {
      date,
      currency: this.currency,
      salesCount: sales.length,
      itemsSold: sales.reduce((s, x) => s + x.itemCount, 0),
      grossMinor: sales.reduce((s, x) => s + x.subtotalMinor, 0),
      discountMinor: sales.reduce((s, x) => s + x.discountMinor, 0),
      netMinor: sales.reduce((s, x) => s + x.totalMinor, 0),
      profitMinor: sales.reduce((s, x) => s + x.profitMinor, 0),
      byPayment,
      tabPaymentsMinor: tabPayments.reduce((s, e) => s + e.amountMinor, 0),
      tabPaymentsByMethod,
      cashExpectedMinor: byPayment.cash + tabPaymentsByMethod.cash,
      outstandingTabMinor: this.totalOutstandingMinor(),
      lowStockCount: this.lowStock().length,
    };
  }

  /** Close the day: compare counted drawer cash against expected. */
  closeDay({ countedCashMinor, date = this.#now().slice(0, 10) } = {}) {
    assertNonNegativeMinor(countedCashMinor, 'countedCashMinor');
    const report = this.zReport(date);
    return {
      ...report,
      countedCashMinor,
      varianceMinor: countedCashMinor - report.cashExpectedMinor,
      balanced: countedCashMinor === report.cashExpectedMinor,
    };
  }
}

function numericSuffix(id, prefix) {
  if (typeof id !== 'string' || !id.startsWith(prefix)) return 0;
  const n = Number(id.slice(prefix.length));
  return Number.isSafeInteger(n) ? n : 0;
}
