import {
  pgTable,
  text,
  integer,
  bigint,
  doublePrecision,
  boolean,
  timestamp,
  primaryKey,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => ts("created_at").notNull().defaultNow();
/** VND amounts can exceed 2^31, so they are stored as bigint (read back as JS numbers). */
const money = (name: string) => bigint(name, { mode: "number" });

export type Role = "ADMIN" | "MANAGER" | "ACCOUNTANT" | "MEMBER";
export type AccessLevel = "NONE" | "VIEW" | "FULL";
export type JobStatus = "OPEN" | "IN_PROGRESS" | "DONE" | "CANCELLED";
export type TaskStatus = "TODO" | "IN_PROGRESS" | "REVIEW" | "DONE";
export type Currency = "USD" | "VND";
export type LoadType = "LOAD" | "DISCHARGE";

export const users = pgTable("users", {
  id: id(),
  username: text("username").notNull().unique(),
  fullName: text("full_name").notNull(),
  email: text("email"), // not unique: one email can be used by several accounts
  /** Supabase Auth user id (auth.users.id). Passwords live in Supabase Auth, not here. */
  authId: text("auth_id").unique(),
  /** legacy bcrypt hash, kept only so old rows can be copied into Supabase Auth */
  passwordHash: text("password_hash"),
  role: text("role").$type<Role>().notNull().default("MEMBER"),
  active: boolean("active").notNull().default(true),
  mustChangePassword: boolean("must_change_password")
    .notNull()
    .default(false),
  lastLoginAt: ts("last_login_at"),
  createdAt: createdAt(),
});

export const departments = pgTable("departments", {
  id: id(),
  code: text("code").notNull().unique(), // AGENCY, CREW, DUNNAGE, SPARE, ACCOUNTING, ADMIN
  nameVi: text("name_vi").notNull(),
  nameEn: text("name_en").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const departmentAccess = pgTable(
  "department_access",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    departmentId: text("department_id")
      .notNull()
      .references(() => departments.id, { onDelete: "cascade" }),
    level: text("level").$type<AccessLevel>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.departmentId] })],
);

export const customers = pgTable("customers", {
  contact: text("contact"),
  address: text("address"),
  id: id(),
  code: text("code"),
  name: text("name").notNull(),
  shortName: text("short_name").notNull(),
  note: text("note"),
  folderName: text("folder_name"),
  hidden: boolean("hidden").notNull().default(false),
  createdAt: createdAt(),
  /** set automatically by a database trigger on every change */
  updatedAt: ts("updated_at"),
  createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
});

export const customerTrips = pgTable(
  "customer_trips",
  {
    id: id(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    ref: text("ref").notNull(),
    service: text("service"), // CC | VS | DN | SPP | SP
    vessel: text("vessel").notNull(),
    folderName: text("folder_name"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("customer_trip_unique").on(t.customerId, t.year, t.ref)],
);

export const agencyCalls = pgTable(
  "agency_calls",
  {
    id: id(),
    year: integer("year").notNull(),
    ref: text("ref").notNull().unique(), // AGY27-001
    vesselName: text("vessel_name").notNull(),
    owner: text("owner"),
    port: text("port"),
    arrivalDate: text("arrival_date"), // YYYY-MM-DD
    departureDate: text("departure_date"),
    cargo: text("cargo"),
    quantity: text("quantity"),
    loadType: text("load_type").$type<LoadType>(),
    broker: text("broker"),
    pic: text("pic"),
    folderName: text("folder_name"),
    currency: text("currency").$type<Currency>().notNull().default("USD"),
    advanceDate: text("advance_date"),
    advanceAmount: doublePrecision("advance_amount"),
    tripAccount: doublePrecision("trip_account"),
    payment1Date: text("payment1_date"),
    payment1Amount: doublePrecision("payment1_amount"),
    payment2Date: text("payment2_date"),
    payment2Amount: doublePrecision("payment2_amount"),
    tripAccountPdf: text("trip_account_pdf"),
    createdAt: createdAt(),
  },
  (t) => [index("agency_year_idx").on(t.year)],
);

export const jobs = pgTable("jobs", {
  masterId: text("master_id"),
  service: text("service"),
  instructions: text("instructions"),
  id: id(),
  code: text("code").notNull().unique(), // IDC-2026-0001
  title: text("title").notNull(),
  status: text("status").$type<JobStatus>().notNull().default("OPEN"),
  customerId: text("customer_id")
    .notNull()
    .references(() => customers.id),
  departmentId: text("department_id").references(() => departments.id),
  vesselName: text("vessel_name"),
  port: text("port"),
  eta: text("eta"),
  etd: text("etd"),
  assigneeId: text("assignee_id").references(() => users.id),
  folderUrl: text("folder_url"),
  note: text("note"),
  createdAt: createdAt(),
  /** set automatically by a database trigger on every change */
  updatedAt: ts("updated_at"),
  createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
  /** set automatically when status becomes DONE, cleared if reopened */
  completedAt: ts("completed_at"),
});

export const tasks = pgTable("tasks", {
  id: id(),
  jobId: text("job_id").references(() => jobs.id, { onDelete: "cascade" }),
  departmentId: text("department_id").references(() => departments.id),
  title: text("title").notNull(),
  description: text("description"),
  status: text("status").$type<TaskStatus>().notNull().default("TODO"),
  assigneeId: text("assignee_id").references(() => users.id),
  dueDate: text("due_date"), // YYYY-MM-DD
  createdById: text("created_by_id").references(() => users.id),
  createdAt: createdAt(),
});

/** Per-task view grants ("Quyền xem riêng từng task sẽ được cấp ngay trong task"). */
export const taskViewers = pgTable(
  "task_viewers",
  {
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.userId] })],
);

