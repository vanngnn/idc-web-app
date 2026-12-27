import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { fmtDate } from "@/lib/format";
import { fmtDay, fmtStamp } from "@/lib/dates";
import { fmtQty } from "@/lib/dunnage";
import { paymentState, vnd } from "@/lib/finance";
import { canViewStock, loadMaterials } from "@/lib/stockServer";
import { contactsOf, groupLabel, vendorLabel } from "@/lib/vendors";
import { canEditBank, canEditVendors, canViewBank, canViewVendors, loadVendors, vendorActivity } from "@/lib/vendorServer";
import { StatusPill, chargedTo } from "@/components/ExpenseTable";
import { ActiveBadge } from "@/components/vendors/ActiveBadge";
import { VendorSetup } from "@/components/vendors/VendorSetup";
import { EditVendor } from "@/components/vendors/VendorForm";
import { Contacts, Prices, VendorDocs } from "@/components/vendors/VendorPanels";

const right = "text-right tabular-nums whitespace-nowrap";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const u = await requireUser();
  if (!canViewVendors(u)) notFound();
  const lang = await getLang(),
    vi = lang === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const all = await loadVendors();
  if (!all) return <VendorSetup vi={vi} />;
  const { id } = await params,
    v = all.find((x) => x.id === id);
  if (!v) notFound();
  const tab = (await searchParams).tab ?? "info",
    canEdit = canEditVendors(u),
    seeBank = canViewBank(u);
  const activity = tab === "transactions" || tab === "debt" ? await vendorActivity(u, v, all, vi) : null;
  const people = tab === "docs" || tab === "activity" ? new Map((await db.select({ id: t.users.id, n: t.users.fullName }).from(t.users)).map((x) => [x.id, x.n])) : new Map<string, string>();
  const safe = seeBank ? v : { ...v, bankName: null, bankAccount: null, bankHolder: null };

  const fact = (name: string, value: React.ReactNode) => (
    <div key={name} className="min-w-0">
      <dt className="muted">{name}</dt>
      <dd className="break-words font-medium">{value || "—"}</dd>
    </div>
  );
  const tabs: [string, string][] = [
    ["info", l("Thông tin", "Details")],
    ["goods", l("Vật tư & Dịch vụ", "Materials & services")],
    ["transactions", l("Giao dịch", "Transactions")],
    ["debt", l("Công nợ", "Owed")],
    ["docs", l("Tài liệu", "Documents")],
    ["activity", l("Hoạt động", "Activity")],
  ];

  return (
    <section className="card space-y-5">
      <div className="muted">
        <Link className="link" href="/vendors">
          {l("Nhà cung cấp", "Suppliers")}
        </Link>{" "}
        / {v.code}
      </div>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="h1 break-words">{v.name}</h1>
          <p className="muted">
            {v.code} · {groupLabel(v.category, vi)}
          </p>
          <ActiveBadge active={v.active} vi={vi} />
        </div>
        {canEdit && <EditVendor vi={vi} v={safe} bank={canEditBank(u)} />}
      </div>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {fact(l("Mã số thuế", "Tax code"), v.taxCode)}
        {fact(l("Nhóm NCC", "Group"), groupLabel(v.category, vi))}
        {fact(l("Ngày tạo", "Created"), fmtDay(v.createdAt))}
        {fact("PIC", v.pic)}
        {fact(l("SĐT", "Phone"), v.phone)}
        {fact("Email", v.email)}
      </dl>
      <nav className="flex gap-1 overflow-x-auto border-t border-slate-200 pt-4 dark:border-slate-700">
        {tabs.map(([k, name]) => (
          <Link key={k} href={`/vendors/${id}?tab=${k}`} scroll={false} aria-current={tab === k ? "page" : undefined} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium ${tab === k ? "bg-[#10263e] text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
            {name}
          </Link>
        ))}
      </nav>

      {tab === "info" && (
        <>
          <div>
            <h2 className="section-title mb-3">{l("Thông tin doanh nghiệp", "Company details")}</h2>
            <dl className="grid gap-4 sm:grid-cols-2">
              {fact(l("Tên đầy đủ", "Full name"), v.name)}
              {fact(l("Tên giao dịch", "Trading name"), vendorLabel(v))}
              {fact(l("Địa chỉ", "Address"), v.address)}
              {fact(l("Điều khoản thanh toán", "Payment terms"), v.paymentTerms)}
              {seeBank && fact(l("Ngân hàng", "Bank"), v.bankName)}
              {seeBank && fact(l("Số tài khoản", "Account number"), v.bankAccount && `${v.bankAccount}${v.bankHolder ? ` · ${v.bankHolder}` : ""}`)}
              {v.note && fact(l("Ghi chú", "Notes"), <span className="whitespace-pre-wrap">{v.note}</span>)}
            </dl>
          </div>
          <Contacts vi={vi} vendorId={id} main={v.pic ? { id: "main", name: v.pic, role: "", phone: v.phone ?? "", email: v.email ?? "" } : null} list={contactsOf(v.contacts)} canEdit={canEdit} />
        </>
      )}

      {tab === "goods" && (
        <Prices
          vi={vi}
          vendorId={id}
          canEdit={canEdit}
          materials={((await loadMaterials()) ?? []).filter((m) => m.active).map((m) => ({ id: m.id, name: m.name, code: m.code, unit: m.unit }))}
          rows={(await db.select().from(t.vendorPrices).where(and(eq(t.vendorPrices.vendorId, id), isNull(t.vendorPrices.deletedAt)))).map((p) => ({ id: p.id, materialId: p.materialId, item: p.item ?? "", unit: p.unit ?? "", price: p.price, validFrom: p.validFrom, note: p.note ?? "", createdAt: new Date(p.createdAt).toISOString() }))}
        />
      )}

      {tab === "transactions" && activity && (
        <div className="space-y-6">
          {!activity.money && <p className="notice">{l("Chỉ hiện các chi phí do bạn nhập hoặc đứng tên.", "Only expenses you entered or claimed are shown.")}</p>}
          <div>
            <h2 className="section-title mb-2">{l("Chi phí & thanh toán", "Expenses & payments")}</h2>
            {activity.expenses.length + activity.bills.length + activity.payments.length === 0 ? (
              <p className="muted">{l("Chưa có chi phí nào.", "No expenses yet.")}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{l("Ngày", "Date")}</th>
                      <th>{l("Nội dung", "What")}</th>
                      <th>{l("Hồ sơ", "Job")}</th>
                      <th className="!text-right">{l("Số tiền", "Amount")}</th>
                      <th>{l("Trạng thái", "Status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activity.expenses.map((e) => {
                      const [pay, cls] = paymentState(e, vi);
                      return (
                        <tr key={e.id}>
                          <td className="whitespace-nowrap">{fmtDate(e.expenseDate)}</td>
                          <td>
                            <Link className="link" href={"/expenses/" + e.id}>
                              {e.ref}
                            </Link>{" "}
                            {e.title}
                            {e.invoiceNo && <div className="text-xs text-slate-500">{l("Hóa đơn", "Invoice")} {e.invoiceNo}</div>}
                          </td>
                          <td className="whitespace-nowrap">{e.lines.length || e.overhead ? chargedTo(e, vi) : "—"}</td>
                          <td className={right}>{vnd(e.amountVnd)}</td>
                          <td>
                            <StatusPill status={e.status} vi={vi} /> <span className={`text-xs ${cls}`}>{pay}</span>
                          </td>
                        </tr>
                      );
                    })}
                    {[...activity.bills.map((b) => ({ r: b.r, what: l("Phải trả", "Payable") })), ...activity.payments.map((r) => ({ r, what: l("Đã chi", "Paid") }))].map(({ r, what }) => (
                      <tr key={r.id}>
                        <td className="whitespace-nowrap">{r.date ? fmtDate(r.date) : fmtDay(r.createdAt)}</td>
                        <td>
                          {r.title}
                          {r.note && <div className="text-xs text-slate-500">{r.note}</div>}
                        </td>
                        <td>
                          {r.jobId ? (
                            <Link className="link" href={`/jobs/${r.jobId}?tab=finance`}>
                              {l("Mở hồ sơ", "Open job")}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className={right}>{vnd(r.amount ?? 0)}</td>
                        <td>{what}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {canViewStock(u) && (
            <div>
              <h2 className="section-title mb-2">{l("Nhập vật tư", "Materials received")}</h2>
              {activity.slips.length ? (
                <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
                  {activity.slips
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .map((e) => (
                      <li key={e.id} className="row py-2">
                        <span>
                          {fmtDate(e.date)} ·{" "}
                          <Link className="link" href="/inventory/transactions">
                            {e.ref}
                          </Link>{" "}
                          · {e.lines.map((x) => `${fmtQty(x.qty)} ${x.unit} ${x.name}`).join(", ")}
                        </span>
                        <span className="muted">{e.done ? l("Hoàn tất", "Done") : l("Dự kiến", "Planned")}</span>
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="muted">{l("Chưa có phiếu nhập nào.", "Nothing received yet.")}</p>
              )}
            </div>
          )}
          <div>
            <h2 className="section-title mb-2">{l("Trong các hồ sơ dịch vụ", "On service jobs")}</h2>
            {activity.uses.length ? (
              <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
                {activity.uses.map((x) => (
                  <li key={x.key} className="py-2">
                    {x.date && `${fmtDate(x.date)} · `}
                    <Link className="link" href={x.href}>
                      {x.ref}
                    </Link>{" "}
                    · {x.what}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">{l("Chưa có hồ sơ nào dùng nhà cung cấp này.", "No jobs use this supplier yet.")}</p>
            )}
          </div>
        </div>
      )}

      {tab === "debt" &&
        activity &&
        (!activity.money ? (
          <p className="muted">{l("Chỉ bộ phận tài chính xem được công nợ.", "Only finance can see what is owed.")}</p>
        ) : (
          <Debt activity={activity} l={l} />
        ))}

      {tab === "docs" && (
        <VendorDocs
          vi={vi}
          vendorId={id}
          canEdit={canEdit}
          files={(await db.select().from(t.vendorFiles).where(and(eq(t.vendorFiles.vendorId, id), isNull(t.vendorFiles.deletedAt))).orderBy(desc(t.vendorFiles.createdAt))).map((f) => ({ id: f.id, name: f.fileName, at: new Date(f.createdAt).toISOString(), by: people.get(f.uploadedById ?? "") ?? "" }))}
        />
      )}

      {tab === "activity" && <Activity id={id} people={people} l={l} />}
    </section>
  );
}

type L = (a: string, b: string) => string;

function Debt({ activity, l }: { activity: Awaited<ReturnType<typeof vendorActivity>>; l: L }) {
  const open = activity.bills.filter((b) => b.left > 0);
  const total = activity.unpaid.reduce((n, e) => n + e.amountVnd, 0) + open.reduce((n, b) => n + b.left, 0);
  return (
    <div className="space-y-4">
      <div>
        <div className="muted">{l("Còn phải trả", "Still to pay")}</div>
        <div className={`text-2xl font-semibold tabular-nums ${total ? "text-red-600 dark:text-red-400" : ""}`}>{vnd(total)}</div>
      </div>
      {total > 0 && (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>{l("Ngày", "Date")}</th>
                <th>{l("Nội dung", "What")}</th>
                <th>{l("Nguồn", "From")}</th>
                <th className="!text-right">{l("Còn lại", "Outstanding")}</th>
              </tr>
            </thead>
            <tbody>
              {activity.unpaid.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap">{fmtDate(e.expenseDate)}</td>
                  <td>
                    <Link className="link" href={"/expenses/" + e.id}>
                      {e.ref}
                    </Link>{" "}
                    {e.title} {e.invoiceNo && `· ${e.invoiceNo}`}
                  </td>
                  <td>{l("Tất cả chi phí", "Expenses")}</td>
                  <td className={right}>{vnd(e.amountVnd)}</td>
                </tr>
              ))}
              {open.map(({ r, left }) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{r.date ? `${l("Hạn", "Due")} ${fmtDate(r.date)}` : "—"}</td>
                  <td>
                    {r.title} {r.note && `· ${r.note}`}
                  </td>
                  <td>
                    {r.jobId ? (
                      <Link className="link" href={`/jobs/${r.jobId}?tab=finance`}>
                        {l("Phải trả", "Payable")}
                      </Link>
                    ) : (
                      l("Phải trả", "Payable")
                    )}
                  </td>
                  <td className={right}>{vnd(left)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

async function Activity({ id, people, l }: { id: string; people: Map<string, string>; l: L }) {
  const log = await db.select().from(t.auditLogs).where(eq(t.auditLogs.entityId, id)).orderBy(desc(t.auditLogs.createdAt)).limit(200);
  const names: Record<string, string> = {
    "vendor.add": l("Thêm nhà cung cấp", "Added supplier"),
    "vendor.update": l("Sửa thông tin", "Changed details"),
    "vendor.contact.add": l("Thêm người liên hệ", "Added contact"),
    "vendor.contact.update": l("Sửa người liên hệ", "Changed contact"),
    "vendor.contact.delete": l("Xóa người liên hệ", "Deleted contact"),
    "vendor.price.add": l("Thêm giá", "Added price"),
    "vendor.price.delete": l("Xóa giá", "Deleted price"),
    "vendor.file.add": l("Tải lên tài liệu", "Uploaded document"),
    "vendor.file.delete": l("Xóa tài liệu", "Deleted document"),
  };
  if (!log.length) return <p className="muted">{l("Chưa có hoạt động nào.", "No activity yet.")}</p>;
  return (
    <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
      {log.map((x) => (
        <li key={x.id} className="py-3">
          <strong>{names[x.action] ?? x.action}</strong> {x.detail}
          <div className="text-xs text-slate-500">
            {fmtStamp(x.createdAt)} · {people.get(x.actorId ?? "") ?? l("Hệ thống", "System")}
          </div>
        </li>
      ))}
    </ul>
  );
}
