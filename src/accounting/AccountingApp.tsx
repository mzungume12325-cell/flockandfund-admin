import React from "react";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import "./accounting.css";
import { acctGet, type Status } from "./api";
import { canSeeAccounting } from "./access";
import { ErrorNote, Loading, useLoad } from "./ui";
import { SetupPage } from "./SetupPage";
import { HomePage } from "./HomePage";
import { DepositPage } from "./DepositPage";
import { MoneyOutPage } from "./MoneyOutPage";
import { BankPage } from "./BankPage";
import { TransferPage } from "./TransferPage";
import { HistoryPage } from "./HistoryPage";
import { FundsPage } from "./FundsPage";
import { BudgetPage } from "./BudgetPage";
import { ReportsPage } from "./ReportsPage";
import { ClosePage } from "./ClosePage";
import { ImportBooksPage } from "./ImportBooksPage";

/** Flock & Fund's fund accounting, inside the staff app. Everything under /accounting. */
export const AccountingApp: React.FC = () => {
  const status = useLoad(() => acctGet<Status>("/status"));
  const path = useLocation().pathname;
  if (!canSeeAccounting()) return <Navigate to="/" replace />;
  if (status.error) return <div className="fhg"><div className="fhg-body"><ErrorNote error={status.error} /></div></div>;
  if (!status.data) return <div className="fhg"><Loading what="Opening the books" /></div>;

  const ready = status.data.enabled && status.data.openingDone;
  // Before the books start, ChurchTrac's books can be brought in from the start step: that screen sets the start day itself.
  if (!ready && status.data.enabled && status.data.setupDone !== false && path.endsWith("/import-books")) {
    return <div className="fhg"><ImportBooksPage status={status.data} onOpened={status.reload} /></div>;
  }
  if (!ready) return <div className="fhg"><SetupPage status={status.data} onDone={status.reload} /></div>;

  const link = ({ isActive }: { isActive: boolean }) => (isActive ? "on" : "");
  return (
    <div className="fhg">
      <nav className="fhg-nav" aria-label="Accounting">
        <NavLink to="/accounting" end className={link}>Home</NavLink>
        <NavLink to="/accounting/deposit" className={link}>Deposits</NavLink>
        <NavLink to="/accounting/pay" className={link}>Pay a bill</NavLink>
        <NavLink to="/accounting/bank" className={link}>Bank</NavLink>
        <NavLink to="/accounting/move" className={link}>Move money</NavLink>
        <NavLink to="/accounting/close" className={link}>Close the month</NavLink>
        <NavLink to="/accounting/reports" className={link}>Reports</NavLink>
        <NavLink to="/accounting/history" className={link}>History</NavLink>
        <NavLink to="/accounting/funds" className={link}>Funds</NavLink>
      </nav>
      <Routes>
        <Route path="" element={<HomePage />} />
        <Route path="deposit" element={<DepositPage />} />
        <Route path="pay" element={<MoneyOutPage />} />
        <Route path="bank" element={<BankPage />} />
        <Route path="close" element={<ClosePage />} />
        <Route path="move" element={<TransferPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="funds" element={<FundsPage />} />
        <Route path="budget" element={<BudgetPage />} />
        <Route path="import-books" element={<ImportBooksPage status={status.data} />} />
        <Route path="*" element={<Navigate to="/accounting" replace />} />
      </Routes>
    </div>
  );
};

export default AccountingApp;
