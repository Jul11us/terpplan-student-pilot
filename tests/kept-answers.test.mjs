import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { registerHooks } from "node:module";
import { testDatabase } from "./helpers/d1-sqlite.mjs";

globalThis.__keptEnv = {};
registerHooks({ resolve(specifier, context, next) {
  if (specifier === "cloudflare:workers") return { url: "data:text/javascript,export const env = globalThis.__keptEnv;", shortCircuit: true };
  return next(specifier, context);
} });
const { MAX_KEPT, MAX_KEPT_CHARS, keptJson, readKept, writeKept } = await import("../lib/kept-answers.ts");

let database;
beforeEach(() => { database = testDatabase(); globalThis.__keptEnv.DB = database; });
afterEach(() => { database.sqlite.close(); delete globalThis.__keptEnv.DB; });
const rows = () => database.sqlite.prepare("SELECT key FROM kept_answers ORDER BY key").all().map((row) => row.key);

test("an answer is kept until it expires, and a newer one replaces it", async () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  assert.equal(await readKept("compare:card:ada:", now), null);
  assert.equal(await writeKept("compare:card:ada:", '{"a":1}', 60, now), true);
  assert.equal(await readKept("compare:card:ada:", now + 59_000), '{"a":1}');
  assert.equal(await readKept("compare:card:ada:", now + 60_000), null, "expired");
  await writeKept("compare:card:ada:", '{"a":2}', 60, now + 30_000);
  assert.equal(await readKept("compare:card:ada:", now + 80_000), '{"a":2}');
  // Writing anything clears what has expired.
  await writeKept("terms:v1", "{}", 60, now + 200_000);
  assert.deepEqual(rows(), ["terms:v1"]);
});

test("what cannot be kept is refused, not truncated", async () => {
  assert.equal(await writeKept("k".repeat(301), "{}", 60), false);
  assert.equal(await writeKept("big", "x".repeat(MAX_KEPT_CHARS + 1), 60), false);
  assert.equal(await writeKept("never", "{}", 0), false);
  assert.equal(await readKept("k".repeat(301)), null);
  assert.deepEqual(rows(), []);
});

test("past the cap, the rows that expire soonest go first", async () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  const insert = database.sqlite.prepare("INSERT INTO kept_answers (key, value, expires_at) VALUES (?, '{}', ?)");
  // Short-lived rows (a visitor typing names) and long-lived ones (grading comparisons).
  for (let index = 0; index < MAX_KEPT; index += 1) insert.run(`instructor:${String(index).padStart(5, "0")}`, now + 300_000 + index);
  await writeKept("compare:leniency:ada:", "{}", 6 * 3600, now);
  assert.equal(database.sqlite.prepare("SELECT COUNT(*) AS n FROM kept_answers").get().n, MAX_KEPT);
  assert.equal(await readKept("compare:leniency:ada:", now), "{}", "the long-lived answer stays");
  assert.equal(await readKept("instructor:00000", now), null, "the one expiring first went");
  assert.equal(await readKept("instructor:00001", now), "{}");
});

test("a kept answer is worked out once; one not worth keeping is worked out every time", async () => {
  let runs = 0;
  const compute = (keep) => async () => { runs += 1; return { body: { runs }, keep }; };
  assert.deepEqual(await keptJson("teaching:CMSC131:202701", 3600, compute(true)), { text: '{"runs":1}', stored: false });
  assert.deepEqual(await keptJson("teaching:CMSC131:202701", 3600, compute(true)), { text: '{"runs":1}', stored: true });
  assert.equal(runs, 1);
  assert.deepEqual(await keptJson("compare:card:nobody:", 3600, compute(false)), { text: '{"runs":2}', stored: false });
  assert.deepEqual(await keptJson("compare:card:nobody:", 3600, compute(false)), { text: '{"runs":3}', stored: false });
});

test("without a database, or with one that fails, answers are still given", async () => {
  delete globalThis.__keptEnv.DB;
  assert.equal(await writeKept("terms:v1", "{}", 60), false);
  assert.deepEqual(await keptJson("terms:v1", 60, async () => ({ body: { ok: true }, keep: true })), { text: '{"ok":true}', stored: false });
  globalThis.__keptEnv.DB = { prepare() { throw new Error("no such table: kept_answers"); }, batch() { throw new Error("down"); } };
  assert.equal(await readKept("terms:v1"), null);
  assert.deepEqual(await keptJson("terms:v1", 60, async () => ({ body: { ok: true }, keep: true })), { text: '{"ok":true}', stored: false });
});

test("the compare route keeps a real instructor's answers and nothing for a made-up name", async (t) => {
  const { GET } = await import("../app/api/professor-compare/route.ts");
  const reviews = Array.from({ length: 6 }, (_, index) => ({ course: "BSCI550", rating: 4, created: "2024-05-01T00:00:00", review: `Clear lectures and fair exams, review number ${index} says the homework matched the class.` }));
  const own = [{ course: "BSCI550", professor: "Eve Stored", semester: "202308", A: 60, B: 40 }];
  t.mock.method(globalThis, "fetch", async (input) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/v1/professor") return url.searchParams.get("name") === "Eve Stored" ? Response.json({ name: "Eve Stored", slug: "stored_eve", average_rating: 4, review_count: 6, reviews }) : new Response("", { status: 404 });
    if (url.pathname === "/api/v1/grades") return Response.json(url.searchParams.get("professor") === "Eve Stored" ? own : url.searchParams.get("course") === "BSCI550" ? [...own, { course: "BSCI550", professor: "Other One", semester: "202308", B: 100 }] : []);
    throw new Error(`Unexpected upstream: ${url.pathname}`);
  });
  const ask = (params) => GET(new Request("http://localhost/api/professor-compare?" + new URLSearchParams(params)));
  const card = await (await ask({ name: "Eve Stored", part: "card" })).json();
  assert.equal(card.matched, true);
  const leniency = await ask({ name: "Eve Stored", part: "leniency" });
  assert.deepEqual(await leniency.json(), { leniency: { delta: 0.6, students: 100, courses: 1, coverage: 100 } });
  assert.deepEqual(rows(), ["compare:card:eve stored:", "compare:leniency:eve stored:"]);
  // The second answer is the stored text, and says it may be cached like the first.
  const again = await ask({ name: "Eve Stored", part: "leniency" });
  assert.deepEqual(await again.json(), { leniency: { delta: 0.6, students: 100, courses: 1, coverage: 100 } });
  assert.match(again.headers.get("cache-control"), /s-maxage=\d+/);
  // A name nobody has, and its empty comparison, are answered but leave no row.
  assert.equal((await (await ask({ name: "Made Up Name", part: "card" })).json()).matched, false);
  assert.deepEqual(await (await ask({ name: "Made Up Name", part: "leniency" })).json(), { leniency: null });
  assert.equal(rows().length, 2);
});
