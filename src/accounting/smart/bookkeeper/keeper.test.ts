// node --test src/accounting/smart/bookkeeper/keeper.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { approvingDoes, badgeOf, canTick, entryList, grouped, notInTheBooks, numbersIn, photoCounts, scoreLine, scorePercent, waitingLine, type Item, type ScoreRow } from "./keeper.ts";

const item = (over: Partial<Item>): Item => ({ id: "sort:1", kind: "sort", source: "last_time", date: "2026-12-09", title: "MIDLAND POWER", amountCents: -41268, confidence: 90, reason: "", entries: [], ...over });

test("the list comes in four groups, most routine first, and an empty group is left out", () => {
  const g = grouped([item({ id: "f", kind: "flag" }), item({ id: "m", kind: "match" }), item({ id: "s" }), item({ id: "s2" })]);
  assert.deepEqual(g.map((x) => [x.label, x.items.length]), [["Bank lines sorted", 2], ["Bank lines matched", 1], ["Worth a look", 1]]);
});

test("only bank lines can be approved several at once", () => {
  assert.deepEqual((["sort", "match", "recurring", "flag"] as const).map((kind) => canTick(item({ kind }))), [true, true, false, false]);
});

test("a first guess is marked as one, and never looks like 'same as last time'", () => {
  assert.deepEqual(badgeOf(item({})), { text: "Same as last time", tone: "success" });
  assert.deepEqual(badgeOf(item({ source: "ai" })), { text: "First guess", tone: "accent" });
  assert.deepEqual(badgeOf(item({ kind: "match", source: "rule" })), { text: "Match", tone: "brand" });
  assert.equal(badgeOf(item({ kind: "flag", source: "rule" })), null);
});

test("entries are named the way a person would", () => {
  const e = (number: number) => ({ entryId: `e${number}`, number, date: "2026-12-01" });
  assert.equal(entryList([]), "");
  assert.equal(entryList([e(231)]), "entry #231");
  assert.equal(entryList([e(231), e(236)]), "entries #231 and #236");
  assert.equal(entryList([e(212), e(188), e(164)]), "entries #212, #188 and #164");
});

test("the heading says how many wait and always that nothing is added without approval", () => {
  assert.equal(waitingLine(0), "Nothing is waiting. Nothing is added to the books until you approve it.");
  assert.match(waitingLine(1), /^1 thing is ready/);
  assert.match(waitingLine(7), /^7 things are ready for you to check\. Nothing is added to the books until you approve it\.$/);
});

test("what approving does is spelled out with the category and fund now chosen", () => {
  const shown = { amount: "$412.68", day: "Dec 9", account: "Utilities", fund: "General Fund" };
  assert.match(approvingDoes(item({}), shown), /^Adds one entry dated Dec 9: \$412\.68 to Utilities, General Fund, and marks this bank line as matched\./);
  assert.match(approvingDoes(item({ amountCents: 5000 }), shown), /\$412\.68 as Utilities/);
  const match = { entryId: "e", cutoverItemId: null, number: 231, date: "2026-12-03", memo: null };
  assert.match(approvingDoes(item({ kind: "match", match }), shown), /^Ties this bank line to entry #231\. A match adds nothing new to the books/);
  assert.match(approvingDoes(item({ kind: "match", match: { ...match, entryId: null, number: null } }), shown), /the item from before your books began/);
});

test("a score reads as counts, and as a dash when nothing was decided", () => {
  const row = (over: Partial<ScoreRow>): ScoreRow => ({ key: "sort_last_time", label: "Bank lines sorted", decided: 50, accepted: 46, changed: 3, dismissed: 1, rate: 0.92, ...over });
  assert.deepEqual([scoreLine(row({})), scorePercent(row({}))], ["46 of 50 approved as prepared", "92%"]);
  assert.equal(scoreLine(row({ key: "photo", decided: 6, accepted: 5 })), "5 of 6 saved without a change");
  assert.equal(scoreLine(row({ key: "flag", decided: 4, accepted: 3 })), "3 of 4 were useful");
  assert.deepEqual([scoreLine(row({ decided: 0, accepted: 0, rate: null })), scorePercent(row({ rate: null }))], ["Nothing decided yet", "–"]);
});

test("a number typed into the board report that isn't in the books is caught", () => {
  assert.deepEqual(numbersIn("$1,234.50 on Dec 9, up 4%."), ["1234.50", "9", "4%"]);
  const allowed = ["18420.00", "18420", "2026", "9", "30"];
  assert.deepEqual(notInTheBooks("In November 2026, $18,420.00 came in.", allowed), []);
  assert.deepEqual(notInTheBooks("We received $18,420 and expect $5,000 more, up 9%.", allowed), ["5000", "9%"]);
});

test("a photo's outcome is counts only: values read, hard to read, and changed by the treasurer", () => {
  const head = [{ read: true, sure: true, edited: false }, { read: true, sure: false, edited: true }, { read: false, sure: true, edited: true }];
  const lines = [{ unsure: ["amount"], edited: ["amount", "name"] }, { unsure: [], edited: [] }, { added: true, unsure: [], edited: ["name"] }];
  assert.deepEqual(photoCounts(head, lines, 3), { valuesRead: 8, valuesUnsure: 2, valuesChanged: 3 });
});
