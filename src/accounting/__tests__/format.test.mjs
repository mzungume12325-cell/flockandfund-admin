// node --test src/accounting/__tests__/format.test.mjs   (Node 22.18+ reads the .ts file directly)
import { test } from "node:test";
import assert from "node:assert/strict";
import { csvHeader, endOfMonth, endOfMonthBefore, firstOfMonth, friendly, guessMapping, localDay, longDate, money, monthName, newId, parseMoney, shortDate } from "../format.ts";

test("money shows cents, a sign only when asked, and negatives always", () => {
  assert.equal(money(164000), "$1,640.00");
  assert.equal(money(5), "$0.05");
  assert.equal(money(0, { sign: true }), "$0.00");
  assert.equal(money(214000, { sign: true }), "+$2,140.00");
  assert.equal(money(-31248), "-$312.48");
  assert.equal(money(-31248, { sign: true }), "-$312.48");
});

test("parseMoney reads what people type, and refuses what isn't an amount", () => {
  assert.equal(parseMoney("1,640.00"), 164000);
  assert.equal(parseMoney("$1640.5"), 164050);
  assert.equal(parseMoney(" 12 "), 1200);
  assert.equal(parseMoney(".75"), 75);
  assert.equal(parseMoney("-12.00"), -1200);
  assert.equal(parseMoney("(12.00)"), -1200);
  assert.equal(parseMoney("0"), 0);
  // No floating point drift: 0.1 + 0.2 style amounts stay exact.
  assert.equal(parseMoney("1.10") + parseMoney("2.20"), 330);
  assert.equal(parseMoney("19.99"), 1999);
  for (const bad of ["", "  ", "abc", "12.345", "1.2.3", "$", ".", "12a", "--5"]) assert.equal(parseMoney(bad), null, JSON.stringify(bad));
});

test("dates are read as written, never shifted by a time zone", () => {
  assert.equal(shortDate("2026-12-09"), "Dec 9");
  assert.equal(shortDate("2027-01-01"), "Jan 1");
  assert.equal(shortDate("2026-10-04 00:00:00"), "Oct 4");
  assert.equal(longDate("2026-12-14"), "December 14, 2026");
  assert.equal(monthName("2026-11-30"), "November 2026");
  assert.equal(monthName("2026-11-30", false), "November");
  assert.equal(firstOfMonth("2026-11-30"), "2026-11-01");
  assert.equal(shortDate("not a date"), "not a date");
});

test("ids are 11 safe characters and don't repeat", () => {
  const ids = new Set(Array.from({ length: 500 }, newId));
  assert.equal(ids.size, 500);
  for (const id of ids) assert.match(id, /^[A-Za-z0-9]{11}$/);
});

test("csvHeader copes with quotes, commas inside quotes and a byte-order mark", () => {
  assert.deepEqual(csvHeader("Date,Description,Amount\n1,2,3"), ["Date", "Description", "Amount"]);
  assert.deepEqual(csvHeader("﻿\"Posting Date\",\"Description, full\",\"Amount\"\r\nx"), ["Posting Date", "Description, full", "Amount"]);
  assert.deepEqual(csvHeader(""), [""]);
});

test("guessMapping recognises the usual bank column names", () => {
  assert.deepEqual(guessMapping(["Date", "Description", "Amount"]), { mapping: { dateOrder: "MDY", date: "Date", description: "Description", amount: "Amount" }, complete: true });
  const split = guessMapping(["Posting Date", "Check Number", "Memo", "Withdrawals", "Deposits", "Balance"]);
  assert.equal(split.complete, true);
  assert.deepEqual(split.mapping, { dateOrder: "MDY", date: "Posting Date", description: "Memo", debit: "Withdrawals", credit: "Deposits", checkNumber: "Check Number" });
  const chase = guessMapping(["Details", "Posting Date", "Description", "Amount", "Type", "Balance", "Check or Slip #"]);
  assert.equal(chase.mapping.date, "Posting Date");
  assert.equal(chase.mapping.description, "Description");
  assert.equal(chase.mapping.amount, "Amount");
});

test("guessMapping says so when the treasurer has to pick", () => {
  assert.equal(guessMapping(["When", "What", "How much"]).complete, false);
  assert.equal(guessMapping(["Date", "Description", "Debit"]).complete, false, "money out without money in is not enough");
  assert.equal(guessMapping([]).complete, false);
});

test("month ends, including leap years and the turn of the year", () => {
  assert.equal(endOfMonth("2026-11-09"), "2026-11-30");
  assert.equal(endOfMonth("2028-02-01"), "2028-02-29");
  assert.equal(endOfMonth("2026-12-31"), "2026-12-31");
  assert.equal(endOfMonthBefore("2026-12-13"), "2026-11-30");
  assert.equal(endOfMonthBefore("2027-01-05"), "2026-12-31");
  assert.equal(endOfMonthBefore("2028-03-31"), "2028-02-29");
});

test("friendly writes out the ledger's dates and leaves other text alone", () => {
  assert.equal(friendly("Bank not reconciled through 2026-11-30"), "Bank not reconciled through November 30, 2026");
  assert.equal(friendly("Opening balances on 2026-10-31"), "Opening balances on October 31, 2026");
  assert.equal(friendly("Check 2026 for 12-25 hall"), "Check 2026 for 12-25 hall");
  assert.equal(friendly(null), "");
});

test("localDay turns the server's UTC time into the day it was here", () => {
  const offsetMinutes = new Date("2026-12-14T03:10:00Z").getTimezoneOffset();
  assert.equal(localDay("2026-12-14 03:10:00"), offsetMinutes > 190 ? "2026-12-13" : "2026-12-14");
  assert.equal(localDay("2026-12-14T15:00:00.000Z").slice(0, 8), "2026-12-");
  assert.equal(localDay("nonsense"), "nonsense");
});

test("a first row that is already a bank line is spotted", async () => {
  const { firstRowIsData } = await import("../format.ts");
  assert.equal(firstRowIsData(["Date", "Description", "Amount"]), false);
  assert.equal(firstRowIsData(["Posting Date", "Check Number", "Debit", "Credit"]), false);
  assert.equal(firstRowIsData(["10/20/2026", "CARD PAYMENT", "-40.00"]), true);
  assert.equal(firstRowIsData(["2026-10-20", "DEPOSIT", "$1,262.00"]), true);
  assert.equal(firstRowIsData(["DEPOSIT", "(15.00)"]), true);
});

test("fiscal year and month, and the months to pick from", async () => {
  const { fiscalPeriod, monthsBetween } = await import("../format.ts");
  assert.deepEqual(fiscalPeriod("2026-11-20", 1), { fiscalYear: 2026, month: 11, yearStart: "2026-01-01" });
  assert.deepEqual(fiscalPeriod("2026-08-03", 7), { fiscalYear: 2027, month: 2, yearStart: "2026-07-01" });
  assert.deepEqual(fiscalPeriod("2027-03-03", 7), { fiscalYear: 2027, month: 9, yearStart: "2026-07-01" });
  assert.deepEqual(monthsBetween("2026-11-15", "2027-01-02"), ["2026-11-01", "2026-12-01", "2027-01-01"]);
  assert.deepEqual(monthsBetween("2027-02-01", "2027-01-02"), []);
});
