import { ApiHelper } from "@churchapps/apphelper";
import { friendly } from "./format";

// The accounting routes live beside B1's giving routes on the same server and accept the same
// login: the GivingApi token carries the Accounting permissions.

export class AccountingError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function target() {
  const giving = ApiHelper.getConfig("GivingApi");
  return { url: (giving?.url ?? "").replace(/\/giving\/?$/, "") + "/accounting", jwt: giving?.jwt ?? "" };
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const { url, jwt } = target();
  let res: Response;
  try {
    res = await fetch(url + path, {
      method,
      headers: { Authorization: `Bearer ${jwt}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new AccountingError("OFFLINE", "Couldn't reach the server. Check your connection and try again. Nothing was changed.", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = (data as { error?: { code?: string; message?: string } } | null)?.error;
    throw new AccountingError(e?.code ?? "ERROR", sentence(e?.message ?? "Something went wrong. Nothing was changed."), res.status);
  }
  return data as T;
}

/** The ledger writes its refusals in lower case with 2026-11-30 style dates; show them as sentences with the dates written out. */
export function sentence(message: string): string {
  const m = friendly(message).trim();
  if (!m) return m;
  const capital = m[0].toUpperCase() + m.slice(1);
  return /[.!?]$/.test(capital) ? capital : capital + ".";
}

export const acctGet = <T>(path: string) => call<T>("GET", path);
export const acctPost = <T>(path: string, body: unknown = {}) => call<T>("POST", path, body);

// ---- shapes the screens use (only the fields they read) ----
export interface Settings { churchId: string; currency: string; timeZone: string; fiscalYearStartMonth: number; generalFundId: string; lockedThroughDate: string | null; cutoverDate: string | null }
export interface Status { enabled: boolean; setupDone?: boolean; settings?: Settings; today?: string; openingDone?: boolean }
export interface Account { id: string; code: string; name: string; type: "asset" | "liability" | "net_assets" | "income" | "expense"; systemRole: string | null; active: number }
export interface Fund { id: string; name: string; restriction: "without_donor" | "with_donor"; givingFundId: string | null; active: number; boardDesignated: number }
export interface BankAccount { id: string; accountId: string; name: string; last4: string | null }
export interface Payee { id: string; name: string; active: number }
export interface Chart { accounts: Account[]; funds: Fund[]; bankAccounts: BankAccount[]; payees: Payee[] }
export interface GivingFund { id: string; name: string; accountingFundId: string | null }
export interface EntryRow { id: string; entryNumber: number; entryDate: string; memo: string | null; sourceType: string; reversesEntryId: string | null; postedBy: string; amountCents: number; funds: string[] }
export interface FundRow { fundId: string; name: string; restriction: "without_donor" | "with_donor"; active: boolean; openingCents: number; closingCents: number; inCents?: number; outCents?: number; [k: string]: unknown }
export interface FundBalances { from: string; to: string; funds: FundRow[]; totals: Record<string, number>; holding: { accountName: string; fundName: string; balanceCents: number }[] }
export interface Home {
  today: string; settings: Settings; openingDone: boolean;
  money: { id: string; code: string; name: string; type: string; systemRole: string | null; balanceCents: number }[];
  funds: FundBalances; recent: EntryRow[]; alerts: { id: string; kind: string; message: string }[];
  toDo: { undepositedCount: number; undepositedCents: number; bankLinesToMatch: number; alerts: number };
  nextClose: string | null;
  /** Set when the church is more than one month behind: the last finished month. */
  closeUpTo?: string | null;
}
export interface WaitingGift { donationId: string; cents: number; funds: { fundId: string; cents: number }[]; date: string | null; method: string | null; methodDetails: string | null; from: string | null }
export interface WaitingBatch { batchId: string | null; name: string; date: string | null; totalCents: number; gifts: WaitingGift[] }
export interface Waiting { batches: WaitingBatch[]; cutoverItems: { id: string; itemDate: string; amountCents: number; payeeOrMemo: string | null; checkNumber: string | null; fundId: string | null }[] }
export interface BankItem { entryId: string | null; cutoverItemId: string | null; date: string; amountCents: number; checkNumber: string | null; memo: string | null; sourceType: string; entryNumber: number | null }
export interface BankMatch { entryId: string | null; entryNumber: number | null; entryDate: string | null; memo: string | null; sourceType: string | null; amountCents: number }
export interface BankLine { id: string; txnDate: string; amountCents: number; description: string; checkNumber: string | null; ignoredReason: string | null; matches: BankMatch[]; lastTime?: { accountId: string; fundId: string; times: number } | null; stripePayout?: boolean }
export interface BankLines { bankAccount: BankAccount; lines: BankLine[]; openItems: BankItem[] }
export interface CloseCheck { key: string; status: "ok" | "warning" | "blocking"; title: string; detail: string }
export interface CloseReview { throughDate: string; lockedThroughDate: string | null; checks: CloseCheck[]; canClose: boolean; hasWarnings: boolean }
