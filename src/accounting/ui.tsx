import React from "react";
import { Link } from "react-router-dom";
import { money } from "./format";

// The few building blocks the treasurer screens share. They mirror the Figma components
// (Button 3:14, Badge 3:35, Stat card 4:32, Ledger row 4:36).

export const PageTop: React.FC<{ title: string; sub?: React.ReactNode; back?: { to: string; label: string }; children?: React.ReactNode }> = ({ title, sub, back, children }) => (
  <div className="fhg-top">
    <div>
      {back && <Link className="back" to={back.to}>← {back.label}</Link>}
      <h1 className="fhg-title">{title}</h1>
      {sub && <p className="fhg-sub">{sub}</p>}
    </div>
    {children && <div className="fhg-actions">{children}</div>}
  </div>
);

export const Badge: React.FC<{ tone?: "neutral" | "accent" | "success" | "brand" | "danger"; children: React.ReactNode }> = ({ tone = "neutral", children }) => (
  <span className={"fhg-badge" + (tone === "neutral" ? "" : " " + tone)}>{children}</span>
);

/** A fund's badge: restricted funds in gold, the church's own money in grey. */
export const FundBadge: React.FC<{ name: string; restricted?: boolean }> = ({ name, restricted }) => <Badge tone={restricted ? "accent" : "neutral"}>{name}</Badge>;

export const Money: React.FC<{ cents: number; sign?: boolean; currency?: string }> = ({ cents, sign, currency }) => (
  <span className={"fhg-num" + (sign && cents > 0 ? " fhg-pos" : "")}>{money(cents, { sign, currency })}</span>
);

export const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="fhg-field"><span>{label}</span>{children}</label>
);

export const ErrorNote: React.FC<{ error: string | null }> = ({ error }) => (error ? <div className="fhg-note bad" role="alert">{error}</div> : null);

export const Loading: React.FC<{ what?: string }> = ({ what = "Loading" }) => <div className="fhg-body"><p className="fhg-muted" role="status">{what}…</p></div>;

/** Load something when the screen opens, with reload and a readable error. */
export function useLoad<T>(load: () => Promise<T>, deps: React.DependencyList = []) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => {
    let live = true;
    setError(null);
    load().then((d) => { if (live) setData(d); }).catch((e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };

  }, [...deps, tick]);
  return { data, error, reload: () => setTick((t) => t + 1), setData };
}
