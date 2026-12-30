export type CurrencyCode = 'ILS' | 'JOD' | 'USD';
export type PaymentMethod = 'cash' | 'card' | 'tab';

export interface CurrencyInfo {
  code: CurrencyCode;
  minorPerUnit: number;
  decimals: number;
  symbol: string;
  nameEn: string;
  nameAr: string;
}

export const CURRENCIES: Readonly<Record<CurrencyCode, CurrencyInfo>>;
export function currencyOf(code: string): CurrencyInfo;

export interface Money {
  readonly amountMinor: number;
  readonly currency: CurrencyCode;
}
export function money(amountMinor: number, currency?: CurrencyCode): Money;
export function addMoney(a: Money, b: Money): Money;
export function subtractMoney(a: Money, b: Money): Money;
export function multiplyMoney(a: Money, quantity: number): Money;
export function parseMoney(text: string, currency?: CurrencyCode): Money;
export function formatMoney(amountMinor: number, currency?: CurrencyCode, lang?: 'ar' | 'en'): string;

export interface Product {
  id: string;
  barcode: string | null;
  name: string;
  nameAr: string | null;
  priceMinor: number;
  costMinor: number;
  stock: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
}

export interface CartLine {
  productId: string;
  barcode: string | null;
  name: string;
  nameAr: string | null;
  quantity: number;
  unitPriceMinor: number;
  unitCostMinor: number;
  lineTotalMinor: number;
  lineProfitMinor: number;
}

export interface CartTotals {
  itemCount: number;
  subtotalMinor: number;
  discountMinor: number;
  totalMinor: number;
  profitMinor: number;
}

export interface Sale extends CartTotals {
  id: string;
  lines: CartLine[];
  payment: PaymentMethod;
  customerId: string | null;
  tenderedMinor: number | null;
  changeMinor: number;
  currency: CurrencyCode;
  at: string;
}

export interface StoreEvent {
  seq: number;
  type: string;
  at: string;
  payload: Record<string, unknown>;
  synced: boolean;
}

export interface TabEntry {
  customerId: string;
  kind: 'charge' | 'payment';
  amountMinor: number;
  method?: 'cash' | 'card';
  saleId?: string;
  at: string;
  balanceAfterMinor: number;
}

export interface ZReport {
  date: string;
  currency: CurrencyCode;
  salesCount: number;
  itemsSold: number;
  grossMinor: number;
  discountMinor: number;
  netMinor: number;
  profitMinor: number;
  byPayment: Record<PaymentMethod, number>;
  tabPaymentsMinor: number;
  tabPaymentsByMethod: { cash: number; card: number };
  cashExpectedMinor: number;
  outstandingTabMinor: number;
  lowStockCount: number;
}

export interface DayClose extends ZReport {
  countedCashMinor: number;
  varianceMinor: number;
  balanced: boolean;
}

export const PAYMENT_METHODS: readonly PaymentMethod[];

export class Cart {
  add(barcodeOrId: string, quantity?: number): this;
  setQuantity(barcodeOrId: string, quantity: number): this;
  remove(barcodeOrId: string): this;
  clear(): this;
  readonly isEmpty: boolean;
  lines(): CartLine[];
  totals(discountMinor?: number): CartTotals;
}

export interface StoreOptions {
  currency?: CurrencyCode;
  lowStockThreshold?: number;
  now?: () => string;
}

export class Store {
  constructor(options?: StoreOptions);
  readonly currency: CurrencyCode;
  lowStockThreshold: number;

  static fromEvents(events: StoreEvent[], options?: StoreOptions): Store;
  exportEvents(): StoreEvent[];
  pendingSync(): StoreEvent[];
  markSynced(upToSeq: number): number;

  addProduct(input: {
    id?: string; barcode?: string | null; name: string; nameAr?: string | null;
    priceMinor: number; costMinor?: number; stock?: number;
  }): Product;
  changePrice(id: string, input: { priceMinor?: number; costMinor?: number }): Product;
  adjustStock(id: string, delta: number, reason?: string | null): Product;
  getProduct(id: string): Product;
  findProduct(barcodeOrId: string): Product | null;
  listProducts(): Product[];
  searchProducts(query: string): Product[];
  lowStock(threshold?: number): Product[];
  inventoryValueMinor(): { costMinor: number; retailMinor: number };

  addCustomer(input: { id?: string; name: string; phone?: string | null }): Customer;
  getCustomer(id: string): Customer;
  listCustomers(): Array<Customer & { balanceMinor: number }>;
  customerBalance(customerId: string): number;
  tabLedger(customerId: string): TabEntry[];
  totalOutstandingMinor(): number;
  payTab(customerId: string, amountMinor: number, options?: { method?: 'cash' | 'card' }): {
    customerId: string; paidMinor: number; method: string; balanceMinor: number;
  };

  createCart(): Cart;
  checkout(cart: Cart, options?: {
    payment?: PaymentMethod;
    customerId?: string | null;
    tenderedMinor?: number | null;
    discountMinor?: number;
    at?: string | null;
  }): Sale;
  listSales(): Sale[];

  zReport(date?: string): ZReport;
  closeDay(input: { countedCashMinor: number; date?: string }): DayClose;
}

export function receiptText(
  sale: Sale,
  options?: { lang?: 'ar' | 'en'; shopName?: string; customerName?: string | null; width?: number },
): string;
