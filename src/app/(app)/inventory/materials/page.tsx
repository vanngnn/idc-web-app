import { StockSetup, stockPage } from "@/components/stock/stockPage";
import { Catalogue } from "@/components/stock/Catalogue";

export default async function Page() {
  const { stock, lang, vi, canEdit } = await stockPage();
  return stock ? <Catalogue lang={lang} materials={stock.materials} canEdit={canEdit} /> : <StockSetup vi={vi} />;
}
