// Flock & Fund: reading ChurchTrac's CSV exports (people and families, past gifts) and planning what to save.
// Pure functions only, so they can be tested with `node --test` (see churchtrac.test.ts). The screen is
// ChurchTracImportPage.tsx. Figma: page "ChurchTrac import (staff)" (103:2).
//
// ASSUMPTION: no real ChurchTrac file has been seen yet. Other vendors' migration guides say the CSVs have no
// header row, so staff say which column is which. The column orders below (ASSUMED_*) are only our first guess
// and must be checked against a real export (docs/churchtrac-export-research.md).

export type PeopleField =
  | "skip" | "familyId" | "familyName" | "fullName" | "lastName" | "firstName" | "middleName" | "nickName"
  | "familyRole" | "memberStatus" | "gender" | "birthDate" | "email" | "homePhone" | "mobilePhone" | "workPhone"
  | "address1" | "address2" | "city" | "state" | "zip" | "envelope";

export type GiftField = "skip" | "date" | "giver" | "envelope" | "email" | "amount" | "fee" | "category" | "type" | "checkNumber" | "memo";

export type ImportKind = "people" | "gifts";

export const PEOPLE_FIELDS: [PeopleField, string][] = [
  ["skip", "Leave out"],
  ["firstName", "First name"],
  ["lastName", "Last name"],
  ["fullName", "Whole name"],
  ["middleName", "Middle name"],
  ["nickName", "Goes by"],
  ["familyId", "Family number"],
  ["familyName", "Family name"],
  ["familyRole", "Family role"],
  ["memberStatus", "Member status"],
  ["gender", "Gender"],
  ["birthDate", "Birthday"],
  ["email", "Email"],
  ["homePhone", "Home phone"],
  ["mobilePhone", "Mobile phone"],
  ["workPhone", "Work phone"],
  ["address1", "Street address"],
  ["address2", "Address line 2"],
  ["city", "City"],
  ["state", "State"],
  ["zip", "ZIP code"],
  ["envelope", "Envelope number"]
];

export const GIFT_FIELDS: [GiftField, string][] = [
  ["skip", "Leave out"],
  ["date", "Date"],
  ["giver", "Giver's name"],
  ["envelope", "Envelope number"],
  ["email", "Giver's email"],
  ["amount", "Amount"],
  ["fee", "Fee"],
  ["category", "Category"],
  ["type", "Type or check number"],
  ["checkNumber", "Check number"],
  ["memo", "Memo"]
];

/** Our guess at ChurchTrac's column order (to be confirmed with a real export). */
export const ASSUMED_PEOPLE_COLUMNS: PeopleField[] = [
  "familyId",
  "lastName",
  "firstName",
  "nickName",
  "familyRole",
  "memberStatus",
  "gender",
  "birthDate",
  "email",
  "homePhone",
  "mobilePhone",
  "address1",
  "city",
  "state",
  "zip",
  "envelope"
];
export const ASSUMED_GIFT_COLUMNS: GiftField[] = [
  "date", "envelope", "giver", "category", "type", "amount", "fee", "memo"
];

export const BATCH_PREFIX = "From ChurchTrac, ";
export const IMPORT_KEY = "churchtrac";

// ---------- CSV ----------

