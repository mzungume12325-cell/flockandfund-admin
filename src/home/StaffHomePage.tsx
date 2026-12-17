import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, LinearProgress, Typography, useMediaQuery } from "@mui/material";
import {
  ArrowDropDown, ArrowDropUp, AssignmentOutlined, CalendarTodayOutlined, Check, ChevronRight, CreditCardOff, DownloadOutlined,
  EventAvailableOutlined, FavoriteBorder, FlagOutlined, LockOutlined, MailOutline, PersonAddAlt, ReceiptLongOutlined
} from "@mui/icons-material";
import { ApiHelper, DateHelper, Permissions, UserHelper } from "@churchapps/apphelper";
import { access } from "../accounting/access";
import { money, monthName, shortDate } from "../accounting/format";
import { usePendingApprovalsCount, usePendingJoinRequestsCount } from "../hooks";
import { hasPlansEditAccess } from "../helpers";
import { useSunday } from "../dashboard/useSunday";
import { L } from "../components/shell/navAreas";
import { useAccounting, useAttendanceWeeks, useFailedGifts, useGivingWeeks, useMyTasks, useNewPeople, useOpenBatch, useReportedCount, useSetupSteps } from "./useHomeData";
import { SendEmailChooser } from "./SendEmailChooser";
import { clockIn, useChurchTimeZone } from "../helpers/churchTimeZone";
import "./home.css";

// Flock & Fund staff Home (Figma 115:2: treasurer 125:801, pastor without money 125:1074, new church 126:1233, phone 126:1105;
// components Stat tile 117:60, Needs-you row 117:83, Setup step 117:106). What shows depends on permissions: no money
// without giving or accounting access. The old Sunday dashboard stays at /dashboard.

const CreatePerson = React.lazy(() => import("../components/CreatePerson").then((m) => ({ default: m.CreatePerson })));

const can = (p: { api: string; contentType: string; action: string }) => UserHelper.checkAccess(p);
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many).replace("{n}", String(n));
const whole = (amount: number, currency = "USD") => {
  try { return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).format(amount); } catch { return "$" + Math.round(amount).toLocaleString(); }
};
const dayName = (d: Date, short = false) => d.toLocaleDateString(DateHelper.locale, short ? { weekday: "short", month: "short", day: "numeric" } : { weekday: "long", month: "long", day: "numeric" });
const clock = (start: Date | null | undefined, plusSeconds = 0, timeZone?: string) => {
  if (!start || Number.isNaN(start.getTime())) return "";
  return clockIn(new Date(start.getTime() + plusSeconds * 1000), DateHelper.locale, timeZone);
};
const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? L("home.morning", "Good morning") : h < 17 ? L("home.afternoon", "Good afternoon") : L("home.evening", "Good evening");
};

interface NeedRow { key: string; icon: React.ReactNode; tone?: "danger"; title: string; detail?: string; to: string; action: string }
const shortAction = (key: string, action: string) => ({ failed: L("home.see", "See"), bank: L("home.match", "Match"), close: L("home.close", "Close"), undeposited: L("home.deposit", "Deposit"), batch: L("home.open", "Open"), tasks: L("home.open", "Open") } as Record<string, string>)[key] || action;

const Card: React.FC<{ title?: React.ReactNode; className?: string; children: React.ReactNode; testId?: string; labelledBy?: string }> = ({ title, className, children, testId, labelledBy }) => (
  <section className={"ffh-card" + (className ? " " + className : "")} data-testid={testId} aria-labelledby={labelledBy}>
    {title}
    {children}
  </section>
);

const Arrow: React.FC<{ to: string; children: React.ReactNode }> = ({ to, children }) => (
  <Link to={to} className="ffh-arrow">{children}<ChevronRight fontSize="small" aria-hidden="true" /></Link>
);

