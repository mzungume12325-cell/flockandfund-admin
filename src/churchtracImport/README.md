# Bring in from ChurchTrac (staff screen)

Address `/churchtrac-import`, linked from the People page ("Bring in from ChurchTrac", people-edit permission only).
Figma: page "ChurchTrac import (staff)" 103:2.

- `churchtrac.ts`: CSV reading, column guessing, people and family planning, giver matching, fund guessing,
  month batches. Pure functions; tests: `node --test src/churchtracImport/churchtrac.test.ts`.
- `ChurchTracImportPage.tsx`: the screen. Saves through the usual routes only: `POST /membership/households`,
  `POST /membership/people`, `POST /giving/donationbatches`, `POST /giving/donations`. No server changes.
- Browser check (local stack, cleans up after itself): `node scripts/check-churchtrac-people-import.cjs` in the main repo,
  using the made-up files in `scripts/fixtures/churchtrac/`.

## Assumptions to check against a real ChurchTrac export
No real file has been seen. ChurchTrac's CSVs are said to have no header row, so staff pick what each column holds;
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
  are listed for staff to pick a person or "anonymous". Each ChurchTrac category maps to one fund. Each row is one gift
  (a split gift in ChurchTrac shows as several rows, so it comes in as several gifts). Refunds and zero amounts are left
  out and listed. The fee, category and memo go into the gift's note (B1 has no fee field).
- One batch per month, named `From ChurchTrac, <Month YYYY>`. A month that already has that batch is refused, checked
  again just before saving. To redo a month, delete its batch on the Batches page.
- If the church already keeps its books here, gifts dated on or after its accounting start day reach the books like
  any other gift (as money waiting to be deposited). Bring in only gifts from before that day. The gifts check warns when any gift in the file is dated on or after it.
