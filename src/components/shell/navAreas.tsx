import React from "react";
import { Locale, Permissions, UserHelper } from "@churchapps/apphelper";
import {
  AccountBalanceOutlined, AssignmentOutlined, CalendarTodayOutlined, FavoriteBorder, HomeOutlined,
  LanguageOutlined, OndemandVideoOutlined, SmsOutlined, PeopleOutline, PersonOutline, PhoneIphoneOutlined, TuneOutlined
} from "@mui/icons-material";
import { SecondaryMenuHelper, type SecondaryMenuData } from "../../helpers/SecondaryMenuHelper";
import { hasAllGroupsAccess, hasPlansEditAccess } from "../../helpers";
import { canSeeBatches } from "../../donations/batchAccess";
import { canSeeAccounting } from "../../accounting/access";

/** Wording for the staff app shell and Home; English is the fallback when a language file has no entry yet. */
export const L = (key: string, fallback: string) => Locale.label("staff." + key, fallback);

export interface NavLeaf { url: string; label: string; /** Things waiting on that page. */ count?: number }
export type NavGroup = "main" | "money" | "ministry" | "online" | "bottom";
export interface NavArea {
  key: string;
  label: string;
  url: string;
  icon: React.ReactElement;
  group: NavGroup;
  /** Paths that belong to this area (the area is "current" on any of them). */
  prefixes: string[];
  children: NavLeaf[];
  /** Things waiting (failed gifts, join requests): shown as a small gold number. */
  count?: number;
}

export interface NavFlags extends SecondaryMenuData {
  isFormMember?: boolean;
  failedGifts?: number;
  joinRequests?: number;
  approvals?: number;
  /** Smart plan: things prepared and waiting for the treasurer. */
  prepared?: number;
  /** Texting with our own numbers is switched on for this church (the server answers available or has a number). */
  texting?: boolean;
}

export const GROUP_LABELS: Record<Exclude<NavGroup, "main" | "bottom">, () => string> = {
  money: () => L("nav.money", "Money"),
  ministry: () => L("nav.ministry", "Ministry"),
  online: () => L("nav.online", "Online")
};

const can = (p: { api: string; contentType: string; action: string }) => UserHelper.checkAccess(p);

// The accounting screens' own tab row is now these sidebar items. Overview is the old Home tab; "Funds and accounts" so it isn't
// confused with Giving > Funds.
export const accountingLeaves = (prepared?: number): NavLeaf[] => [
  { url: "/accounting", label: L("nav.acctOverview", "Overview") },
  { url: "/accounting/prepared", label: L("nav.acctPrepared", "Prepared for you"), count: prepared || undefined },
  { url: "/accounting/deposit", label: L("nav.acctDeposits", "Deposits") },
  { url: "/accounting/pay", label: L("nav.acctPay", "Pay a bill") },
  { url: "/accounting/bank", label: L("nav.acctBank", "Bank") },
  { url: "/accounting/move", label: L("nav.acctMove", "Move money") },
  { url: "/accounting/close", label: L("nav.acctClose", "Close the month") },
  { url: "/accounting/reports", label: L("nav.acctReports", "Reports") },
  { url: "/accounting/history", label: L("nav.acctHistory", "History") },
  { url: "/accounting/funds", label: L("nav.acctFunds", "Funds and accounts") },
  { url: "/accounting/budget", label: L("nav.acctBudget", "Budget") }
];

const leaves = (items: { url: string; label: string }[]) => items.map(({ url, label }) => ({ url, label }));

/**
 * The areas of the side menu, with the same permission rules as the old top menu (Header.tsx) and its sub-menus
 * (SecondaryMenuHelper): an area a person can't use is left out.
 */
