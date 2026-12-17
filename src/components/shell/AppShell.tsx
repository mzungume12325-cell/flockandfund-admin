import React from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Drawer, IconButton, Menu, MenuItem } from "@mui/material";
import { ChevronRight, Close, ExpandMore, Menu as MenuIcon, Search, UnfoldMore, ViewSidebarOutlined } from "@mui/icons-material";
import { NotificationService, Permissions, UserHelper, UserMenu } from "@churchapps/apphelper";
import { PersonHelper, type GroupInterface, type MemberPermissionInterface } from "@churchapps/helpers";
import { useQuery } from "@tanstack/react-query";
import UserContext from "../../UserContext";
import { useThemeMode } from "../../ThemeContext";
import { ThemeMenuControls } from "../ThemeMenuControls";
import { CommandPalette, openCommandPalette } from "../commandPalette/CommandPalette";
import { hasPlansEditAccess } from "../../helpers";
import { canImportMissingGifts } from "../../donations/stripeGateway";
import { usePendingApprovalsCount, usePendingJoinRequestsCount } from "../../hooks";
import { acctGet } from "../../accounting/api";
import { canSeeAccounting } from "../../accounting/access";
import { PREPARED_CHANGED } from "../../accounting/smart/bookkeeper/keeper";
import { numberCall } from "../../texting/TextingNumberPage";
import { buildAreas, findCurrent, GROUP_LABELS, L, type NavArea, type NavLeaf } from "./navAreas";
import "./shell.css";

// Flock & Fund staff app shell (Figma "Staff app shell (redesign)" 115:2: desktop 121:52, collapsed 122:221, phone 122:465,
// phone drawer 123:349). A permanent side menu from 1024px wide (a 72px icon rail when collapsed), a drawer behind the
// menu button below that, and a slim top bar with where you are, the Ctrl K search and the user menu.

const COLLAPSE_KEY = "ff-side-collapsed";
// Material icon names for the same areas in the Ctrl K menu.
const GLYPHS: Record<string, string> = { home: "home", people: "person", groups: "groups", giving: "volunteer_activism", accounting: "account_balance", serving: "assignment", calendar: "calendar_month", sermons: "live_tv", website: "language", mobile: "phone_iphone", texting: "sms", settings: "settings" };
const WIDE = "(min-width: 1024px)";

const readCollapsed = () => { try { return localStorage.getItem(COLLAPSE_KEY) === "1"; } catch { return false; } };
const useWide = () => {
  const [wide, setWide] = React.useState(() => typeof window === "undefined" || window.matchMedia(WIDE).matches);
  React.useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
};

/** Areas, waiting counts and the current page, with the permission checks the old header made. */
const useNav = () => {
  const context = React.useContext(UserContext);
  const location = useLocation();
  const formPermission = UserHelper.checkAccess(Permissions.membershipApi.forms.admin) || UserHelper.checkAccess(Permissions.membershipApi.forms.edit);
  const personId = context?.person?.id;
  const memberPerms = useQuery<MemberPermissionInterface[]>({ queryKey: ["/memberpermissions/member/" + personId, "MembershipApi"], enabled: !formPermission && !!personId, placeholderData: [] });
  const ministry = useQuery<GroupInterface[]>({ queryKey: ["/groups/my/ministry", "MembershipApi"], enabled: !hasPlansEditAccess(), placeholderData: [] });
  const canSeeFailed = UserHelper.checkAccess(Permissions.givingApi.donations.viewSummary);
  const failed = useQuery<{ resolved?: boolean }[]>({ queryKey: ["/eventLog/type/failed", "GivingApi"], enabled: canSeeFailed, placeholderData: [] });
  const canEditDonations = UserHelper.checkAccess(Permissions.givingApi.donations.edit);
  const gateways = useQuery<{ provider?: string }[]>({ queryKey: ["/gateways", "GivingApi"], placeholderData: [], enabled: canEditDonations });
  const joinRequests = usePendingJoinRequestsCount();
  const approvals = usePendingApprovalsCount();
  const failedGifts = canSeeFailed ? (failed.data || []).filter((e) => !e.resolved).length : 0;
  const isFormMember = (memberPerms.data?.length || 0) > 0;
  const isMinistryMember = (ministry.data?.length || 0) > 0;
  const canImport = canImportMissingGifts(gateways.data);
  const churchId = context?.userChurch?.church?.id;
  const prepared = usePreparedCount(churchId);
  const texting = useTextingOn(churchId);
  const areas = React.useMemo(
    () => buildAreas({ formPermission, isFormMember, isMinistryMember, canImport, failedGifts, joinRequests, approvals, prepared, texting }),
    // churchId: permissions change with the church.
    [
      formPermission, isFormMember, isMinistryMember, canImport, failedGifts, joinRequests, approvals, prepared, texting, churchId
    ]
  );
  const current = findCurrent(areas, location.pathname);
  return { areas, current };
};

