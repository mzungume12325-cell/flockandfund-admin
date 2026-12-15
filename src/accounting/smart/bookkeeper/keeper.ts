// Prepared for you: the shapes the Api's /accounting/smart/bookkeeper routes answer with (SmartBookkeeper.ts),
// and the small decisions the screens make. No imports, so the unit tests run on their own.

/** The side menu shows how many things wait; this event tells it the number changed. */
export const PREPARED_CHANGED = "ff-prepared-changed";

export interface EntryRef { entryId: string; number: number; date: string; cents?: number }
export type Kind = "sort" | "match" | "recurring" | "flag";

export interface Item {
  id: string;
  kind: Kind;
  source: "last_time" | "ai" | "rule";
  date: string | null;
  title: string;
  amountCents: number | null;
  confidence: number;
  reason: string;
  entries: EntryRef[];
  bankTxnId?: string;
  bankAccountId?: string;
  accountId?: string;
  fundId?: string;
  accountName?: string;
  fundName?: string;
  match?: { entryId: string | null; cutoverItemId: string | null; number: number | null; date: string; memo: string | null };
  payeeId?: string | null;
  flag?: string;
  worded?: boolean;
}

export interface ScoreRow { key: string; label: string; decided: number; accepted: number; changed: number; dismissed: number; rate: number | null }
export interface Prepared {
  today: string;
  items: Item[];
  waiting: number;
  /** Bank lines nothing could be prepared for: they wait on the Bank page. */
  unprepared: number;
  /** Payees not yet asked about. */
  toGuess: number;
  scores: { days30: ScoreRow[]; days90: ScoreRow[] };
  learning: { examplesLastSent: number | null; requestsToday: number; dailyLimit: number };
}
export interface ApproveResult { results: { id: string; ok: boolean; entryNumber?: number; message?: string }[]; approved: number }

export interface Figure { key: string; label: string; cents: number; shown: string; source: string }
export interface CloseCheck { key: string; status: "ok" | "warning" | "blocking"; title: string; detail: string }
export interface MonthEnd {
  ym: string; monthName: string; year: number; from: string; to: string; closed: boolean; lockedThroughDate: string | null;
  figures: Figure[];
  different: { accountId: string; name: string; type: "income" | "expense"; cents: number; usualCents: number; monthsCompared: number; sentence: string }[];
  checks: CloseCheck[];
  canClose: boolean;
  inShort: { paragraphs: string[]; by: "smart" | "figures" };
}
export interface BoardDraft {
  ym: string; monthName: string; year: number; to: string; lockedThroughDate: string | null;
  figures: Figure[];
  draft: string[];
  by: "smart" | "figures";
  ours: string[];
  allowedNumbers: string[];
  suggestionId: string | null;
}

// ---------- the list ----------

export const GROUPS: { kind: Kind; label: string }[] = [
  { kind: "sort", label: "Bank lines sorted" },
  { kind: "match", label: "Bank lines matched" },
  { kind: "recurring", label: "Bills usually paid by now" },
  { kind: "flag", label: "Worth a look" }
];

/** The list in its four groups, most routine first; a group with nothing in it is left out. */
export function grouped(items: Item[]): { kind: Kind; label: string; items: Item[] }[] {
  return GROUPS.map((g) => ({ ...g, items: items.filter((i) => i.kind === g.kind) })).filter((g) => g.items.length);
}

/** Only bank lines can be approved several at once: a bill or a thing worth a look needs its own look. */
export const canTick = (i: Item) => i.kind === "sort" || i.kind === "match";

export function badgeOf(i: Item): { text: string; tone: "success" | "accent" | "brand" } | null {
  if (i.kind === "match") return { text: "Match", tone: "brand" };
  if (i.kind === "sort") return i.source === "ai" ? { text: "First guess", tone: "accent" } : { text: "Same as last time", tone: "success" };
  return null;
}

/** "entry #231", "entries #231 and #236", "entries #212, #188 and #164". */
export function entryList(entries: EntryRef[]): string {
  const n = entries.map((e) => `#${e.number}`);
  if (!n.length) return "";
  if (n.length === 1) return `entry ${n[0]}`;
  return `entries ${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`;
}

/** The line under the heading: how many are waiting, and the promise that goes with them. */
export function waitingLine(count: number): string {
  const promise = "Nothing is added to the books until you approve it.";
  if (!count) return `Nothing is waiting. ${promise}`;
  return `${count} ${count === 1 ? "thing is" : "things are"} ready for you to check. ${promise}`;
}

/** What approving a prepared bank line does, in a sentence, with the category and fund now chosen. */
export function approvingDoes(i: Item, shown: { amount: string; day: string; account: string; fund: string }): string {
  if (i.kind === "match") return `Ties this bank line to ${i.match?.number ? `entry #${i.match.number}` : "the item from before your books began"}. A match adds nothing new to the books, and you can undo it on the Bank page.`;
  return `Adds one entry dated ${shown.day}: ${shown.amount} ${(i.amountCents ?? 0) < 0 ? "to" : "as"} ${shown.account}, ${shown.fund}, and marks this bank line as matched. It is recorded under your name, and you can take it back on the Bank page.`;
}

/** How a score reads: "46 of 50 approved as prepared", or that there is nothing to count yet. */
export function scoreLine(r: ScoreRow): string {
  if (!r.decided) return "Nothing decided yet";
  return `${r.accepted} of ${r.decided} ${r.key === "photo" ? "saved without a change" : r.key === "flag" || r.key === "recurring" ? "were useful" : "approved as prepared"}`;
}
export const scorePercent = (r: ScoreRow) => (r.rate === null ? "–" : `${Math.round(r.rate * 100)}%`);

// ---------- the board report draft ----------

/** Every number in a piece of writing, without $ and commas; a percentage keeps its sign. Same rule as the server's (core/smart/month.ts). */
export function numbersIn(text: string): string[] {
  return (text.match(/\d[\d,]*(?:\.\d+)?%?/g) ?? []).map((n) => n.replace(/,/g, "").replace(/\.$/, ""));
}

/** Numbers typed into the draft that are not figures from the books for that month. */
export function notInTheBooks(text: string, allowed: string[]): string[] {
  const ok = new Set(allowed);
  return [...new Set(numbersIn(text).filter((n) => !ok.has(n)))];
}

// ---------- photos ----------

/**
 * What goes into the log when a form filled from a photo is saved: how many values were read, how many
 * of those were marked hard to read, and how many the treasurer changed. Counts only.
 */
export function photoCounts(head: { read: boolean; sure: boolean; edited: boolean }[], lines: { added?: boolean; unsure: string[]; edited: string[] }[], partsPerLine: number) {
  const read = lines.filter((l) => !l.added);
  return {
    valuesRead: head.filter((h) => h.read).length + read.length * partsPerLine,
    valuesUnsure: head.filter((h) => h.read && !h.sure).length + read.reduce((n, l) => n + l.unsure.length, 0),
    valuesChanged: head.filter((h) => h.read && h.edited).length + read.reduce((n, l) => n + l.edited.length, 0)
  };
}
