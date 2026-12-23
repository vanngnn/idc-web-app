// Run with node --import tsx scripts/test-workspace.cjs. All writes use a fresh temporary DB.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const dir = fs.mkdtempSync(
  path.join(require("node:os").tmpdir(), "idc-check-"),
);
process.env.DATABASE_FILE = path.join(dir, "test.db");
process.env.ADMIN_PASSWORD = "ExampleOnly123";
function stub(name, exports) {
  const id = require.resolve(name);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
stub("server-only", {});
stub("next/cache", { revalidatePath() {} });
stub("next/headers", { cookies: async () => ({ get() {} }) });
const { db, t } = require("../src/db");
const all = (table) => db.select().from(table).all();
const form = (obj) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(obj)) f.set(k, v);
  return f;
};
async function test() {
  require("node:child_process").execFileSync(
    process.execPath,
    ["--import", "tsx", "scripts/seed.ts"],
    { env: process.env },
  );
  const admin = all(t.users)[0];
  const auth = require("../src/lib/auth");
  let user = admin;
  stub("../src/lib/auth", { ...auth, requireUser: async () => user });
  const { saveJob } = require("../src/actions/jobs");
  const { saveTask } = require("../src/actions/tasks");
  const { recordAction } = require("../src/actions/records");
  const { totals } = require("../src/lib/portfolio");
  const customerId = all(t.customers).find((c) => !c.hidden).id;
  const job = (fields) =>
    saveJob(undefined, form({ customerId, title: "Test", ...fields }));
  const record = async (fields, ok = true) =>
    assert.equal(
      (await recordAction(null, form(fields))).ok,
      ok,
      JSON.stringify(fields),
    );
  const latest = () => all(t.records).at(-1).id;
  assert.equal(all(t.jobs).length, 9);
  await record({
    kind: "inquiry",
    title: "Port call",
    customerId,
    service: "AGY",
  });
  await record({ kind: "quote", id: latest(), amount: 100 });
  const quoteId = latest();
  await record({ kind: "approve", id: quoteId });
  await record({ kind: "accept", id: quoteId });
  const { id: masterId } = await job({
    service: "AGY",
    quoteId,
    vesselName: "Test Vessel",
    port: "HCM",
  });
  assert(masterId);
  assert(!(await job({ service: "AGY", quoteId })).ok);
  assert(!(await job({ service: "CC" })).ok);
  const { id: jobId } = await job({ masterId, service: "CC" });
  assert(jobId);
  assert((await job({ masterId, service: "CC" })).ok);
  const family = all(t.jobs).filter((j) => j.masterId === masterId);
  assert(family[0].code.endsWith("-001") && family[1].code.endsWith("-002"));
  assert.equal(family[0].vesselName, "Test Vessel");
  assert(!(await job({ id: masterId, status: "DONE" })).ok);
  assert(
    (
      await saveTask(
        undefined,
        form({ title: "Board", jobId, dueDate: "2027-01-01", repeat: 7 }),
      )
    ).ok,
  );
  assert.equal(all(t.tasks).length, 4);
  await record({ kind: "invoice", jobId, title: "Fee", amount: 100 });
  const id = latest();
  await record({ kind: "issue", id }, false);
  await record({ kind: "approve", id });
  await record({ kind: "issue", id });
  await record({ kind: "pay", id, amount: 75 });
  await record({ kind: "pay", id, amount: 26 }, false);
  await record({
    kind: "expense",
    jobId: masterId,
    title: "Travel",
    amount: 30,
  });
  await record({ kind: "approve", id: latest() });
  assert.deepEqual(totals(all(t.records)), {
    revenue: 100,
    cost: 30,
    profit: 70,
    receivable: 25,
    payable: 30,
    cash: 75,
  });
  for (const j of family) assert((await job({ id: j.id, status: "DONE" })).ok);
  assert((await job({ id: masterId, status: "DONE" })).ok);
  assert(!(await job({ masterId, service: "DN" })).ok);
  user = { ...admin, role: "MEMBER", access: {}, accessByCode: {} };
  await record({ kind: "invoice", jobId, title: "Test", amount: 50 }, false);
  assert(!(await job({ service: "AGY" })).ok);
  console.log("Workspace workflow passed");
}
test().finally(() => {
  db.$client.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
