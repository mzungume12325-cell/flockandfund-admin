// Small pure helpers for the accounting screens: money, dates, ids, and reading a bank file's
// column names. No imports, so they can be tested with plain `node --test`.

/** 164000 → "$1,640.00"; with sign: "+$1,640.00" / "-$12.00". */
export function money(cents: number, opts: { sign?: boolean; currency?: string } = {}): string {
  const abs = Math.abs(cents) / 100;
  const text = new Intl.NumberFormat("en-US", { style: "currency", currency: opts.currency || "USD" }).format(abs);
  if (cents < 0) return `-${text}`;
  return opts.sign && cents > 0 ? `+${text}` : text;
}

/** What a treasurer types ("1,640", "$1640.5", "(12.00)", "-12") → whole cents, or null if it isn't an amount. */
export function parseMoney(text: string): number | null {
  let t = String(text ?? "").trim();
  if (!t) return null;
  let negative = false;
  if (/^\(.*\)$/.test(t)) { negative = true; t = t.slice(1, -1); }
  t = t.replace(/[$,\s]/g, "");
  if (t.startsWith("-")) { negative = !negative; t = t.slice(1); }
  if (!/^\d*(\.\d{0,2})?$/.test(t) || t === "" || t === ".") return null;
  const [whole, frac = ""] = t.split(".");
  const cents = Number(whole || "0") * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"
];
const parts = (iso: string) => String(iso ?? "").slice(0, 10).split("-").map(Number);

/** "2026-12-09" → "Dec 9". Works on the text of the date, so it never shifts a day by time zone. */
export function shortDate(iso: string): string {
  const [, m, d] = parts(iso);
  return m >= 1 && m <= 12 && d ? `${MONTHS[m - 1].slice(0, 3)} ${d}` : String(iso ?? "");
}

/** "2026-12-09" → "December 9, 2026". */
export function longDate(iso: string): string {
  const [y, m, d] = parts(iso);
  return m >= 1 && m <= 12 && d ? `${MONTHS[m - 1]} ${d}, ${y}` : String(iso ?? "");
}

/** "2026-11-30" → "November 2026"; monthName(..., false) → "November". */
export function monthName(iso: string, withYear = true): string {
  const [y, m] = parts(iso);
  if (!(m >= 1 && m <= 12)) return String(iso ?? "");
  return withYear ? `${MONTHS[m - 1]} ${y}` : MONTHS[m - 1];
}

export const firstOfMonth = (iso: string) => `${iso.slice(0, 7)}-01`;

/** The last day of the month `iso` is in. */
export function endOfMonth(iso: string): string {
  const [y, m] = parts(iso);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** The last day of the month before the one `iso` is in. */
/** The first day of every month from the month of `from` to the month of `to`, oldest first. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7));
  const last = to.slice(0, 7);
  for (let i = 0; i < 600; i++) {
    const ym = `${y}-${String(m).padStart(2, "0")}`;
    if (ym > last) break;
    out.push(`${ym}-01`);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

/**
 * Where a day falls in the church's year. The fiscal year is named for the calendar year it ends in:
 * with a July start, August 2026 is month 2 of fiscal year 2027.
 */
export function fiscalPeriod(iso: string, startMonth: number): { fiscalYear: number; month: number; yearStart: string } {
  const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7));
  const startYear = m >= startMonth ? y : y - 1;
  return { fiscalYear: startMonth === 1 ? y : startYear + 1, month: ((m - startMonth + 12) % 12) + 1, yearStart: `${startYear}-${String(startMonth).padStart(2, "0")}-01` };
}

export function endOfMonthBefore(iso: string): string {
  const [y, m] = parts(iso);
  return new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
}

/** Text from the ledger with its 2026-11-30 style dates written out: "…through November 30, 2026". */
export function friendly(text: string | null | undefined): string {
  return String(text ?? "").replace(/\b\d{4}-\d{2}-\d{2}\b/g, (d) => longDate(d));
}

/** A UTC timestamp from the server ("2026-12-14 03:10:00") as the date it was here. */
export function localDay(utc: string): string {
  const d = new Date(String(utc).replace(" ", "T").replace(/(\.\d+)?Z?$/, "Z"));
  if (Number.isNaN(d.getTime())) return String(utc).slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** An 11-character id made in the browser, so saving twice (a double click, a retry) records once. */
export function newId(): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(11);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export interface BankMapping {
  date: string;
  description: string;
  amount?: string;
  debit?: string;
  credit?: string;
  checkNumber?: string;
  id?: string;
  dateOrder: "MDY" | "DMY" | "YMD";
}

/** The first line of a CSV file as column names (quoted names and commas inside quotes handled). */
export function csvHeader(text: string): string[] {
  const raw = String(text ?? "");
  // Some banks start the file with a byte-order mark; drop it.
  const line = (raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw).split(/\r?\n/)[0] ?? "";
  const out: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === "\"" && line[i + 1] === "\"") { cell += "\""; i++; } else if (ch === "\"") quoted = false; else cell += ch;
    } else if (ch === "\"") quoted = true; else if (ch === ",") { out.push(cell.trim()); cell = ""; } else cell += ch;
  }
  out.push(cell.trim());
  return out;
}

/**
 * Work out which column is which from the names banks usually use. Returns what it could find;
 * `complete` is false when the treasurer has to pick (no date, no description, or no amount).
 */
/** True when a file's first row is already a bank line (a date or an amount in it) rather than column names. */
export function firstRowIsData(cells: string[]): boolean {
  return cells.some((c) => { const v = c.trim(); return /^\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}$/.test(v) || /^[-+(]?\$?\d[\d,]*\.\d{2}\)?-?$/.test(v); });
}

export function guessMapping(headers: string[]): { mapping: Partial<BankMapping>; complete: boolean } {
  const find = (...patterns: RegExp[]) => {
    for (const p of patterns) { const h = headers.find((x) => p.test(x.trim())); if (h) return h; }
    return undefined;
  };
  const date = find(/^(posting |posted |transaction |trans\.? |effective )?date$/i, /date/i);
  // In order of preference: Chase files have both "Details" (just DEBIT/CREDIT) and "Description".
  const description = find(/^description$/i, /^memo$/i, /^(payee|name)$/i, /desc/i, /memo|payee/i, /^(details?|transaction)$/i, /detail/i);
  const amount = find(/^amount$/i, /^(transaction )?amount/i);
  const debit = find(/^(debits?|withdrawals?|money out|amount debit)$/i, /debit|withdraw/i);
  const credit = find(/^(credits?|deposits?|money in|amount credit)$/i, /credit|deposit/i);
  const checkNumber = find(/^(check|cheque)( ?(number|no\.?|#))?$/i, /check ?(number|no|#)/i);
  const id = find(/^(transaction |reference |ref\.? )?(id|number|no\.?|#)$/i, /^(fitid|reference)$/i);
  const mapping: Partial<BankMapping> = { dateOrder: "MDY" };
  if (date) mapping.date = date;
  if (description) mapping.description = description;
  if (amount) mapping.amount = amount;
  else if (debit && credit) { mapping.debit = debit; mapping.credit = credit; }
  if (checkNumber) mapping.checkNumber = checkNumber;
  if (id && id !== checkNumber) mapping.id = id;
  return { mapping, complete: !!(mapping.date && mapping.description && (mapping.amount || (mapping.debit && mapping.credit))) };
}
