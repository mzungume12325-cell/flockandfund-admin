// node --test src/accounting/smart/smartForm.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  byFund, defaultRole, entryMemo, formLines, fromPhoto, giftBody, isOpenRed, mark, otherBody, roleFrom, roleValue, saveCheck, tickedCount, totalsCheck,
  type AccountInfo, type FormLine, type FundInfo, type Reading
} from "./smartForm.ts";
import { readerSize } from "./photo.ts";

const funds: FundInfo[] = [
  { id: "GEN", name: "General", restriction: "without_donor", givingFundId: "FUN1" },
  { id: "BLD", name: "Building Fund", restriction: "with_donor", givingFundId: "FUN2" },
  { id: "CMP", name: "Summer camp", restriction: "with_donor", givingFundId: null }
];
const income: AccountInfo[] = [
  { id: "A4000", code: "4000", name: "Tithes and offerings", type: "income", systemRole: "contributions_default", active: 1 },
  { id: "A4100", code: "4100", name: "Designated gifts", type: "income", systemRole: null, active: 1 },
  { id: "A4900", code: "4900", name: "Other income", type: "income", systemRole: null, active: 1 }
];
let n = 0;
const key = () => `K${++n}`;
const reading: Reading = {
  readable: true,
  kind: "deposit",
  date: "2026-12-13",
  dateSure: true,
  totalCents: 234500,
  totalSure: true,
  countedBy: "M. Lopez",
  secondCounter: "J. Carter",
  payee: "",
  payeeSure: false,
  accountNumber: "",
  billDate: null,
  dueDate: null,
  servicePeriod: "",
  lines: [
    { from: "R. Johnson", kind: "person", checkNumber: "1042", cash: false, fundText: "General", fundId: "GEN", description: "", cents: 50000, unsure: [], box: null, person: { personId: "P6", name: "Robert Johnson", candidates: [{ id: "P6", name: "Robert Johnson" }] } },
    { from: "T. Hendersen", kind: "person", checkNumber: "554", cash: false, fundText: "Building", fundId: "BLD", description: "", cents: 15000, unsure: ["name"], box: { top: 0.4, bottom: 0.45 }, person: { personId: null, name: null, candidates: [] } },
    { from: "Loose cash", kind: "loose_offering", checkNumber: null, cash: true, fundText: "General", fundId: "GEN", description: "", cents: 26000, unsure: [], box: null },
    { from: "Car wash", kind: "other_income", checkNumber: null, cash: true, fundText: "Camp", fundId: "CMP", description: "", cents: 18500, unsure: [], box: null },
    { from: "Bake sale", kind: "other_income", checkNumber: null, cash: true, fundText: "Kitchen", fundId: null, description: "", cents: 1000, unsure: [], box: null }
  ]
};

test("each line starts as what it most likely is", () => {
  const lines = formLines(reading, funds, income, "GEN", key);
  assert.deepEqual(lines.map((l) => roleValue(l.role)), ["person:P6", "other:A4100", "anon", "other:A4900", "other:A4900"]);
  assert.equal(lines[0].amount, "500.00");
  assert.equal(lines[4].fundId, "GEN", "a fund we couldn't place is filled with General");
  assert.deepEqual(lines[4].unsure, ["fund"], "…and marked to be looked at");
  assert.deepEqual(defaultRole({ ...reading.lines[0] }, funds[2], income), { type: "other", accountId: "A4100" }, "a fund that takes no gifts makes it other money");
  assert.deepEqual(roleFrom("person:P1"), { type: "person", personId: "P1" });
  assert.deepEqual(roleFrom("other:A4900"), { type: "other", accountId: "A4900" });
});

test("gold, red and green", () => {
  const [ok, red] = formLines(reading, funds, income, "GEN", key);
  assert.equal(mark(ok, "amount"), "read");
  assert.equal(mark(red, "name"), "check");
  assert.equal(mark(red, "amount"), "read");
  assert.equal(isOpenRed(red), true);
  assert.equal(mark({ ...red, edited: ["name"] }, "name"), "checked");
  assert.equal(isOpenRed({ ...red, edited: ["name"] }), false, "typing over the red part settles it");
  assert.equal(isOpenRed({ ...red, edited: ["amount"] }), true, "typing over another part doesn't");
  assert.equal(mark({ ...red, ticked: true }, "name"), "checked");
  assert.equal(mark({ ...ok, added: true }, "name"), "plain");
});

