import { useQuery } from "@tanstack/react-query";
import { DateHelper, Permissions, UserHelper } from "@churchapps/apphelper";
import type { DonationBatchInterface, DonationInterface, PersonInterface, TaskInterface } from "@churchapps/helpers";
import { acctGet, type Home, type Status } from "../accounting/api";
import { canSeeAccounting } from "../accounting/access";
import { reportsCall, canReviewReports } from "../moderation/ReportedMessagesPage";
import { canSeeBatches, isBatchClosed, type BatchWithStatus } from "../donations/batchAccess";
import { loadPeopleNames } from "../donations/loadPeopleNames";
import type { GatewayEventLogInterface } from "../donations/types";
import { addDays, attendanceWeeks, givingWeeks, newPeopleWeeks, ONLINE_BATCH_NAME, weekStart, type GiftLike, type WeekNumbers } from "./homeMath";

// Everything the staff Home counts comes from routes the app already uses; nothing here needs a new server route.
// Each number is asked for only when the person may see it, so a pastor without giving access never loads money.

const can = (p: { api: string; contentType: string; action: string }) => UserHelper.checkAccess(p);
const DAY = 24 * 60 * 60 * 1000;
const day = (d: Date) => DateHelper.formatHtml5Date(d);

export interface FailedGifts { count: number; names: string[]; latest: Date | null }

export const useAccounting = () => {
  const allowed = canSeeAccounting();
  const status = useQuery<Status>({ queryKey: ["home-acct-status"], queryFn: () => acctGet<Status>("/status"), enabled: allowed, retry: false, staleTime: 60_000 });
  const ready = !!status.data?.enabled && !!status.data?.openingDone;
  const home = useQuery<Home>({ queryKey: ["home-acct-home"], queryFn: () => acctGet<Home>("/home"), enabled: allowed && ready, retry: false, staleTime: 60_000 });
  return { allowed, status: status.data, ready, home: home.data, failed: status.isError || home.isError, loading: allowed && (status.isPending || (ready && home.isPending)) };
};

export const useFailedGifts = (): FailedGifts | null => {
  const allowed = can(Permissions.givingApi.donations.viewSummary);
  const logs = useQuery<GatewayEventLogInterface[]>({ queryKey: ["/eventLog/type/failed", "GivingApi"], enabled: allowed, placeholderData: [] });
  const open = (logs.data || []).filter((l) => !l.resolved);
  const ids = Array.from(new Set(open.map((l) => l.personId).filter(Boolean) as string[]));
  const people = useQuery<PersonInterface[]>({ queryKey: ["people-names", ids.join(",")], queryFn: () => loadPeopleNames(ids), enabled: allowed && ids.length > 0 && can(Permissions.membershipApi.people.view), placeholderData: [] });
  if (!allowed) return null;
  const latest = open.reduce<Date | null>((m, l) => { const d = l.created ? new Date(l.created) : null; return d && !isNaN(d.getTime()) && (!m || d > m) ? d : m; }, null);
  return { count: open.length, names: ids.map((id) => people.data?.find((p) => p.id === id)?.name?.display || "").filter(Boolean), latest };
};

export const useOpenBatch = (): BatchWithStatus[] => {
  const allowed = canSeeBatches();
  const batches = useQuery<BatchWithStatus[]>({ queryKey: ["/donationbatches", "GivingApi"], placeholderData: [], enabled: allowed });
  if (!allowed) return [];
  // Same rule as the old dashboard: open batches dated in the last 30 days, not the online batch.
  const since = Date.now() - 30 * DAY;
  return (batches.data || []).filter((b: DonationBatchInterface) => !isBatchClosed(b) && b.name !== ONLINE_BATCH_NAME && !!b.batchDate && new Date(b.batchDate).getTime() >= since);
};

export const useReportedCount = (): number => {
  const allowed = canReviewReports();
  const q = useQuery<{ open: number }>({ queryKey: ["home-reports-count"], queryFn: () => reportsCall<{ open: number }>("GET", "/count"), enabled: allowed, retry: false, staleTime: 60_000 });
  return allowed ? q.data?.open || 0 : 0;
};

export const useMyTasks = (): TaskInterface[] => {
  const personId = UserHelper.person?.id;
  const q = useQuery<TaskInterface[]>({ queryKey: ["/tasks", "DoingApi"], enabled: !!personId, placeholderData: [] });
  return (q.data || []).filter((t) => t.assignedToId === personId && t.status === "Open");
};

/** Gifts this week and last week, and how much of this week came in online. From the gift list, so it needs Donations / View. */
export const useGivingWeeks = (): WeekNumbers | null => {
  const allowed = can(Permissions.givingApi.donations.view);
  const from = addDays(weekStart(), -7);
  const gifts = useQuery<DonationInterface[]>({ queryKey: ["/donations?startDate=" + day(from) + "&endDate=" + day(new Date()), "GivingApi"], enabled: allowed });
  const batches = useQuery<BatchWithStatus[]>({ queryKey: ["/donationbatches", "GivingApi"], placeholderData: [], enabled: allowed });
  if (!allowed || !gifts.data) return null;
  const online = new Set((batches.data || []).filter((b) => b.name === ONLINE_BATCH_NAME && b.id).map((b) => b.id as string));
  return givingWeeks(gifts.data as GiftLike[], online);
};

/** Attendance on the most recent Sunday and the Sunday before, from the weekly trend the attendance page uses. */
export const useAttendanceWeeks = (): { last: number; before: number } | null => {
  const allowed = can(Permissions.attendanceApi.attendance.viewSummary);
  const trend = useQuery<{ week: string; visits: number | string }[]>({ queryKey: ["/attendancerecords/trend?campusId=0&serviceId=0&serviceTimeId=0&groupId=0", "AttendanceApi"], enabled: allowed });
  if (!allowed || !trend.data) return null;
  return attendanceWeeks(trend.data);
};

/** People added this week and last week (the server's newest 25 people, so a busy week reads "25+"). */
export const useNewPeople = (): { thisWeek: number; lastWeek: number; capped: boolean } | null => {
  const allowed = can(Permissions.membershipApi.people.view);
  const recent = useQuery<(PersonInterface & { dateAdded?: string })[]>({ queryKey: ["/people/recent", "MembershipApi"], enabled: allowed });
  if (!allowed || !recent.data) return null;
  return newPeopleWeeks(recent.data);
};

/** The set-up steps for a church that has just started. A step is null (left out) when this person can't act on it. */
export const useSetupSteps = (booksReady: boolean | null) => {
  const admin = can(Permissions.membershipApi.settings.edit);
  const money = admin && can(Permissions.givingApi.settings.edit);
  const funds = useQuery<unknown[]>({ queryKey: ["/funds", "GivingApi"], enabled: money });
  const gateways = useQuery<unknown[]>({ queryKey: ["/gateways", "GivingApi"], enabled: money });
  const people = useQuery<PersonInterface[]>({ queryKey: ["/people/recent", "MembershipApi"], enabled: admin && can(Permissions.membershipApi.people.view) });
  if (!admin || (money && (!funds.data || !gateways.data)) || !people.data) return null;
  return {
    funds: money ? (funds.data?.length || 0) > 0 : null,
    books: booksReady,
    giving: money ? (gateways.data?.length || 0) > 0 : null,
    people: people.data.length > 1
  };
};
