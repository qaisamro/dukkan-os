# Contributing

Thanks for your interest in dukkan-os.

- Keep it zero-dependency: plain ESM JavaScript, Node >= 18, `node:test` for tests.
- Money is always integer minor units. Never introduce floats for amounts.
- Every state change must go through the append-only event log so replay
  (`Store.fromEvents`) keeps rebuilding identical state. Add a replay test
  when you add an event type.
- Run `npm test` and `npm run example` before opening a pull request.
- Arabic strings should be correct RTL Arabic; keep English and Arabic
  READMEs in sync for user-facing changes.
- Use fictional data only in tests, examples and the demo.
