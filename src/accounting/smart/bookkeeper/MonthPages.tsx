import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import LockOutlined from "@mui/icons-material/LockOutlined";
import { AccountingError, acctPost } from "../../api";
import { access } from "../../access";
import { monthName, shortDate } from "../../format";
import { ErrorNote, Loading, PageTop, useLoad } from "../../ui";
import { SmartBadge } from "../SmartUI";
import "./keeper.css";
import { notInTheBooks, type BoardDraft, type Figure, type MonthEnd } from "./keeper";

// When the month is over: the month-end check in plain words (Figma 153:1029) and the board report draft (153:1430).
// Both only read the books. Every figure is the ledger's, shown with where it comes from; the sentences are the only thing written for you.

const lastMonths = (count: number) => {
  const now = new Date();
  return Array.from({ length: count }, (_, n) => new Date(Date.UTC(now.getFullYear(), now.getMonth() - 1 - n, 1)).toISOString().slice(0, 7));
};

const MonthPicker: React.FC<{ value: string; onChange: (ym: string) => void }> = ({ value, onChange }) => {
  const months = lastMonths(12);
  const list = value && !months.includes(value) ? [value, ...months] : months;
  return (
    <label className="bk-month"><span className="fhg-sr">Month</span>
      <select className="fhg-input tight" value={value || months[0]} onChange={(e) => onChange(e.target.value)} data-testid="bk-month">
        {list.map((m) => <option key={m} value={m}>{monthName(`${m}-01`)}</option>)}
      </select>
    </label>
  );
};

const Figures: React.FC<{ title: string; figures: Figure[] }> = ({ title, figures }) => (
  <section className="fhg-card bk-side" data-testid="bk-figures">
    <h2 className="fhg-h2">{title}</h2>
    {figures.map((f) => (
      <div key={f.key} className="bk-score">
        <div><strong>{f.label}</strong><span className="fhg-small fhg-muted">{f.source}</span></div>
        <b>{f.shown}</b>
      </div>
    ))}
  </section>
);

const NeedsClose: React.FC<{ title: string }> = ({ title }) => (
  <>
    <PageTop title={title} back={{ to: "/accounting/prepared", label: "Prepared for you" }} />
    <div className="fhg-body"><div className="fhg-note plain warn" style={{ marginTop: 0 }}>This page is for the people who may close the month. Ask your church admin if that should be you.</div></div>
  </>
);

