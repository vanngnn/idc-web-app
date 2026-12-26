import { StockSetup, stockPage } from "@/components/stock/stockPage";
import { Schedule } from "@/components/stock/Schedule";
import { todayIso } from "@/lib/format";

export default async function Page() {
  const { stock, lang, vi, canEdit, canOpenJobs } = await stockPage();
  return stock ? <Schedule lang={lang} stock={stock} today={todayIso()} canEdit={canEdit} canOpenJobs={canOpenJobs} /> : <StockSetup vi={vi} />;
}
