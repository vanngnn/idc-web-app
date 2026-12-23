# IDC Task — App Spec (reverse-engineered from the live app)

Internal work-management system for **Indochina Shipping Service & Forwarding (IDC)**.
Tagline: "Hệ thống quản lý công việc nội bộ" (internal work management system).

Captured 2026-12-21 from the running instance by browsing each page as the admin user.
The **observed** parts (routes, labels, fields, filters, enums) were read off the pages. The **data model** below is *inferred* from those pages, the URL ids (cuid-style, e.g. `cmxr2rqpr0000nagkhc3hhhi3`, which suggests Prisma) and the audit-log entity names (`User`, `Customer`, `Job`, `Task`, `AgencyCall`).

---

## 1. Global UI

- **Bilingual:** VI / EN toggle in the header (Vietnamese is the default). All labels need i18n keys.
- **Theme selector:** "Theo hệ thống" (system) / "Sáng" (light) / "Tối" (dark).
- **Hamburger side menu** with these links:

| Label (VI) | Route | Notes |
|---|---|---|
| Tổng quan | `/dashboard` | Dashboard |
| AGY | `/agy?year=2027` | Agency voyages, per year |
| OTHER SERVICES | `/customers?year=2027` | Customers + trips, per year |
| Bảng công việc | `/board` | Kanban task board |
| Việc của tôi | `/my-tasks` | My tasks |
| Báo cáo | `/reports` | Reports |
| Cài đặt cá nhân | `/settings` | Personal settings |
| Người dùng | `/admin/users` | Admin only |
| Phòng ban | `/admin/departments` | Admin only |
| Nhật ký hoạt động | `/admin/audit-log` | Admin only |

Other routes: `/login`, `/jobs`, `/customers/:id?year=YYYY`.

Dates are shown as `DD/MM/YYYY`. Date pickers use a 📅 button, and month filters use `MM/YYYY`. Numbers use `,` as the thousands separator in quantities and `0,00` for currency totals (VN locale).

---

## 2. Auth — `/login`

- Branding: "IDC / Indochina Shipping Service & Forwarding / Hệ thống quản lý công việc nội bộ / Agency · Crew change · Dunnage · Spare part · Kế Toán · Admin".
- Fields: **Tên đăng nhập** (username), **Mật khẩu** (password), button **Đăng nhập**.
- Error message: "Tên đăng nhập hoặc mật khẩu không đúng".
- "Quên mật khẩu? Liên hệ quản trị viên để được đặt lại." (no self-service reset; an admin resets it).
- Unauthenticated users are redirected to `/login`.
- Password rule: **at least 8 characters, letters and numbers**.
- Optional "require password change on first login" flag per user.
- Logins are written to the audit log (`login`).
- A server-side reset exists (audit: `user.password_reset … (dat lai tu may chu)`), e.g. a CLI/script.

---

## 3. Dashboard — `/dashboard`

- Greeting: "Xin chào, {fullName}".
- 4 stat cards, each linking out:
  - Task của tôi đang mở → `/my-tasks`
  - Task quá hạn của tôi (overdue) → `/my-tasks`
  - Sắp đến hạn (3 ngày) (due within 3 days) → `/my-tasks`
  - Job đang mở → `/jobs?status=OPEN`
- "Job mới nhất" (latest jobs) list + "Xem tất cả →" → `/jobs`. Empty state: "Chưa có Job nào".
- "Job đang mở" count per department, each → `/jobs?dept={deptId}&status=OPEN`.

---

## 4. AGY — Agency Department voyages — `/agy?year=YYYY`

Heading: **AGENCY DEPARTMENT {year}**.

**Actions**
- **Nhập tàu từ thư mục**: import voyages by scanning the year's OneDrive folder on the server (audit: `agy.import … 9 tàu từ thư mục`). There's also a bulk import from a list + Trip Account files (`331 chuyến AGY 2026 từ list và Trip Account`).
- **+ Thêm chuyến tàu**: add voyage (same form as edit).
- Notice: "Chỉ mở được thư mục khi dùng web ngay trên máy chủ". The 📁 **Mở** button opens the voyage's local folder in Explorer, and only works when the browser runs on the server itself.

