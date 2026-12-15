# Bring in from ChurchTrac (staff screen)

Address `/churchtrac-import`, linked from the People page ("Bring in from ChurchTrac", people-edit permission only).
Figma: page "ChurchTrac import (staff)" 103:2.

- `churchtrac.ts`: CSV reading, column guessing, people and family planning, giver matching, split gifts, fund
  guessing, month batches. Pure functions; tests: `node --test src/churchtracImport/churchtrac.test.ts`.
- `spreadsheet.ts`: Excel files (.xlsx), read in the browser into the same text rows the CSV reader gives (dates Excel
  stored as dates become YYYY-MM-DD, numbers come out plain, text stays as written, empty rows are dropped). Used by
  this screen and by the treasurer's books import (`src/accounting/ImportBooksPage.tsx`, which sends the rows on as CSV
  text). The reader is read-excel-file (MIT), loaded only when an Excel file is chosen, so it is its own small file in
  the build and not part of the first download. Old .xls files are refused with a plain note to save as .xlsx or CSV.
  Tests: `node --test src/churchtracImport/spreadsheet.test.ts` (reads the made-up .xlsx files and compares them with
  their CSV twins).
- `ChurchTracImportPage.tsx`: the screen. Saves through the usual routes only: `POST /membership/households`,
  `POST /membership/people`, `POST /giving/donationbatches`, `POST /giving/donations`. No server changes.
- Browser check (local stack, cleans up after itself): `node scripts/check-churchtrac-people-import.cjs` in the main repo,
  using the made-up files in `scripts/fixtures/churchtrac/` (people as CSV, then as Excel; gifts as Excel with two sheets,
  then as CSV). The .xlsx files are made from the CSV ones by `node scripts/make-churchtrac-excel-fixtures.mjs`.

## Assumptions to check against a real ChurchTrac export
No real file has been seen. Files can be CSV or Excel (.xlsx); an Excel file with several sheets opens on its first
sheet with something in it, and staff can pick another. ChurchTrac's CSVs are said to have no header row, so staff pick what each column holds;
our first guess is the column order in `ASSUMED_PEOPLE_COLUMNS` and `ASSUMED_GIFT_COLUMNS`:

- Everyone: family number, last, first, goes-by, family role, member status, gender, birthday, email, home phone,
  mobile phone, street, city, state, ZIP, envelope number.
- Category Detail by Date: date, envelope number, giver ("Last, First"), category, type (Cash, Card, ACH or a check
  number), amount, fee, memo.

When a column doesn't look like what we expected (no @ in an email column, say) or the file has another number of
columns, the guess falls back to what the values look like. A file with column names is spotted and read by name.

## Rules it follows
- People: someone with the same email, or else the same first and last name (or goes-by name), is skipped and listed.
  New people of a family where one member is already here join that person's household. Imported people carry
  `importKey = "churchtrac"` and their envelope number as `donorNumber`.
- Gifts: givers match by envelope number, then email, then name; blank or "Anonymous" givers stay anonymous; the rest
  are listed for staff to pick a person or "anonymous". Each ChurchTrac category maps to one fund. Refunds and zero
  amounts are left out and listed. The fee, category and memo go into the gift's note (there is no fee field).
- Split gifts (`joinSplitGifts`): ChurchTrac lists a gift split across categories as one row per category. Rows next
  to each other (no row between, not even one left out) with the same date, giver (name, envelope, email), method and
  check or reference number come in as ONE gift with a fund line per category (categories that go to the same fund are
  added together), as long as each row brings a category the gift doesn't have yet; a repeated category starts a new
  gift. Rows without a giver (loose plate, "Anonymous") never join. The note reads "split: Tithes $200.00, Missions
  $25.00", with the fees added up. Assumption to check with a real export: a split gift's rows are printed together,
  and two separate gifts from one giver on one day differ in check number or method or sit apart. On the books side a
  gift with several fund lines posts one entry with a credit per fund (ledger test "cash and checks land in Undeposited
  funds, split by fund", `accounting/test/gifts.test.ts`).
- One batch per month, named `From ChurchTrac, <Month YYYY>`. A month that already has that batch is refused, checked
  again just before saving. To redo a month, delete its batch on the Batches page.
- If the church already keeps its books here, gifts dated on or after its accounting start day reach the books like
  any other gift (as money waiting to be deposited). Bring in only gifts from before that day. The gifts check warns when any gift in the file is dated on or after it.
