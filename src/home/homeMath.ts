// Week-on-week numbers for the staff Home, kept free of React and the API so they can be unit tested
// (homeMath.test.ts). Weeks run Sunday to Saturday, like the attendance trend on the server.

const DAY = 24 * 60 * 60 * 1000;
export const ONLINE_BATCH_NAME = "Online Donation"; // Api DonationBatchRepo.getOrCreateCurrent: where online gifts land

export const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const weekStart = (d = new Date()) => { const s = startOfDay(d); return addDays(s, -s.getDay()); };
export const sameDay = (a: Date, b: Date) => Math.abs(startOfDay(a).getTime() - startOfDay(b).getTime()) < DAY / 2;
/** A YYYY-MM-DD date (what the server sends for DATE columns) as local midday, so no time zone moves it a day. */
export const localDay = (value: string | Date) => (value instanceof Date ? value : new Date(String(value).slice(0, 10) + "T12:00:00"));

export interface GiftLike { amount?: number | string; donationDate?: string | Date; batchId?: string; currency?: string }
export interface WeekNumbers { thisWeek: number; lastWeek: number; onlineThisWeek: number; onlineCount: number; currency: string }

/** Gifts from the start of last week to today, split into this week and last week, with this week's online part. */
export function givingWeeks(gifts: GiftLike[], onlineBatchIds: Set<string>, today = new Date()): WeekNumbers {
  const start = weekStart(today);
  const from = addDays(start, -7);
  const when = (g: GiftLike) => (g.donationDate ? localDay(g.donationDate) : new Date(0));
  const sum = (l: GiftLike[]) => Math.round(l.reduce((s, g) => s + (Number(g.amount) || 0), 0) * 100) / 100;
  const thisWeek = gifts.filter((g) => when(g) >= start);
  const lastWeek = gifts.filter((g) => when(g) < start && when(g) >= from);
  const online = thisWeek.filter((g) => !!g.batchId && onlineBatchIds.has(g.batchId));
  return { thisWeek: sum(thisWeek), lastWeek: sum(lastWeek), onlineThisWeek: sum(online), onlineCount: online.length, currency: gifts.find((g) => g.currency)?.currency || "USD" };
}

/** Attendance on the most recent Sunday (this week's) and the Sunday before, from weekly trend rows. */
export function attendanceWeeks(rows: { week: string | Date; visits: number | string }[], today = new Date()) {
  const sunday = weekStart(today);
  const at = (d: Date) => Number(rows.find((r) => r.week && sameDay(localDay(r.week), d))?.visits || 0);
  return { last: at(sunday), before: at(addDays(sunday, -7)) };
}

/** People added this week and last week. `recent` is the server's newest 25, so a full list may hide more. */
export function newPeopleWeeks(recent: { dateAdded?: string | Date }[], today = new Date(), cap = 25) {
  const start = weekStart(today);
  const added = recent.map((p) => (p.dateAdded ? new Date(p.dateAdded) : null)).filter((d): d is Date => !!d && !isNaN(d.getTime()));
  const thisWeek = added.filter((d) => d >= start).length;
  const lastWeek = added.filter((d) => d < start && d >= addDays(start, -7)).length;
  return { thisWeek, lastWeek, capped: recent.length >= cap && thisWeek + lastWeek >= recent.length };
}
