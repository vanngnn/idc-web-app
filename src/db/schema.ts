import {
  sqliteTable,
  text,
  integer,
  real,
  primaryKey,
  uniqueIndex,
  index,
} from "drizzle-orm/sqlite-core";
import { relations, sql } from "drizzle-orm";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
  integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`);

export type Role = "ADMIN" | "MANAGER" | "ACCOUNTANT" | "MEMBER";
export type AccessLevel = "NONE" | "VIEW" | "FULL";
export type JobStatus = "OPEN" | "IN_PROGRESS" | "DONE" | "CANCELLED";
export type TaskStatus = "TODO" | "IN_PROGRESS" | "REVIEW" | "DONE";
export type Currency = "USD" | "VND";
export type LoadType = "LOAD" | "DISCHARGE";

export const users = sqliteTable("users", {
  id: id(),
  username: text("username").notNull().unique(),
  fullName: text("full_name").notNull(),
  email: text("email"), // not unique: one email can be used by several accounts
  passwordHash: text("password_hash").notNull(),
  role: text("role").$type<Role>().notNull().default("MEMBER"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  mustChangePassword: integer("must_change_password", { mode: "boolean" })
    .notNull()
    .default(false),
  lastLoginAt: integer("last_login_at", { mode: "timestamp" }),
  createdAt: createdAt(),
});

export const departments = sqliteTable("departments", {
  id: id(),
  code: text("code").notNull().unique(), // AGENCY, CREW, DUNNAGE, SPARE, ACCOUNTING, ADMIN
  nameVi: text("name_vi").notNull(),
  nameEn: text("name_en").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const departmentAccess = sqliteTable(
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

export const customers = sqliteTable("customers", {
  contact: text("contact"),
  address: text("address"),
  id: id(),
  code: text("code"),
  name: text("name").notNull(),
  shortName: text("short_name").notNull(),
  note: text("note"),
  folderName: text("folder_name"),
  hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
  createdAt: createdAt(),
  /** set automatically by a database trigger on every change */
  updatedAt: integer("updated_at", { mode: "timestamp" }),
  createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
});

export const customerTrips = sqliteTable(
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

export const agencyCalls = sqliteTable(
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
    advanceAmount: real("advance_amount"),
    tripAccount: real("trip_account"),
    payment1Date: text("payment1_date"),
    payment1Amount: real("payment1_amount"),
    payment2Date: text("payment2_date"),
    payment2Amount: real("payment2_amount"),
    tripAccountPdf: text("trip_account_pdf"),
    createdAt: createdAt(),
  },
  (t) => [index("agency_year_idx").on(t.year)],
);

export const jobs = sqliteTable("jobs", {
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
  updatedAt: integer("updated_at", { mode: "timestamp" }),
  createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
  /** set automatically when status becomes DONE, cleared if reopened */
  completedAt: integer("completed_at", { mode: "timestamp" }),
});

export const tasks = sqliteTable("tasks", {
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
export const taskViewers = sqliteTable(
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

export const auditLogs = sqliteTable("audit_logs", {
  id: id(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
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

export const records = sqliteTable("records", {
  id: id(),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  jobId: text("job_id").references(() => jobs.id),
  customerId: text("customer_id").references(() => customers.id),
  sourceId: text("source_id"),
  service: text("service"),
  amount: integer("amount"),
  date: text("date"),
  state: text("state").notNull(),
  note: text("note"),
  actorId: text("actor_id").references(() => users.id),
  createdAt: createdAt(),
});
export const staff = sqliteTable("staff", {
  id: text("id")
    .primaryKey()
    .references(() => users.id),
  responsibility: text("responsibility"),
  manager: text("manager").references(() => users.id),
  capacity: integer("capacity").notNull(),
  away: text("away"),
});

export const preferences = sqliteTable("preferences", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

// ───────────────────────── Finance (phase 1) ─────────────────────────

export type PaidBy = "COMPANY" | "EMPLOYEE" | "SUPPLIER" | "ADVANCE";
export type ExpenseStatus = "DRAFT" | "SUBMITTED" | "RETURNED" | "APPROVED" | "REJECTED";
export type AdvanceStatus = "SUBMITTED" | "APPROVED" | "ISSUED" | "SETTLED" | "REJECTED" | "CANCELLED";

/** One real-world receipt / bill = one expense, however many jobs it is split across. */
export const expenses = sqliteTable(
  "expenses",
  {
    id: id(),
    ref: text("ref").notNull().unique(), // EXP27-0001
    title: text("title").notNull(),
    category: text("category").notNull(),
    expenseDate: text("expense_date").notNull(), // YYYY-MM-DD
    amount: real("amount").notNull(), // in `currency`
    currency: text("currency").notNull().default("VND"),
    exchangeRate: real("exchange_rate").notNull().default(1), // to VND
    amountVnd: integer("amount_vnd").notNull(),
    merchant: text("merchant"),
    invoiceNo: text("invoice_no"),
    paidBy: text("paid_by").$type<PaidBy>().notNull(),
    employeeId: text("employee_id").references(() => users.id), // who paid / claims it
    advanceId: text("advance_id"),
    overhead: integer("overhead", { mode: "boolean" }).notNull().default(false), // company cost, no AGY
    billable: integer("billable", { mode: "boolean" }).notNull().default(false), // recharge to client
    status: text("status").$type<ExpenseStatus>().notNull().default("DRAFT"),
    statusNote: text("status_note"), // reason for return / rejection
    submittedAt: integer("submitted_at", { mode: "timestamp" }),
    approvedById: text("approved_by_id").references(() => users.id),
    approvedAt: integer("approved_at", { mode: "timestamp" }),
    reimbursementId: text("reimbursement_id"),
    supplierPaidAt: integer("supplier_paid_at", { mode: "timestamp" }),
    note: text("note"),
    createdById: text("created_by_id").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: integer("updated_at", { mode: "timestamp" }),
  },
  (t) => [index("expense_employee_idx").on(t.employeeId), index("expense_status_idx").on(t.status)],
);

/** Equal-split share of an expense charged to a master AGY and optionally one of its services. */
export const expenseAllocations = sqliteTable(
  "expense_allocations",
  {
    id: id(),
    expenseId: text("expense_id").notNull().references(() => expenses.id, { onDelete: "cascade" }),
    masterId: text("master_id").notNull().references(() => jobs.id),
    /** the service record (AGY master itself for Agency, or a CC/DN/SPP job); null = general AGY cost */
    serviceJobId: text("service_job_id").references(() => jobs.id),
    amountVnd: integer("amount_vnd").notNull(),
  },
  (t) => [index("alloc_expense_idx").on(t.expenseId), index("alloc_master_idx").on(t.masterId)],
);

/** Receipt files. The bytes are stored once per SHA-256, however often they are attached. */
export const expenseFiles = sqliteTable(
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
export const reimbursements = sqliteTable("reimbursements", {
  id: id(),
  ref: text("ref").notNull().unique(), // RMB27-001
  batch: text("batch"), // several employees paid together share a batch
  employeeId: text("employee_id").notNull().references(() => users.id),
  amountVnd: integer("amount_vnd").notNull(),
  paidOn: text("paid_on").notNull(), // YYYY-MM-DD
  method: text("method").notNull(), // BANK | CASH
  reference: text("reference"),
  note: text("note"),
  createdById: text("created_by_id").references(() => users.id),
  createdAt: createdAt(),
});

/** Cash given to an employee before a job; settled against the expenses paid from it. */
export const advances = sqliteTable("advances", {
  id: id(),
  ref: text("ref").notNull().unique(), // ADV27-001
  employeeId: text("employee_id").notNull().references(() => users.id),
  masterId: text("master_id").references(() => jobs.id),
  purpose: text("purpose").notNull(),
  amountVnd: integer("amount_vnd").notNull(),
  deadline: text("deadline"),
  status: text("status").$type<AdvanceStatus>().notNull().default("SUBMITTED"),
  statusNote: text("status_note"),
  approvedById: text("approved_by_id").references(() => users.id),
  issuedOn: text("issued_on"),
  issueMethod: text("issue_method"),
  issueReference: text("issue_reference"),
  refundedVnd: integer("refunded_vnd").notNull().default(0), // employee returned
  extraPaidVnd: integer("extra_paid_vnd").notNull().default(0), // company paid the shortfall
  settledOn: text("settled_on"),
  createdById: text("created_by_id").references(() => users.id),
  createdAt: createdAt(),
  updatedAt: integer("updated_at", { mode: "timestamp" }),
});

// ───────────────────────── Job documents ─────────────────────────

/** Files in a job's document folders (Tài liệu). Soft-deleted so nothing is lost by accident. */
export const jobFiles = sqliteTable(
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
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
    deletedById: text("deleted_by_id").references(() => users.id),
  },
  (t) => [index("job_file_job_idx").on(t.jobId)],
);
