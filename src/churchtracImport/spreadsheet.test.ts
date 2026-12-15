// node --test src/churchtracImport/spreadsheet.test.ts   (Node 22.18+ runs TypeScript directly)
// The Excel reader: cells to text, and each made-up Excel file read into the same thing as its CSV twin
// (files made by scripts/make-churchtrac-excel-fixtures.mjs in the main repo).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { ASSUMED_GIFT_COLUMNS, ASSUMED_PEOPLE_COLUMNS, guessColumns, joinSplitGifts, parseCsv, readGifts, readPeople, type GiftField, type PeopleField } from "./churchtrac.ts";
import { cellText, isExcelName, readExcel, sheetRows, toCsv } from "./spreadsheet.ts";

const repo = (rel: string) => new URL(`../../../../${rel}`, import.meta.url);
const bytes = (rel: string) => { const b = readFileSync(repo(rel)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const text = (rel: string) => readFileSync(repo(rel), "utf8");

describe("cells", () => {
  it("dates stored as dates come out as YYYY-MM-DD, whatever the time zone", () => {
    assert.equal(cellText(new Date(Date.UTC(2026, 10, 2))), "2026-11-02");
    assert.equal(cellText(new Date(Date.UTC(2027, 0, 31))), "2027-01-31");
    assert.equal(cellText(new Date(NaN)), "");
  });
  it("numbers come out plain, without floating point noise; text stays as written", () => {
    assert.equal(cellText(1000), "1000");
    assert.equal(cellText(-84.1), "-84.1");
    assert.equal(cellText(0.1 + 0.2), "0.3");
    assert.equal(cellText(4135.499999999999), "4135.5");
    assert.equal(cellText(" $1,000.00 "), "$1,000.00");
    assert.equal(cellText("(20.00)"), "(20.00)");
    assert.equal(cellText(true), "TRUE");
    assert.equal(cellText(null), "");
  });
  it("empty rows are dropped and CSV text quotes what needs it", () => {
    assert.deepEqual(sheetRows([[null, null], ["a", 1], [null, ""]]), [["a", "1"]]);
    const rows = [["Whitfield, Marion", "say \"hi\"", "two\nlines", "plain"]];
    assert.equal(toCsv(rows), "\"Whitfield, Marion\",\"say \"\"hi\"\"\",\"two\nlines\",plain");
    assert.deepEqual(parseCsv(toCsv(rows)), rows);
  });
  it("knows an Excel file by its name", () => {
    assert.equal(isExcelName("Gifts.XLSX"), true);
    assert.equal(isExcelName("gifts.csv"), false);
  });
});

describe("Excel files read like their CSV twins", () => {
  it("people: same people, birthdays and envelope numbers", async () => {
    const [sheet] = await readExcel(bytes("scripts/fixtures/churchtrac/everyone.xlsx"));
    assert.equal(sheet.name, "Everyone");
    const fromCsv = readPeople(parseCsv(text("scripts/fixtures/churchtrac/everyone.csv")), ASSUMED_PEOPLE_COLUMNS as PeopleField[]);
    const fromExcel = readPeople(sheet.rows, ASSUMED_PEOPLE_COLUMNS as PeopleField[]);
    assert.deepEqual(fromExcel, fromCsv);
    assert.deepEqual(guessColumns(sheet.rows, "people", false), ASSUMED_PEOPLE_COLUMNS);
  });
  it("gifts: two sheets, the first holds the gifts; dates, amounts (numbers or text) and check numbers read the same", async () => {
    const sheets = await readExcel(bytes("scripts/fixtures/churchtrac/category-detail-by-date.xlsx"));
    assert.deepEqual(sheets.map((s) => s.name), ["Gifts", "Totals"]);
    const fromCsv = readGifts(parseCsv(text("scripts/fixtures/churchtrac/category-detail-by-date.csv")), ASSUMED_GIFT_COLUMNS as GiftField[]);
    const fromExcel = readGifts(sheets[0].rows, ASSUMED_GIFT_COLUMNS as GiftField[]);
    assert.deepEqual(fromExcel, fromCsv);
    assert.equal(joinSplitGifts(fromExcel.gifts).length, 10);
    assert.deepEqual(guessColumns(sheets[0].rows, "gifts", false), ASSUMED_GIFT_COLUMNS, "amounts stored as plain numbers still fit our assumed order");
    assert.equal(sheets[0].rows[0][0], "2026-11-02");
    assert.equal(sheets[0].rows[7][5], "$1,000.00", "an amount stored as text stays as written");
    assert.equal(sheets[0].rows[0][5], "150", "an amount stored as a number");
  });
  it("books: the transaction list as CSV text gives the ledger exactly the same transactions and line keys", async () => {
    const csv = await import(repo("accounting/src/import/churchtracCsv.ts").href);
    const columns = { date: 0, ref: 1, payee: 2, account: 3, type: 4, category: 5, fund: 6, memo: 7, amount: 8, total: 9, cleared: 10, dateOrder: "MDY", signs: "signed" };
    const [sheet] = await readExcel(bytes("accounting/test/fixtures/churchtrac/search-splits.xlsx"));
    const fromCsv = csv.readBooksCsv(text("accounting/test/fixtures/churchtrac/search-splits.csv"), columns);
    const fromExcel = csv.readBooksCsv(toCsv(sheet.rows), columns);
    assert.equal(fromExcel.transactions.length, 23);
    assert.deepEqual(fromExcel, fromCsv);
  });
  it("books: reports read the same, and a cover sheet has no amounts", async () => {
    const csv = await import(repo("accounting/src/import/churchtracCsv.ts").href);
    const [balance] = await readExcel(bytes("accounting/test/fixtures/churchtrac/balance-sheet-2026-12-31.xlsx"));
    assert.deepEqual(csv.readReportCsv(toCsv(balance.rows)), csv.readReportCsv(text("accounting/test/fixtures/churchtrac/balance-sheet-2026-12-31.csv")));
    const [cover, income] = await readExcel(bytes("accounting/test/fixtures/churchtrac/income-statement-2027-01.xlsx"));
    assert.deepEqual(csv.readReportCsv(toCsv(cover.rows)), []);
    assert.deepEqual(csv.readReportCsv(toCsv(income.rows)), csv.readReportCsv(text("accounting/test/fixtures/churchtrac/income-statement-2027-01.csv")));
  });
  it("a file that isn't really Excel is refused in plain words", async () => {
    await assert.rejects(readExcel(new TextEncoder().encode("PK not a workbook").buffer as ArrayBuffer), /couldn't read that Excel file/);
  });
});
