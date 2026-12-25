import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { testDatabase } from "./helpers/d1-sqlite.mjs";

registerHooks({ resolve(specifier, context, next) {
  if (specifier === "cloudflare:workers") return { url: "data:text/javascript,export const env = { get DB() { return globalThis.__courseDb; } };", shortCircuit: true };
  return next(specifier, context);
} });
const { readCourse } = await import("../lib/course-source.ts");
const { getCourse } = await import("../lib/umd.ts");
const { POST } = await import("../app/api/schedules/generate/route.ts");
const { GET } = await import("../app/api/course/route.ts");

const TERM = "202701";
const page = (id, open) => `<div id="${id}" class="course"><span class="course-title">Test course</span><span class="course-min-credits">3</span>
  <div class="section delivery-f2f"><input name="sectionId" value="0101"><span class="section-id">0101</span>
  <span class="total-seats-count">30</span><span class="open-seats-count">${open}</span><span class="waitlist-count">0</span>
  <div class="class-days-container"><div class="row"><span class="section-days">MWF</span><span class="class-start-time">10:00am</span><span class="class-end-time">10:50am</span></div></div></div></div>`;
const answer = (open) => async (url) => new Response(page(String(url).split("/").at(-1), open));
const down = async () => new Response("", { status: 503 });
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const memory = (rows = {}) => ({
  rows,
  async read(term, id) { return rows[id] ?? null; },
  async write(term, id, detail, checkedAt) { rows[id] = { detail, checkedAt }; },
  async deleteBefore() {},
});
const copy = (id, ageMs, open = 7) => ({ checkedAt: ago(ageMs), detail: JSON.stringify({ course: { course_id: id, name: "Kept" }, sections: [{ section_id: `${id}-0101`, open_seats: open, meetings: [] }] }) });

test("a page that was read is kept, and used when Testudo then fails", async (t) => {
  const store = memory({ TEST101: copy("TEST101", 60 * 60_000) });
  t.mock.method(globalThis, "fetch", answer(5));
  const fresh = await readCourse("TEST100", TERM, store);
  assert.equal(fresh.late, undefined);
  assert.ok(JSON.parse(store.rows.TEST100.detail).sections);
  t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", down);
  const late = await readCourse("TEST101", TERM, store);
  assert.equal(late.late, true);
  assert.equal(late.seatCheckedAt, store.rows.TEST101.checkedAt);
  assert.equal(late.sections[0].open_seats, 7);
});

test("a hanging Testudo is not waited out when there is a copy, and is left alone for a moment", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", (_url, { signal }) => { calls++; return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))); });
  const store = memory({ TEST102: copy("TEST102", 60_000) });
  const start = Date.now();
  assert.equal((await readCourse("TEST102", TERM, store, 30)).late, true);
  assert.ok(Date.now() - start < 1_000);
  assert.equal((await readCourse("TEST102", TERM, store, 30)).late, true);
  assert.equal(calls, 1);
});

test("another server's reading from the last seconds is used without asking Testudo", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", down);
  const detail = await readCourse("TEST103", TERM, memory({ TEST103: copy("TEST103", 5_000) }));
  assert.equal(detail.late, undefined);
  assert.equal(fetch.mock.callCount(), 0);
});

test("copies that are too old or unreadable are not used, and a broken database changes nothing", async (t) => {
  t.mock.method(globalThis, "fetch", down);
  await assert.rejects(readCourse("TEST104", TERM, memory({ TEST104: copy("TEST104", 7 * 60 * 60_000) })), /503/);
  await assert.rejects(readCourse("TEST105", TERM, memory({ TEST105: { detail: "{", checkedAt: ago(1_000) } })), /503/);
  t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", answer(5));
  const broken = { read: async () => { throw new Error("no table"); }, write: async () => { throw new Error("no table"); }, deleteBefore: async () => {} };
  assert.equal((await readCourse("TEST106", TERM, broken)).course.name, "Test course");
});

test("the real table: kept once per course, an older reading never replaces a newer one, alerts never see it", async (t) => {
  const db = testDatabase();
  globalThis.__courseDb = db;
  t.after(() => { delete globalThis.__courseDb; });
  t.mock.method(globalThis, "fetch", answer(5));
  await readCourse("TEST107", TERM);
  const row = db.sqlite.prepare("select * from course_copies").all();
  assert.equal(row.length, 1);
  assert.equal(row[0].course_id, "TEST107");

  const old = copy("TEST108", 60 * 60_000);
  db.sqlite.prepare("insert into course_copies values (?,?,?,?)").run(TERM, "TEST108", old.detail, old.checkedAt);
  t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", down);
  await assert.rejects(getCourse("TEST108", TERM), /503/);

  const response = await POST(new Request("http://localhost/api/schedules/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ term: TERM, courseIds: ["TEST108"] }) }));
  const body = await response.json();
  assert.equal(body.options.length, 1);
  assert.deepEqual(body.warnings.filter((item) => item.code === "earlierReading"), [{ code: "earlierReading", courseId: "TEST108", checkedAt: old.checkedAt }]);

  const course = await (await GET(new Request(`http://localhost/api/course?id=TEST108&term=${TERM}`))).json();
  assert.equal(course.late, true);
  assert.equal(course.historyRecorded, false);
  assert.equal(db.sqlite.prepare("select count(*) n from seat_history").get().n, 0);
});
