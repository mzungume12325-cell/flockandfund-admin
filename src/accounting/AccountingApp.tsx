import React from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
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
import { PreparedPage } from "./smart/bookkeeper/PreparedPage";
import { BoardDraftPage, MonthEndPage } from "./smart/bookkeeper/MonthPages";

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

  // The section menu (Overview, Deposits, … Budget) is in the staff app's side menu (components/shell/navAreas.tsx).
  return (
    <div className="fhg">
      <Routes>
        <Route path="" element={<HomePage />} />
        <Route path="prepared" element={<PreparedPage />} />
        <Route path="prepared/month-end" element={<MonthEndPage />} />
        <Route path="prepared/board-report" element={<BoardDraftPage />} />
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
