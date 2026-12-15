import React from "react";
import { Link } from "react-router-dom";
import { UserHelper } from "@churchapps/apphelper";
import { acctGet, acctPost, type Home } from "./api";
import { friendly, monthName, shortDate } from "./format";
import { access } from "./access";
import { Badge, ErrorNote, FundBadge, Loading, Money, PageTop, useLoad } from "./ui";

// Figma: Treasurer / "Treasurer home — desktop" (6:2).

const SOURCE: Record<string, string> = {
  gift: "Gift",
  deposit: "Deposit",
  deposit_adjust: "Deposit correction",
  money_out: "Money out",
  transfer: "Transfer between funds",
  bank_line: "From the bank file",
  opening_balance: "Opening balances",
  payout: "Stripe payout",
  import: "From ChurchTrac",
  stripe_txn: "Stripe",
  release: "Restriction released",
  reversal: "Undo"
};

export const HomePage: React.FC = () => {
  const home = useLoad(() => acctGet<Home>("/home"));
  const [note, setNote] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const may = access();
  // Smart plan: what is prepared and waiting (0 and no line when the plan is off).
  const prepared = useLoad(() => acctGet<{ on: boolean; waiting: number }>("/smart/bookkeeper/count").catch(() => ({ on: false, waiting: 0 })));

  if (home.error) return <div className="fhg-body"><ErrorNote error={home.error} /></div>;
  if (!home.data) return <Loading />;
  const h = home.data;
  const churchName = UserHelper.currentUserChurch?.church?.name ?? "Your church";
  const restricted = new Map(h.funds.funds.map((f) => [f.name, f.restriction === "with_donor"]));

  const refresh = async () => {
    setBusy(true); setError(null); setNote(null);
    try {
      const r = await acctPost<{ posted: number; failed: number }>("/gifts/refresh");
      setNote(r.posted ? `${r.posted} new ${r.posted === 1 ? "gift" : "gifts"} posted to the books.` : "Nothing new: every gift is already in the books.");
      home.reload();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  const todo: { title: string; detail: string; to: string; action: string }[] = [];
  const waiting = prepared.data?.on ? prepared.data.waiting : 0;
  if (waiting) todo.push({ title: `${waiting} ${waiting === 1 ? "thing is" : "things are"} prepared for you`, detail: "Bank lines sorted and matched, and anything worth a look. Nothing is added until you approve it.", to: "/accounting/prepared", action: "Look them over" });
  if (h.toDo.undepositedCount) todo.push({ title: `${h.toDo.undepositedCount} ${h.toDo.undepositedCount === 1 ? "gift" : "gifts"} waiting to be deposited`, detail: "Cash and checks counted but not yet taken to the bank.", to: "/accounting/deposit", action: "Record a deposit" });
  if (h.toDo.bankLinesToMatch) todo.push({ title: `${h.toDo.bankLinesToMatch} bank ${h.toDo.bankLinesToMatch === 1 ? "line needs" : "lines need"} a match`, detail: "Lines from your bank file that aren't in the books yet.", to: "/accounting/bank", action: "Match them" });
  if (h.nextClose) todo.push({ title: `${monthName(h.nextClose)} is ready to close`, detail: "Lock the month so nothing in it can change.", to: "/accounting/close", action: "Close the month" });

  return (
    <>
      <PageTop title={churchName} sub={`Books through today · ${h.settings.lockedThroughDate ? `closed up to ${shortDate(h.settings.lockedThroughDate)}` : "no month closed yet"}`}>
        {may.edit && <button className="fhg-btn" onClick={refresh} disabled={busy}>{busy ? "Checking…" : "Check for new gifts"}</button>}
        {may.edit && <Link className="fhg-btn primary" to="/accounting/deposit">Record a deposit</Link>}
      </PageTop>
      <div className="fhg-body">
        {note && <div className="fhg-note ok" role="status" style={{ marginTop: 0 }}>{note}</div>}
        <ErrorNote error={error} />
        {h.alerts.map((a) => (
          <div key={a.id} className="fhg-note warn" style={{ marginTop: 0 }}>
            {a.message}
            {may.edit && <>{"  "}<button className="fhg-link small" disabled={busy} onClick={() => acctPost(`/alerts/${a.id}/resolve`).then(() => home.reload()).catch((e: Error) => setError(e.message))}>Seen it, clear this</button></>}
          </div>
        ))}

        <div className="fhg-stats">
          {h.money.map((m) => (
            <div className="fhg-card fhg-stat" key={m.id}>
              <div className="fhg-label">{m.name}</div>
              <div className="v"><Money cents={m.balanceCents} currency={h.settings.currency} /></div>
              <div className="n">{m.type === "liability" ? "Owed" : m.systemRole === "undeposited_funds" ? "Counted, not yet at the bank" : m.systemRole === "stripe_balance" ? "Online gifts on their way" : "In the books today"}</div>
            </div>
          ))}
          {h.money.length === 0 && <div className="fhg-card fhg-stat"><div className="fhg-label">Money</div><div className="v">$0.00</div><div className="n">Nothing in the books yet</div></div>}
        </div>

        <div className="fhg-cols">
          <div className="fhg-stack">
            <section className="fhg-card">
              <div className="fhg-head"><h2 className="fhg-h2">Whose money it is</h2><span className="fhg-muted fhg-small">{monthName(h.today)} so far</span></div>
              <table className="fhg-table">
                <thead><tr><th>Fund</th><th className="r">Came in</th><th className="r">Went out</th><th className="r">Balance</th></tr></thead>
                <tbody>
                  {h.funds.funds.filter((f) => f.active || f.closingCents !== 0).map((f) => (
                    <tr key={f.fundId}>
                      <td className="strong">{f.name} {f.restriction === "with_donor" ? <Badge tone="accent">Restricted</Badge> : <Badge>Free to use</Badge>}</td>
                      <td className="r"><Money cents={Number(f.incomeCents ?? 0)} /></td>
                      <td className="r"><Money cents={Number(f.expenseCents ?? 0)} /></td>
                      <td className="r strong"><Money cents={f.closingCents} /></td>
                    </tr>
                  ))}
                  <tr className="total"><td>All funds</td><td className="r"><Money cents={Number(h.funds.totals.incomeCents ?? 0)} /></td><td className="r"><Money cents={Number(h.funds.totals.expenseCents ?? 0)} /></td><td className="r"><Money cents={Number(h.funds.totals.closingCents ?? 0)} /></td></tr>
                </tbody>
              </table>
              {h.funds.holding.map((x) => <div key={x.accountName + x.fundName} className="fhg-note warn">{x.accountName}: <Money cents={x.balanceCents} /> waiting to be sorted out.</div>)}
            </section>

            <section className="fhg-card">
              <div className="fhg-head"><h2 className="fhg-h2">Latest activity</h2></div>
              {h.recent.length === 0 && <p className="fhg-muted">Nothing yet. Gifts appear here as they're entered; deposits and bank lines as you record them.</p>}
              {h.recent.map((e) => (
                <div className="fhg-row" key={e.id}>
                  <span className="when">{shortDate(e.entryDate)}</span>
                  <span className="what"><strong>{e.sourceType === "gift" ? `Gift${e.memo ? ` · ${e.memo.toLowerCase()}` : ""}` : friendly(e.memo) || SOURCE[e.sourceType] || "Entry"}</strong><span>{e.reversesEntryId ? "Undo · " : ""}{SOURCE[e.sourceType] ?? "Entry"} · No. {e.entryNumber}</span></span>
                  <span>{e.funds.slice(0, 2).map((f) => <FundBadge key={f} name={f} restricted={restricted.get(f)} />)}{e.funds.length > 2 && <span className="fhg-small fhg-muted"> +{e.funds.length - 2}</span>}</span>
                  <span className="amt"><Money cents={e.amountCents} /></span>
                </div>
              ))}
            </section>
          </div>

          <aside className="fhg-stack">
            <section className="fhg-card">
              <h2 className="fhg-h2" style={{ marginBottom: 4 }}>To do</h2>
              {todo.length === 0 && <div className="fhg-note ok">✓  All caught up. Nothing is waiting on you.</div>}
              {todo.map((t) => (
                <div className="fhg-todo" key={t.to}>
                  <div><strong>{t.title}</strong><span className="d">{t.detail}</span></div>
                  <Link className="fhg-btn small" to={t.to}>{t.action}</Link>
                </div>
              ))}
            </section>
          </aside>
        </div>
      </div>
    </>
  );
};
