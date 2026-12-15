import React from "react";
import { Link } from "react-router-dom";
import { acctGet, type EntryRow } from "./api";
import { localDay, longDate, shortDate } from "./format";
import { ErrorNote, Loading, Money, PageTop, useLoad } from "./ui";

// Figma: Treasurer / "History — desktop (1280)" (69:174).

interface Detail { entry: { entryNumber: number; postedBy: string; postedAt: string }; lines: { lineNo: number; amountCents: number; memo: string | null; accountName: string; fundName: string }[] }

const KIND: Record<string, string> = { deposit: "Deposit", money_out: "Payment", transfer: "Money moved", gift: "Gift", bank_line: "Added from the bank", opening_balance: "Starting balances", payout: "Stripe payout", import: "From ChurchTrac" };
const kind = (e: EntryRow) => (e.reversesEntryId ? "Undo" : KIND[e.sourceType] ?? "Entry");
const STEP = 50;

export const HistoryPage: React.FC = () => {
  const [limit, setLimit] = React.useState(STEP);
  const list = useLoad(() => acctGet<EntryRow[]>(`/entries?limit=${limit}`), [limit]);
  const [open, setOpen] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<Detail | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const show = async (id: string) => {
    setError(null);
    if (open === id) { setOpen(null); return; }
    setOpen(id);
    setDetail(null);
    try { setDetail(await acctGet<Detail>(`/entries/${id}`)); } catch (e) { setError((e as Error).message); }
  };

  if (list.error) return <div className="fhg-body"><ErrorNote error={list.error} /></div>;
  if (!list.data) return <Loading />;
  const entries = list.data;

  return (
    <>
      <PageTop title="History" back={{ to: "/accounting", label: "Overview" }} sub="Everything that has gone into the books, newest first. Nothing here can be changed or deleted; a mistake is fixed by an entry that undoes it.">
        <Link className="fhg-btn small" to="/accounting/import-books">Bring in ChurchTrac books</Link>
      </PageTop>
      <div className="fhg-body">
        <section className="fhg-card">
          {entries.length === 0 && <p className="fhg-muted">Nothing in the books yet.</p>}
          {entries.length > 0 && (
            <div className="fhg-scroll" tabIndex={0} role="region" aria-label="History table">
              <table className="fhg-table">
                <thead><tr><th>No.</th><th>Date</th><th>What</th><th>Funds</th><th className="r">Amount</th></tr></thead>
                <tbody>
                  {entries.map((e) => (
                    <React.Fragment key={e.id}>
                      <tr>
                        <td className="fhg-muted">{e.entryNumber}</td>
                        <td className="fhg-muted">{shortDate(String(e.entryDate).slice(0, 10))}</td>
                        <td>
                          <button className="fhg-link" aria-expanded={open === e.id} onClick={() => show(e.id)}>{e.memo || kind(e)}</button>
                          {e.memo && <span className="fhg-muted fhg-small"> · {kind(e)}</span>}
                        </td>
                        <td className="fhg-muted">{e.funds.join(", ")}</td>
                        <td className="r strong"><Money cents={e.amountCents} /></td>
                      </tr>
                      {open === e.id && (
                        <tr className="group">
                          <td colSpan={5}>
                            {!detail && !error && <span className="fhg-muted">Loading…</span>}
                            {detail && (
                              <>
                                <p className="fhg-small fhg-muted" style={{ fontWeight: 400 }}>Entry no. {detail.entry.entryNumber} · entered {longDate(localDay(detail.entry.postedAt))}</p>
                                <table className="fhg-table" style={{ fontWeight: 400 }}>
                                  <thead><tr><th>Account</th><th>Fund</th><th className="r">In</th><th className="r">Out</th></tr></thead>
                                  <tbody>
                                    {detail.lines.map((l) => (
                                      <tr key={l.lineNo}>
                                        <td>{l.accountName}</td>
                                        <td className="fhg-muted">{l.fundName}</td>
                                        <td className="r">{l.amountCents > 0 ? <Money cents={l.amountCents} /> : ""}</td>
                                        <td className="r">{l.amountCents < 0 ? <Money cents={-l.amountCents} /> : ""}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <ErrorNote error={error} />
          {entries.length >= limit && limit < 200 && <p style={{ marginTop: 16 }}><button className="fhg-link" onClick={() => setLimit((n) => Math.min(200, n + STEP))}>Show older entries</button></p>}
        </section>
      </div>
    </>
  );
};
