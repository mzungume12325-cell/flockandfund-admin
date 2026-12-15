import React from "react";
import { UserHelper } from "@churchapps/apphelper";
import { acctGet, type FundBalances, type Status } from "./api";
import { endOfMonth, firstOfMonth, fiscalPeriod, monthName, monthsBetween } from "./format";
import { Link } from "react-router-dom";
import { ErrorNote, Field, FundBadge, Loading, Money, PageTop, useLoad } from "./ui";

// Figma: Treasurer / "Reports — desktop (1280)" (69:248).

interface ByClass { totalCents: number }
interface ActivityRow extends ByClass { accountId: string; name: string }
interface Activities { revenue: ActivityRow[]; totalRevenue: ByClass; expenses: ActivityRow[]; totalExpenses: ByClass }

export const ReportsPage: React.FC = () => {
  const status = useLoad(() => acctGet<Status>("/status"));
  const [period, setPeriod] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const today = status.data?.today ?? "";
  const start = status.data?.settings?.cutoverDate ? String(status.data.settings.cutoverDate).slice(0, 10) : "";
  const fiscalStart = Number(status.data?.settings?.fiscalYearStartMonth ?? 1);
  const month = period && period !== "year" ? period : today;
  const year = today ? fiscalPeriod(today, fiscalStart) : null;
  const range = !today ? null
    : period === "year" ? { from: year!.yearStart, to: today }
      : { from: firstOfMonth(month), to: endOfMonth(month) > today ? today : endOfMonth(month) };
  const report = useLoad(async () => {
    if (!range) return null;
    const [funds, activities] = await Promise.all([
      acctGet<FundBalances>(`/reports/funds?from=${range.from}&to=${range.to}`),
      acctGet<Activities>(`/reports/activities?from=${range.from}&to=${range.to}`)
    ]);
    return { funds, activities };
  }, [range?.from, range?.to]);

  if (status.error) return <div className="fhg-body"><ErrorNote error={status.error} /></div>;
  if (!status.data) return <Loading />;
  const months = start && today ? monthsBetween(start, today).reverse() : [];

  const print = async () => {
    setError(null);
    setBusy(true);
    try {
      const p = fiscalPeriod(month, fiscalStart);
      const name = UserHelper.currentUserChurch?.church?.name ?? "Church";
      const r = await acctGet<{ html: string }>(`/reports/board-pack?fiscalYear=${p.fiscalYear}&month=${p.month}&churchName=${encodeURIComponent(name)}`);
      const url = URL.createObjectURL(new Blob([r.html], { type: "text/html" }));
      window.open(url, "_blank", "noopener");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  const funds = report.data?.funds;
  const act = report.data?.activities;
  const n = (v: unknown) => Number(v ?? 0);
  const list = (title: string, rows: ActivityRow[], total: number) => (
    <section className="fhg-card">
      <h2 className="fhg-h2" style={{ marginBottom: 8 }}>{title}</h2>
      {rows.length === 0 && <p className="fhg-muted">Nothing in this period.</p>}
      {rows.map((r) => <div className="fhg-kv" key={r.accountId}><span>{r.name}</span><span><Money cents={r.totalCents} /></span></div>)}
      <div className="fhg-kv total"><span>Total</span><b><Money cents={total} /></b></div>
    </section>
  );

  return (
    <>
      <PageTop title="Reports" back={{ to: "/accounting", label: "Overview" }} sub="What came in, what went out and what each fund holds. Pick a month or the year so far." />
      <div className="fhg-body">
        <div className="fhg-actions" style={{ alignItems: "flex-end", marginBottom: 24 }}>
          <Field label="Period">
            <select value={period || today.slice(0, 7) + "-01"} onChange={(e) => setPeriod(e.target.value)}>
              {months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
              <option value="year">This year so far</option>
            </select>
          </Field>
          {period !== "year" && <button className="fhg-btn" disabled={busy} onClick={print}>{busy ? "Preparing…" : "Board report to print"}</button>}
          <Link className="fhg-btn" to="/accounting/budget">Budget</Link>
        </div>
        <ErrorNote error={error ?? report.error} />
        {!report.data && !report.error && <p className="fhg-muted" role="status">Loading…</p>}
        {funds && act && (
          <div className="fhg-stack">
            <section className="fhg-card">
              <h2 className="fhg-h2" style={{ marginBottom: 8 }}>What each fund holds</h2>
              <div className="fhg-scroll" tabIndex={0} role="region" aria-label="Report table">
                <table className="fhg-table">
                  <thead><tr><th>Fund</th><th className="r">Start</th><th className="r">In</th><th className="r">Out</th><th className="r">Moved</th><th className="r">End</th></tr></thead>
                  <tbody>
                    {funds.funds.filter((f) => f.active || f.openingCents || f.closingCents).map((f) => (
                      <tr key={f.fundId}>
                        <td><FundBadge name={f.name} restricted={f.restriction === "with_donor"} /></td>
                        <td className="r fhg-muted"><Money cents={n(f.openingCents)} /></td>
                        <td className="r"><Money cents={n(f.incomeCents)} /></td>
                        <td className="r"><Money cents={n(f.expenseCents)} /></td>
                        <td className="r"><Money cents={n(f.transfersCents) + n(f.releasesCents) + n(f.otherCents)} sign /></td>
                        <td className="r strong"><Money cents={n(f.closingCents)} /></td>
                      </tr>
                    ))}
                    <tr className="total">
                      <td>All funds</td>
                      <td className="r"><Money cents={n(funds.totals.openingCents)} /></td>
                      <td className="r"><Money cents={n(funds.totals.incomeCents)} /></td>
                      <td className="r"><Money cents={n(funds.totals.expenseCents)} /></td>
                      <td className="r"><Money cents={n(funds.totals.transfersCents) + n(funds.totals.releasesCents) + n(funds.totals.otherCents)} sign /></td>
                      <td className="r"><Money cents={n(funds.totals.closingCents)} /></td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="fhg-small fhg-muted" style={{ marginTop: 8 }}>"Moved" is money moved between funds and starting balances: not earned and not spent.</p>
            </section>
            <div className="fhg-fields" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", alignItems: "start" }}>
              {list("What came in", act.revenue, act.totalRevenue.totalCents)}
              {list("What went out", act.expenses, act.totalExpenses.totalCents)}
            </div>
          </div>
        )}
      </div>
    </>
  );
};