/** Smart plan: how many prepared things wait in Accounting > Prepared for you. Nothing is asked for people who can't see accounting; 0 when the plan is off. */
const usePreparedCount = (churchId?: string) => {
  const [n, setN] = React.useState(0);
  React.useEffect(() => {
    if (!churchId || !canSeeAccounting()) { setN(0); return; }
    let live = true;
    const load = () => acctGet<{ on: boolean; waiting: number }>("/smart/bookkeeper/count").then((r) => { if (live) setN(r.on ? r.waiting : 0); }).catch(() => { if (live) setN(0); });
    void load();
    window.addEventListener(PREPARED_CHANGED, load);
    return () => { live = false; window.removeEventListener(PREPARED_CHANGED, load); };
  }, [churchId]);
  return n;
};

/** Texting with our own numbers: on when the server offers it to this church or the church already has a number. */
const useTextingOn = (churchId?: string) => {
  const [on, setOn] = React.useState(false);
  React.useEffect(() => {
    if (!churchId || !UserHelper.checkAccess(Permissions.messagingApi.texting.send)) { setOn(false); return; }
    let live = true;
    numberCall("GET").then((s) => { if (live) setOn(s.available || s.status !== "none"); }).catch(() => { if (live) setOn(false); });
    return () => { live = false; };
  }, [churchId]);
  return on;
};

const Count: React.FC<{ n?: number }> = ({ n }) => (n ? <span className="ff-count" aria-label={L("nav.waiting", "{n} waiting").replace("{n}", String(n))}>{n}</span> : null);

const initial = (name?: string) => (name || "?").trim().charAt(0).toUpperCase();

