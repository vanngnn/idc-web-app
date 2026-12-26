import { StockSetup, stockPage } from "@/components/stock/stockPage";
import { Counts } from "@/components/stock/Counts";

export default async function Page() {
  const { stock, lang, vi, canEdit } = await stockPage();
  return stock ? <Counts lang={lang} stock={stock} canEdit={canEdit} /> : <StockSetup vi={vi} />;
}