export const auditLogs = pgTable("audit_logs", {
  id: id(),
  createdAt: ts("created_at").notNull().defaultNow(),
  actorId: text("actor_id").references(() => users.id, {
    onDelete: "set null",
  }), // null = "Hệ thống"
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id"),
  detail: text("detail"),
});

export const usersRelations = relations(users, ({ many }) => ({
  access: many(departmentAccess),
}));
export const accessRelations = relations(departmentAccess, ({ one }) => ({
  user: one(users, {
    fields: [departmentAccess.userId],
    references: [users.id],
  }),
  department: one(departments, {
    fields: [departmentAccess.departmentId],
    references: [departments.id],
  }),
}));

export const records = pgTable("records", {
  id: id(),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  jobId: text("job_id").references(() => jobs.id),
  customerId: text("customer_id").references(() => customers.id),
  sourceId: text("source_id"),
  service: text("service"),
  amount: money("amount"),
  date: text("date"),
  state: text("state").notNull(),
  note: text("note"),
  actorId: text("actor_id").references(() => users.id),
  createdAt: createdAt(),
});
export const staff = pgTable("staff", {
  id: text("id")
    .primaryKey()
    .references(() => users.id),
  responsibility: text("responsibility"),
  manager: text("manager").references(() => users.id),
  capacity: integer("capacity").notNull(),
  away: text("away"),
});

