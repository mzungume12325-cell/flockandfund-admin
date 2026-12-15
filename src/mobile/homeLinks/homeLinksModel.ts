// What the member app's Home does with the church's links, worked out here so the Home links screen can show a true
// preview before anything is saved. It mirrors the member app (B1App): phoneTabs in MobileAppBar.tsx, pickShortcuts in
// HomeTop.tsx, the "From {church}" list in DashboardPage.tsx and helpers/homeLinks.ts. Change both together.
// node --test src/mobile/homeLinks/homeLinksModel.test.ts

export const HOME_LINKS_SETTING = "mobileHomeLinks";
export const MAX_SHORTCUTS = 4;
// The bottom bar holds Home, three of these, then More.
export const MAX_BAR_TABS = 3;

export interface HomeLink {
  id?: string;
  /** Set on a link added on this screen and not saved yet. */
  tempId?: string;
  churchId?: string;
  category?: string;
  text?: string;
  linkType?: string;
  linkData?: string;
  url?: string;
  icon?: string;
  photo?: string;
  parentId?: string | null;
  sort?: number;
  visibility?: string;
  groupIds?: string | null;
}

export interface HomeLinksLayout {
  shortcuts: string[];
  hidden: string[];
}

export const keyOf = (l: HomeLink): string => l.id || l.tempId || "";

export const parseLayout = (raw: unknown): HomeLinksLayout | null => {
  if (!raw) return null;
  let data: unknown = raw;
  if (typeof raw === "string") {
    try { data = JSON.parse(raw); } catch { return null; }
  }
  if (!data || typeof data !== "object") return null;
  const list = (v: unknown) => [...new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : [])];
  const d = data as { shortcuts?: unknown; hidden?: unknown };
  return { shortcuts: list(d.shortcuts), hidden: list(d.hidden) };
};

export const serializeLayout = (layout: HomeLinksLayout): string =>
  JSON.stringify({ v: 1, shortcuts: layout.shortcuts.slice(0, MAX_SHORTCUTS), hidden: layout.hidden });

// Where a link goes in the member app (B1App mobileTheme.linkTypeToRoute). null: it goes nowhere and is not shown.
const SCREEN_ROUTES: Record<string, string> = {
  groups: "/mobile/groups",
  directory: "/mobile/community",
  plans: "/mobile/plans",
  songs: "/mobile/songs",
  checkin: "/mobile/checkin",
  lessons: "/mobile/lessons",
  donation: "/mobile/donate",
  volunteer: "/mobile/volunteer",
  bible: "/mobile/bible",
  votd: "/mobile/votd",
  sermons: "/mobile/sermons",
  stream: "/mobile/stream",
  registrations: "/mobile/registrations",
  requests: "/mobile/myRequests"
};
export const routeOf = (l: HomeLink): string | null => {
  const type = l.linkType || "";
  if (SCREEN_ROUTES[type]) return SCREEN_ROUTES[type];
  if (type === "page") return "/mobile/page?id=" + (l.url || l.linkData || "");
  if (type === "folder") return keyOf(l) ? "/mobile/folder?id=" + keyOf(l) : null;
  if (type === "url") return l.url || l.linkData || null;
  return null;
};

// The member app's icon for a link (B1App mobileTheme.linkTypeToIcon), as a Material icon name.
const TYPE_ICONS: Record<string, string> = {
  groups: "groups",
  directory: "people",
  plans: "event_note",
  songs: "music_note",
  checkin: "how_to_reg",
  lessons: "menu_book",
  donation: "volunteer_activism",
  volunteer: "handshake",
  bible: "menu_book",
  votd: "auto_stories",
  sermons: "play_circle",
  stream: "live_tv",
  url: "public",
  folder: "folder"
};
export const iconOf = (l: HomeLink): string => l.icon || TYPE_ICONS[(l.linkType || "").toLowerCase()] || "apps";