export const MonthEndPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const month = params.get("month") ?? "";
  const may = access();
  const load = useLoad(() => (may.close ? acctPost<MonthEnd>("/smart/bookkeeper/month-end", month ? { month } : {}) : Promise.resolve(null)), [month]);
  if (!may.close) return <NeedsClose title="Month-end check" />;
  if (load.error) return <><PageTop title="Month-end check" back={{ to: "/accounting/prepared", label: "Prepared for you" }} /><div className="fhg-body"><ErrorNote error={load.error} /></div></>;
  if (!load.data) return <Loading what="Reading the month" />;
  const m = load.data;
  const mark = { ok: "✓", warning: "!", blocking: "×" } as const;
  return (
    <>
      <PageTop title={`Month-end check · ${m.monthName} ${m.year}`} back={{ to: "/accounting/prepared", label: "Prepared for you" }} sub="What looks different this month, in plain words. Every figure comes from your books.">
        <MonthPicker value={m.ym} onChange={(ym) => setParams({ month: ym })} />
        <button className="fhg-btn" onClick={() => window.print()}>Print</button>
        <Link className="fhg-btn primary" to="/accounting/close">Go to Close the month</Link>
      </PageTop>
      <div className="fhg-body">
        <div className="bk-cols bk-print">
          <div className="fhg-stack">
            <section className="fhg-card" data-testid="bk-in-short" data-by={m.inShort.by}>
              <div className="bk-cardhead"><h2 className="fhg-h2">In short</h2>{m.inShort.by === "smart" && <SmartBadge />}</div>
              {m.inShort.paragraphs.map((p, n) => <p key={n} className="bk-para">{p}</p>)}
              <p className="fhg-small fhg-muted">Written from the figures on this page. Prepared for you to check; it does not replace your own review.</p>
            </section>
            <section className="fhg-card bk-list" data-testid="bk-different">
              <h2 className="bk-group">Different from your usual month · {m.different.length}</h2>
              {m.different.length === 0
                ? <p className="bk-nothing fhg-muted">Nothing stands out against the months before.</p>
                : <ul className="bk-items">{m.different.map((d) => (
                  <li key={d.accountId} className="bk-item notice"><span className="bk-mark" aria-hidden="true">!</span><div className="bk-main"><strong>{d.name}</strong><p className="bk-detail">{d.sentence}</p><p className="bk-why">Compared with the {d.monthsCompared === 1 ? "month" : `${d.monthsCompared} months`} before, from Reports.</p></div></li>
                ))}</ul>}
            </section>
            <section className="fhg-card" data-testid="bk-ready">
              <h2 className="fhg-h2">Ready to close?</h2>
              {m.closed && <p className="fhg-note ok plain">{m.monthName} is closed.</p>}
              {m.checks.map((c) => (
                <div key={c.key} className={"fhg-checkrow" + (c.status === "ok" ? "" : " " + c.status)}>
                  <span className="dot" aria-hidden="true">{mark[c.status]}</span>
                  <div><strong>{c.title}</strong><span className="d">{c.detail}</span></div>
                </div>
              ))}
              <p className="fhg-small fhg-muted">Closing is still your decision, on Close the month. This page only reads the books.</p>
            </section>
          </div>
          <div className="fhg-stack"><Figures title="The month in figures" figures={m.figures} /></div>
        </div>
      </div>
    </>
  );
};