export const preferences = pgTable("preferences", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

// ───────────────────────── Finance (phase 1) ─────────────────────────

export type PaidBy = "COMPANY" | "EMPLOYEE" | "SUPPLIER" | "ADVANCE";
export type ExpenseStatus = "DRAFT" | "SUBMITTED" | "RETURNED" | "APPROVED" | "REJECTED";
export type AdvanceStatus = "SUBMITTED" | "APPROVED" | "ISSUED" | "SETTLED" | "REJECTED" | "CANCELLED";

/** One real-world receipt / bill = one expense, however many jobs it is split across. */
export const expenses = pgTable(
  "expenses",
  {
    id: id(),
    ref: text("ref").notNull().unique(), // EXP27-0001
    title: text("title").notNull(),
    category: text("category").notNull(),
    expenseDate: text("expense_date").notNull(), // YYYY-MM-DD
    amount: doublePrecision("amount").notNull(), // in `currency`
    currency: text("currency").notNull().default("VND"),
    exchangeRate: doublePrecision("exchange_rate").notNull().default(1), // to VND
    amountVnd: money("amount_vnd").notNull(),
    merchant: text("merchant"),
    invoiceNo: text("invoice_no"),
    paidBy: text("paid_by").$type<PaidBy>().notNull(),
    employeeId: text("employee_id").references(() => users.id), // who paid / claims it
    advanceId: text("advance_id"),
    overhead: boolean("overhead").notNull().default(false), // company cost, no AGY
    billable: boolean("billable").notNull().default(false), // recharge to client
    status: text("status").$type<ExpenseStatus>().notNull().default("DRAFT"),
    statusNote: text("status_note"), // reason for return / rejection
    submittedAt: ts("submitted_at"),
    approvedById: text("approved_by_id").references(() => users.id),
    approvedAt: ts("approved_at"),
    reimbursementId: text("reimbursement_id"),
    supplierPaidAt: ts("supplier_paid_at"),
    note: text("note"),
    createdById: text("created_by_id").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: ts("updated_at"),
  },
  (t) => [index("expense_employee_idx").on(t.employeeId), index("expense_status_idx").on(t.status)],
);

/** Equal-split share of an expense charged to a master AGY and optionally one of its services. */
export const expenseAllocations = pgTable(
  "expense_allocations",
  {
    id: id(),
    expenseId: text("expense_id").notNull().references(() => expenses.id, { onDelete: "cascade" }),
    masterId: text("master_id").notNull().references(() => jobs.id),
    /** the service record (AGY master itself for Agency, or a CC/DN/SPP job); null = general AGY cost */
    serviceJobId: text("service_job_id").references(() => jobs.id),
    amountVnd: money("amount_vnd").notNull(),
  },
  (t) => [index("alloc_expense_idx").on(t.expenseId), index("alloc_master_idx").on(t.masterId)],
);

/**
 * The filled-in template behind an expense entered per Ref (Khai báo chi phí): one row per expense.
 * The total, date, status and allocation stay on the expense itself.
 */
export const expenseSheets = pgTable(
  "expense_sheets",
  {
    expenseId: text("expense_id").primaryKey().references(() => expenses.id, { onDelete: "cascade" }),
    /** expenses sent together share this */
    batch: text("batch").notNull(),
    /** null for other costs, which belong to no job */
    jobId: text("job_id").references(() => jobs.id),
    template: text("template").notNull(), // AGY | CC | SPP | DN | OTHER
    /** JSON: { info: {field: text}, amounts: {field: {vnd, qty?, rate?}} } */
    data: text("data").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("expense_sheet_batch_idx").on(t.batch)],
);

/** Receipt files. The bytes are stored once per SHA-256, however often they are attached. */
export const expenseFiles = pgTable(
  "expense_files",
  {
    id: id(),
    expenseId: text("expense_id").notNull().references(() => expenses.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    mime: text("mime"),
    size: integer("size").notNull(),
    sha256: text("sha256").notNull(),
    uploadedById: text("uploaded_by_id").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index("expense_file_hash_idx").on(t.sha256)],
);

/** One payment to one employee, settling one or more approved employee-paid expenses. */
export const reimbursements = pgTable("reimbursements", {
  id: id(),
  ref: text("ref").notNull().unique(), // RMB27-001
  batch: text("batch"), // several employees paid together share a batch
  employeeId: text("employee_id").notNull().references(() => users.id),
  amountVnd: money("amount_vnd").notNull(),
  paidOn: text("paid_on").notNull(), // YYYY-MM-DD
  method: text("method").notNull(), // BANK | CASH
  reference: text("reference"),
  note: text("note"),
  createdById: text("created_by_id").references(() => users.id),
  createdAt: createdAt(),
});

/** Cash given to an employee before a job; settled against the expenses paid from it. */
export const advances = pgTable("advances", {
  id: id(),
  ref: text("ref").notNull().unique(), // ADV27-001
  employeeId: text("employee_id").notNull().references(() => users.id),
  masterId: text("master_id").references(() => jobs.id),
  purpose: text("purpose").notNull(),
  amountVnd: money("amount_vnd").notNull(),
  deadline: text("deadline"),
  status: text("status").$type<AdvanceStatus>().notNull().default("SUBMITTED"),
  statusNote: text("status_note"),
  approvedById: text("approved_by_id").references(() => users.id),
  issuedOn: text("issued_on"),
  issueMethod: text("issue_method"),
  issueReference: text("issue_reference"),
  refundedVnd: money("refunded_vnd").notNull().default(0), // employee returned
  extraPaidVnd: money("extra_paid_vnd").notNull().default(0), // company paid the shortfall
  settledOn: text("settled_on"),
  createdById: text("created_by_id").references(() => users.id),
  createdAt: createdAt(),
  updatedAt: ts("updated_at"),
});

// ───────────────────────── Job documents ─────────────────────────

/** Files in a job's document folders (Tài liệu). Soft-deleted so nothing is lost by accident. */
export const jobFiles = pgTable(
  "job_files",
  {
    id: id(),
    jobId: text("job_id").notNull().references(() => jobs.id, { onDelete: "cascade" }),
    folder: text("folder").notNull(), // folder key, see lib/docFolders
    fileName: text("file_name").notNull(),
    storedName: text("stored_name").notNull(),
    mime: text("mime"),
    size: integer("size").notNull(),
    uploadedById: text("uploaded_by_id").references(() => users.id),
    createdAt: createdAt(),
    deletedAt: ts("deleted_at"),
    deletedById: text("deleted_by_id").references(() => users.id),
  },
  (t) => [index("job_file_job_idx").on(t.jobId)],
);

// ───────────────────────── Trip Account ─────────────────────────

/** One per AGY job. Its uploaded documents and final PDFs are job_files in the "trip-docs" and "trip-account" folders. */
export const tripAccounts = pgTable("trip_accounts", {
  jobId: text("job_id").primaryKey().references(() => jobs.id, { onDelete: "cascade" }),
  status: text("status").$type<"DRAFT" | "SUBMITTED" | "APPROVED">().notNull().default("DRAFT"),
  /** goes up with every save, so two people can't overwrite each other */
  rev: integer("rev").notNull().default(1),
  /** JSON, see TripData in lib/trip */
  data: text("data").notNull(),
  preparedById: text("prepared_by_id").references(() => users.id),
  createdAt: createdAt(),
  updatedAt: ts("updated_at"),
});

// ───────────────────────── Stock (Kho & Vật tư) ─────────────────────────

/** KHO = warehouse, DO = supply boat (đò). */
export type StockPlace = "KHO" | "DO";
/** IN = nhập, OUT = xuất, MOVE = chuyển, COUNT = kiểm kê (adjusts one place to what was counted) */
export type StockType = "IN" | "OUT" | "MOVE" | "COUNT";

/** Material catalogue (Danh mục vật tư). */
export const materials = pgTable("materials", {
  id: id(),
  code: text("code").notNull().unique(), // VT001
  name: text("name").notNull(),
  /** earlier names, one per line, so deliveries saved under them still match */
  aliases: text("aliases"),
  category: text("category").notNull(),
  unit: text("unit").notNull(),
  buyPrice: money("buy_price"), // reference prices, VND
  sellPrice: money("sell_price"),
  minWarehouse: doublePrecision("min_warehouse"),
  minBoat: doublePrecision("min_boat"),
  supplier: text("supplier"),
  spec: text("spec"),
  active: boolean("active").notNull().default(true),
  createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/**
 * Stock slips. Deliveries to ships are not here: they stay on their dunnage (DN) job and are
 * read from there. Soft-deleted, so a ref is never given out twice.
 */
export const stockMoves = pgTable(
  "stock_moves",
  {
    id: id(),
    ref: text("ref").notNull().unique(), // NK27-001, XK27-001, CK27-001, KK27-001
    type: text("type").$type<StockType>().notNull(),
    date: text("date").notNull(), // YYYY-MM-DD
    status: text("status").$type<"PLANNED" | "DONE">().notNull(),
    fromPlace: text("from_place").$type<StockPlace>(),
    toPlace: text("to_place").$type<StockPlace>(),
    /** supplier for IN, receiver or reason for OUT */
    party: text("party"),
    orderNo: text("order_no"),
    note: text("note"),
    createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    deletedAt: ts("deleted_at"),
  },
  (t) => [index("stock_move_date_idx").on(t.date)],
);

export const stockLines = pgTable(
  "stock_lines",
  {
    id: id(),
    moveId: text("move_id").notNull().references(() => stockMoves.id, { onDelete: "cascade" }),
    materialId: text("material_id").notNull().references(() => materials.id),
    /** always positive, except for COUNT where it is counted minus expected */
    qty: doublePrecision("qty").notNull(),
    counted: doublePrecision("counted"),
    /** the reference buying price on the day, so later price changes leave it alone */
    price: money("price"),
  },
  (t) => [index("stock_line_move_idx").on(t.moveId)],
);

/** Attached documents; the bytes are in the receipts bucket. */
export const stockFiles = pgTable(
  "stock_files",
  {
    id: id(),
    moveId: text("move_id").notNull().references(() => stockMoves.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    mime: text("mime"),
    size: integer("size").notNull(),
    sha256: text("sha256").notNull(),
    uploadedById: text("uploaded_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("stock_file_move_idx").on(t.moveId)],
);

// ───────────────────────── Suppliers (Nhà cung cấp) ─────────────────────────

/**
 * Central supplier directory. Other modules store the supplier's name as text; it is matched
 * against name, short name and earlier names (see lib/vendors), so nothing is copied here.
 * Suppliers are switched off, never deleted.
 */
export const vendors = pgTable("vendors", {
  id: id(),
  code: text("code").notNull().unique(), // NCC001, or the code kept from an Excel import
  name: text("name").notNull(),
  shortName: text("short_name"),
  /** earlier names, one per line */
  aliases: text("aliases"),
  category: text("category"),
  taxCode: text("tax_code"),
  address: text("address"),
  pic: text("pic"),
  phone: text("phone"),
  email: text("email"),
  /** further contacts as JSON: { id, name, role, phone, email }[] */
  contacts: text("contacts"),
  paymentTerms: text("payment_terms"),
  bankName: text("bank_name"),
  bankAccount: text("bank_account"),
  bankHolder: text("bank_holder"),
  note: text("note"),
  active: boolean("active").notNull().default(true),
  createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/** What a supplier charges from a given day. A new price is a new row, so history is kept. */
export const vendorPrices = pgTable(
  "vendor_prices",
  {
    id: id(),
    vendorId: text("vendor_id").notNull().references(() => vendors.id),
    /** a catalogue material, or else a service described in `item` */
    materialId: text("material_id").references(() => materials.id),
    item: text("item"),
    unit: text("unit"),
    price: money("price").notNull(), // VND
    validFrom: text("valid_from").notNull(), // YYYY-MM-DD
    note: text("note"),
    createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    deletedAt: ts("deleted_at"),
  },
  (t) => [index("vendor_price_vendor_idx").on(t.vendorId), index("vendor_price_material_idx").on(t.materialId)],
);

/** Contracts, certificates…; the bytes are in the receipts bucket. */
export const vendorFiles = pgTable(
  "vendor_files",
  {
    id: id(),
    vendorId: text("vendor_id").notNull().references(() => vendors.id),
    fileName: text("file_name").notNull(),
    mime: text("mime"),
    size: integer("size").notNull(),
    sha256: text("sha256").notNull(),
    uploadedById: text("uploaded_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    deletedAt: ts("deleted_at"),
  },
  (t) => [index("vendor_file_vendor_idx").on(t.vendorId)],
);

// ───────────────────────── Ship owners and vessels (Tàu & Chủ tàu) ─────────────────────────

export const shipOwners = pgTable("ship_owners", {
  id: id(),
  /** short name people use day to day ("Aris"); the full name when none was given */
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  taxCode: text("tax_code"),
  address: text("address"),
  pic: text("pic"),
  phone: text("phone"),
  email: text("email"),
  createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/**
 * Vessel list. Jobs and the AGY ledger keep the vessel's name as text; it is matched against the
 * name and earlier names (see lib/fleet), so renaming a vessel here leaves old jobs as they were.
 */
export const vessels = pgTable(
  "vessels",
  {
    id: id(),
    name: text("name").notNull().unique(), // upper case
    /** earlier names, one per line */
    aliases: text("aliases"),
    imo: text("imo"),
    flag: text("flag"),
    ownerId: text("owner_id").references(() => shipOwners.id),
    note: text("note"),
    createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("vessel_owner_idx").on(t.ownerId)],
);

// ───────────────────────── Main department (Phòng ban chính) ─────────────────────────

/** Where a person belongs. Separate from departmentAccess: it decides who approves their expenses, not what they can open. */
export const userDepartments = pgTable(
  "user_departments",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    departmentId: text("department_id")
      .notNull()
      .references(() => departments.id),
    /** leads and deputies approve the department's expenses */
    position: text("position").$type<"LEAD" | "DEPUTY" | "STAFF">().notNull().default("STAFF"),
  },
  (t) => [index("user_department_idx").on(t.departmentId)],
);

// ───────────────────────── Payments (Tài chính & Kế toán) ─────────────────────────

/**
 * Money received from clients, paid to suppliers, or moved for another reason. One bank transfer that
 * settles several debts is one row per debt, sharing a batch. Soft-deleted.
 */
export const payments = pgTable(
  "payments",
  {
    id: id(),
    batch: text("batch").notNull(),
    direction: text("direction").$type<"IN" | "OUT">().notNull(),
    date: text("date").notNull(), // YYYY-MM-DD
    amount: doublePrecision("amount").notNull(), // in `currency`
    currency: text("currency").$type<Currency>().notNull(),
    /** what it settles: an AGY call, an invoice, a supplier's expense, a stock slip, an older cost record; null = something else */
    targetType: text("target_type").$type<"call" | "inv" | "exp" | "nk" | "rec">(),
    targetId: text("target_id"),
    /** client or supplier name on the day, or what an unlinked payment was for */
    party: text("party").notNull(),
    method: text("method").$type<"BANK" | "CASH">().notNull(),
    account: text("account"),
    reference: text("reference"),
    note: text("note"),
    createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    deletedAt: ts("deleted_at"),
  },
  (t) => [index("payment_target_idx").on(t.targetType, t.targetId), index("payment_date_idx").on(t.date)],
);

/** Handling and transport charged on a stock purchase, on top of its materials. */
export const stockCosts = pgTable("stock_costs", {
  moveId: text("move_id").primaryKey().references(() => stockMoves.id, { onDelete: "cascade" }),
  extraVnd: money("extra_vnd").notNull(),
  updatedById: text("updated_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});
