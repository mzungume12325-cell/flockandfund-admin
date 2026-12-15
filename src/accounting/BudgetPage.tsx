import React from "react";
import { acctGet, acctPost, type Chart, type Status } from "./api";
import { fiscalPeriod, money, parseMoney } from "./format";
import { access } from "./access";
import { ErrorNote, Loading, Money, PageTop, useLoad } from "./ui";

// Figma: Treasurer / "Budget — desktop (1280)" (71:107).

interface Row { accountId: string; type: "income" | "expense"; ytdActualCents: number; yearBudgetCents: number }
interface Budget { fiscalYear: number; mixed: string[]; rows: Row[] }

const typed = (cents: number) => (cents ? (cents / 100).toFixed(2) : "");

export const BudgetPage: React.FC = () => {
  const data = useLoad(async () => {
    const [status, chart] = await Promise.all([acctGet<Status>("/status"), acctGet<Chart>("/chart")]);
    const now = fiscalPeriod(status.today ?? "", Number(status.settings?.fiscalYearStartMonth ?? 1));
    const budget = await acctGet<Budget>(`/budget?fiscalYear=${now.fiscalYear}&throughMonth=${now.month}`);
    return { chart, budget };
  });
  const [amounts, setAmounts] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const may = access();

  React.useEffect(() => {
    if (data.data) setAmounts(Object.fromEntries(data.data.budget.rows.map((r) => [r.accountId, typed(r.yearBudgetCents)])));
  }, [data.data]);

  if (data.error) return <div className="fhg-body"><ErrorNote error={data.error} /></div>;
  if (!data.data) return <Loading />;
  const { chart, budget } = data.data;
  const rowOf = new Map(budget.rows.map((r) => [r.accountId, r]));
  const mixed = new Set(budget.mixed);
  const cents = (id: string) => ((amounts[id] ?? "").trim() === "" ? 0 : parseMoney(amounts[id]));
  const accounts = (type: "income" | "expense") => chart.accounts.filter((a) => a.type === type && (a.active || rowOf.has(a.id)));
  const total = (type: "income" | "expense") => accounts(type).reduce((n, a) => n + (cents(a.id) ?? 0), 0);

  const save = async () => {
    setError(null);
    setSaved(null);
    const all = [...accounts("income"), ...accounts("expense")].filter((a) => !mixed.has(a.id));
    const bad = all.find((a) => { const c = cents(a.id); return c === null || c < 0; });
    if (bad) { setError(`The amount for ${bad.name} isn't a dollar amount. Type it like 12000.00, or leave it empty.`); return; }
    setBusy(true);
    try {
      await acctPost("/budget", { fiscalYear: budget.fiscalYear, lines: all.map((a) => ({ accountId: a.id, yearCents: cents(a.id) })) });
      setSaved(`Budget for ${budget.fiscalYear} saved.`);
      data.reload();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  const section = (title: string, type: "income" | "expense") => (
    <section className="fhg-card">
      <h2 className="fhg-h2" style={{ marginBottom: 8 }}>{title}</h2>
      <div className="fhg-scroll" tabIndex={0} role="region" aria-label={title}>
        <table className="fhg-table">
          <thead><tr><th>Category</th><th className="r">For the year</th><th className="r">So far</th><th className="r">Left</th></tr></thead>
          <tbody>
            {accounts(type).map((a) => {
              const c = cents(a.id);
              const actual = rowOf.get(a.id)?.ytdActualCents ?? 0;
              const left = c ? c - actual : null;
              return (
                <tr key={a.id}>
                  <td>{a.name}</td>
                  <td className="r" style={{ width: 170 }}>
                    {mixed.has(a.id)
                      ? <span className="fhg-muted fhg-small">Set fund by fund: {money(rowOf.get(a.id)?.yearBudgetCents ?? 0)}</span>
                      : <input className="fhg-input amount tight" aria-label={`Budget for ${a.name}`} inputMode="decimal" placeholder="0.00" disabled={!may.edit} value={amounts[a.id] ?? ""} onChange={(e) => setAmounts((x) => ({ ...x, [a.id]: e.target.value }))} />}
                  </td>
                  <td className="r fhg-muted"><Money cents={actual} /></td>
                  <td className="r strong" style={left !== null && left < 0 && type === "expense" ? { color: "var(--fhg-text-danger)" } : undefined}>{left === null ? "" : <Money cents={left} />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );

  const income = total("income"), spend = total("expense");
  return (
    <>
      <PageTop title={`Budget for ${budget.fiscalYear}`} back={{ to: "/accounting/reports", label: "Reports" }} sub="What the church expects to receive and spend this year. Type one amount for the year; it is spread evenly over the months." />
      <div className="fhg-body">
        {saved && <div className="fhg-note ok" role="status" style={{ marginTop: 0 }}>✓  {saved}</div>}
        <div className="fhg-cols">
          <div className="fhg-stack">
            {section("What we expect to receive", "income")}
            {section("What we plan to spend", "expense")}
          </div>
          <aside className="fhg-stack">
            <section className="fhg-card">
              <h2 className="fhg-h2" style={{ marginBottom: 8 }}>The year in one look</h2>
              <div className="fhg-kv"><span className="fhg-muted">Expected to receive</span><b>{money(income)}</b></div>
              <div className="fhg-kv"><span className="fhg-muted">Planned to spend</span><b>{money(spend)}</b></div>
              <div className="fhg-kv total"><span>{income - spend < 0 ? "Short by" : "Left over"}</span><b>{money(Math.abs(income - spend))}</b></div>
              {income - spend < 0 && <div className="fhg-note warn">This plan spends more than it expects to receive.</div>}
            </section>
            {may.edit && <button className="fhg-btn primary wide" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save budget"}</button>}
            <ErrorNote error={error} />
            <p className="fhg-small fhg-muted">A budget is a plan, not an entry: it can be changed any time and never touches the books.</p>
          </aside>
        </div>
      </div>
    </>
  );
};
