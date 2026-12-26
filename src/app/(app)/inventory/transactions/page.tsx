import { StockSetup, stockPage } from "@/components/stock/stockPage";
import { Transactions } from "@/components/stock/Transactions";

export default async function Page() {
  const { stock, lang, vi, canEdit, canOpenJobs } = await stockPage();
  return stock ? <Transactions lang={lang} stock={stock} canEdit={canEdit} canOpenJobs={canOpenJobs} /> : <StockSetup vi={vi} />;
}
