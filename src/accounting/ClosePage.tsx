import React from "react";
import { Link } from "react-router-dom";
import { acctGet, acctPost, type CloseReview, type Home } from "./api";
import { endOfMonthBefore, friendly, localDay, longDate, monthName } from "./format";
import { access } from "./access";
import { ErrorNote, Loading, PageTop, useLoad } from "./ui";

// Figma: Treasurer / "Close the month — desktop" (14:83).

interface HistoryRow { id: string; action: "close" | "reopen"; throughDate: string | null; reason: string | null; doneBy: string; doneAt: string }
const FIX: Record<string, { to: string; label: string }> = {
  bank: { to: "/accounting/bank", label: "Check against the bank statement" },
  bank_lines: { to: "/accounting/bank", label: "Match them" },
  holding: { to: "/accounting/deposit", label: "Record a deposit" }
};

export const ClosePage: React.FC = () => {
  // A church that is months behind can close every finished month in one go instead of one per click.
  const [catchUp, setCatchUp] = React.useState(false);
  const data = useLoad(async () => {
    const home = await acctGet<Home>("/home");
    const through = catchUp && home.closeUpTo ? home.closeUpTo : home.nextClose;
    const [review, history] = await Promise.all([
      through ? acctGet<CloseReview>(`/close/review?through=${through}`) : Promise.resolve(null),
      acctGet<HistoryRow[]>("/close/history")
    ]);
    return { home, review, history };
  }, [catchUp]);
  const [accept, setAccept] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [reopening, setReopening] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const may = access();

  if (data.error) return <div className="fhg-body"><ErrorNote error={data.error} /></div>;
  if (!data.data) return <Loading what="Checking the month" />;
  const { home, review, history } = data.data;
  const locked = home.settings.lockedThroughDate;
  const cutover = home.settings.cutoverDate;
  const several = !!review && !!home.nextClose && review.throughDate !== home.nextClose;
  const month = !review ? "" : several ? `${monthName(home.nextClose!)} to ${monthName(review.throughDate)}` : monthName(review.throughDate);
  // Reopening goes back one month at a time, never past the day the books started.
  const canReopen = !!locked && locked !== cutover;
  const reopenTo = locked ? (cutover && endOfMonthBefore(locked) < cutover ? cutover : endOfMonthBefore(locked)) : null;

  const close = async () => {
    setBusy(true);
    setError(null);
    try {
      await acctPost("/close", { throughDate: review!.throughDate, acceptWarnings: accept });
      setDone(several ? `${month} are closed. Nothing dated in them can change now.` : `${month} is closed. Nothing dated in it can change now.`);
      setAccept(false);
      setCatchUp(false);
      data.reload();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const reopen = async () => {
    if (reason.trim().length < 3) { setError("Say why the month is being reopened. It goes in the record."); return; }
    setBusy(true);
    setError(null);
    try {
      await acctPost("/close/reopen", { throughDate: reopenTo, reason: reason.trim() });
      setDone(`${monthName(locked!)} is open again.`);
      setReopening(false);
      setReason("");
      data.reload();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <>
      <PageTop
        title={review ? `Close ${month}` : "Close the month"}
        back={{ to: "/accounting", label: "Overview" }}
        sub="Closing locks the month: nothing dated in it can be added or changed afterwards. Board reports for a closed month always show the same numbers."
      />
      <div className="fhg-body">
        {done && <div className="fhg-note ok" role="status" style={{ marginTop: 0 }}>✓  {done}</div>}
        <div className="fhg-cols">
          <div className="fhg-stack">
            {review && home.closeUpTo && (
              <div className="fhg-note plain warn" style={{ marginTop: 0 }}>
                {several
                  ? <>Closing every month from {monthName(home.nextClose!)} to {monthName(home.closeUpTo)} at once. <button type="button" className="fhg-link" onClick={() => { setAccept(false); setCatchUp(false); }}>Close only {monthName(home.nextClose!)} instead</button></>
                  : <>The books are open back to {monthName(home.nextClose!)}. <button type="button" className="fhg-link" onClick={() => { setAccept(false); setCatchUp(true); }}>Close every month through {monthName(home.closeUpTo)} at once</button></>}
              </div>
            )}
            {review ? (
              <section className="fhg-card">
                <div className="fhg-head"><h2 className="fhg-h2">Checks before closing</h2><span className="fhg-muted fhg-small">through {longDate(review.throughDate)}</span></div>
                {review.checks.map((c) => (
                  <div className={"fhg-checkrow" + (c.status === "ok" ? "" : " " + c.status)} key={c.key}>
                    <span className="dot" aria-hidden="true">{c.status === "ok" ? "✓" : "!"}</span>
                    <div>
                      <strong>{friendly(c.title)}</strong>
                      <span className="d">{friendly(c.detail)}</span>
                      {c.status !== "ok" && FIX[c.key] && <div style={{ marginTop: 6 }}><Link to={FIX[c.key].to}>{FIX[c.key].label} →</Link></div>}
                    </div>
                  </div>
                ))}
              </section>
            ) : (
              <section className="fhg-card">
                <h2 className="fhg-h2">Nothing to close yet</h2>
                <p className="fhg-muted" style={{ marginTop: 8 }}>
                  {locked ? `The books are closed through ${longDate(locked)}. ` : ""}A month can be closed once it's over. Come back after the last day of {monthName(home.today)}.
                </p>
              </section>
            )}

            <section className="fhg-card">
              <div className="fhg-head"><h2 className="fhg-h2">Record of closes</h2></div>
              {history.length === 0 && <p className="fhg-muted">No month has been closed yet.</p>}
              {history.map((h) => (
                <div className="fhg-row" key={h.id} style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
                  <span className="what">
                    <strong>{h.action === "close" ? `Closed through ${h.throughDate ? longDate(h.throughDate) : ""}` : `Reopened${h.throughDate ? ` back to ${longDate(h.throughDate)}` : ""}`}</strong>
                    <span>{h.doneBy.replace(/\s*\([^)]*\)$/, "")}{h.reason ? ` · ${h.reason}` : ""}</span>
                  </span>
                  <span className="when">{longDate(localDay(String(h.doneAt)))}</span>
                </div>
              ))}
            </section>
          </div>

          <aside className="fhg-stack">
            {review && (
              <section className="fhg-card">
                <h2 className="fhg-h2" style={{ marginBottom: 8 }}>{review.canClose ? (review.hasWarnings ? "Almost ready" : "Ready to close") : "Not ready"}</h2>
                {!review.canClose && <p className="fhg-muted">Something above has to be fixed first. Closing is switched off until it is.</p>}
                {review.canClose && !review.hasWarnings && <p className="fhg-muted">Every check passed.</p>}
                {review.canClose && review.hasWarnings && (
                  <label style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer" }}>
                    <input type="checkbox" className="fhg-check" checked={accept} onChange={(e) => setAccept(e.target.checked)} style={{ marginTop: 2, flex: "none" }} />
                    <span>I've read the items marked above and want to close {month} anyway.</span>
                  </label>
                )}
              </section>
            )}
            {review && (
              <button className="fhg-btn primary wide" onClick={close} disabled={busy || !may.close || !review.canClose || (review.hasWarnings && !accept)}>
                {busy ? "Closing…" : `Close ${month}`}
              </button>
            )}
            {!may.close && <p className="fhg-small fhg-muted">Closing a month needs the Accounting "Close" permission.</p>}
            <ErrorNote error={error} />
            {may.close && canReopen && !reopening && (
              <p className="fhg-small fhg-muted">Closed {monthName(locked!)} too soon? <button className="fhg-link small" onClick={() => setReopening(true)}>Reopen it</button></p>
            )}
            {reopening && (
              <section className="fhg-card">
                <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Reopen {monthName(locked!)}</h2>
                <label className="fhg-field"><span>Why? This is kept in the record.</span><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} /></label>
                <div className="fhg-actions" style={{ marginTop: 12 }}>
                  <button className="fhg-btn small" onClick={reopen} disabled={busy}>Reopen</button>
                  <button className="fhg-link small" onClick={() => { setReopening(false); setError(null); }}>Cancel</button>
                </div>
              </section>
            )}
          </aside>
        </div>
      </div>
    </>
  );
};