// What a link opens, in plain words, for staff.
export const KIND_LABELS: Record<string, string> = {
  sermons: "Sermons",
  stream: "Live stream",
  bible: "Bible",
  votd: "Verse of the day",
  groups: "My groups",
  directory: "Member directory",
  registrations: "My sign-ups",
  plans: "Serving plans",
  songs: "Songs",
  lessons: "Lessons",
  volunteer: "Volunteer",
  checkin: "Check-in",
  donation: "Giving",
  requests: "Requests",
  page: "Page on your website",
  url: "Web page",
  folder: "Folder"
};
export const kindOf = (l: HomeLink): string => {
  const label = KIND_LABELS[l.linkType || ""] || "Screen";
  if (l.linkType === "url" && (l.url || l.linkData)) return label + " · " + String(l.url || l.linkData).replace(/^https?:\/\//, "").replace(/\/$/, "");
  return label;
};

// Screens a new link can open, in the order the Add a link form lists them.
export const ADDABLE_TYPES = [
  "url", "sermons", "stream", "bible", "groups", "directory", "registrations", "plans", "songs", "volunteer", "lessons", "checkin", "donation", "requests"
];

// Links a signed-in member sees (the server leaves staff-only and team links out for them).
export const memberSees = (l: HomeLink) => !l.visibility || ["everyone", "visitors", "members"].includes(l.visibility);
export const AUDIENCE_LABELS: Record<string, string> = { visitors: "Signed-in people", members: "Members and staff", staff: "Staff only", team: "Team only", groups: "Some groups" };

const isFolder = (l: HomeLink) => l.linkType === "folder";
export const childrenOf = (links: HomeLink[], folder: HomeLink) => (isFolder(folder) ? links.filter((c) => c.parentId && c.parentId === folder.id && c.linkType !== "separator") : []);
/** Top level of the menu: links not inside a folder (a link whose folder is gone counts as top level). */
export const topLevel = (links: HomeLink[]) => links.filter((l) => l.linkType !== "separator" && (!l.parentId || !links.some((p) => p.id === l.parentId && isFolder(p))));

export interface BarTab { key: string; label: string; icon: string; route: string }

// The phone's bottom bar between Home and More (B1App phoneTabs): Give and Check-in when the church has them, the
// member's Calendar, then the church's next own tabs, three in all. Website pages come after the app's own screens.
export const bottomBar = (links: HomeLink[]): BarTab[] => {
  const visible = topLevel(links.filter(memberSees)).filter((l) => !isFolder(l) || childrenOf(links.filter(memberSees), l).length > 0);
  const nav = visible
    .filter((l) => l.linkType !== "url" && l.linkType !== "votd")
    .map((l) => ({ link: l, route: routeOf(l) }))
    .filter((t): t is { link: HomeLink; route: string } => !!t.route && !t.route.startsWith("http"))
    .sort((a, b) => Number(a.link.linkType === "page") - Number(b.link.linkType === "page"));
  const tabs: BarTab[] = [];
  const used = new Set<string>();
  ["donation", "checkin"].forEach((type) => {
    const t = nav.find((x) => x.link.linkType === type);
    if (t) { tabs.push({ key: keyOf(t.link), label: t.link.text || KIND_LABELS[type], icon: iconOf(t.link), route: t.route }); used.add(t.route); }
  });
  tabs.push({ key: "calendar", label: "Calendar", icon: "calendar_month", route: "/mobile/me?view=upcoming" });
  nav.filter((t) => !used.has(t.route)).forEach((t) => {
    if (tabs.length < MAX_BAR_TABS) { tabs.push({ key: keyOf(t.link), label: t.link.text || "", icon: iconOf(t.link), route: t.route }); used.add(t.route); }
  });
  return tabs.slice(0, MAX_BAR_TABS);
};

const barRoutes = (links: HomeLink[]) => new Set(bottomBar(links).map((t) => t.route));
export const inBottomBar = (links: HomeLink[], l: HomeLink) => { const r = routeOf(l); return !!r && barRoutes(links).has(r); };

// A link can be a big button on Home when it opens something and is not one tap away in the bottom bar already.
export const canBeShortcut = (links: HomeLink[], l: HomeLink) => {
  if (!memberSees(l) || ["separator", "folder", "votd"].includes(l.linkType || "")) return false;
  const r = routeOf(l);
  return !!r && !barRoutes(links).has(r);
};

// The member app's own pick when the church has not chosen (B1App pickShortcuts): the most reached-for screens.
const SHORTCUT_ORDER = [
  "donation", "groups", "sermons", "checkin", "bible", "stream", "directory", "plans", "songs", "registrations", "volunteer", "lessons"
];
export const defaultShortcuts = (links: HomeLink[]): string[] => {
  const picked: string[] = [];
  SHORTCUT_ORDER.forEach((type) => {
    const l = links.find((x) => x.linkType === type && canBeShortcut(links, x));
    if (l && picked.length < MAX_SHORTCUTS) picked.push(keyOf(l));
  });
  return picked;
};

/** The layout the editor starts from: what is saved, or what Home does today when nothing is. */
export const startingLayout = (links: HomeLink[], saved: HomeLinksLayout | null): HomeLinksLayout =>
  saved ? { shortcuts: saved.shortcuts.filter((k) => links.some((l) => keyOf(l) === k)), hidden: saved.hidden } : { shortcuts: defaultShortcuts(links), hidden: [] };

export const shortcutLinks = (links: HomeLink[], layout: HomeLinksLayout): HomeLink[] => {
  const out: HomeLink[] = [];
  layout.shortcuts.forEach((k) => {
    const l = links.find((x) => keyOf(x) === k);
    if (l && canBeShortcut(links, l) && !out.includes(l) && out.length < MAX_SHORTCUTS) out.push(l);
  });
  return out;
};

export interface HomePreview {
  shortcuts: HomeLink[];
  list: HomeLink[];
  folders: { folder: HomeLink; children: HomeLink[] }[];
  tiles: HomeLink[];
  give: boolean;
  bar: BarTab[];
}

// Home for a signed-in member on a phone. Sections that depend on the member's own week (next service, serving,
// groups, the latest sermon) are left out: the list here is the links part.
export const previewHome = (links: HomeLink[], layout: HomeLinksLayout): HomePreview => {
  const seen = links.filter(memberSees);
  const top = topLevel(seen).filter((l) => !isFolder(l) || childrenOf(seen, l).length > 0);
  const bar = bottomBar(links);
  const routes = new Set(bar.map((t) => t.route));
  const picked = shortcutLinks(links, layout);
  const shortcuts = picked.length >= 2 ? picked : [];
  const shortcutKeys = new Set(shortcuts.map(keyOf));
  const hidden = new Set(layout.hidden);
  const offMenu = (l: HomeLink) => { const r = routeOf(l); return !!r && !routes.has(r); };
  return {
    shortcuts,
    tiles: top.filter((l) => l.photo && routeOf(l) && !hidden.has(keyOf(l))),
    list: top.filter((l) => !shortcutKeys.has(keyOf(l)) && !hidden.has(keyOf(l)) && l.linkType !== "votd" && !isFolder(l) && !l.photo && offMenu(l)),
    folders: top.filter((l) => isFolder(l) && offMenu(l) && !hidden.has(keyOf(l)))
      .map((folder) => ({ folder, children: childrenOf(seen, folder).filter((c) => offMenu(c) && !hidden.has(keyOf(c))) }))
      .filter((g) => g.children.length > 0),
    give: seen.some((l) => l.linkType === "donation"),
    bar
  };
};

/** Moves one item up (-1) or down (+1) in a list, returning a new list. */
export const move = <T>(list: T[], index: number, delta: -1 | 1): T[] => {
  const to = index + delta;
  if (index < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
};

/** Links whose name or place changed, ready to save: top-level links numbered 1, 2, 3… in the order on screen. */
// What Save sends. The server numbers a list afresh after each save (0, 1, 2… or 1, 2, 3… from older data), so the
// order is compared by position, never by the numbers. When the order changed (or a link was added), every top-level
// link goes with its new place, so old and new numbers never mix; otherwise only renamed links go.
export const changedLinks = (before: HomeLink[], after: HomeLink[]): HomeLink[] => {
  const beforeIds = topLevel(before).map((l) => l.id);
  const tops = topLevel(after);
  const orderChanged = tops.length !== beforeIds.length || tops.some((l, i) => !l.id || l.id !== beforeIds[i]);
  return after.flatMap((l) => {
    const i = tops.indexOf(l);
    if (i >= 0 && orderChanged) return [{ ...l, sort: i + 1 }];
    const old = l.id ? before.find((b) => b.id === l.id) : undefined;
    return !old || (old.text || "") !== (l.text || "") ? [l] : [];
  });
};

// How many links the staff changed, for "3 changes not saved yet": new, renamed, or in a different place.
export const countChanges = (before: HomeLink[], after: HomeLink[]): number => {
  const beforeIds = topLevel(before).map((l) => l.id);
  const tops = topLevel(after);
  return after.filter((l) => {
    const old = l.id ? before.find((b) => b.id === l.id) : undefined;
    if (!old || (old.text || "") !== (l.text || "")) return true;
    const i = tops.indexOf(l);
    return i >= 0 && beforeIds.indexOf(l.id) !== i;
  }).length;
};

export const isWebAddress = (value: string) => /^https?:\/\/[^\s.]+\.[^\s]+$/i.test(value.trim());
