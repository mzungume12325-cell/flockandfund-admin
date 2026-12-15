// The rules of a form filled from a photo, kept apart from the screens so they can be tested
// (__tests__/smartForm.test.mjs). Figma: page "Smart: photo to entry" (140:2), component Smart / Field (140:110).
//
//   gold  "read"     filled from the photo, not touched yet
//   red   "check"    filled, but the reader wasn't sure ("Check this: hard to read")
//   green "checked"  the treasurer ticked the line or typed over the value
//   plain            an ordinary field
//
// Save never waits for every line to be ticked, but a red line must be ticked or changed first, and
// when the total on the sheet differs from the lines, Save waits until a line is fixed or the
// treasurer ticks "The lines are right. The total on the sheet is wrong."

import { money, parseMoney } from "../format.ts";

export type Mark = "plain" | "read" | "check" | "checked" | "suggested";
export type Part = "name" | "checkNumber" | "fund" | "amount";

// ---------- what the server sends back (see the Api's SmartPhoto.ts) ----------

export interface PersonMatch { personId: string | null; name: string | null; candidates: { id: string; name: string }[] }
export interface ReadLine {
  from: string; kind: "person" | "loose_offering" | "other_income"; checkNumber: string | null; cash: boolean;
  fundText: string; fundId: string | null; description: string; cents: number | null; unsure: Part[];
  box: { top: number; bottom: number } | null; person?: PersonMatch | null;
}
export interface LastTime { payeeId: string | null; payeeName: string; times: number; accountId: string; fundId: string }
export interface Reading {
  readable: true; kind: "deposit" | "bill"; date: string | null; dateSure: boolean; totalCents: number | null; totalSure: boolean;
  countedBy: string; secondCounter: string; payee: string; payeeSure: boolean; accountNumber: string; billDate: string | null;
  dueDate: string | null; servicePeriod: string; lines: ReadLine[]; lastTime?: LastTime | null;
}
export type ReadResult = Reading | { readable: false; kind: "deposit" | "bill"; reason: string };

// ---------- one filled-in line ----------

/** What a deposit line becomes when saved: a gift from a person, a gift with no name, or other money counted as an income account. */
export type Role = { type: "person"; personId: string } | { type: "anon" } | { type: "other"; accountId: string };

export interface FormLine {
  key: string;
  from: string;
  ref: string; // check number, or "" for cash
  cash: boolean;
  fundId: string;
  amount: string;
  /** Parts the reader wasn't sure of. */
  unsure: Part[];
  /** Parts the treasurer typed over. */
  edited: Part[];
  ticked: boolean;
  /** Typed in by the treasurer, not read from the photo. */
  added: boolean;
  role: Role;
  candidates: { id: string; name: string }[];
  box: { top: number; bottom: number } | null;
}

export const mark = (l: Pick<FormLine, "unsure" | "edited" | "ticked" | "added">, part: Part): Mark =>
  l.added ? "plain" : l.ticked || l.edited.includes(part) ? "checked" : l.unsure.includes(part) ? "check" : "read";

/** A line the treasurer still has to look at before saving: something on it was hard to read and it hasn't been ticked or retyped. */
export const isOpenRed = (l: FormLine) => !l.added && !l.ticked && l.unsure.some((p) => !l.edited.includes(p));

export const cents = (l: Pick<FormLine, "amount">) => parseMoney(l.amount);

export interface FundInfo { id: string; name: string; restriction: string; givingFundId: string | null; active?: number }
export interface AccountInfo { id: string; code: string; name: string; type: string; systemRole: string | null; active: number }

/** The usual home for money that isn't a gift from a known person: designated gifts for a gift to a restricted fund, other income otherwise. */
export function otherAccount(fund: FundInfo | undefined, income: AccountInfo[], gift = true): string {
  const usable = income.filter((a) => a.type === "income" && a.active && !a.systemRole);
  const want = gift && fund?.restriction === "with_donor" ? "4100" : "4900";
  return (usable.find((a) => a.code === want) ?? usable.find((a) => a.code === "4900") ?? usable[0])?.id ?? "";
}

/** A gift can only go to a fund that takes gifts (linked to a giving fund). */
export const takesGifts = (fund: FundInfo | undefined) => !!fund?.givingFundId;

/**
 * The first choice for a line, from what was read: a confident match to a person is a gift on their
 * giving statement; loose plate cash is a gift with no name; anything else (a name we couldn't place,
 * a car wash) is other money, which the treasurer can change.
 */
export function defaultRole(line: ReadLine, fund: FundInfo | undefined, income: AccountInfo[]): Role {
  if (takesGifts(fund)) {
    if (line.kind === "person" && line.person?.personId) return { type: "person", personId: line.person.personId };
    if (line.kind === "loose_offering") return { type: "anon" };
  }
  return { type: "other", accountId: otherAccount(fund, income, line.kind !== "other_income") };
}

export const roleValue = (r: Role) => (r.type === "person" ? `person:${r.personId}` : r.type === "anon" ? "anon" : `other:${r.accountId}`);
export function roleFrom(value: string): Role {
  if (value === "anon") return { type: "anon" };
  if (value.startsWith("person:")) return { type: "person", personId: value.slice(7) };
  return { type: "other", accountId: value.slice(6) };
}