test("the totals check", () => {
  assert.deepEqual(totalsCheck("2,345.00", [{ amount: "2000" }, { amount: "345.00" }]), { state: "match", sheet: 234500, lines: 234500 });
  assert.deepEqual(totalsCheck("2,345.00", [{ amount: "2000" }, { amount: "245" }]), { state: "off", sheet: 234500, lines: 224500, diff: 10000 });
  assert.deepEqual(totalsCheck("", [{ amount: "5" }]), { state: "none" });
  assert.equal(totalsCheck("abc", [{ amount: "5" }]).state, "off");
});

test("Save waits for red lines and for totals, but not for every tick", () => {
  const lines = formLines(reading, funds, income, "GEN", key).slice(0, 3);
  const sum = "910.00";
  let r = saveCheck({ lines, totals: totalsCheck(sum, lines), sheetWrong: false, funds });
  assert.equal(r.ok, false);
  assert.match(r.reason!, /Check this/);
  const fixed: FormLine[] = lines.map((l, i) => (i === 1 ? { ...l, ticked: true } : l));
  assert.equal(saveCheck({ lines: fixed, totals: totalsCheck(sum, fixed), sheetWrong: false, funds }).ok, true, "two lines never ticked: still fine");
  r = saveCheck({ lines: fixed, totals: totalsCheck("1,000.00", fixed), sheetWrong: false, funds });
  assert.equal(r.ok, false);
  assert.match(r.reason!, /totals match/);
  assert.equal(saveCheck({ lines: fixed, totals: totalsCheck("1,000.00", fixed), sheetWrong: true, funds }).ok, true, "the sheet-is-wrong tick lets it through");
  const giftToCamp = fixed.map((l, i) => (i === 0 ? { ...l, fundId: "CMP" } : l));
  assert.match(saveCheck({ lines: giftToCamp, totals: { state: "none" }, sheetWrong: false, funds }).reason!, /fund that takes gifts/);
  const noAmount = fixed.map((l, i) => (i === 0 ? { ...l, amount: "" } : l));
  assert.match(saveCheck({ lines: noAmount, totals: { state: "none" }, sheetWrong: false, funds }).reason!, /dollar amount/);
  assert.match(saveCheck({ lines: [], totals: { state: "none" }, sheetWrong: false, funds }).reason!, /at least one line/);
  assert.equal(tickedCount(fixed), "1 of 3 lines ticked");
});

test("the note kept on the entry", () => {
  const off = totalsCheck("2,345.00", [{ amount: "2245" }]);
  const memo = entryMemo({ counters: ["M. Lopez", " J. Carter "], totals: off, sheetWrong: true, what: "sheet" });
  assert.equal(memo, "Counted by M. Lopez and J. Carter. Filled from a photo. The total on the sheet ($2,345.00) was wrong; the lines ($2,245.00) were checked against the photo and confirmed.");
  assert.equal(entryMemo({ counters: [], totals: { state: "none" }, sheetWrong: true, what: "bill" }), "Filled from a photo.", "the tick means nothing when the totals agree");
  assert.equal(fromPhoto(memo), true);
  assert.equal(fromPhoto("Counted by Pat"), false);
  assert.equal(fromPhoto(null), false);
});

test("what is sent when saving", () => {
  const [gift, , loose, car] = formLines(reading, funds, income, "GEN", key);
  assert.deepEqual(giftBody(gift, { batchId: "B1", date: "2026-12-13", givingFundId: "FUN1" }), {
    batchId: "B1",
    personId: "P6",
    donationDate: "2026-12-13T12:00:00.000Z",
    amount: 500,
    method: "Check",
    methodDetails: "1042",
    notes: "From a photo of the count sheet",
    fundDonations: [{ fundId: "FUN1", amount: 500 }]
  });
  const anon = giftBody(loose, { batchId: "B1", date: "2026-12-13", givingFundId: "FUN1" });
  assert.equal(anon.personId, null);
  assert.equal(anon.method, "Cash");
  assert.equal(anon.notes, "From a photo of the count sheet: Loose cash");
  assert.deepEqual(otherBody(car), { accountId: "A4900", fundId: "CMP", amountCents: 18500, memo: "Car wash" });
  assert.deepEqual([...byFund([gift, loose, car])], [["GEN", 76000], ["CMP", 18500]]);
});

test("photos are sent at the size the reader looks at", () => {
  assert.deepEqual(readerSize(1200, 900), { width: 1200, height: 900 });
  const big = readerSize(4032, 3024);
  assert.ok(Math.ceil(big.width / 28) * Math.ceil(big.height / 28) <= 4784 && big.width <= 2576);
  assert.ok(Math.abs(big.width / big.height - 4 / 3) < 0.01);
  const tall = readerSize(3024, 4032);
  assert.deepEqual(tall, { width: big.height, height: big.width });
  assert.deepEqual(readerSize(0, 10), { width: 0, height: 0 });
});