/** A week-on-week tile: the number, then a green or red difference against the week before. */
const Tile: React.FC<{ label: string; value: string; change?: { diff: number; text: string } | null; note?: string; testId: string; short?: boolean }> = ({ label, value, change, note, testId, short }) => (
  <div className="ffh-tile" data-testid={testId}>
    <div className="ffh-label">{label}</div>
    <div className="ffh-value">{value}</div>
    {change && change.diff !== 0 && (
      <span className={"ffh-pill " + (change.diff > 0 ? "up" : "down")}>
        {change.diff > 0 ? <ArrowDropUp fontSize="small" aria-hidden="true" /> : <ArrowDropDown fontSize="small" aria-hidden="true" />}{change.text}
      </span>
    )}
    {change && change.diff === 0 && <span className="ffh-pill">{short ? L("home.same", "No change") : L("home.sameAsBefore", "Same as the week before")}</span>}
    {!change && note && <span className="ffh-pill">{note}</span>}
  </div>
);

export const StaffHomePage: React.FC = () => {
  const navigate = useNavigate();
  // Phone layout (Figma 126:1105): short labels, two tiles a row, the first three needs then "more".
  const phone = useMediaQuery("(max-width: 700px)");
  const [allNeeds, setAllNeeds] = React.useState(false);
  const [addPerson, setAddPerson] = React.useState(false);
  const [email, setEmail] = React.useState(false);
  const firstName = UserHelper.user?.firstName || UserHelper.person?.name?.first || "";
  const church = UserHelper.currentUserChurch?.church?.name || "";

  const acct = useAccounting();
  const may = access();
  const failed = useFailedGifts();
  const openBatches = useOpenBatch();
  const reported = useReportedCount();
  const joinRequests = usePendingJoinRequestsCount();
  const approvals = usePendingApprovalsCount();
  const tasks = useMyTasks();
  const giving = useGivingWeeks();
  const attendance = useAttendanceWeeks();
  const newPeople = useNewPeople();
  const canPlans = hasPlansEditAccess();
  const sunday = useSunday();
  const steps = useSetupSteps(acct.allowed ? acct.ready : null);

  // "Create an event" opens the new-event form on the church's first calendar; with no calendar yet it goes to the
  // Calendars page, where the first one is made.
  const createEvent = async () => {
    const calendars: { id?: string }[] = await ApiHelper.get("/curatedCalendars", "ContentApi").catch(() => []);
    const first = (calendars || []).find((c) => c.id);
    navigate(first ? "/calendars/" + first.id + "?new=1" : "/calendars");
  };

  // ---- quick actions: at most four, the first one filled ----
  const actions: { key: string; label: string; icon: React.ReactNode; onClick: () => void }[] = [];
  if (acct.ready && may.edit) {
    actions.push({ key: "deposit", label: L("home.recordDeposit", "Record a deposit"), icon: <DownloadOutlined />, onClick: () => navigate("/accounting/deposit") });
    actions.push({ key: "bill", label: L("home.payBill", "Pay a bill"), icon: <ReceiptLongOutlined />, onClick: () => navigate("/accounting/pay") });
  }
  if (can(Permissions.membershipApi.people.edit)) actions.push({ key: "person", label: L("home.addPerson", "Add a person"), icon: <PersonAddAlt />, onClick: () => setAddPerson(true) });
  if (can(Permissions.membershipApi.groupMembers.edit)) actions.push({ key: "email", label: L("home.sendEmail", "Send an email"), icon: <MailOutline />, onClick: () => setEmail(true) });
  if (can(Permissions.contentApi.content.edit)) actions.push({ key: "event", label: L("home.createEvent", "Create an event"), icon: <CalendarTodayOutlined />, onClick: () => { createEvent(); } });

  // ---- needs you: only what the app can really count ----
  const needs: NeedRow[] = [];
  if (failed && failed.count > 0) {
    const who = failed.names.length ? (failed.names.length === 1 ? failed.names[0] : L("home.nameAndOthers", "{name} and {n} more").replace("{name}", failed.names[0]).replace("{n}", String(failed.names.length - 1))) : "";
    const when = failed.latest ? failed.latest.toLocaleDateString(DateHelper.locale, { month: "short", day: "numeric" }) : "";
    needs.push({ key: "failed", tone: "danger", icon: <CreditCardOff fontSize="small" />, title: plural(failed.count, L("home.failedOne", "1 online gift failed"), L("home.failedMany", "{n} online gifts failed")), detail: [who && L("home.failedFor", "For {who}").replace("{who}", who), when].filter(Boolean).join(", "), to: "/donations/failed", action: L("home.seeFailed", "See failed gifts") });
  }
  const todo = acct.home?.toDo;
  if (todo?.bankLinesToMatch) needs.push({ key: "bank", icon: <ReceiptLongOutlined fontSize="small" />, title: plural(todo.bankLinesToMatch, L("home.bankOne", "1 bank line needs a match"), L("home.bankMany", "{n} bank lines need a match")), detail: L("home.bankDetail", "Lines from your bank file that aren't in the books yet"), to: "/accounting/bank", action: L("home.matchThem", "Match them") });
  if (acct.home?.nextClose) needs.push({ key: "close", icon: <LockOutlined fontSize="small" />, title: L("home.closeReady", "{month} is ready to close").replace("{month}", monthName(acct.home.nextClose)), detail: L("home.closeDetail", "Lock the month so nothing in it can change"), to: "/accounting/close", action: L("home.closeMonth", "Close the month") });
  if (todo?.undepositedCount) needs.push({ key: "undeposited", icon: <DownloadOutlined fontSize="small" />, title: plural(todo.undepositedCount, L("home.undepositedOne", "1 gift waiting to be deposited"), L("home.undepositedMany", "{n} gifts waiting to be deposited")), detail: L("home.undepositedDetail", "Cash and checks counted but not yet taken to the bank") + " · " + money(todo.undepositedCents), to: "/accounting/deposit", action: L("home.recordDeposit", "Record a deposit") });
  if (openBatches.length) {
    const b = openBatches[0];
    const bits = [b.name, b.batchDate ? new Date(b.batchDate).toLocaleDateString(DateHelper.locale, { month: "short", day: "numeric" }) : "", b.donationCount ? plural(b.donationCount, "1 gift", "{n} gifts") : ""].filter(Boolean);
    needs.push({ key: "batch", icon: <FavoriteBorder fontSize="small" />, title: plural(openBatches.length, L("home.batchOne", "1 giving batch is still open"), L("home.batchMany", "{n} giving batches are still open")), detail: openBatches.length === 1 ? bits.join(" · ") : undefined, to: openBatches.length === 1 && b.id ? "/donations/batches/" + b.id : "/donations/batches", action: L("home.openBatch", "Open the batch") });
  }
  if (reported) needs.push({ key: "reported", tone: "danger", icon: <FlagOutlined fontSize="small" />, title: plural(reported, L("home.reportedOne", "1 reported message"), L("home.reportedMany", "{n} reported messages")), detail: L("home.reportedDetail", "Flagged by members in a chat. Please look within a day"), to: "/reported-messages", action: L("home.review", "Review") });
  if (joinRequests) needs.push({ key: "join", icon: <PersonAddAlt fontSize="small" />, title: plural(joinRequests, L("home.joinOne", "1 person asked to join a group"), L("home.joinMany", "{n} people asked to join a group")), to: "/groups/pending", action: L("home.review", "Review") });
  if (approvals) needs.push({ key: "approvals", icon: <EventAvailableOutlined fontSize="small" />, title: plural(approvals, L("home.approvalOne", "1 booking to approve"), L("home.approvalMany", "{n} bookings to approve")), detail: L("home.approvalDetail", "Rooms and events waiting for a yes or no"), to: "/calendars/approvals", action: L("home.review", "Review") });
  if (tasks.length) needs.push({ key: "tasks", icon: <AssignmentOutlined fontSize="small" />, title: plural(tasks.length, L("home.taskOne", "1 task assigned to you"), L("home.taskMany", "{n} tasks assigned to you")), detail: tasks.slice(0, 2).map((t) => t.title).filter(Boolean).join(" · "), to: "/serving/tasks", action: L("home.openWork", "Open my work") });

  // ---- set-up checklist (church admins, until every step is done) ----
  const setup = (steps ? [
    { key: "funds", done: !!steps.funds, skip: steps.funds === null, title: L("home.stepFunds", "Add your funds"), detail: L("home.stepFundsDetail", "General, Building, Benevolence: the funds gifts go into."), to: "/donations/funds", action: L("home.stepFundsGo", "Add funds") },
    ...(steps.books === null ? [] : [{ key: "books", done: !!steps.books, skip: false, title: L("home.stepBooks", "Start the books"), detail: L("home.stepBooksDetail", "Pick the day your books begin and enter what is in the bank that day."), to: "/accounting", action: L("home.stepBooks", "Start the books") }]),
    { key: "giving", done: !!steps.giving, skip: steps.giving === null, title: L("home.stepGiving", "Switch on online giving"), detail: L("home.stepGivingDetail", "Let people give by card or bank from your website and the app."), to: "/online-giving", action: L("home.stepGivingGo", "Set it up") },
    { key: "people", done: steps.people, skip: false, title: L("home.stepPeople", "Invite your people"), detail: L("home.stepPeopleDetail", "Add members or bring them in from a file, then invite them to the app."), to: "/people", action: L("home.stepPeopleGo", "Add people") }
  ] : []).filter((x) => !x.skip);
  const doneCount = setup.filter((s) => s.done).length;
  const showSetup = setup.length > 0 && doneCount < setup.length;
  const brandNew = showSetup && doneCount <= 1;
  const firstOpen = setup.find((s) => !s.done)?.key;

  // ---- this Sunday ----
  const sd = sunday.data;
  const tz = useChurchTimeZone();
  const sundayLoading = sunday.isPending || sunday.isPlaceholderData;
  const showSunday = canPlans || !!sd?.plan;
  const planUrl = sd?.plan?.id ? "/serving/plans/" + sd.plan.id : "/serving/plans";
  const sundayDate = sd?.focusDate ? new Date(sd.focusDate) : null;
  const order = sd?.order || [];
  const staffing = sd?.staffing;

  // ---- this week at a glance ----
  const tiles: React.ReactNode[] = [];
  if (giving) {
    const diff = giving.thisWeek - giving.lastWeek;
    tiles.push(<Tile key="giving" short={phone} testId="tile-giving" label={phone ? L("home.tileGivingShort", "Giving") : L("home.tileGiving", "Giving this week")} value={whole(giving.thisWeek, giving.currency)} change={{ diff, text: phone ? whole(Math.abs(diff), giving.currency) : L("home.vsLastWeek", "{amount} vs last week").replace("{amount}", whole(Math.abs(diff), giving.currency)) }} />);
    tiles.push(<Tile key="online" short={phone} testId="tile-online" label={phone ? L("home.tileOnlineShort", "Online") : L("home.tileOnline", "Given online")} value={whole(giving.onlineThisWeek, giving.currency)} note={phone ? plural(giving.onlineCount, L("home.giftOne", "1 gift"), L("home.giftMany", "{n} gifts")) : plural(giving.onlineCount, L("home.giftsOne", "1 gift this week"), L("home.giftsMany", "{n} gifts this week"))} />);
  }
  if (attendance) {
    const diff = attendance.last - attendance.before;
    tiles.push(<Tile key="attendance" short={phone} testId="tile-attendance" label={phone ? L("home.tileAttendanceShort", "Attendance") : L("home.tileAttendance", "Attendance, last Sunday")} value={String(attendance.last)} change={{ diff, text: phone ? String(Math.abs(diff)) : L("home.vsWeekBefore", "{n} vs the week before").replace("{n}", String(Math.abs(diff))) }} />);
  }
  if (newPeople) {
    const diff = newPeople.thisWeek - newPeople.lastWeek;
    tiles.push(<Tile key="people" short={phone} testId="tile-people" label={L("home.tileNewPeople", "New people")} value={newPeople.capped ? newPeople.thisWeek + "+" : String(newPeople.thisWeek)} change={{ diff, text: phone ? String(Math.abs(diff)) : (diff > 0 ? L("home.moreThanLast", "{n} more than last week") : L("home.fewerThanLast", "{n} fewer than last week")).replace("{n}", String(Math.abs(diff))) }} />);
  }
  if (tiles.length < 4 && staffing && staffing.needed > 0) {
    tiles.push(<Tile key="serving" short={phone} testId="tile-serving" label={phone ? L("home.tileServingShort", "Serving") : L("home.tileServing", "Serving this Sunday")} value={L("home.xOfY", "{x} of {y}").replace("{x}", String(staffing.confirmed)).replace("{y}", String(staffing.needed))} note={staffing.open ? plural(staffing.open, L("home.spotOne", "1 spot still open"), L("home.spotMany", "{n} spots still open")) : L("home.allFilled", "Every spot filled")} />);
  }

  // ---- the books (accounting only) ----
  const h = acct.home;
  const cash = h ? h.money.filter((m) => m.type === "asset" && m.systemRole !== "undeposited_funds" && m.systemRole !== "stripe_balance").reduce((s, m) => s + m.balanceCents, 0) : 0;
  const restricted = h ? h.funds.funds.filter((f) => f.restriction === "with_donor").reduce((s, f) => s + f.closingCents, 0) : 0;

  const needsCard = (
    <Card testId="home-needs" labelledBy="ffh-needs" title={<h2 className="ffh-h2" id="ffh-needs">{L("home.needsYou", "Needs you")} {needs.length > 0 && <span className="ffh-count">{needs.length}</span>}</h2>}>
      {needs.length === 0 && <div className="ffh-ok" role="status"><Check fontSize="small" aria-hidden="true" />{L("home.allCaughtUp", "All caught up. Nothing is waiting on you.")}</div>}
      {needs.length > 0 && (
        <ul className="ffh-needs">
          {(phone && !allNeeds ? needs.slice(0, 3) : needs).map((n) => (
            <li key={n.key} className="ffh-need" data-testid={"need-" + n.key}>
              <span className={"ffh-need-icon" + (n.tone ? " " + n.tone : "")} aria-hidden="true">{n.icon}</span>
              <span className="ffh-need-text"><strong>{n.title}</strong>{n.detail && <span>{n.detail}</span>}</span>
              <Arrow to={n.to}>{phone ? shortAction(n.key, n.action) : n.action}</Arrow>
            </li>
          ))}
        </ul>
      )}
      {phone && !allNeeds && needs.length > 3 && (
        <button type="button" className="ffh-more" onClick={() => setAllNeeds(true)}>{plural(needs.length - 3, L("home.oneMore", "1 more thing"), L("home.nMore", "{n} more things"))}<ChevronRight fontSize="small" aria-hidden="true" /></button>
      )}
    </Card>
  );

  const setupCard = showSetup && (
    <Card testId="home-setup" labelledBy="ffh-setup" title={<div className="ffh-head"><h2 className="ffh-h2" id="ffh-setup">{L("home.getSetUp", "Get set up")}</h2><span className="ffh-muted">{L("home.xOfYDone", "{x} of {y} done").replace("{x}", String(doneCount)).replace("{y}", String(setup.length))}</span></div>}>
      <LinearProgress variant="determinate" value={(doneCount / setup.length) * 100} className="ffh-progress ok" aria-label={L("home.setupProgress", "Set-up progress")} />
      <ol className="ffh-steps">
        {setup.map((s, i) => (
          <li key={s.key} className={"ffh-step" + (s.done ? " done" : "")} data-testid={"step-" + s.key}>
            <span className="ffh-step-mark" aria-hidden="true">{s.done ? <Check fontSize="small" /> : i + 1}</span>
            <span className="ffh-step-text"><strong>{s.title}</strong><span>{s.detail}</span>{s.done && <span className="ffh-sr">{L("home.done", "Done")}</span>}</span>
            {!s.done && <Button component={Link} to={s.to} variant={s.key === firstOpen ? "contained" : "outlined"}>{s.action}</Button>}
          </li>
        ))}
      </ol>
      <p className="ffh-muted ffh-small">{L("home.setupFoot", "You can come back to this list from Home until every step is done.")}</p>
    </Card>
  );

  // A church just starting has "Start the books" in its set-up list, so the empty books card would only repeat it.
  const booksCard = acct.allowed && !(brandNew && !acct.ready) && (
    <Card testId="home-books" labelledBy="ffh-books" title={<h2 className="ffh-h2" id="ffh-books">{L("home.theBooks", "The books")}</h2>}>
      {acct.loading && <p className="ffh-muted" role="status">{L("home.loading", "Loading…")}</p>}
      {acct.failed && <p className="ffh-muted">{L("home.booksError", "The books couldn't be reached just now.")}</p>}
      {!acct.loading && !acct.failed && !acct.ready && <p className="ffh-muted">{L("home.booksNotStarted", "The books haven't started yet.")}</p>}
      {h && (
        <dl className="ffh-kv">
          <div><dt>{L("home.cashInBank", "Cash in the bank")}</dt><dd>{money(cash, { currency: h.settings.currency })}</dd></div>
          <div><dt>{L("home.heldRestricted", "Held for restricted funds")}</dt><dd>{money(restricted, { currency: h.settings.currency })}</dd></div>
          <div><dt>{L("home.closedThrough", "Closed through")}</dt><dd>{h.settings.lockedThroughDate ? shortDate(h.settings.lockedThroughDate) + ", " + h.settings.lockedThroughDate.slice(0, 4) : L("home.noMonthClosed", "No month closed yet")}</dd></div>
        </dl>
      )}
      {!acct.loading && <Arrow to="/accounting">{acct.ready || acct.failed ? L("home.openAccounting", "Open accounting") : L("home.stepBooks", "Start the books")}</Arrow>}
    </Card>
  );

  const sundayCard = showSunday && (
    <Card testId="home-sunday" labelledBy="ffh-sunday" title={<div><h2 className="ffh-h2" id="ffh-sunday">{!sundayDate || sundayDate.getDay() === 0 ? L("home.thisSunday", "This Sunday") : L("home.nextService", "Next service")}</h2>{sundayDate && <div className="ffh-muted ffh-small">{[dayName(sundayDate), clock(sd?.planStart, 0, tz)].filter(Boolean).join(" · ")}</div>}</div>}>
      {sundayLoading && <p className="ffh-muted" role="status">{L("home.loading", "Loading…")}</p>}
      {!sundayLoading && !sd?.plan && (
        <>
          <div className="ffh-empty"><CalendarTodayOutlined fontSize="small" aria-hidden="true" /><span>{L("home.nothingPlanned", "Nothing planned yet.")}</span></div>
          {canPlans && <Button component={Link} to="/serving/plans" variant="outlined">{L("home.planService", "Plan a service")}</Button>}
        </>
      )}
      {!sundayLoading && sd?.plan && (
        <>
          {order.length > 0 && (
            <>
              <div className="ffh-label">{L("home.orderOfService", "Order of service")}</div>
              <ul className="ffh-order">
                {order.slice(0, 4).map((o, i) => <li key={i}><span className="t">{clock(sd.planStart, o.startSeconds, tz).replace(/\s?[AP]\.?M\.?$/i, "")}</span><span>{o.label}</span></li>)}
              </ul>
              {order.length > 4 && <div className="ffh-muted ffh-small">{L("home.andMore", "and {n} more").replace("{n}", String(order.length - 4))}</div>}
            </>
          )}
          {staffing && staffing.needed > 0 && (
            <>
              <div className="ffh-label">{L("home.whosServing", "Who's serving")}</div>
              <div className="ffh-strong">{L("home.confirmed", "{x} of {y} confirmed").replace("{x}", String(staffing.confirmed)).replace("{y}", String(staffing.needed))}</div>
              <LinearProgress variant="determinate" value={Math.min(100, (staffing.confirmed / staffing.needed) * 100)} className="ffh-progress" aria-label={L("home.servingProgress", "Places confirmed")} />
              {staffing.waiting.length > 0 && <div className="ffh-muted ffh-small">{L("home.stillToAnswer", "Still to answer: {list}").replace("{list}", staffing.waiting.slice(0, 4).join(", ").toLowerCase())}</div>}
            </>
          )}
          <div className="ffh-links">
            {sd.canOpenPlan && <Arrow to={sd.plan.serviceOrder ? planUrl + "/order" : planUrl}>{L("home.orderOfService", "Order of service")}</Arrow>}
            {sd.canOpenPlan && <Arrow to={planUrl + "/team"}>{L("home.whosServing", "Who's serving")}</Arrow>}
            <Arrow to="/dashboard">{L("home.sundayDetails", "Sunday details")}</Arrow>
          </div>
        </>
      )}
    </Card>
  );

  const glanceSection = tiles.length > 0 && !brandNew && (
    <section className="ffh-glance" aria-labelledby="ffh-glance" data-testid="home-glance">
      <h2 className="ffh-h2" id="ffh-glance">{L("home.weekAtAGlance", "This week at a glance")}</h2>
      <div className="ffh-tiles">{tiles.slice(0, 4)}</div>
    </section>
  );

  return (
    <div className="ffh" data-testid="staff-home">
      <header className="ffh-top">
        <Typography variant="h1" component="h1">{(brandNew ? L("home.welcome", "Welcome") : greeting()) + (firstName ? ", " + firstName : "")}</Typography>
        <p className="ffh-sub">{brandNew ? L("home.welcomeSub", "Let's get {church} ready. {n} steps, in any order.").replace("{church}", church || L("home.yourChurch", "your church")).replace("{n}", [L("home.three", "Three"), L("home.four", "Four")][setup.length - 3] || String(setup.length)) : [church, dayName(new Date(), phone)].filter(Boolean).join(" · ")}</p>
      </header>

      {actions.length > 0 && !brandNew && (
        <div className="ffh-actions" role="group" aria-label={L("home.quickActions", "Quick actions")}>
          {actions.slice(0, 4).map((a, i) => <Button key={a.key} variant={i === 0 ? "contained" : "outlined"} startIcon={a.icon} onClick={a.onClick} data-testid={"action-" + a.key}>{a.label}</Button>)}
        </div>
      )}

      {phone ? (
        <div className="ffh-stack">
          {setupCard}
          {(!brandNew || needs.length > 0) && needsCard}
          {glanceSection}
          {booksCard}
          {sundayCard}
        </div>
      ) : (
        <>
          <div className="ffh-cols">
            <div className="ffh-stack">
              {setupCard}
              {(!brandNew || needs.length > 0) && needsCard}
            </div>
            <div className="ffh-stack">
              {booksCard}
              {sundayCard}
            </div>
          </div>
          {glanceSection}
        </>
      )}


      {addPerson && (
        <React.Suspense fallback={null}>
          <CreatePerson showInModal onClose={() => setAddPerson(false)} onCreate={(person) => { setAddPerson(false); navigate(person?.id ? "/people/" + person.id : "/people"); }} />
        </React.Suspense>
      )}
      {email && <SendEmailChooser onClose={() => setEmail(false)} />}
    </div>
  );
};

export default StaffHomePage;
