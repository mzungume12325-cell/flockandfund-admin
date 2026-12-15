import React from "react";
import { Link, useNavigate } from "react-router-dom";
import LockOutlined from "@mui/icons-material/LockOutlined";
import { acctGet, acctPost, type Chart } from "../../api";
import { access } from "../../access";
import { longDate, money, monthName, shortDate } from "../../format";
import { Badge, ErrorNote, Loading, Money, PageTop, useLoad } from "../../ui";
import { SmartBadge } from "../SmartUI";
import { Tick } from "../icons";
import { smartStatus } from "../smartApi";
import "./keeper.css";
import {
  PREPARED_CHANGED, approvingDoes, badgeOf, canTick, entryList, grouped, scoreLine, scorePercent, waitingLine,
  type ApproveResult, type EntryRef, type Item, type Prepared, type ScoreRow
} from "./keeper";

// Prepared for you: one list of routine bookkeeping made ready, each with why and the entries it came from.
// Nothing reaches the books without the treasurer's click. Figma page "Smart: the bookkeeper" (151:2):
// list 152:13, an item opened 153:575, all caught up 152:551, Smart plan off 152:865, how it's doing 154:1095, phone 154:1139.

const changed = () => window.dispatchEvent(new Event(PREPARED_CHANGED));

interface Done { id: string; title: string; text: string; undo?: { path: string; label: string } }
interface EntryDetail { entry: { entryNumber: number; entryDate?: string; memo?: string | null }; lines: { lineNo: number; amountCents: number; memo: string | null; accountName: string; fundName: string }[] }

export const PreparedPage: React.FC = () => {
  const status = useLoad(() => smartStatus());
  if (status.error) return <div className="fhg-body"><ErrorNote error={status.error} /></div>;
  if (!status.data) return <Loading />;
  return status.data.bookkeeper ? <PreparedList /> : <SmartOff />;
};

/** Smart plan off (152:865): what it is, and that the Bank page keeps working. */
const SmartOff: React.FC = () => (
  <>
    <PageTop title="Prepared for you" sub="Routine bookkeeping, prepared for you to check." />
    <div className="fhg-body">
      <section className="fhg-card bk-off" data-testid="bk-off">
        <h2 className="fhg-h2"><LockOutlined fontSize="small" aria-hidden="true" /> This is part of the Smart plan</h2>
        <p>With it, bank lines come sorted and matched, bills you usually pay are noticed, anything unusual is pointed out, and the month-end check and board report are drafted for you.{" "}
          You check each one and approve it: nothing is ever added to the books by itself.</p>
        <p><strong>Your church hasn&apos;t switched the Smart plan on. If you&apos;d like it, ask your church admin.</strong></p>
        <p className="fhg-small fhg-muted">Nothing is sent anywhere until your church switches it on. &quot;Same as last time&quot; on the Bank page keeps working as it does today.</p>
        <div><Link className="fhg-btn" to="/accounting/bank">Go to the Bank page</Link></div>
      </section>
    </div>
  </>
);