**Filters:** Tìm kiếm (search Ref, vessel name, owner, port…), Tháng tàu đến (arrival month, MM/YYYY), checkbox **Chỉ còn số dư** (only rows with an outstanding balance, with a count), **Lọc** button.

**Table columns:**
REF · TÊN TÀU · 📁 · CHỦ TÀU · NGÀY ĐẾN · NGÀY RỜI · LOẠI HÀNG · SỐ LƯỢNG · CẢNG · BROKER · PIC (inline dropdown) · TIỀN (currency) · NGÀY TƯ · TẠM ỨNG · TRIP ACCOUNT · NGÀY TT1 · TT LẦN 1 · NGÀY TT2 · TT LẦN 2 · BALANCE

- The REF cell is a button that opens the edit modal.
- BALANCE shows **"Chưa có TA"** when there is no Trip Account yet.
- Footer rows: **Tổng USD** and **Tổng VND** (totals per currency for advance, trip account, payment 1, payment 2 and balance).

**Edit modal — "Sửa chuyến tàu: {ref}"**
- **Đọc Trip Account (PDF)** (file upload): "Web đọc trang đầu và điền vào form. Kiểm tra lại rồi bấm Lưu; file PDF được cất vào thư mục tàu." The app parses the first page of the PDF, pre-fills the form, and saves the PDF into the voyage folder (named like `AGY26-211 - VINH QUANG OCEAN - TRIP ACCOUNT.pdf`).
- Fields:
  - Ref ("Để trống để tự tạo số": auto-number if blank, format `AGY{yy}-{nnn}`)
  - Tên tàu (vessel), Chủ tàu (owner), Cảng (port)
  - Ngày đến (arrival), Ngày rời (departure)
  - Loại hàng (cargo), Số lượng (quantity, free text e.g. "6,500MT")
  - Load / Discharge: `—` | Load | Discharge
  - Broker
  - PIC: `—` | Dũng | Trung | Khôi | Bách | Trọng (fixed list today; consider making it configurable)
  - Tên thư mục OneDrive ("Để trống để tự đặt theo mẫu": auto-named from a template if blank)
  - Loại tiền: USD | VND
  - Ngày tạm ứng + Số tiền tạm ứng (advance date/amount)
  - Trip Account (amount)
  - Ngày thanh toán lần 1 + Số tiền TT lần 1
  - Ngày thanh toán lần 2 + Số tiền TT lần 2
  - Balance (computed, read-only)
- Buttons: **Lưu** (save), **Xóa chuyến tàu** (delete), ✕ close.

**Balance rule (inferred):** `balance = tripAccount − advance − payment1 − payment2`, shown as "Chưa có TA" when tripAccount is empty. The exact sign convention needs confirming.

**Sample data (2027):**

| Ref | Vessel | Cargo | Qty | Port | Broker | Currency |
|---|---|---|---|---|---|---|
| AGY27-009 | TAN AN ADVANCE | Load RICE | 6,500MT | HCM | Ms. Thủy | VND |
| AGY27-008 | DAI TAY DUONG 25 | Load RICE | 4,800MTS | HCM | Mr. Hải | USD |
| AGY27-007 | THAI BINH 38 | Load Rice | 5,000 Mts | HCM | Ms. Thủy | USD |
| AGY27-006 | THAI BINH 39 | Load Rice | 4,800 Mts | HCM | Ms. Thủy | USD |
| AGY27-005 | ADIRA 15 | Discharge PKE | — | Laip | John | USD |
| AGY27-004 | STAR 55 | Load Rice | 7,300 Mts | HCM | Mr. Hải | USD |
| AGY27-003 | ADIRA 88 | Load RICE | 6,100MT | HCM | Mr. Hải | USD |
| AGY27-002 | TAN AN FREIGHTER | Load Rice | 10,700 Mts | HCM | Ms. Thủy | USD |
| AGY27-001 | TAN AN CONFIDENCE | Load RICE | 6,800MT | HCM | Ms. Thủy | USD |

---

## 5. OTHER SERVICES — Customers — `/customers?year=YYYY`

Heading: **OTHER SERVICES {year}**. Subtitle: "Bấm vào khách để xem các chuyến trong thư mục OneDrive của năm."