export function formLines(reading: Reading, funds: FundInfo[], income: AccountInfo[], generalFundId: string, newKey: () => string): FormLine[] {
  return reading.lines.map((l) => {
    const fundId = l.fundId ?? generalFundId;
    const fund = funds.find((f) => f.id === fundId);
    return {
      key: newKey(),
      from: l.from || l.description,
      ref: l.checkNumber ?? "",
      cash: l.cash,
      fundId,
      amount: l.cents === null ? "" : (l.cents / 100).toFixed(2),
      // A fund we couldn't place is filled with General and marked, so it gets a look.
      unsure: l.fundId || !l.fundText ? l.unsure : [...l.unsure, "fund"],
      edited: [],
      ticked: false,
      added: false,
      role: defaultRole(l, fund, income),
      candidates: l.person?.candidates ?? [],
      box: l.box
    };
  });
}

// ---------- the totals check ----------

export type Totals = { state: "none" } | { state: "match"; sheet: number; lines: number } | { state: "off"; sheet: number | null; lines: number; diff: number | null };

/** The total read from the sheet (or typed in its place) against the sum of the lines. No total, no check. */
export function totalsCheck(sheetText: string, lines: Pick<FormLine, "amount">[]): Totals {
  const sum = lines.reduce((a, l) => a + (cents(l) ?? 0), 0);
  if (!sheetText.trim()) return { state: "none" };
  const sheet = parseMoney(sheetText);
  if (sheet === null) return { state: "off", sheet: null, lines: sum, diff: null };
  return sheet === sum ? { state: "match", sheet, lines: sum } : { state: "off", sheet, lines: sum, diff: sheet - sum };
}

// ---------- may it be saved? ----------

export interface SaveCheck { ok: boolean; reason: string | null }

/**
 * Save waits for: every red line ticked or changed, totals that match (or the sheet-is-wrong tick),
 * and lines that can be saved at all. The reasons read as the button's note.
 */
export function saveCheck(input: { lines: FormLine[]; totals: Totals; sheetWrong: boolean; funds: FundInfo[] }): SaveCheck {
  const filled = input.lines.filter((l) => l.amount.trim() || l.from.trim());
  if (!filled.length) return { ok: false, reason: "Add at least one line with an amount." };
  const red = filled.filter(isOpenRed).length;
  if (red) return { ok: false, reason: `Tick or fix the ${red === 1 ? "line" : `${red} lines`} marked "Check this" first.` };
  if (filled.some((l) => { const c = cents(l); return c === null || c <= 0; })) return { ok: false, reason: "Each line needs a dollar amount, like 25.00." };
  if (filled.some((l) => !l.fundId)) return { ok: false, reason: "Choose a fund for each line." };
  if (filled.some((l) => l.role.type !== "other" && !takesGifts(input.funds.find((f) => f.id === l.fundId)))) {
    return { ok: false, reason: "A gift can only go to a fund that takes gifts. Choose another fund, or count it as other money." };
  }
  if (input.totals.state === "off" && !input.sheetWrong) return { ok: false, reason: "Save comes back when the totals match, or when you tick the box above." };
  return { ok: true, reason: null };
}

/** "1 of 6 lines ticked" */
export const tickedCount = (lines: FormLine[]) => {
  const read = lines.filter((l) => !l.added);
  return `${read.filter((l) => l.ticked).length} of ${read.length} ${read.length === 1 ? "line" : "lines"} ticked`;
};

/** The note kept on the entry: who counted, that it came from a photo, and the sheet-is-wrong tick when it was given. */
export function entryMemo(input: { counters: string[]; totals: Totals; sheetWrong: boolean; what: "sheet" | "bill" }): string {
  const parts: string[] = [];
  const counters = input.counters.map((c) => c.trim()).filter(Boolean);
  if (counters.length) parts.push(`Counted by ${counters.join(" and ")}.`);
  parts.push(PHOTO_MARK);
  if (input.sheetWrong && input.totals.state === "off") {
    const sheet = input.totals.sheet === null ? "unreadable" : money(input.totals.sheet);
    parts.push(`The total on the ${input.what} (${sheet}) was wrong; the lines (${money(input.totals.lines)}) were checked against the photo and confirmed.`);
  }
  return parts.join(" ").slice(0, 500);
}

/** Every entry filled from a photo says so in its note; the lists use it to offer the kept photo. */
export const PHOTO_MARK = "Filled from a photo.";
export const fromPhoto = (memo: string | null | undefined) => !!memo && memo.includes(PHOTO_MARK);

// ---------- saving a deposit ----------

/** The B1 gift (donation) for a line that is a gift, in the shape the giving routes take. */
export function giftBody(l: FormLine, input: { batchId: string; date: string; givingFundId: string }) {
  const c = cents(l) ?? 0;
  const check = !l.cash && l.ref.trim();
  return {
    batchId: input.batchId,
    personId: l.role.type === "person" ? l.role.personId : null,
    donationDate: input.date + "T12:00:00.000Z",
    amount: c / 100,
    method: check ? "Check" : "Cash",
    methodDetails: check ? l.ref.trim() : "",
    notes: l.role.type === "anon" && l.from.trim() ? `From a photo of the count sheet: ${l.from.trim()}` : "From a photo of the count sheet",
    fundDonations: [{ fundId: input.givingFundId, amount: c / 100 }]
  };
}

/** Other money on the deposit: the line's name and check number become its note. */
export function otherBody(l: FormLine) {
  const label = [l.from.trim(), !l.cash && l.ref.trim() ? `check ${l.ref.trim()}` : ""].filter(Boolean).join(", ");
  return { accountId: l.role.type === "other" ? l.role.accountId : "", fundId: l.fundId, amountCents: cents(l) ?? 0, memo: label || null };
}

/** Totals by fund, for the By fund card. */
export function byFund(lines: FormLine[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const l of lines) { const c = cents(l); if (c && c > 0 && l.fundId) out.set(l.fundId, (out.get(l.fundId) ?? 0) + c); }
  return out;
}