const ChurchSwitcher: React.FC<{ collapsed: boolean }> = ({ collapsed }) => {
  const context = React.useContext(UserContext);
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const church = context?.userChurch?.church;
  const churches = Array.isArray(context?.userChurches) ? context!.userChurches.filter((uc) => uc?.church?.id) : [];
  const several = churches.length > 1;
  const body = (
    <>
      <span className="ff-church-mark" aria-hidden="true">{initial(church?.name)}</span>
      {!collapsed && (
        <span className="ff-church-text">
          <span className="ff-church-name">{church?.name}</span>
          {several && <span className="ff-church-sub">{L("nav.switchChurch", "Switch church")}</span>}
        </span>
      )}
      {!collapsed && several && <UnfoldMore className="ff-church-chev" fontSize="small" />}
    </>
  );
  if (!several) return <div className="ff-church" data-testid="church-switcher" title={collapsed ? church?.name : undefined}>{body}</div>;
  return (
    <>
      <button type="button" className="ff-church ff-church-btn" data-testid="church-switcher" aria-haspopup="menu" aria-expanded={!!anchor} aria-label={collapsed ? L("nav.switchChurchFrom", "Switch church, now {name}").replace("{name}", church?.name || "") : undefined} onClick={(e) => setAnchor(e.currentTarget)}>{body}</button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} slotProps={{ paper: { sx: { minWidth: 240 } } }}>
        {churches.map((uc) => (
          <MenuItem key={uc.church.id} selected={uc.church.id === church?.id} onClick={async () => { setAnchor(null); if (uc.church.id !== church?.id && context) await UserHelper.selectChurch(context, uc.church.id, undefined); }}>
            {uc.church.name}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
};

interface SideProps { areas: NavArea[]; current: { area?: NavArea; leaf?: NavLeaf }; collapsed: boolean; onToggleCollapse?: () => void; onClose?: () => void }

/** One area row; in the collapsed rail its sub-pages open beside it on hover or focus. */
const AreaItem: React.FC<{ a: NavArea; here: boolean; leaf?: NavLeaf; collapsed: boolean }> = ({ a, here, leaf, collapsed }) => {
  const [fly, setFly] = React.useState<number | null>(null);
  const timer = React.useRef<number | undefined>(undefined);
  const open = (el: HTMLElement) => { window.clearTimeout(timer.current); setFly(el.getBoundingClientRect().top); };
  const shut = () => { timer.current = window.setTimeout(() => setFly(null), 120); };
  const expanded = !collapsed && here && a.children.length > 1;
  // The navy pill (and aria-current) goes on the sub-item when the list is open, otherwise on the area itself.
  const on = here && !expanded;
  return (
    <li
      className="ff-item-li"
      onMouseEnter={collapsed ? (e) => open(e.currentTarget) : undefined}
      onMouseLeave={collapsed ? shut : undefined}
      onFocus={collapsed ? (e) => open(e.currentTarget) : undefined}
      onBlur={collapsed ? (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) shut(); } : undefined}
    >
      <Link
        to={a.url}
        className={"ff-item" + (here ? " here" : "") + (on ? " on" : "")}
        aria-current={on ? "page" : undefined}
        aria-label={collapsed ? a.label + (a.count ? ", " + L("nav.waiting", "{n} waiting").replace("{n}", String(a.count)) : "") : undefined}
        data-testid={"nav-item-" + a.key}
      >
        <span className="ff-icon" aria-hidden="true">{a.icon}</span>
        {!collapsed && <span className="ff-label">{a.label}</span>}
        {!collapsed && <Count n={a.count} />}
        {collapsed && a.count ? <span className="ff-dot" aria-hidden="true" /> : null}
        {!collapsed && a.children.length > 1 && (expanded ? <ExpandMore className="ff-chev" fontSize="small" /> : <ChevronRight className="ff-chev" fontSize="small" />)}
      </Link>
      {expanded && (
        <ul className="ff-sub" aria-label={a.label}>
          {a.children.map((c) => (
            <li key={c.url}><Link to={c.url} className={"ff-subitem" + (leaf?.url === c.url ? " on" : "")} aria-current={leaf?.url === c.url ? "page" : undefined}><span>{c.label}</span><Count n={c.count} /></Link></li>
          ))}
        </ul>
      )}
      {collapsed && fly !== null && (
        <div className="ff-fly" style={{ top: Math.max(8, Math.min(fly, window.innerHeight - 48 - Math.max(1, a.children.length) * 36)) }} onMouseEnter={() => window.clearTimeout(timer.current)}>
          <div className="ff-fly-title">{a.label}</div>
          {(a.children.length > 1 ? a.children : [{ url: a.url, label: a.label }]).map((c) => (
            <Link key={c.url} to={c.url} className={"ff-subitem" + (here && leaf?.url === c.url ? " on" : "")} aria-current={here && leaf?.url === c.url ? "page" : undefined} onClick={() => setFly(null)}>{c.label}</Link>
          ))}
        </div>
      )}
    </li>
  );
};

const SideContent: React.FC<SideProps> = ({ areas, current, collapsed, onToggleCollapse, onClose }) => {
  const { mode } = useThemeMode();
  const main = areas.filter((a) => a.group !== "bottom");
  const bottom = areas.filter((a) => a.group === "bottom");
  const groups: { key: string; label?: string; items: NavArea[] }[] = [];
  main.forEach((a) => {
    const last = groups[groups.length - 1];
    if (last && last.key === a.group) last.items.push(a);
    else groups.push({ key: a.group, label: a.group === "main" ? undefined : GROUP_LABELS[a.group as "money"]?.(), items: [a] });
  });
  const item = (a: NavArea) => <AreaItem key={a.key} a={a} here={current.area?.key === a.key} leaf={current.leaf} collapsed={collapsed} />;
  return (
    <div className="ff-side-inner">
      <div className="ff-brand">
        <Link to="/" className="ff-logo" aria-label={L("nav.homeLogo", "Flock & Fund, Home")}>
          <img src={collapsed ? "/images/logo-icon.png" : mode === "dark" ? "/images/logo-white.png" : "/images/logo-login.png"} alt="" />
        </Link>
        {onClose && <IconButton className="ff-close" onClick={onClose} aria-label={L("nav.closeMenu", "Close menu")}><Close /></IconButton>}
      </div>
      <ChurchSwitcher collapsed={collapsed} />
      <nav className="ff-nav" aria-label={L("nav.mainMenu", "Main menu")}>
        {groups.map((g) => (
          <div key={g.key} className="ff-group">
            {g.label && (collapsed ? <hr className="ff-rule" aria-hidden="true" /> : <div className="ff-group-label" id={"ff-g-" + g.key}>{g.label}</div>)}
            <ul aria-labelledby={g.label && !collapsed ? "ff-g-" + g.key : undefined}>{g.items.map(item)}</ul>
          </div>
        ))}
        <div className="ff-bottom">
          <hr className="ff-rule" aria-hidden="true" />
          {bottom.length > 0 && <ul>{bottom.map(item)}</ul>}
          {onToggleCollapse && (
            <button type="button" className="ff-item ff-collapse" onClick={onToggleCollapse} aria-pressed={collapsed} aria-label={collapsed ? L("nav.expand", "Expand menu") : undefined} data-testid="nav-collapse">
              <span className="ff-icon" aria-hidden="true"><ViewSidebarOutlined /></span>
              {!collapsed && <span className="ff-label">{L("nav.collapse", "Collapse menu")}</span>}
            </button>
          )}
        </div>
      </nav>
    </div>
  );
};

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

const TopBar: React.FC<{ wide: boolean; crumbs: string[]; onMenu: () => void; menuOpen: boolean }> = ({ wide, crumbs, onMenu, menuOpen }) => {
  const context = React.useContext(UserContext);
  const navigate = useNavigate();
  const stable = React.useMemo(() => context ? { ...context } : undefined,
    // Same fields apphelper's header watched: a new object on every render re-mounts the user menu.
    [context?.user?.id, context?.user?.firstName, context?.user?.lastName, context?.person?.id, context?.userChurch?.church?.id, context?.userChurches]);
  const refresh = React.useCallback(async () => { await NotificationService.getInstance().refresh(); }, []);
  const onNavigate = React.useCallback((url: string) => navigate(url), [navigate]);
  return (
    <header className="ff-top" role="banner">
      {!wide && <IconButton className="ff-menu-btn" onClick={onMenu} aria-label={L("nav.openMenu", "Open menu")} aria-expanded={menuOpen} data-testid="nav-open"><MenuIcon /></IconButton>}
      {!wide && <Link to="/" className="ff-top-logo" aria-label={L("nav.homeLogo", "Flock & Fund, Home")}><img src="/images/logo-icon.png" alt="" /></Link>}
      <div className="ff-crumbs" data-testid="breadcrumb">
        {crumbs.map((c, i) => <React.Fragment key={i}>{i > 0 && <ChevronRight className="ff-crumb-sep" fontSize="inherit" aria-hidden="true" />}<span className={i === crumbs.length - 1 ? "last" : ""}>{c}</span></React.Fragment>)}
      </div>
      <button type="button" className="ff-search" onClick={() => openCommandPalette()} data-testid="command-palette-open" aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"} title={L("nav.searchTitle", "Search or jump") + " (" + (isMac ? "⌘" : "Ctrl") + " K)"}>
        <Search fontSize="small" aria-hidden="true" />
        <span className="ff-search-text">{L("nav.search", "Search people, pages and actions")}</span>
        <kbd aria-hidden="true">{isMac ? "⌘" : "Ctrl"} K</kbd>
      </button>
      {context?.user?.id && stable && (
        <div className="ff-user">
          <UserMenu profilePicture={PersonHelper.getPhotoUrl(context.person)} userName={`${context.user.firstName} ${context.user.lastName}`} context={stable} appName="B1Admin" loadCounts={refresh} notificationCounts={{ notificationCount: 0, pmCount: 0 }} onNavigate={onNavigate} extras={<ThemeMenuControls />} />
        </div>
      )}
    </header>
  );
};

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const wide = useWide();
  const [collapsed, setCollapsed] = React.useState(readCollapsed);
  const [drawer, setDrawer] = React.useState(false);
  const { areas, current } = useNav();

  React.useEffect(() => { setDrawer(false); }, [location.pathname]);
  React.useEffect(() => { if (wide) setDrawer(false); }, [wide]);

  const toggleCollapse = () => setCollapsed((c) => {
    try { localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1"); } catch { /* storage unavailable */ }
    return !c;
  });

  // A sub-page named like its area (Settings > Settings) shows the name once.
  const crumbs = current.area ? [current.area.label, ...(current.leaf && current.area.children.length > 1 && current.leaf.label !== current.area.label ? [current.leaf.label] : [])] : [];
  // The Ctrl K menu lists every area with its sub-pages, the same set the side menu shows.
  const paletteMenu = React.useMemo(() => areas.map((a) => ({ url: a.url, label: a.label, icon: GLYPHS[a.key], children: a.children.map((c) => ({ ...c })) })), [areas]);

  return (
    <div className={"ff-shell" + (wide ? (collapsed ? " collapsed" : " wide") : " narrow")}>
      {wide && (
        <aside className="ff-side" data-testid="side-menu">
          <SideContent areas={areas} current={current} collapsed={collapsed} onToggleCollapse={toggleCollapse} />
        </aside>
      )}
      {!wide && (
        <Drawer open={drawer} onClose={() => setDrawer(false)} slotProps={{ paper: { className: "ff-drawer", "data-testid": "side-drawer" } as object }}>
          <SideContent areas={areas} current={current} collapsed={false} onClose={() => setDrawer(false)} />
        </Drawer>
      )}
      <div className="ff-main">
        <TopBar wide={wide} crumbs={crumbs} onMenu={() => setDrawer(true)} menuOpen={drawer} />
        <main id="main" className="ff-content">{children}</main>
      </div>
      <CommandPalette menu={paletteMenu} />
    </div>
  );
};