const PreparedList: React.FC = () => {
  const may = access();
  const navigate = useNavigate();
  // Getting the list ready (new payees asked about once, new things worth a look written down) needs Edit; a viewer sees what is already there.
  const [ready, setReady] = React.useState(!may.edit);
  const [limited, setLimited] = React.useState(false);
  React.useEffect(() => {
    if (!may.edit) return;
    let live = true;
    acctPost<{ limited: boolean }>("/smart/bookkeeper/prepare").then((r) => { if (live) setLimited(!!r.limited); }).catch(() => { /* the list still opens with what is already prepared */ })
      .finally(() => { if (live) { setReady(true); changed(); } });
    return () => { live = false; };
  }, []);
  const list = useLoad(() => (ready ? acctGet<Prepared>("/smart/bookkeeper") : Promise.resolve(null)), [ready]);
  const chart = useLoad(() => acctGet<Chart>("/chart"));
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [open, setOpen] = React.useState<string | null>(null);
  const [choice, setChoice] = React.useState<Record<string, { accountId: string; fundId: string }>>({});
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<Done[]>([]);
  const [days, setDays] = React.useState<30 | 90>(30);

  if (list.error) return <div className="fhg-body"><ErrorNote error={list.error} /></div>;
  if (!list.data || !chart.data) return <Loading what="Getting things ready for you" />;
  const data = list.data;
  const items = data.items;
  const tickable = items.filter(canTick);
  const chosen = tickable.filter((i) => picked.has(i.id));
  const lastMonth = monthName(new Date(Date.UTC(Number(data.today.slice(0, 4)), Number(data.today.slice(5, 7)) - 2, 1)).toISOString().slice(0, 10), false);

  const run = async (work: () => Promise<Done[] | void>) => {
    setBusy(true); setError(null);
    try { const d = await work(); setDone(d ?? []); } catch (e) { setError((e as Error).message); }
    setBusy(false);
    list.reload();
    changed();
  };
  // What was just dealt with leaves the list at once; the fresh list from the server follows.
  const drop = (ids: string[]) => list.setData((d) => (d ? { ...d, items: d.items.filter((i) => !ids.includes(i.id)) } : d));
  const valueOf = (i: Item) => choice[i.id] ?? { accountId: i.accountId ?? "", fundId: i.fundId ?? "" };

  const approve = (which: Item[]) => run(async () => {
    const r = await acctPost<ApproveResult>("/smart/bookkeeper/approve", { items: which.map((i) => (i.kind === "sort" ? { id: i.id, ...valueOf(i) } : { id: i.id })) });
    setPicked(new Set());
    setOpen(null);
    drop(r.results.filter((x) => x.ok).map((x) => x.id));
    const refused = r.results.filter((x) => !x.ok);
    if (refused.length) setError(refused.map((x) => `${which.find((i) => i.id === x.id)?.title ?? "One item"}: ${x.message ?? "couldn't be approved"}`).join(" "));
    return r.results.filter((x) => x.ok).map((x) => {
      const i = which.find((w) => w.id === x.id)!;
      return i.kind === "match"
        ? { id: i.id, title: i.title, text: `matched${x.entryNumber ? ` to entry #${x.entryNumber}` : ""}.`, undo: { path: `/bank/lines/${i.bankTxnId}/unmatch`, label: "Undo the match" } }
        : { id: i.id, title: i.title, text: `added to the books${x.entryNumber ? ` as entry #${x.entryNumber}` : ""}.`, undo: { path: `/bank/lines/${i.bankTxnId}/unpost`, label: "Take it back" } };
    });
  });
  const dismiss = (i: Item, text: string) => run(async () => {
    await acctPost("/smart/bookkeeper/dismiss", { id: i.id });
    setOpen(null);
    drop([i.id]);
    return [{ id: i.id, title: i.title, text }];
  });
  const undo = (d: Done) => run(async () => {
    await acctPost(d.undo!.path);
    return [{ id: d.id, title: d.title, text: "taken back. It is waiting here again." }];
  });
  const startBill = (i: Item) => run(async () => {
    await acctPost<ApproveResult>("/smart/bookkeeper/approve", { items: [{ id: i.id }] });
    const q = new URLSearchParams({
      ...(i.payeeId ? { payeeId: i.payeeId } : { payee: i.title }),
      ...(i.accountId ? { accountId: i.accountId } : {}),
      ...(i.fundId ? { fundId: i.fundId } : {}),
      ...(i.amountCents ? { cents: String(Math.abs(i.amountCents)) } : {})
    });
    navigate(`/accounting/pay?${q.toString()}`);
  });

  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allPicked = tickable.length > 0 && chosen.length === tickable.length;

  const row = (i: Item) => {
    const badge = badgeOf(i);
    const isOpen = open === i.id;
    const v = valueOf(i);
    const moneyIn = (i.amountCents ?? 0) > 0;
    const accounts = chart.data!.accounts.filter((a) => a.active && !a.systemRole && a.type === (moneyIn ? "income" : "expense"));
    const funds = chart.data!.funds.filter((f) => f.active);
    const accountName = chart.data!.accounts.find((a) => a.id === v.accountId)?.name ?? i.accountName ?? "";
    const fundName = chart.data!.funds.find((f) => f.id === v.fundId)?.name ?? i.fundName ?? "";
    const isChanged = i.kind === "sort" && (v.accountId !== i.accountId || v.fundId !== i.fundId);
    const guess = i.kind === "sort" && i.source === "ai";
    const head = `${i.date ? `${shortDate(i.date)} · ` : ""}${i.title}`;
    const labelId = `bk-t-${i.id.replace(/[^A-Za-z0-9]/g, "-")}`;

    if (i.kind === "recurring" || i.kind === "flag") {
      return (
        <li key={i.id} className="bk-item notice" data-testid="bk-item" data-kind={i.kind} data-id={i.id}>
          <span className="bk-mark" aria-hidden="true">!</span>
          <div className="bk-main">
            <strong id={labelId}>{i.kind === "recurring" ? `${i.title} is usually paid by now` : i.title}</strong>
            <p className="bk-detail">{i.reason}</p>
            {i.entries.length > 0 && <p className="bk-why">From {i.kind === "recurring" ? `the last ${i.entries.length === 1 ? "payment" : `${i.entries.length} payments`}: ` : ""}{entryList(i.entries)}.</p>}
            <div className="bk-actions">
              {i.kind === "recurring"
                ? may.edit && <button className="fhg-btn small" disabled={busy} onClick={() => startBill(i)}>Start this bill</button>
                : <button className="fhg-btn small" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : i.id)}>{isOpen ? "Close the entries" : i.entries.length === 1 ? "Open the entry" : "Open the entries"}</button>}
              {may.edit && <button className="fhg-link" disabled={busy} onClick={() => dismiss(i, i.kind === "recurring" ? "left for this month." : "marked as fine.")}>
                {i.kind === "recurring" ? "Not this month" : "It's fine"}</button>}
            </div>
            {isOpen && i.kind === "flag" && <Entries entries={i.entries} />}
          </div>
        </li>
      );
    }

    return (
      <li key={i.id} className={"bk-item" + (isOpen ? " open" : "")} data-testid="bk-item" data-kind={i.kind} data-source={i.source} data-id={i.id}>
        {may.edit ? <input type="checkbox" className="fhg-check" checked={picked.has(i.id)} onChange={() => toggle(i.id)} aria-labelledby={labelId} /> : <span />}
        <div className="bk-main">
          <div className="bk-headline"><strong id={labelId}>{head}</strong><span className="bk-amt"><Money cents={i.amountCents ?? 0} sign /></span></div>
          <p className="bk-what">
            {i.kind === "match" ? (i.match?.memo || (i.match?.number ? `Entry #${i.match.number}` : "An item from before your books began")) + `, dated ${shortDate(i.match?.date ?? "")}` : `${accountName} · ${fundName}`}
            {badge && <> <Badge tone={badge.tone}>{badge.text}</Badge></>}
            {isOpen && guess && <> <SmartBadge /></>}
          </p>
          {!isOpen && <p className="bk-why">{i.reason}{guess ? " This is the first time we see this payee, so please check it." : ""}</p>}
          {isOpen && (
            <div className="bk-open" data-testid="bk-open">
              {i.kind === "sort" && (
                <div className="bk-fields">
                  <label className="fhg-field"><span>{moneyIn ? "Came in as" : "Spent on"}</span>
                    <select value={v.accountId} disabled={busy} onChange={(e) => setChoice((c) => ({ ...c, [i.id]: { ...v, accountId: e.target.value } }))} data-testid="bk-account">
                      {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  </label>
                  <label className="fhg-field"><span>Fund</span>
                    <select value={v.fundId} disabled={busy} onChange={(e) => setChoice((c) => ({ ...c, [i.id]: { ...v, fundId: e.target.value } }))} data-testid="bk-fund">
                      {funds.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                  </label>
                </div>
              )}
              <div className="bk-box">
                <span className="fhg-label">Why</span>
                <p>{i.reason}{guess ? " This is the first time we see this payee, so it is a first guess: please check it." : ""}</p>
                {i.entries.length > 0 && <p className="fhg-small fhg-muted">Worked out from {entryList(i.entries)}.</p>}
                {guess && data.learning.examplesLastSent !== null && <p className="fhg-small fhg-muted">It also looked at {data.learning.examplesLastSent === 1 ? "one of your own recent choices" : `${data.learning.examplesLastSent} of your own recent choices`}.</p>}
              </div>
              <div>
                <span className="fhg-label">What approving does</span>
                <p>{approvingDoes(i, { amount: money(Math.abs(i.amountCents ?? 0)), day: shortDate(i.date ?? ""), account: accountName, fund: fundName })}</p>
              </div>
              {i.kind === "sort" && <p className="fhg-small fhg-muted">{isChanged ? "You changed it: your choice is what gets recorded, and we remember it for next time." : "If you change the category or fund first, that is what gets recorded, and we remember your choice for next time."}</p>}
            </div>
          )}
          {may.edit && (
            <div className="bk-actions">
              <button className="fhg-btn primary small" disabled={busy || (i.kind === "sort" && (!v.accountId || !v.fundId))} onClick={() => approve([i])}>{i.kind === "match" ? "Approve match" : isChanged ? "Approve with your change" : "Approve"}</button>
              {!isOpen && <button className="fhg-btn small" onClick={() => setOpen(i.id)}>{i.kind === "match" ? "Details" : "Change"}</button>}
              <button className="fhg-link" disabled={busy} onClick={() => dismiss(i, i.kind === "match" ? "not matched. The line is offered for sorting instead." : "left alone. The line still waits on the Bank page.")}>Dismiss</button>
              {isOpen && <button className="fhg-link" onClick={() => { setOpen(null); setChoice((c) => { const n = { ...c }; delete n[i.id]; return n; }); }}>Close</button>}
            </div>
          )}
        </div>
      </li>
    );
  };

  return (
    <>
      <PageTop title="Prepared for you" sub={<span data-testid="bk-waiting">{waitingLine(items.length)}</span>}>
        {may.close && <Link className="fhg-btn" to="/accounting/prepared/month-end">Month-end check</Link>}
        {may.close && <Link className="fhg-btn" to="/accounting/prepared/board-report">Board report draft</Link>}
      </PageTop>
      <div className="fhg-body">
        <ErrorNote error={error} />
        {done.length > 0 && (
          <div className="fhg-note ok bk-done" role="status" data-testid="bk-done">
            {done.map((d) => (
              <div key={d.id}>{d.title}: {d.text}{d.undo && may.edit && <>{" "}<button className="fhg-link small" disabled={busy} onClick={() => undo(d)}>{d.undo.label}</button></>}</div>
            ))}
          </div>
        )}
        {!may.edit && <div className="fhg-note plain warn" style={{ marginTop: 0 }}>You can look at what is prepared. Approving needs permission to edit the books.</div>}
        <div className="bk-cols">
          <div className="fhg-stack">
            {items.length === 0 ? (
              <section className="fhg-card bk-empty" data-testid="bk-empty">
                <span className="bk-tick" aria-hidden="true"><Tick size={24} /></span>
                <h2 className="fhg-h2">All caught up</h2>
                <p className="fhg-muted">{data.unprepared ? "Nothing is prepared right now." : "Every bank line is sorted or matched and nothing looks out of place."} When you bring in the next bank file, what we can prepare will show up here.</p>
                <div className="bk-actions center"><Link className="fhg-btn primary" to="/accounting/bank">Bring in a bank file</Link><Link className="fhg-link" to="/accounting">Go to Overview</Link></div>
              </section>
            ) : (
              <section className="fhg-card bk-list" aria-label="Prepared for you">
                {may.edit && tickable.length > 0 && (
                  <div className="bk-bulk">
                    <label><input type="checkbox" className="fhg-check" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(tickable.map((i) => i.id)))} /> <strong>{chosen.length ? `${chosen.length} selected` : "Select all bank lines"}</strong></label>
                    <span className="fhg-small fhg-muted">Approving adds each one to the books as you, the same as doing it by hand.</span>
                    <button className="fhg-btn primary small" disabled={busy || !chosen.length} onClick={() => approve(chosen)} data-testid="bk-approve-selected">Approve selected ({chosen.length})</button>
                  </div>
                )}
                {grouped(items).map((g) => (
                  <React.Fragment key={g.kind}>
                    <h2 className="bk-group">{g.label} · {g.items.length}</h2>
                    <ul className="bk-items">{g.items.map(row)}</ul>
                  </React.Fragment>
                ))}
              </section>
            )}
            {data.unprepared > 0 && (
              <p className="fhg-small fhg-muted" data-testid="bk-unprepared">
                {data.unprepared} bank {data.unprepared === 1 ? "line has" : "lines have"} nothing prepared{limited || (data.toGuess > 0 && data.learning.requestsToday >= data.learning.dailyLimit) ? ": today's limit for new guesses is reached, so the rest are looked at tomorrow" : ""}. {data.unprepared === 1 ? "It waits" : "They wait"} on the <Link to="/accounting/bank">Bank page</Link>.
              </p>
            )}
          </div>
          <div className="fhg-stack">
            <ScoreCard rows={days === 30 ? data.scores.days30 : data.scores.days90} days={days} onDays={setDays} sent={data.learning.examplesLastSent} />
            <section className="fhg-card bk-side">
              <h2 className="fhg-h2">When the month is over</h2>
              <p className="fhg-small fhg-muted">A check of {lastMonth} in plain words, and a draft of the board report once the month is closed.</p>
              {may.close
                ? <div className="bk-actions col"><Link className="fhg-btn small" to="/accounting/prepared/month-end">Month-end check</Link><Link className="fhg-link" to="/accounting/prepared/board-report">Board report draft</Link></div>
                : <p className="fhg-small fhg-muted">Someone who may close the month can open these.</p>}
            </section>
          </div>
        </div>
      </div>
    </>
  );
};

