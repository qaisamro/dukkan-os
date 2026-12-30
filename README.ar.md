# dukkan-os — دكان

[![CI](https://github.com/qaisamro/dukkan-os/actions/workflows/ci.yml/badge.svg)](https://github.com/qaisamro/dukkan-os/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**نواة نقطة بيع ومخزون عربية تعمل دون إنترنت للمحلات الصغيرة.**
باركود، بيع نقداً أو بالبطاقة أو على الحساب، دفتر ديون الزبائن، تقرير
إغلاق يومي (Z-report)، وسجل أحداث محلي يُزامَن عند عودة الاتصال.
بدون أي مكتبات خارجية، JavaScript حديث مع تعريفات TypeScript.

![dukkan-os](docs/demo.svg)

[English](README.md) · [المعمارية](docs/architecture.md) · [العرض التجريبي](https://qaisamro.github.io/dukkan-os/demo/)

## لماذا؟

المحل الصغير يقوم على ثلاث حاجات: صندوق، رف بضاعة، ودفتر ورقي فيه
مين عليه كم. dukkan-os هو هذا الدفتر مع الصندوق، كمكتبة تدمجها في
تطبيق ويب أو سطح مكتب أو موبايل — ويكمل شغله حتى لو انقطع النت، لأن
كل عملية بيع تُسجَّل أولاً في سجل محلي، والمزامنة تأتي بعدها.

## المزايا

- **كتالوج منتجات** — باركود، أسماء عربية/إنجليزية وبحث، سعر وتكلفة،
  مخزون، تنبيهات قرب النفاد، وقيمة المخزون.
- **بيع** — سلة مع خصم وربح لكل سطر؛ الدفع **نقداً** (مع حساب الباقي)،
  **بالبطاقة**، أو **على الحساب** في دفتر الديون. المخزون ينقص فوراً
  والبيع فوق المتوفر مرفوض.
- **دفتر الديون** — حساب لكل زبون: مشتريات على الحساب، دفعات جزئية،
  رصيد جارٍ، وإجمالي الديون المستحقة.
- **تقرير Z اليومي** — مبيعات حسب طريقة الدفع، الربح، دفعات الديون،
  النقد المتوقع في الدرج، وفرق الإغلاق مقابل العدّ الفعلي.
- **فواتير نصية** — بالعربية أو الإنجليزية، مناسبة لطابعات الإيصالات.
- **سجل أحداث دون اتصال** — أحداث تُضاف فقط، قائمة انتظار للمزامنة
  (`pendingSync` / `markSynced`)، وإعادة بناء الحالة كاملة من السجل.
- **نقود دقيقة** — وحدات صغرى صحيحة للشيكل والدينار الأردني (3 خانات
  عشرية) والدولار. بدون أرقام عشرية عائمة قرب أي مبلغ.

## بداية سريعة

```js
import { Store, formatMoney, receiptText } from 'dukkan-os';

const store = new Store({ currency: 'ILS' });

store.addProduct({
  barcode: '7290001', name: 'Milk 1L', nameAr: 'حليب 1 لتر',
  priceMinor: 650, costMinor: 500, stock: 20, // 6.50 شيكل، التكلفة 5.00
});

const sale = store.checkout(
  store.createCart().add('7290001', 2),
  { payment: 'cash', tenderedMinor: 2000 },
);
console.log(receiptText(sale, { lang: 'ar', shopName: 'دكان الحي' }));

// على الحساب — دفتر الديون
const customer = store.addCustomer({ name: 'أبو سامر' });
store.checkout(store.createCart().add('7290001'), { payment: 'tab', customerId: customer.id });
store.payTab(customer.id, 300);
console.log(formatMoney(store.customerBalance(customer.id), 'ILS', 'ar')); // 3.50 شيكل

// إغلاق اليوم
const close = store.closeDay({ countedCashMinor: 1600 });
console.log(close.cashExpectedMinor, close.varianceMinor, close.balanced);
```

```bash
npm run example
npm test
```

[العرض الحي](https://qaisamro.github.io/dukkan-os/demo/) في المتصفح لعرض تجريبي عربي كامل الاتجاه (RTL)
مع حفظ محلي — بدون بناء، ويعمل دون إنترنت.

## الترخيص

MIT © Qais Ahmad Amro
