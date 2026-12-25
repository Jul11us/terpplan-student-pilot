import assert from "node:assert/strict";
import test from "node:test";
import { compareAuditCandidates, compareAuditCandidatesByGpa, summarizeAuditCandidate } from "../lib/audit-recommendations.ts";

test("keeps unknown seat counts distinct from full sections", () => {
  const unknown = summarizeAuditCandidate("CMSC132", "Programming II", 4, [
    { section_id: "CMSC132-0101", open_seats: null },
    { section_id: "CMSC132-FC01", open_seats: 4 },
  ]);
  const open = summarizeAuditCandidate("MATH141", "Calculus II", "4", [
    { section_id: "MATH141-0101", open_seats: "3" },
  ]);
  assert.equal(unknown.sections, 1);
  assert.equal(unknown.knownSeatSections, 0);
  assert.equal(unknown.openSections, 0);
  assert.equal(open.openSeats, 3);
  assert.equal(open.knownSeatSections, 1);
  assert.ok(compareAuditCandidates(open, unknown) < 0);
});

test("defaults to open seats and uses GPA only when explicitly selected", () => {
  const manySeats = { ...summarizeAuditCandidate("HIST110", "History", 3, [{ section_id: "HIST110-0101", open_seats: 15 }]), averageGpa: 2.8 };
  const highGpa = { ...summarizeAuditCandidate("INST104", "Information", 3, [{ section_id: "INST104-0101", open_seats: 2 }]), averageGpa: 3.75 };
  const noSeats = { ...summarizeAuditCandidate("ENES200", "Engineering", 3, [{ section_id: "ENES200-0101", open_seats: 0 }]), averageGpa: 3.9 };
  assert.deepEqual([highGpa, noSeats, manySeats].sort(compareAuditCandidates).map((item) => item.courseId), ["HIST110", "INST104", "ENES200"]);
  assert.deepEqual([highGpa, noSeats, manySeats].sort(compareAuditCandidatesByGpa).map((item) => item.courseId), ["INST104", "HIST110", "ENES200"]);
});

test("sorting by GPA puts courses that can still be joined first, and unknown grades after known ones", () => {
  const one = (id, seats, averageGpa) => ({ ...summarizeAuditCandidate(id, id, 3, seats === undefined ? [] : [{ section_id: `${id}-0101`, open_seats: seats }]), averageGpa });
  const list = [one("AAAA100", 0, 4), one("BBBB100", 90, null), one("CCCC100", 1, 3.9), one("DDDD100", null, 3.5), one("EEEE100", undefined, 3.8), one("FFFF100", 50, 3.2)];
  assert.deepEqual(list.sort(compareAuditCandidatesByGpa).map((item) => item.courseId), ["CCCC100", "DDDD100", "FFFF100", "BBBB100", "AAAA100", "EEEE100"]);
});

test("averages for a whole Gen Ed category come from the bundled file; only courses it lacks are looked up", async (t) => {
  const asked = [];
  t.mock.method(globalThis, "fetch", async (url) => { asked.push(String(url)); return Response.json({ average_gpa: 3.21 }); });
  const { bundledAverageGpa } = await import("../lib/course-averages.ts");
  const { registrationCatalog } = await import("../lib/course-catalog.ts");
  const { POST } = await import("../app/api/audit/grades/route.ts");
  const ask = (courseIds) => POST(new Request("https://terpplan.com/api/audit/grades", { method: "POST", headers: { "content-type": "application/json", origin: "https://terpplan.com" }, body: JSON.stringify({ courseIds }) }));
  const category = registrationCatalog.filter((course) => course.ge?.flat().includes("DSHS")).map((course) => course.course_id);
  assert.ok(category.length > 100);
  const { averages } = await (await ask([...category, "ZZZZ999"])).json();
  assert.equal(Object.keys(averages).length, category.length + 1);
  assert.ok(category.filter((id) => averages[id] !== null).length > category.length / 2);
  assert.equal(averages.HIST200, bundledAverageGpa("HIST200"));
  assert.equal(averages.ZZZZ999, 3.21);
  assert.ok(asked.length > 0 && asked.every((url) => !category.includes(new URL(url).searchParams.get("name")) || bundledAverageGpa(new URL(url).searchParams.get("name")) === undefined));
  assert.equal((await ask(Array.from({ length: 301 }, (_, n) => `ZZZZ${100 + n}`))).status, 400);
});