/** Reads CSV text (quotes, doubled quotes, commas and line breaks inside quotes, CRLF, a leading BOM). Blank lines are dropped. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === "\"") {
        if (s[i + 1] === "\"") { cell += "\""; i++; } else quoted = false;
      } else cell += c;
    } else if (c === "\"" && cell.trim() === "") { quoted = true; cell = ""; } else if (c === ",") { row.push(cell.trim()); cell = ""; } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell.trim()); cell = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell.trim());
  if (row.some((x) => x !== "")) rows.push(row);
  return rows;
}

export const columnCount = (rows: string[][]) => rows.reduce((n, r) => Math.max(n, r.length), 0);

// ---------- values ----------

/** A date as written in the file, returned as YYYY-MM-DD (never shifted by a time zone), or null. */
export function parseDate(text: string, today = new Date()): string | null {
  const t = (text || "").trim().replace(/\s+\d{1,2}:\d{2}(:\d{2})?(\s*[AP]M)?$/i, "");
  let y: number, m: number, d: number;
  let r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (r) { y = +r[1]; m = +r[2]; d = +r[3]; } else {
    r = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/.exec(t);
    if (!r) return null;
    m = +r[1]; d = +r[2]; y = +r[3];
    if (r[3].length === 2) { const yy = today.getFullYear() % 100; y += y <= yy ? 2000 : 1900; }
  }
  if (m < 1 || m > 12 || d < 1) return null;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (d > days) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Money as written ("$1,000.00", "(20.00)", "-5") in cents, or null when it isn't an amount. */
export function parseCents(text: string): number | null {
  let t = (text || "").trim();
  if (!t) return null;
  let neg = false;
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1).trim(); }
  if (t.startsWith("-")) { neg = !neg; t = t.slice(1).trim(); }
  t = t.replace(/^\$/, "").replace(/,/g, "").trim();
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  const cents = Number(whole || "0") * 100 + Number((frac + "00").slice(0, 2));
  return neg ? -cents : cents;
}

export function money(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const a = Math.abs(cents);
  return `${sign}$${Math.floor(a / 100).toLocaleString("en-US")}.${String(a % 100).padStart(2, "0")}`;
}

export const ROLES = ["Head", "Spouse", "Child", "Other"] as const;
export type Role = typeof ROLES[number];

export function normalizeRole(text: string): Role | null {
  const t = (text || "").trim().toLowerCase();
  if (!t) return null;
  if (/^(head|primary|husband|father|mother|parent|hoh|head of household)$/.test(t)) return "Head";
  if (/^(spouse|wife|partner)$/.test(t)) return "Spouse";
  if (/^(child|son|daughter|kid|dependent|grandchild|stepchild)$/.test(t)) return "Child";
  return "Other";
}

export function normalizeGender(text: string): string | undefined {
  const t = (text || "").trim().toLowerCase();
  if (t === "m" || t === "male") return "Male";
  if (t === "f" || t === "female") return "Female";
  return undefined;
}

export type Method = "Cash" | "Check" | "Card" | "ACH" | "Other";

