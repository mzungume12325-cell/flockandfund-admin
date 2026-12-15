# Flock & Fund accounting screens

Our addition to B1Admin (the rest of this app is stock B1 Church, MIT). Everything lives in
this folder and under the `/accounting` address; the only edits outside it are one route in
`src/Authenticated.tsx`, the Accounting area of the side menu in `src/components/shell/navAreas.tsx`
(its sub-items are the section menu: Overview, Deposits, … Budget) and two font links in `index.html`.

| Screen | File | Figma (file S23WgzTc4HP8IZ5PVdm2vx, page Treasurer) |
| --- | --- | --- |
| Switch on accounting, start day | `SetupPage.tsx` | 42:100 |
| Home | `HomePage.tsx` | 6:2 |
| Record a deposit | `DepositPage.tsx` | 9:56 |
| Pay a bill, undo a payment | `MoneyOutPage.tsx` | 67:107 |
| Move money between funds or accounts | `TransferPage.tsx` | 69:107 |
| History: every entry, with its lines | `HistoryPage.tsx` | 69:174 |
| Reports: funds, in and out, board report | `ReportsPage.tsx` | 69:248 |
| Funds and bank accounts: add, rename, stop using | `FundsPage.tsx` | 70:107 |
| Budget for the year, beside what has come in and gone out | `BudgetPage.tsx` | 71:107 |
| Match bank lines, statement check | `BankPage.tsx`, `ReconcileCard.tsx` | 10:62 |
| Close the month | `ClosePage.tsx` | 14:83 |
| Bring in ChurchTrac books (`/accounting/import-books`, also before the books start) | `ImportBooksPage.tsx` | 106:110 to 108:399 |
| Smart plan: fill a deposit or a bill from a photo (inside Record a deposit and Pay a bill) | `smart/` | page 140:2 |

- The screens talk to the Api's `/accounting` routes (`src/modules/accounting` in the Api fork)
  with the same login as giving. Who sees what: `access.ts` (Accounting / View, Edit, Close).
- Colours, spacing and corners are the Figma variables as `--fhg-…` tokens in `accounting.css`,
  scoped under `.fhg` so nothing leaks into B1's own screens. Light and dark.
- `format.ts` holds the money, date and bank-column helpers. Money is whole cents everywhere.

- `smart/` is the Smart plan's "A photo becomes an entry". The reader only fills the form; the treasurer
  saves through the same routes as typing by hand. It shows only when the server's `GET /accounting/smart`
  says `photoEntry: true` (Api needs `ANTHROPIC_API_KEY` and the church in `SMART_CHURCH_IDS`); otherwise the
  button carries a lock and a short note. Entries filled from a photo say "Filled from a photo." in their
  memo, which is how Recent deposits and Recent payments know to offer the kept photo.

## Checks

```sh
node --test src/accounting/__tests__/format.test.mjs   # helpers
node src/accounting/__tests__/e2e.cjs                   # the whole treasurer flow in Chrome
node ../../scripts/check-churchtrac-books-import.cjs    # ChurchTrac books import in Chrome (no local data touched)
node --test src/accounting/smart/smartForm.test.ts      # photo form rules (marks, totals, what Save needs)
node ../../scripts/check-photo-entry.cjs [axe.min.js]  # photo to entry in Chrome (needs a second Api, see the script)
npx tsc --noEmit -p tsconfig.app.json
npx eslint src/accounting
```

The end-to-end run needs the local demo stack (Api on :8084 with `ACCOUNTING_CONNECTION_STRING`,
this app on :3101, B1's demo data). It empties the local accounting database first and refuses to
run against anything that isn't localhost. Screenshots land in `test-results/accounting`.