/** How it's doing (154:1095): how often what was prepared was taken as it was. */
const ScoreCard: React.FC<{ rows: ScoreRow[]; days: 30 | 90; onDays: (d: 30 | 90) => void; sent: number | null }> = ({ rows, days, onDays, sent }) => {
  const shown = rows.filter((r) => r.decided > 0);
  return (
    <section className="fhg-card bk-side" data-testid="bk-score">
      <div className="bk-score-head">
        <h2 className="fhg-h2">How it&apos;s doing</h2>
        <div className="bk-days" role="group" aria-label="Period">
          {([30, 90] as const).map((d) => <button key={d} aria-pressed={days === d} className={days === d ? "on" : ""} onClick={() => onDays(d)}>{d} days</button>)}
        </div>
      </div>
      <p className="fhg-small fhg-muted">Last {days} days · how often you approved what was prepared without changing it</p>
      {shown.length === 0 && <p className="fhg-small" data-testid="bk-score-none">Nothing to count yet. This fills in once you have approved or changed a few things.</p>}
      {shown.map((r) => (
        <div key={r.key} className="bk-score" data-testid={`bk-score-${r.key}`}>
          <div><strong>{r.label}</strong><span className="fhg-small fhg-muted">{scoreLine(r)}</span></div>
          <b>{scorePercent(r)}</b>
        </div>
      ))}
      <p className="fhg-small fhg-muted">It learns from what you change: your recent corrections go along with the next request for your church. It never changes its own rules and it never posts by itself.{sent !== null ? ` Last time, ${sent === 1 ? "one of your own choices" : `${sent} of your own choices`} went along.` : ""}</p>
    </section>
  );
};

/** The entries a thing worth a look was worked out from, read from the books. */
const Entries: React.FC<{ entries: EntryRef[] }> = ({ entries }) => {
  const load = useLoad(() => Promise.all(entries.slice(0, 6).map((e) => acctGet<EntryDetail>(`/entries/${e.entryId}`))));
  if (load.error) return <ErrorNote error={load.error} />;
  if (!load.data) return <p className="fhg-small fhg-muted" role="status">Opening…</p>;
  return (
    <div className="bk-entries" data-testid="bk-entries">
      {load.data.map((d, n) => (
        <div key={entries[n].entryId} className="bk-entry">
          <strong>Entry #{d.entry.entryNumber} · {longDate(String(d.entry.entryDate ?? entries[n].date).slice(0, 10))}</strong>
          {d.entry.memo && <span className="fhg-small fhg-muted">{d.entry.memo}</span>}
          {d.lines.map((l) => <div key={l.lineNo} className="fhg-kv fhg-small"><span>{l.accountName} · {l.fundName}</span><b>{money(l.amountCents)}</b></div>)}
        </div>
      ))}
      <p className="fhg-small fhg-muted">To undo one of them, find it in <Link to="/accounting/history">History</Link> or on the page it was made on.</p>
    </div>
  );
};