/** ChurchTrac's type column holds Cash, Card, ACH or a check number. */
export function parseGiftType(type: string, checkNumber = ""): { method: Method; details: string } {
  const t = (type || "").trim();
  const n = (checkNumber || "").trim();
  if (n) return { method: "Check", details: n.replace(/^#/, "") };
  if (/^#?\d+$/.test(t)) return { method: "Check", details: t.replace(/^#/, "") };
  const l = t.toLowerCase();
  if (!l || l === "cash" || l === "coin" || l === "currency") return { method: "Cash", details: "" };
  if (/^(check|cheque|chk)/.test(l)) return { method: "Check", details: (t.match(/\d+/) || [""])[0] };
  if (/(ach|bank|eft|echeck|e-check|direct)/.test(l)) return { method: "ACH", details: "" };
  if (/(card|visa|mastercard|amex|american express|discover|debit|credit|online)/.test(l)) return { method: "Card", details: "" };
  return { method: "Other", details: t };
}

// ---------- column guessing ----------

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const isPhone = (v: string) => { const d = v.replace(/\D/g, ""); return /^[\d\s().+-]+(x\d+)?$/i.test(v) && d.length >= 7 && d.length <= 11 && /[\s().-]/.test(v); };
const isZip = (v: string) => /^\d{5}(-\d{4})?$/.test(v);
const isState = (v: string) => /^[A-Z]{2}$/.test(v);
const isMoney = (v: string) => parseCents(v) !== null && /[.$]/.test(v);
const isRole = (v: string) => /^(head|spouse|child|other|wife|husband|son|daughter|partner)$/i.test(v);
const isGender = (v: string) => /^(m|f|male|female)$/i.test(v);
const isGiftType = (v: string) => /^(cash|card|ach|check|credit card|debit card|bank|eft|#?\d{1,7})$/i.test(v);

type Check<F> = Partial<Record<F & string, (v: string) => boolean>>;
const PEOPLE_CHECKS: Check<PeopleField> = { email: isEmail, homePhone: isPhone, mobilePhone: isPhone, workPhone: isPhone, zip: isZip, state: isState, birthDate: (v) => parseDate(v) !== null, familyRole: isRole, gender: isGender };
const GIFT_CHECKS: Check<GiftField> = { date: (v) => parseDate(v) !== null, amount: isMoney, fee: isMoney, email: isEmail, type: isGiftType };
// Checking our assumed order, any amount will do: Excel keeps $150.00 as the number 150, so there is no $ or point to see.
const ASSUMED_CHECKS: Check<GiftField> = { ...GIFT_CHECKS, amount: (v) => parseCents(v) !== null, fee: (v) => parseCents(v) !== null };

const HEADER_WORDS: Record<ImportKind, [RegExp, string][]> = {
  people: [
    [/^(first|first ?name|given name)$/i, "firstName"],
    [/^(last|last ?name|surname)$/i, "lastName"],
    [/^(name|full ?name)$/i, "fullName"],
    [/^middle/i, "middleName"],
    [/^(nick|nickname|goes by|preferred)/i, "nickName"],
    [/^(family ?id|family ?#|family ?number|household ?id)$/i, "familyId"],
    [/^(family|family ?name|household)$/i, "familyName"],
    [/^(role|family ?role|family ?position|relationship)$/i, "familyRole"],
    [/(member|status)/i, "memberStatus"],
    [/^(gender|sex)$/i, "gender"],
    [/(birth|dob)/i, "birthDate"],
    [/e-?mail/i, "email"],
    [/^(home|home ?phone|phone)$/i, "homePhone"],
    [/(cell|mobile)/i, "mobilePhone"],
    [/^work/i, "workPhone"],
    [/^(address|street|address ?1|address line 1)$/i, "address1"],
    [/^(address ?2|address line 2)$/i, "address2"],
    [/^city$/i, "city"],
    [/^(state|province)$/i, "state"],
    [/^(zip|zip ?code|postal)/i, "zip"],
    [/(envelope|env)/i, "envelope"]
  ],
  gifts: [
    [/date/i, "date"],
    [/(name|giver|donor|contributor)/i, "giver"],
    [/(envelope|env)/i, "envelope"],
    [/e-?mail/i, "email"],
    [/^(amount|total|gift)$/i, "amount"],
    [/fee/i, "fee"],
    [/(category|fund)/i, "category"],
    [/^(type|method|payment)/i, "type"],
    [/check/i, "checkNumber"],
    [/(memo|note)/i, "memo"]
  ]
};

/** True when the first row reads like column names rather than a person or a gift. */
export function looksLikeHeader(row: string[], kind: ImportKind): boolean {
  const hits = row.filter((c) => HEADER_WORDS[kind].some(([re]) => re.test(c.trim()))).length;
  const dataLike = row.some((c) => isEmail(c) || parseDate(c) !== null || isMoney(c));
  return hits >= 2 && !dataLike;
}

function fromHeader<F extends string>(header: string[], kind: ImportKind): F[] {
  const used = new Set<string>();
  return header.map((h) => {
    const hit = HEADER_WORDS[kind].find(([re, f]) => re.test(h.trim()) && !used.has(f));
    if (!hit) return "skip" as F;
    used.add(hit[1]);
    return hit[1] as F;
  });
}

const sample = (rows: string[][], i: number) => rows.map((r) => (r[i] || "").trim()).filter(Boolean).slice(0, 50);
const fits = (values: string[], test: (v: string) => boolean) => values.length > 0 && values.filter(test).length / values.length >= 0.8;

/**
 * A first guess for each column: column names when the file has them, else our assumed ChurchTrac order
 * checked against what is in each column, else what the values look like.
 */
export function guessColumns<F extends string>(rows: string[][], kind: ImportKind, hasHeader: boolean): F[] {
  const n = columnCount(rows);
  if (hasHeader && rows.length) { const g = fromHeader<F>(rows[0], kind); while (g.length < n) g.push("skip" as F); return g; }
  const data = rows;
  const assumed = (kind === "people" ? ASSUMED_PEOPLE_COLUMNS : ASSUMED_GIFT_COLUMNS) as string[];
  const checks = (kind === "people" ? PEOPLE_CHECKS : GIFT_CHECKS) as Record<string, (v: string) => boolean>;
  const assumedChecks = (kind === "people" ? PEOPLE_CHECKS : ASSUMED_CHECKS) as Record<string, (v: string) => boolean>;
  const out: string[] = [];
  const used = new Set<string>();
  for (let i = 0; i < n; i++) {
    const values = sample(data, i);
    let pick = "skip";
    const a = n === assumed.length ? assumed[i] : null;
    if (a && (!assumedChecks[a] || values.length === 0 || fits(values, assumedChecks[a]))) pick = a;
    else {
      const order = kind === "people" ? [
        "email", "birthDate", "zip", "state", "familyRole", "gender", "mobilePhone", "homePhone"
      ] : ["date", "amount", "fee", "email", "type"];
      for (const f of order) if (!used.has(f) && fits(values, checks[f])) { pick = f; break; }
    }
    if (pick !== "skip" && used.has(pick)) pick = "skip";
    used.add(pick);
    out.push(pick);
  }
  return out as F[];
}

/** What a mapping still lacks before the next step makes sense. */
export function missingFields(kind: ImportKind, mapping: string[]): string[] {
  const has = (f: string) => mapping.includes(f);
  const out: string[] = [];
  if (kind === "people") { if (!has("fullName") && !(has("firstName") && has("lastName"))) out.push("First and last name (or a whole-name column)"); } else {
    if (!has("date")) out.push("Date");
    if (!has("amount")) out.push("Amount");
    if (!has("giver") && !has("envelope") && !has("email")) out.push("Giver's name or envelope number");
    if (!has("category")) out.push("Category");
  }
  return out;
}

// ---------- names ----------

const TITLES = /^(mr|mrs|ms|miss|dr|rev|pastor|the)\.?$/i;
const lc = (s: string | null | undefined) => (s || "").trim().toLowerCase();

/** "Last, First", "Last, First & Second", "First Last", "Mr. and Mrs. John Smith" → first and last name. */
export function splitName(text: string): { first: string; last: string } {
  const t = (text || "").trim().replace(/\s+/g, " ");
  if (t.includes(",")) {
    const [last, rest] = t.split(/,(.*)/s).map((x) => x.trim());
    const first = rest.split(/\s*(?:&|\band\b|\+)\s*/i)[0].split(" ").filter((w) => !TITLES.test(w))[0] || "";
    return { first, last };
  }
  const words = t.split(" ").filter((w) => !TITLES.test(w) && !/^(&|and|\+)$/i.test(w) && !/^family$/i.test(w));
  if (words.length < 2) return { first: "", last: words[0] || "" };
  // "John & Mary Smith" → John Smith
  const amp = t.match(/^(?:(?:mr|mrs|ms|dr)\.?\s+)?(\S+)\s*(?:&|\band\b|\+)/i);
  if (amp && !TITLES.test(amp[1])) return { first: amp[1], last: words[words.length - 1] };
  return { first: words[0], last: words[words.length - 1] };
}

// ---------- people ----------

export interface ImportPerson {
  row: number;
  first: string; last: string; middle: string; nick: string;
  familyKey: string; familyName: string; role: Role | null;
  memberStatus: string; gender?: string; birthDate: string | null;
  email: string; homePhone: string; mobilePhone: string; workPhone: string;
  address1: string; address2: string; city: string; state: string; zip: string;
  envelope: string;
}
export interface Problem { row: number; reason: string }

/** Rows → people. `firstRow` is the row number people see for rows[0] (2 when a header row was dropped). */
export function readPeople(rows: string[][], mapping: PeopleField[], firstRow = 1): { people: ImportPerson[]; problems: Problem[] } {
  const people: ImportPerson[] = [];
  const problems: Problem[] = [];
  rows.forEach((r, i) => {
    const get = (f: PeopleField) => { const k = mapping.indexOf(f); return k >= 0 ? (r[k] || "").trim() : ""; };
    let first = get("firstName"), last = get("lastName");
    if ((!first || !last) && get("fullName")) { const s = splitName(get("fullName")); first = first || s.first; last = last || s.last; }
    const row = i + firstRow;
    if (!first && !last) { problems.push({ row, reason: "No first or last name" }); return; }
    const rawBirth = get("birthDate");
    const birthDate = rawBirth ? parseDate(rawBirth) : null;
    const email = get("email");
    if (rawBirth && !birthDate) problems.push({ row, reason: `Birthday "${rawBirth}" isn't a date we can read, so it is left blank` });
    people.push({
      row,
      first,
      last,
      middle: get("middleName"),
      nick: get("nickName"),
      familyKey: get("familyId") ? "id:" + get("familyId") : get("familyName") ? "name:" + lc(get("familyName")) : "",
      familyName: get("familyName"),
      role: normalizeRole(get("familyRole")),
      memberStatus: get("memberStatus"),
      gender: normalizeGender(get("gender")),
      birthDate,
      email: isEmail(email) ? email : "",
      homePhone: get("homePhone"),
      mobilePhone: get("mobilePhone"),
      workPhone: get("workPhone"),
      address1: get("address1"),
      address2: get("address2"),
      city: get("city"),
      state: get("state"),
      zip: get("zip"),
      envelope: get("envelope").replace(/^#/, "")
    });
  });
  return { people, problems };
}

export interface ExistingPerson { id: string; first: string; last: string; nick?: string; email?: string; donorNumber?: string; householdId?: string }

export interface PeoplePlan {
  families: { key: string; name: string; householdId?: string; members: (ImportPerson & { role: Role })[] }[];
  alreadyHere: { person: ImportPerson; existingId: string; how: "email" | "name" }[];
  newCount: number;
}

/** People already in the list (same email, else same first and last name) are skipped; the rest are grouped into families. */
export function planPeople(people: ImportPerson[], existing: ExistingPerson[]): PeoplePlan {
  const byEmail = new Map<string, ExistingPerson>();
  const byName = new Map<string, ExistingPerson[]>();
  for (const e of existing) {
    if (e.email) byEmail.set(lc(e.email), e);
    for (const f of new Set([lc(e.first), lc(e.nick)].filter(Boolean))) { const k = f + "|" + lc(e.last); byName.set(k, [...(byName.get(k) || []), e]); }
  }
  const alreadyHere: PeoplePlan["alreadyHere"] = [];
  const fresh: ImportPerson[] = [];
  const familyHousehold = new Map<string, string>();
  for (const p of people) {
    const hit = (p.email && byEmail.get(lc(p.email))) ? { e: byEmail.get(lc(p.email))!, how: "email" as const }
      : byName.get(lc(p.first) + "|" + lc(p.last))?.length ? { e: byName.get(lc(p.first) + "|" + lc(p.last))![0], how: "name" as const } : null;
    if (hit) {
      alreadyHere.push({ person: p, existingId: hit.e.id, how: hit.how });
      if (p.familyKey && hit.e.householdId && !familyHousehold.has(p.familyKey)) familyHousehold.set(p.familyKey, hit.e.householdId);
    } else fresh.push(p);
  }
  const groups = new Map<string, ImportPerson[]>();
  for (const p of fresh) {
    const key = p.familyKey || (p.address1 ? "addr:" + lc(p.last) + "|" + lc(p.address1) : "row:" + p.row);
    groups.set(key, [...(groups.get(key) || []), p]);
  }
  const families: PeoplePlan["families"] = [];
  for (const [key, members] of groups) {
    const householdId = familyHousehold.get(key);
    const hasHead = members.some((m) => m.role === "Head");
    const withRoles = members.map((m, i) => ({ ...m, role: (m.role ?? (!hasHead && !householdId && i === 0 ? "Head" : "Other")) as Role }));
    const head = withRoles.find((m) => m.role === "Head") || withRoles[0];
    families.push({ key, name: members.find((m) => m.familyName)?.familyName || head.last || head.first, householdId, members: withRoles });
  }
  return { families, alreadyHere, newCount: fresh.length };
}

/** The body for POST /membership/people. */
export function personPayload(p: ImportPerson & { role: Role }, householdId: string) {
  return {
    householdId,
    householdRole: p.role,
    name: { first: p.first, last: p.last, middle: p.middle || undefined, nick: p.nick || undefined, display: [p.nick || p.first, p.last].filter(Boolean).join(" ") },
    contactInfo: {
      email: p.email || undefined,
      homePhone: p.homePhone || undefined,
      mobilePhone: p.mobilePhone || undefined,
      workPhone: p.workPhone || undefined,
      address1: p.address1 || undefined,
      address2: p.address2 || undefined,
      city: p.city || undefined,
      state: p.state || undefined,
      zip: p.zip || undefined
    },
    birthDate: p.birthDate ? p.birthDate + "T12:00:00.000Z" : undefined,
    gender: p.gender,
    membershipStatus: p.memberStatus || undefined,
    donorNumber: p.envelope || undefined,
    importKey: IMPORT_KEY
  };
}

// ---------- gifts ----------

export interface ImportGift {
  row: number; date: string; giver: string; envelope: string; email: string;
  cents: number; feeCents: number; category: string; method: Method; methodDetails: string; memo: string;
}

export function readGifts(rows: string[][], mapping: GiftField[], firstRow = 1): { gifts: ImportGift[]; problems: Problem[] } {
  const gifts: ImportGift[] = [];
  const problems: Problem[] = [];
  rows.forEach((r, i) => {
    const get = (f: GiftField) => { const k = mapping.indexOf(f); return k >= 0 ? (r[k] || "").trim() : ""; };
    const row = i + firstRow;
    const date = parseDate(get("date"));
    const cents = parseCents(get("amount"));
    if (!date) { problems.push({ row, reason: get("date") ? `"${get("date")}" isn't a date we can read` : "No date" }); return; }
    if (cents === null) { problems.push({ row, reason: get("amount") ? `"${get("amount")}" isn't an amount we can read` : "No amount" }); return; }
    if (cents <= 0) { problems.push({ row, reason: `${money(cents)} is a refund or zero, so it is left out` }); return; }
    const { method, details } = parseGiftType(get("type"), get("checkNumber"));
    gifts.push({
      row,
      date,
      giver: get("giver"),
      envelope: get("envelope").replace(/^#/, ""),
      email: get("email"),
      cents,
      feeCents: Math.max(0, parseCents(get("fee")) ?? 0),
      category: get("category") || "(no category)",
      method,
      methodDetails: details,
      memo: get("memo")
    });
  });
  return { gifts, problems };
}

// ---------- split gifts ----------

/** One ChurchTrac category's share of a gift. */
export interface GiftPart { row: number; category: string; cents: number; feeCents: number; memo: string }

/** One gift as it is saved: a single donation, with one part per ChurchTrac category it was split across. */
export interface ImportDonation {
  row: number; rows: number[]; date: string; giver: string; envelope: string; email: string;
  cents: number; feeCents: number; method: Method; methodDetails: string; parts: GiftPart[];
}

const hasGiver = (g: Pick<ImportGift, "giver" | "envelope" | "email">) => !!(g.envelope || g.email || (g.giver && !NO_NAME.test(g.giver.trim())));

/**
 * ChurchTrac lists a gift split across categories (say $200 tithe and $25 missions on one check) as one row per
 * category. Those rows come back together as ONE gift with a part per category, by this rule:
 * rows next to each other in the file (no row between them, not even one left out) with the same date, the same
 * giver (name, envelope and email), the same method and the same check or reference number are one gift, as long
 * as each row has a category the gift doesn't have yet.
 * ASSUMPTION, to check against a real export: ChurchTrac prints a split gift's rows together, one per category,
 * and two separate gifts from one giver on one day differ in check number or method or sit apart in the file.
 * A repeated category starts a new gift, so two identical gifts stay two. Rows without a giver (loose plate
 * cash, "Anonymous") are never joined: nothing says they were one gift.
 */
export function joinSplitGifts(gifts: ImportGift[]): ImportDonation[] {
  const out: ImportDonation[] = [];
  let cur: ImportDonation | null = null;
  for (const g of gifts) {
    const part: GiftPart = { row: g.row, category: g.category, cents: g.cents, feeCents: g.feeCents, memo: g.memo };
    const last = cur ? cur.rows[cur.rows.length - 1] : -1;
    if (cur && g.row === last + 1 && hasGiver(g) && g.date === cur.date && giverKey(g) === giverKey(cur)
      && g.method === cur.method && lc(g.methodDetails) === lc(cur.methodDetails) && !cur.parts.some((p) => lc(p.category) === lc(g.category))) {
      cur.rows.push(g.row);
      cur.parts.push(part);
      cur.cents += g.cents;
      cur.feeCents += g.feeCents;
      continue;
    }
    cur = { row: g.row, rows: [g.row], date: g.date, giver: g.giver, envelope: g.envelope, email: g.email, cents: g.cents, feeCents: g.feeCents, method: g.method, methodDetails: g.methodDetails, parts: [part] };
    if (!hasGiver(g)) { out.push(cur); cur = null; continue; }
    out.push(cur);
  }
  return out;
}

export type GiverMatch =
  | { kind: "person"; personId: string; how: "envelope" | "email" | "name" }
  | { kind: "anonymous" }
  | { kind: "review"; candidates: string[] };

/** Giver names that mean nobody in particular. */
const NO_NAME = /^(anon|anonymous|cash|loose|plate|unknown)\b/i;

const normEnvelope = (s: string | undefined) => (s || "").trim().replace(/^#/, "").replace(/^0+(?=\d)/, "");

/** Envelope number first, then email, then name. Blank or "Anonymous" givers stay anonymous. */
export function matchGiver(g: Pick<ImportGift, "giver" | "envelope" | "email">, people: ExistingPerson[]): GiverMatch {
  const env = normEnvelope(g.envelope);
  if (env) { const hit = people.filter((p) => normEnvelope(p.donorNumber) === env); if (hit.length === 1) return { kind: "person", personId: hit[0].id, how: "envelope" }; }
  if (g.email) { const hit = people.filter((p) => lc(p.email) === lc(g.email)); if (hit.length === 1) return { kind: "person", personId: hit[0].id, how: "email" }; }
  const giver = (g.giver || "").trim();
  if (!giver || NO_NAME.test(giver)) return env ? { kind: "review", candidates: [] } : { kind: "anonymous" };
  const { first, last } = splitName(giver);
  const sameLast = people.filter((p) => lc(p.last) === lc(last));
  const exact = sameLast.filter((p) => lc(p.first) === lc(first) || (p.nick && lc(p.nick) === lc(first)));
  if (exact.length === 1) return { kind: "person", personId: exact[0].id, how: "name" };
  const loose = exact.length ? exact : sameLast.filter((p) => first && lc(p.first).startsWith(lc(first).replace(/\.$/, "")));
  return { kind: "review", candidates: (loose.length ? loose : sameLast).slice(0, 5).map((p) => p.id) };
}

export const giverKey = (g: Pick<ImportGift, "giver" | "envelope" | "email">) => [lc(g.giver), normEnvelope(g.envelope), lc(g.email)].join("|");

export interface GiverGroup { key: string; label: string; envelope: string; count: number; cents: number; match: GiverMatch }

/** One line per distinct giver, with how (or whether) they matched. */
export function groupGivers(gifts: Pick<ImportGift, "giver" | "envelope" | "email" | "cents">[], people: ExistingPerson[]): GiverGroup[] {
  const map = new Map<string, GiverGroup>();
  for (const g of gifts) {
    const key = giverKey(g);
    const cur = map.get(key);
    if (cur) { cur.count++; cur.cents += g.cents; continue; }
    map.set(key, { key, label: g.giver || (g.envelope ? `Envelope ${g.envelope}` : "No name"), envelope: g.envelope, count: 1, cents: g.cents, match: matchGiver(g, people) });
  }
  return [...map.values()];
}

export interface Fund { id: string; name: string }

/** A ChurchTrac category's likely fund: same name, a shared word, tithes and offerings to the general fund. */
export function guessFund(category: string, funds: Fund[]): string {
  const c = lc(category);
  const exact = funds.find((f) => lc(f.name) === c || lc(f.name).replace(/\s*fund$/, "") === c);
  if (exact) return exact.id;
  const words = c.split(/[^a-z]+/).filter((w) => w.length > 3 && w !== "fund");
  const shared = funds.find((f) => words.some((w) => lc(f.name).includes(w) || lc(f.name).includes(w.replace(/s$/, ""))));
  if (shared) return shared.id;
  if (/(tithe|offering|general|plate|weekly)/.test(c)) { const g = funds.find((f) => /general/i.test(f.name)); if (g) return g.id; }
  return "";
}

export const MONTHS = [
  "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"
];
export const batchName = (month: string) => `${BATCH_PREFIX}${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** Months (YYYY-MM) that already have a "From ChurchTrac, <month>" batch. */
export function importedMonths(batches: { name?: string | null }[]): Set<string> {
  const out = new Set<string>();
  for (const b of batches) {
    const m = new RegExp("^" + BATCH_PREFIX + "(\\w+) (\\d{4})$").exec((b.name || "").trim());
    if (!m) continue;
    const i = MONTHS.indexOf(m[1]);
    if (i >= 0) out.add(`${m[2]}-${String(i + 1).padStart(2, "0")}`);
  }
  return out;
}

export interface MonthPlan { month: string; name: string; gifts: ImportDonation[]; cents: number; batchDate: string; already: boolean }

export function groupByMonth(gifts: ImportDonation[], already: Set<string>): MonthPlan[] {
  const map = new Map<string, ImportDonation[]>();
  for (const g of gifts) { const m = g.date.slice(0, 7); map.set(m, [...(map.get(m) || []), g]); }
  return [...map.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([month, list]) => ({
    month,
    name: batchName(month),
    gifts: list,
    cents: list.reduce((a, g) => a + g.cents, 0),
    batchDate: list.map((g) => g.date).sort().slice(-1)[0] + "T12:00:00.000Z",
    already: already.has(month)
  }));
}

/**
 * The body for POST /giving/donations: one donation, one fund line per fund (parts whose categories go to the
 * same fund are added together). personId null = anonymous. `fundFor` gives the fund chosen for a category.
 */
export function donationPayload(g: ImportDonation, batchId: string, personId: string | null, fundFor: (category: string) => string) {
  const byFund = new Map<string, number>();
  for (const p of g.parts) { const f = fundFor(p.category); byFund.set(f, (byFund.get(f) ?? 0) + p.cents); }
  const named = g.parts.filter((p) => p.category !== "(no category)");
  const categories = g.parts.length > 1
    ? `split: ${g.parts.map((p) => `${p.category} ${money(p.cents)}`).join(", ")}`
    : named.length ? `category ${named[0].category}` : "";
  const memos = [...new Set(g.parts.map((p) => p.memo).filter(Boolean))].join("; ");
  const notes = ["From ChurchTrac", categories, g.feeCents ? `fee ${money(g.feeCents)}` : "", memos].filter(Boolean).join(" · ");
  return {
    batchId,
    personId,
    donationDate: g.date + "T12:00:00.000Z",
    amount: g.cents / 100,
    method: g.method === "Other" ? (g.methodDetails || "Other") : g.method,
    methodDetails: g.method === "Other" ? "" : g.methodDetails,
    notes,
    fundDonations: [...byFund].map(([fundId, cents]) => ({ fundId, amount: cents / 100 }))
  };
}

export const chunk = <T, >(list: T[], size: number): T[][] => { const out: T[][] = []; for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size)); return out; };
