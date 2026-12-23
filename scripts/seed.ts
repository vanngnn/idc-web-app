/**
 * Inserts the starting data (run `npm run db:migrate` first):
 * the six departments, the admin account, the customer list and the 2027 AGY voyages.
 * Safe to run more than once — existing rows are left alone.
 *
 *   npm run setup
 */
import { eq, sql } from "drizzle-orm";
import { db, t, first } from "../src/db";
import { createAuthUser } from "../src/lib/authUsers";

const DEPARTMENTS = [
  { code: "AGENCY", nameVi: "Agency", nameEn: "Agency" },
  { code: "CREW", nameVi: "Crew change", nameEn: "Crew change" },
  { code: "DUNNAGE", nameVi: "Dunnage", nameEn: "Dunnage" },
  { code: "SPARE", nameVi: "Spare part", nameEn: "Spare part" },
  { code: "ACCOUNTING", nameVi: "Kế Toán", nameEn: "Accounting" },
  { code: "ADMIN", nameVi: "Admin", nameEn: "Admin" },
];

const CUSTOMERS: [string | null, string][] = [
  ["00A", "IDC CC"], ["00B", "IDC DN"], ["00C", "IDC SPP"], ["01", "LÊ PHẠM"], ["02", "OCN"], ["03", "MPA"],
  ["04", "MKP"], ["05", "DUC THO"], ["06", "GAC"], ["07", "SMC"], ["08", "ATOM"], ["09", "SEA MASTER"],
  ["10", "TREE MARINE"], ["11", "BLUE OCEAN"], ["12", "SGCL"], ["13", "MINH LONG"], ["14", "MS. TRÂM"],
  ["15", "MEGASTAR"], ["16", "OLAM"], ["17", "LIMCO"], ["18", "HTK"], ["19", "BMC"], ["20", "SEAC"],
  ["21", "AAN"], ["22", "TRUST MARINE"], ["23", "VITRANSCHART - NAM PHAT"], ["24", "PANGREEN"],
  ["25", "THÁI DƯƠNG"], ["26", "VOSA"], ["27", "VIETSEA"], ["28", "BENLINE"], ["29", "NAM ANH"],
  ["30", "HARBOUR KING"], ["31", "INLACO"], [null, "MR. ĐÀN"], [null, "NAM PHAT"], [null, "TÂN LONG"],
  [null, "VITRANSCHART"],
];

const VOYAGES_2027: { ref: string; vesselName: string; cargo: string; quantity: string | null; port: string; broker: string; currency: "USD" | "VND"; loadType: "LOAD" | "DISCHARGE" }[] = [
  { ref: "AGY27-001", vesselName: "TAN AN CONFIDENCE", cargo: "Load RICE", quantity: "6,800MT", port: "HCM", broker: "Ms. Thủy", currency: "USD", loadType: "LOAD" },
  { ref: "AGY27-002", vesselName: "TAN AN FREIGHTER", cargo: "Load Rice", quantity: "10,700 Mts", port: "HCM", broker: "Ms. Thủy", currency: "USD", loadType: "LOAD" },
  { ref: "AGY27-003", vesselName: "ADIRA 88", cargo: "Load RICE", quantity: "6,100MT", port: "HCM", broker: "Mr. Hải", currency: "USD", loadType: "LOAD" },
  { ref: "AGY27-004", vesselName: "STAR 55", cargo: "Load Rice", quantity: "7,300 Mts", port: "HCM", broker: "Mr. Hải", currency: "USD", loadType: "LOAD" },
  { ref: "AGY27-005", vesselName: "ADIRA 15", cargo: "Discharge PKE", quantity: null, port: "Laip", broker: "John", currency: "USD", loadType: "DISCHARGE" },
  { ref: "AGY27-006", vesselName: "THAI BINH 39", cargo: "Load Rice", quantity: "4,800 Mts", port: "HCM", broker: "Ms. Thủy", currency: "USD", loadType: "LOAD" },
  { ref: "AGY27-007", vesselName: "THAI BINH 38", cargo: "Load Rice", quantity: "5,000 Mts", port: "HCM", broker: "Ms. Thủy", currency: "USD", loadType: "LOAD" },
  { ref: "AGY27-008", vesselName: "DAI TAY DUONG 25", cargo: "Load RICE", quantity: "4,800MTS", port: "HCM", broker: "Mr. Hải", currency: "USD", loadType: "LOAD" },
  { ref: "AGY27-009", vesselName: "TAN AN ADVANCE", cargo: "Load RICE", quantity: "6,500MT", port: "HCM", broker: "Ms. Thủy", currency: "VND", loadType: "LOAD" },
];

async function main() {
  for (const [i, d] of DEPARTMENTS.entries()) {
    if (!(await first(db.select().from(t.departments).where(eq(t.departments.code, d.code))))) {
      await db.insert(t.departments).values({ ...d, sortOrder: i });
    }
  }
  console.log("✓ departments");

  if (!(await first(db.select().from(t.users).where(eq(t.users.username, "admin"))))) {
    const password = process.env.ADMIN_PASSWORD || "ChangeMe123";
    await db.insert(t.users)
            .values({
              username: "admin",
              fullName: "Quản trị viên",
              email: "admin@example.com",
              role: "ADMIN",
              authId: await createAuthUser("admin", password),
              mustChangePassword: true,
            });
    console.log(`✓ admin user created — username "admin", password "${password}" (you'll be asked to change it)`);
  } else {
    console.log("• admin user already exists");
  }

  const customerCount = (await first(db.select({ n: sql<number>`count(*)::int` }).from(t.customers).where(sql`id != 'pending-client'`)))!.n;
  if (customerCount === 0) {
    for (const [code, name] of CUSTOMERS) await db.insert(t.customers).values({ code, name, shortName: name });
    console.log(`✓ ${CUSTOMERS.length} customers`);
  } else {
    console.log("• customers already present");
  }

  let added = 0;
  for (const v of VOYAGES_2027) {
    if ((await first(db.select().from(t.agencyCalls).where(eq(t.agencyCalls.ref, v.ref))))) continue;
    await db.insert(t.agencyCalls).values({ ...v, year: 2027, folderName: `${v.ref} - ${v.vesselName}` });
    added++;
  }
  console.log(`✓ ${added} AGY 2027 voyages added`);
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
