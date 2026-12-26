import { StockSetup, stockPage } from "@/components/stock/stockPage";
import { StockList } from "@/components/stock/StockList";

export default async function Page() {
  const { stock, lang, vi } = await stockPage();
  return stock ? <StockList lang={lang} stock={stock} /> : <StockSetup vi={vi} />;
}