export const buildAreas = (f: NavFlags): NavArea[] => {
  const areas: NavArea[] = [];
  const data: SecondaryMenuData = { formPermission: f.formPermission || f.isFormMember, isMinistryMember: f.isMinistryMember, canImport: f.canImport, search: "" };

  areas.push({ key: "home", label: L("nav.home", "Home"), url: "/", icon: <HomeOutlined />, group: "main", prefixes: ["/dashboard"], children: [] });

  const people = SecondaryMenuHelper.getPeopleMenu("/people", data).menuItems
    .filter((m) => m.url !== "/groups")
    .map((m) => (m.url === "/people" ? { ...m, label: L("nav.everyone", "Everyone") } : m));
  if (people.length) areas.push({ key: "people", label: L("nav.people", "People"), url: people[0].url, icon: <PersonOutline />, group: "main", prefixes: ["/people", "/attendance", "/forms"], children: leaves(people) });

  if (hasAllGroupsAccess()) {
    const groups: NavLeaf[] = [{ url: "/groups", label: L("nav.allGroups", "All groups") }];
    if (can(Permissions.membershipApi.groupMembers.edit)) groups.push({ url: "/groups/pending", label: L("nav.joinRequests", "Join requests") });
    groups.push({ url: "/groups/health", label: L("nav.groupHealth", "Group health") });
    areas.push({ key: "groups", label: L("nav.groups", "Groups"), url: "/groups", icon: <PeopleOutline />, group: "main", prefixes: ["/groups"], children: groups, count: f.joinRequests });
  }

  const givingUrl = can(Permissions.givingApi.donations.viewSummary) ? "/donations" : canSeeBatches() ? "/donations/batches" : "";
  if (givingUrl) {
    const giving = SecondaryMenuHelper.getDonationsMenu("/donations", data).menuItems;
    areas.push({ key: "giving", label: L("nav.giving", "Giving"), url: givingUrl, icon: <FavoriteBorder />, group: "money", prefixes: ["/donations"], children: leaves(giving), count: f.failedGifts });
  }
  if (canSeeAccounting()) areas.push({ key: "accounting", label: L("nav.accounting", "Accounting"), url: "/accounting", icon: <AccountBalanceOutlined />, group: "money", prefixes: ["/accounting"], children: accountingLeaves(f.prepared) });

  const canViewPlans = hasPlansEditAccess() || f.isMinistryMember;
  const serving = SecondaryMenuHelper.getServingMenu("/serving", data).menuItems;
  areas.push({ key: "serving", label: L("nav.serving", "Serving"), url: canViewPlans ? "/serving" : "/serving/tasks", icon: <AssignmentOutlined />, group: "ministry", prefixes: ["/serving"], children: leaves(serving) });

  const contentEdit = can(Permissions.contentApi.content.edit);
  if (contentEdit) {
    areas.push({ key: "calendar", label: L("nav.calendar", "Calendar"), url: "/calendars", icon: <CalendarTodayOutlined />, group: "ministry", prefixes: ["/calendars", "/registrations"], children: leaves(SecondaryMenuHelper.getCalendarMenu("/calendars").menuItems), count: f.approvals });
  }
  if (can(Permissions.contentApi.streamingServices.edit)) {
    areas.push({ key: "sermons", label: L("nav.sermons", "Sermons"), url: "/sermons", icon: <OndemandVideoOutlined />, group: "ministry", prefixes: ["/sermons"], children: leaves(SecondaryMenuHelper.getSermonsMenu("/sermons").menuItems) });
  }
  if (contentEdit) {
    areas.push({ key: "website", label: L("nav.website", "Website"), url: "/site/pages", icon: <LanguageOutlined />, group: "online", prefixes: ["/site"], children: leaves(SecondaryMenuHelper.getSiteMenu("/site").menuItems) });
  }
  if (contentEdit || can(Permissions.membershipApi.settings.edit)) {
    areas.push({ key: "mobile", label: L("nav.mobile", "Mobile app"), url: "/mobile", icon: <PhoneIphoneOutlined />, group: "online", prefixes: ["/mobile"], children: leaves(SecondaryMenuHelper.getMobileMenu("/mobile").menuItems) });
  }

  // Texting: only once the server has it switched on for this church, and only for people who may send texts.
  if (f.texting && can(Permissions.messagingApi.texting.send)) {
    areas.push({ key: "texting", label: L("nav.texting", "Texting"), url: "/texting-number", icon: <SmsOutlined />, group: "online", prefixes: ["/texting-number", "/texting"], children: [] });
  }

  const settingsUrl = can(Permissions.membershipApi.settings.edit) ? "/settings" : can(Permissions.membershipApi.roles.view) ? "/settings/roles" : "";
  if (settingsUrl) {
    areas.push({ key: "settings", label: L("nav.settings", "Settings"), url: settingsUrl, icon: <TuneOutlined />, group: "bottom", prefixes: ["/settings", "/admin"], children: leaves(SecondaryMenuHelper.getSettingsMenu("/settings").menuItems) });
  }
  return areas;
};

const under = (path: string, url: string) => path === url || path.startsWith(url + "/");

/** The area the page belongs to, and the sub-item that is the page (longest matching address wins). */
export const findCurrent = (areas: NavArea[], path: string): { area?: NavArea; leaf?: NavLeaf } => {
  if (path === "/" || path.startsWith("/dashboard")) return { area: areas.find((a) => a.key === "home") };
  const area = areas.find((a) => a.prefixes.some((p) => under(path, p)) || a.children.some((c) => under(path, c.url)));
  if (!area) return {};
  let leaf: NavLeaf | undefined;
  area.children.forEach((c) => { if (under(path, c.url) && (!leaf || c.url.length > leaf.url.length)) leaf = c; });
  return { area, leaf };
};