**Actions:** **Nhập khách từ thư mục** (import customers from the year's folder; audit: `33 khách từ thư mục 2027`), **+ Thêm khách hàng**, search "Tìm khách hàng...", checkbox **Hiện cả khách hàng đã ẩn** (show hidden).

**Columns:** MÃ (code) · TÊN KHÁCH HÀNG · TÊN VIẾT TẮT (short name) · SỐ CHUYẾN (trip count, links to detail) · GHI CHÚ · THAO TÁC (**Sửa** edit, **Ẩn** hide/soft-delete).

**Customer detail — `/customers/:id?year=YYYY`**
- "← Danh sách" back link, title "{code}. {name}", subtitle "{shortName} · {year}".
- **📁 Mở** (open local folder), **Sửa**.
- "Các chuyến (n)" trip list with search (Ref, vessel name, owner, port…) and **+ Thêm chuyến**.
- Add-trip modal "Thêm chuyến":
  - Ref
  - Dịch vụ (service): `—` | CC | VS | DN | SPP | SP
  - Tàu / Nội dung (vessel / description)
  - **Tạo mới**

**Seed customers (code · name):**
00A IDC CC · 00B IDC DN · 00C IDC SPP · 01 LÊ PHẠM · 02 OCN · 03 MPA · 04 MKP · 05 DUC THO · 06 GAC · 07 SMC · 08 ATOM · 09 SEA MASTER · 10 TREE MARINE · 11 BLUE OCEAN · 12 SGCL · 13 MINH LONG · 14 MS. TRÂM · 15 MEGASTAR · 16 OLAM · 17 LIMCO · 18 HTK · 19 BMC · 20 SEAC · 21 AAN · 22 TRUST MARINE · 23 VITRANSCHART - NAM PHAT · 24 PANGREEN · 25 THÁI DƯƠNG · 26 VOSA · 27 VIETSEA · 28 BENLINE · 29 NAM ANH · 30 HARBOUR KING · 31 INLACO · (no code) MR. ĐÀN · NAM PHAT · TÂN LONG · VITRANSCHART

---

## 6. Jobs — `/jobs`

"Job (hồ sơ vụ việc)": "Mỗi Job gắn với một khách hàng, một phòng phụ trách và các task liên quan." (Each job belongs to one customer and one department, and has related tasks.)

**Filters:** search (code, vessel name, title…), Phòng phụ trách (department), Khách hàng (customer), Trạng thái (status), **Lọc**. Query params: `dept`, `status`, plus customer.

**Status enum:** `OPEN` (Mới mở) · `IN_PROGRESS` (Đang thực hiện) · `DONE` (Hoàn thành) · `CANCELLED` (Đã hủy)

**Create modal — "Tạo Job":**
- Mã Job ("Để trống để tự tạo mã": auto, format `IDC-{yyyy}-{nnnn}`)
- Trạng thái
- Tiêu đề (title)
- Khách hàng (select, required)
- Phòng phụ trách (department)
- Tên tàu, Cảng, ETA 📅, ETD 📅
- Người phụ trách (assignee): "Chưa chỉ định" or a user
- Thư mục OneDrive ("Dán link thư mục chia sẻ (https://...)": a shared-folder URL)
- Ghi chú (notes)
- **Tạo mới**

---

## 7. Task board — `/board`

"Bảng công việc": "Kéo thả thẻ để đổi trạng thái." (drag-and-drop cards to change status).

- Department tabs: Tất cả phòng ban + each department (`?dept=`).
- Toggles: **Chỉ việc của tôi** (`?who=me`), **Ẩn việc đã xong** (`?hideDone=1`).
- Columns (task status enum):
  - `TODO`: Cần làm
  - `IN_PROGRESS`: Đang làm
  - *(review)*: Chờ xác nhận (awaiting confirmation; enum value not shown, likely `REVIEW`)
  - `DONE`: Hoàn thành
- Empty column text: "Trống".

## 8. My tasks — `/my-tasks`

"Việc của tôi": "Các task được giao cho bạn, sắp theo hạn chót." Tasks assigned to me, sorted by due date. Toggle **Hiện cả task đã xong** (show done). Empty: "Bạn chưa có task nào đang mở. 🎉"

Task fields (inferred): title, job, department, assignee, due date, status, plus per-task view permissions ("Quyền xem riêng từng task sẽ được cấp ngay trong task").

Example task titles from the log: "Nộp thủ tục nhập cảng", "Thu phí cảng và phí dịch vụ Agency".

---

## 9. Reports — `/reports`

"Báo cáo": "Khối lượng Job và task theo phòng ban, khách hàng và nhân sự."

- Period (by job created date): `?p=30` (last 30 days) · `p=month` · `p=year` · `p=all`
- "Tổng số Job: n"
- **Job theo phòng ban** table: PHÒNG BAN · TỔNG JOB · ĐANG MỞ · HOÀN THÀNH
- **Job theo khách hàng** (jobs by customer)
- **Task theo nhân sự** (tasks by staff member)
- Empty: "Chưa có dữ liệu trong khoảng này"

---

## 10. Personal settings — `/settings`

- **Thông tin tài khoản:** Tên đăng nhập, Họ và tên, Email liên hệ → Lưu
- **Đổi mật khẩu:** Mật khẩu hiện tại, Mật khẩu mới (min 8 characters, letters + numbers), Nhập lại mật khẩu mới → Lưu

---

## 11. Admin — Users — `/admin/users`

"Một email có thể dùng cho nhiều tài khoản; mỗi tài khoản có tên đăng nhập và mật khẩu riêng." (Email is **not unique**; username is.)

**Columns:** HỌ VÀ TÊN · TÊN ĐĂNG NHẬP · EMAIL · VAI TRÒ · QUYỀN TRUY CẬP PHÒNG BAN · ĐĂNG NHẬP GẦN NHẤT · TRẠNG THÁI (Đang hoạt động = active) · THAO TÁC (**Sửa**, **Đặt lại mật khẩu**)

**Add user — "Thêm người dùng":**
- Họ và tên, Tên đăng nhập, Email
- Vai trò: `ADMIN` (Quản trị viên) | `MEMBER` (Nhân viên)
- Quyền truy cập phòng ban: per department, one of `NONE` (Không có quyền) | `VIEW` (Chỉ xem) | `FULL` (Toàn quyền)
  - Shortcut buttons: **Toàn quyền tất cả** (full on all), **Tất cả trừ Kế Toán** (all except Accounting), **Bỏ hết** (clear)
- Mật khẩu + checkbox **Yêu cầu đổi mật khẩu ở lần đăng nhập đầu**
- **Tạo mới**

## 12. Admin — Departments — `/admin/departments`

"Sáu phòng ban của công ty. Có thể đổi tên hiển thị." There are six fixed departments. Only the display names (VI + EN) can be edited. Each card shows its code and member count.

| Code | VI name | EN name |
|---|---|---|
| AGENCY | Agency | Agency |
| CREW | Crew change | Crew change |
| DUNNAGE | Dunnage | Dunnage |
| SPARE | Spare part | Spare part |
| ACCOUNTING | Kế Toán | Accounting |
| ADMIN | Admin | Admin |

## 13. Admin — Activity log — `/admin/audit-log`

"Nhật ký hoạt động": shows the **200 most recent actions**.
Columns: THỜI GIAN · NGƯỜI THỰC HIỆN (user, or "Hệ thống" for system) · HÀNH ĐỘNG · ĐỐI TƯỢNG · CHI TIẾT

Action types seen: `login`, `password.change`, `user.create`, `user.password_reset`, `customer.create`, `job.create`, `task.create`, `task.status`, `agy.create`, `agy.update`, `agy.delete`, `agy.import`.
Details record field diffs, e.g. `tripAccount: 19680200 -> 750`, `PIC: Dũng`, `TODO -> DONE`, `access: AGENCY=FULL, CREW=VIEW`.

---

## 14. Inferred data model (Prisma-style)

```prisma
enum Role { ADMIN MEMBER }
enum AccessLevel { NONE VIEW FULL }
enum JobStatus { OPEN IN_PROGRESS DONE CANCELLED }
enum TaskStatus { TODO IN_PROGRESS REVIEW DONE }   // REVIEW = "Chờ xác nhận" (name assumed)
enum Currency { USD VND }
enum LoadType { LOAD DISCHARGE }

model User {
  id                 String   @id @default(cuid())
  username           String   @unique
  fullName           String
  email              String?            // not unique
  passwordHash       String
  role               Role     @default(MEMBER)
  active             Boolean  @default(true)
  mustChangePassword Boolean  @default(false)
  lastLoginAt        DateTime?
  access             DepartmentAccess[]
}

model Department {
  id     String @id @default(cuid())
  code   String @unique   // AGENCY, CREW, DUNNAGE, SPARE, ACCOUNTING, ADMIN
  nameVi String
  nameEn String
}

model DepartmentAccess {
  userId       String
  departmentId String
  level        AccessLevel
  @@id([userId, departmentId])
}

model Customer {
  id        String  @id @default(cuid())
  code      String?          // "00A", "01"…; some have none
  name      String
  shortName String
  note      String?
  hidden    Boolean @default(false)
  trips     CustomerTrip[]
  jobs      Job[]
}

model CustomerTrip {          // OTHER SERVICES trips
  id         String @id @default(cuid())
  customerId String
  year       Int
  ref        String
  service    String?         // CC | VS | DN | SPP | SP
  vessel     String          // "Tàu / Nội dung"
  folderName String?
}

model AgencyCall {            // AGY voyages
  id             String    @id @default(cuid())
  year           Int
  ref            String    @unique   // AGY27-001
  vesselName     String
  owner          String?
  port           String?
  arrivalDate    DateTime?
  departureDate  DateTime?
  cargo          String?
  quantity       String?
  loadType       LoadType?
  broker         String?
  pic            String?            // Dũng | Trung | Khôi | Bách | Trọng
  folderName     String?
  currency       Currency  @default(USD)
  advanceDate    DateTime?
  advanceAmount  Decimal?
  tripAccount    Decimal?
  payment1Date   DateTime?
  payment1Amount Decimal?
  payment2Date   DateTime?
  payment2Amount Decimal?
  tripAccountPdf String?
}

model Job {
  id           String    @id @default(cuid())
  code         String    @unique   // IDC-2026-0001
  title        String
  status       JobStatus @default(OPEN)
  customerId   String
  departmentId String?
  vesselName   String?
  port         String?
  eta          DateTime?
  etd          DateTime?
  assigneeId   String?
  folderUrl    String?            // OneDrive share link
  note         String?
  createdAt    DateTime  @default(now())
  tasks        Task[]
}

model Task {
  id           String     @id @default(cuid())
  jobId        String?
  departmentId String?
  title        String
  status       TaskStatus @default(TODO)
  assigneeId   String?
  dueDate      DateTime?
  viewers      User[]             // per-task view grants
}

model AuditLog {
  id         String   @id @default(cuid())
  createdAt  DateTime @default(now())
  actorId    String?            // null = "Hệ thống"
  action     String             // e.g. agy.update
  entityType String             // User | Customer | Job | Task | AgencyCall
  detail     String?
}
```

---

## 15. Server-side / file features to rebuild

1. **OneDrive folder integration.** The server has the company OneDrive synced locally, organised by year:
   - AGY: one folder per voyage (named from a template, e.g. `{ref} - {vessel}`).
   - OTHER SERVICES: one folder per customer per year, holding the trips.
   - "Import from folder" scans these folders to create records.
   - "📁 Mở" opens the folder in the OS file manager, so it only works on the server itself. For remote users, add a page that lists and downloads files over HTTP, or use the OneDrive share link (Jobs already stores one).
2. **Trip Account PDF parser:** reads page 1 of the PDF, extracts the fields and amounts to pre-fill the AGY form, then saves the PDF into the voyage folder.
3. **Auto-numbering:** `AGY{yy}-{nnn}` per year, `IDC-{yyyy}-{nnnn}` for jobs.
4. **Audit logging** on every create/update/delete/login, with field diffs.
5. **Access control:** ADMIN sees everything; MEMBER access per department (NONE/VIEW/FULL), plus per-task view grants.
6. **Deployment today:** served from a Windows/desktop machine and exposed through a Cloudflare quick tunnel (`*.trycloudflare.com`).

## 16. Open questions (couldn't see from the UI)

- Tech stack. Cuid ids suggest Prisma, likely Next.js. Confirm before rebuilding.
- Task create/edit form fields: no tasks exist right now, so the task modal wasn't visible.
- Exact enum value for "Chờ xác nhận".
- Customer edit form fields beyond code, name, short name and note.
- How the Trip Account PDF is parsed (layout and fields).
- The OneDrive folder naming template.
