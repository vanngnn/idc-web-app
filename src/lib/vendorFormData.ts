import "server-only";
import type { BillFormData } from "@/components/payable/VendorBillForm";
import type { CurrentUser } from "./auth";
import { expenseFormData } from "./expenseOptions";
import type { Lang } from "./i18n";
import { loadMaterials } from "./stockServer";
import { loadBillDetails, loadDueDates } from "./vendorCostsServer";

/** What "Thêm chi phí Vendor" offers: one choice per Ref and service. */
export async function billFormData(u: CurrentUser, lang: Lang): Promise<BillFormData> {
  const [{ masters }, materials, dues, details] = await Promise.all([expenseFormData(u, lang), loadMaterials(), loadDueDates(), loadBillDetails()]);
  return {
    refs: masters.flatMap((m) => (m.services.length ? m.services : [{ id: "", code: m.code, label: "" }]).map((s) => ({ value: s.id ? `${m.id}:${s.id}` : m.id, text: [s.code, m.vessel, s.label].filter(Boolean).join(" · ") }))),
    materials: (materials ?? []).filter((m) => m.active).map(({ id, name, unit }) => ({ id, name, unit })),
    dates: dues !== null,
    lines: details !== null,
  };
}
