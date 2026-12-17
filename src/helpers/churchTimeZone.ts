import { useQuery } from "@tanstack/react-query";
import { ApiHelper, UserHelper } from "@churchapps/apphelper";

// Service times are moments in time; staff should read them on the church's clock, not their own browser's.
// A pastor travelling, or a tester with a browser set to UTC, otherwise sees a 10:00 AM service as 4:00 PM.

/** The zone name when the browser knows it, else null. */
export const realZone = (z: unknown): string | null => {
  if (typeof z !== "string" || !z) return null;
  try { new Intl.DateTimeFormat("en-US", { timeZone: z }); return z; } catch { return null; }
};

/** The church's own time zone, else its first campus's that has one; null when neither is set. */
export async function churchTimeZone(): Promise<string | null> {
  const churchId = UserHelper.currentUserChurch?.church?.id;
  const church = churchId ? await ApiHelper.get("/churches/" + churchId, "MembershipApi").catch(() => null) as { timeZone?: string } | null : null;
  const own = realZone(church?.timeZone);
  if (own) return own;
  const campuses = await ApiHelper.get("/campuses", "MembershipApi").catch(() => []) as { timezone?: string }[];
  return (Array.isArray(campuses) ? campuses : []).map((c) => realZone(c.timezone)).find(Boolean) ?? null;
}

/** The church's time zone for formatting; undefined (the browser's own) while loading or when the church has none. */
export const useChurchTimeZone = (): string | undefined => {
  const churchId = UserHelper.currentUserChurch?.church?.id;
  const q = useQuery({ queryKey: ["church-time-zone", churchId], queryFn: churchTimeZone, enabled: !!churchId, staleTime: 60 * 60_000, retry: false });
  return q.data || undefined;
};

/** A clock time such as "10:00 AM" in the given zone (the browser's when none). */
export const clockIn = (at: Date, locale: string | undefined, timeZone?: string): string =>
  at.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit", timeZone });