export const BoardDraftPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const month = params.get("month") ?? "";
  const may = access();
  const [draft, setDraft] = React.useState<BoardDraft | null>(null);
  const [error, setError] = React.useState<AccountingError | Error | null>(null);
  const [title, setTitle] = React.useState("");
  const [text, setText] = React.useState("");
  const [note, setNote] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const told = React.useRef(false);
  const start = React.useRef({ title: "", text: "" });

  const fetchDraft = async (fromFigures = false) => {
    setBusy(true); setError(null); setNote(null);
    try {
      const d = await acctPost<BoardDraft>("/smart/bookkeeper/board-report", { ...(month ? { month } : {}), ...(fromFigures ? { fromFigures: true } : {}) });
      // The draft's first line is its heading when it reads like one; it gets its own box.
      const headed = d.draft.length > 1 && d.draft[0].length <= 80 && !/[.!?]$/.test(d.draft[0]);
      const t = headed ? d.draft[0] : `Treasurer's report for ${d.monthName} ${d.year}`;
      const body = d.draft.slice(headed ? 1 : 0).join("\n\n");
      setDraft(d); setTitle(t); setText(body);
      start.current = { title: t, text: body };
      told.current = false;
    } catch (e) { setDraft(null); setError(e as Error); }
    setBusy(false);
  };
  React.useEffect(() => { if (may.close) void fetchDraft(); }, [month]);

  if (!may.close) return <NeedsClose title="Board report draft" />;
  const back = { to: "/accounting/prepared", label: "Prepared for you" };
  if (error) {
    const notClosed = (error as AccountingError).code === "NOT_CLOSED";
    return (
      <>
        <PageTop title="Board report draft" back={back}><MonthPicker value={month} onChange={(ym) => setParams({ month: ym })} /></PageTop>
        <div className="fhg-body">
          {notClosed
            ? <section className="fhg-card bk-off" data-testid="bk-not-closed"><h2 className="fhg-h2"><LockOutlined fontSize="small" aria-hidden="true" /> This month isn&apos;t closed yet</h2><p>The board report is drafted from a closed month, so its figures can&apos;t change under it. Close the month first, or pick an earlier month.</p><div><Link className="fhg-btn" to="/accounting/close">Go to Close the month</Link></div></section>
            : <ErrorNote error={error.message} />}
        </div>
      </>
    );
  }
  if (!draft) return <Loading what="Writing the draft" />;

  const strange = notInTheBooks(`${title}\n${text}`, draft.allowedNumbers);
  const isChanged = title !== start.current.title || text !== start.current.text;
  const used = () => {
    if (told.current || !draft.suggestionId) return;
    told.current = true;
    // Only whether it was changed is kept, never the text.
    acctPost("/smart/bookkeeper/board-report/used", { suggestionId: draft.suggestionId, changed: isChanged }).catch(() => { told.current = false; });
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(`${title}\n\n${text}`); setNote("Copied. Paste it wherever you write your report."); used(); } catch { setNote("Couldn't copy. Select the text and copy it yourself."); }
  };
  const print = () => { used(); window.print(); };

  return (
    <>
      <PageTop title={`Board report draft · ${draft.monthName} ${draft.year}`} back={back} sub="Written from the closed month. Change anything, then print it. It isn't saved or sent anywhere until you do.">
        <MonthPicker value={draft.ym} onChange={(ym) => setParams({ month: ym })} />
        <button className="fhg-btn" onClick={copy}>Copy the text</button>
        <button className="fhg-btn primary" onClick={print}>Print</button>
      </PageTop>
      <div className="fhg-body">
        <div className="fhg-note ok plain bk-closed" style={{ marginTop: 0 }}><LockOutlined fontSize="small" aria-hidden="true" /> {draft.monthName} is closed{draft.lockedThroughDate ? ` (books closed up to ${shortDate(draft.lockedThroughDate)})` : ""}, so these figures won&apos;t change under the report.</div>
        {note && <div className="fhg-note ok" role="status" style={{ marginTop: 0 }}>{note}</div>}
        <div className="bk-cols">
          <div className="fhg-stack">
            <section className="fhg-card" data-testid="bk-draft" data-by={draft.by}>
              <div className="bk-cardhead"><h2 className="fhg-h2">The draft</h2>{draft.by === "smart" && <SmartBadge />}</div>
              <div className="bk-paper">
                <input className="bk-paper-title" aria-label="Title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
                <textarea aria-label="The report" value={text} rows={Math.max(10, text.split("\n").length + Math.ceil(text.length / 70))} onChange={(e) => setText(e.target.value)} data-testid="bk-draft-text" />
              </div>
              {strange.length > 0 && (
                <div className="fhg-note plain warn" role="status" data-testid="bk-strange">
                  {strange.length === 1 ? "This number isn't" : "These numbers aren't"} from your books for {draft.monthName}: <strong>{strange.join(", ")}</strong>. That is fine if you meant {strange.length === 1 ? "it" : "them"}; check before you print.
                </div>
              )}
              <p className="fhg-small fhg-muted">This is a draft for you to check and change. Every figure was taken from your books for the closed month; {draft.by === "smart" ? "the sentences are written for you." : "the sentences are put together from those figures."}</p>
              <div className="bk-actions">
                <button className="fhg-link" disabled={busy} onClick={() => fetchDraft(true)}>Start again from the figures</button>
                <Link className="fhg-link" to="/accounting/reports">Open the full board report</Link>
              </div>
            </section>
          </div>
          <div className="fhg-stack">
            <Figures title="Where each figure comes from" figures={draft.figures} />
            <section className="fhg-card bk-side"><h2 className="fhg-h2">If you change a number</h2><p className="fhg-small fhg-muted">A number you type that isn&apos;t in your books is listed under the draft, so you can tell your own words from the books before you print.</p></section>
          </div>
        </div>
        <div className="bk-print bk-print-only" aria-hidden="true"><h1>{title}</h1>{text.split(/\n{2,}/).map((p, n) => <p key={n}>{p}</p>)}</div>
      </div>
    </>
  );
};
