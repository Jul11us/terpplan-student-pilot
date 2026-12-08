import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/schedules/generate/route.ts";
import ratingIndex from "../data/professor-ratings.json" with { type: "json" };

const request = (body) => new Request("http://localhost/api/schedules/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const makeSection = (course, number, start, end) => ({ section_id: `${course}-${number}`, open_seats: 4, instructors: [], meetings: [{ days: "Mon", start_time: start, end_time: end }] });

test("the API rejects malformed constraints before loading course data", async () => {
  assert.equal((await POST(request(null))).status, 400);
  const base = { term: "202601", courseIds: ["CMSC131"] };
  for (const preferences of [{ busyBlocks: [{ id: "x", days: [], start: "12:00", end: "13:00" }] }, { bufferMinutes: -1 }, { bufferMinutes: 1.5 }, { bufferMinutes: "15" }]) assert.equal((await POST(request({ ...base, preferences }))).status, 400);
  assert.equal((await POST(request({ ...base, mode: "alternatives", selectedSectionIds: [] }))).status, 400);
  for (const waitlistCourseId of ["MATH140", ["CMSC131"], ""]) {
    assert.equal((await POST(request({ ...base, waitlistCourseId }))).status, 400);
  }
  for (const savedSectionIds of [null, "CMSC131-0101", [null], ["CMSC131-" + "0".repeat(50)], ["MATH140-0101"], ["CMSC131-0101", "CMSC131-0201"], Array(11).fill("CMSC131-0101")]) {
    assert.equal((await POST(request({ ...base, savedSectionIds }))).status, 400);
  }
});

test("only the selected course can use a full section in recommendations and alternatives", async (t) => {
  const courseSection = (id, section, start, end, open_seats) => ({ ...makeSection(id, section, start, end), open_seats });
  const courses = {
    CMSC131: [
      courseSection("CMSC131", "0101", "09:00", "09:50", 0),
      courseSection("CMSC131", "0201", "10:00", "10:50", 4),
      courseSection("CMSC131", "0301", "11:00", "11:50", "0"),
      courseSection("CMSC131", "0401", "14:00", "14:50", null),
    ],
    MATH140: [
      courseSection("MATH140", "0101", "10:00", "10:50", "2"),
      courseSection("MATH140", "0201", "13:00", "13:50", 0),
      courseSection("MATH140", "0301", "15:00", "15:50", null),
    ],
  };
  t.mock.method(globalThis, "fetch", async (input) => {
    const url = new URL(String(input));
    const path = url.pathname.split("/");
    const id = path[3];
    return Response.json(path[4] === "sections" ? courses[id] : [{ course_id: id, name: id, credits: "3" }]);
  });
  const input = { term: "202601", courseIds: Object.keys(courses), waitlistCourseId: "CMSC131", preferences: { openSeatsOnly: true } };
  const body = await (await POST(request(input))).json();
  assert.equal(body.options.length, 2);
  for (const option of body.options) {
    assert.equal(option.selectedSections.length, 2);
    assert.equal(option.selectedSections.find((section) => section.course_id === "MATH140").section_id, "MATH140-0101");
    assert.deepEqual(option.fullSectionIds, [option.selectedSections.find((section) => section.course_id === "CMSC131").section_id]);
  }

  const swap = { ...input, mode: "alternatives", selectedSectionIds: ["CMSC131-0101", "MATH140-0101"] };
  const target = await (await POST(request({ ...swap, replaceCourseId: "CMSC131" }))).json();
  assert.deepEqual(target.options.map((option) => option.fullSectionIds), [["CMSC131-0301"]]);
  const other = await (await POST(request({ ...swap, replaceCourseId: "MATH140" }))).json();
  assert.deepEqual(other.options, []);
  const invalidOther = { ...swap, selectedSectionIds: ["CMSC131-0101", "MATH140-0201"], replaceCourseId: "CMSC131" };
  assert.equal((await POST(request(invalidOther))).status, 409);

  const blocked = await (await POST(request({ ...input, sectionFilters: { MATH140: { pinnedSectionId: "MATH140-0201" } } }))).json();
  assert.ok(blocked.options.every((option) => !option.selectedSections.some((section) => section.course_id === "MATH140")));
  assert.ok(blocked.diagnostics.some((diagnosis) => diagnosis.code === "waitlistSeatUnavailable" && diagnosis.courseIds.includes("MATH140")));
  assert.ok(blocked.repairs.every((repair) => repair.kind !== "allowFull"));
});

test("naming a waitlist course shows one of its full sections even while it has open ones", async (t) => {
  const courseSection = (id, section, start, end, open_seats) => ({ ...makeSection(id, section, start, end), open_seats });
  // Five open sections fill the three options on their own; the two full ones would never be shown.
  const open = ["08:00", "09:00", "10:00", "11:00", "12:00"].map((start, index) => courseSection("ENEE244", `010${index + 1}`, start, start.slice(0, 2) + ":50", 5));
  const courses = {
    ENEE244: [...open, courseSection("ENEE244", "0201", "15:00", "15:50", 0), courseSection("ENEE244", "0202", "16:00", "16:50", 0)],
    MATH140: [courseSection("MATH140", "0101", "13:00", "13:50", 3)],
  };
  t.mock.method(globalThis, "fetch", async (input) => {
    const path = new URL(String(input)).pathname.split("/");
    return Response.json(path[4] === "sections" ? courses[path[3]] : [{ course_id: path[3], name: path[3], credits: "3" }]);
  });
  const base = { term: "202601", courseIds: Object.keys(courses) };
  const usual = await (await POST(request(base))).json();
  assert.equal(usual.options.length, 3);
  assert.ok(usual.options.every((option) => option.fullSectionIds.length === 0));
  assert.equal(usual.waitlist, undefined);

  const body = await (await POST(request({ ...base, waitlistCourseId: "ENEE244" }))).json();
  assert.deepEqual(body.options.slice(0, 3).map((option) => option.selectedSections.map((section) => section.section_id)), usual.options.map((option) => option.selectedSections.map((section) => section.section_id)), "the options with a seat stay first");
  assert.equal(body.options.length, 4);
  assert.equal(body.options[3].selectedSections.length, 2);
  assert.equal(body.options[3].fullSectionIds.length, 1);
  assert.match(body.options[3].fullSectionIds[0], /^ENEE244-020[12]$/);
  assert.deepEqual(body.waitlist, { courseId: "ENEE244", status: "shown" });

  // Nothing to waitlist: the page is told, since the options are the usual ones.
  const none = await (await POST(request({ ...base, waitlistCourseId: "MATH140" }))).json();
  assert.equal(none.options.length, 3);
  assert.deepEqual(none.waitlist, { courseId: "MATH140", status: "noFull" });

  // Full sections that cannot be combined with the rest are not offered.
  const clash = await (await POST(request({ ...base, waitlistCourseId: "ENEE244", preferences: { busyBlocks: [{ id: "work", days: ["Mon"], start: "14:30", end: "17:30" }] } }))).json();
  assert.equal(clash.options.length, 3);
  assert.ok(clash.options.every((option) => option.fullSectionIds.length === 0));
  assert.deepEqual(clash.waitlist, { courseId: "ENEE244", status: "noFit" });
});

test("the API preserves a validated pick outside its recommendations and honors real exclusions", async () => {
  const originalFetch = globalThis.fetch;
  const sections = Array.from({ length: 4 }, (_, i) => makeSection("PSYC100", `0${i + 1}01`, `${10 + i}:00`, `${10 + i}:50`));
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    assert.match(url.pathname, /^\/v1\/courses\/PSYC100(?:\/sections)?$/);
    return Response.json(url.pathname.endsWith("/sections") ? sections : [{ course_id: "PSYC100", name: "PSYC100", credits: "3" }]);
  };
  try {
    const base = { term: "202601", courseIds: ["PSYC100"] };
    const oldClient = await (await POST(request(base))).json();
    assert.equal(oldClient.options.length, 3, "no new field keeps the existing API behavior");
    const recommended = new Set(oldClient.options.flatMap((option) => option.selectedSections.map((section) => section.section_id)));
    const savedSectionIds = [sections.find((section) => !recommended.has(section.section_id)).section_id];
    const restored = await (await POST(request({ ...base, savedSectionIds }))).json();
    assert.equal(restored.options.length, 4);
    assert.ok(restored.options.some((option) => option.selectedSections.some((section) => section.section_id === savedSectionIds[0])));
    const excluded = await (await POST(request({ ...base, savedSectionIds, sectionFilters: { PSYC100: { excludedSectionIds: savedSectionIds } } }))).json();
    assert.ok(!excluded.options.some((option) => option.selectedSections.some((section) => savedSectionIds.includes(section.section_id))), "saved pick cannot override exclusion");
    const busy = await (await POST(request({ ...base, savedSectionIds, preferences: { busyBlocks: [{ id: "work", label: "PRIVATE LABEL", days: ["Mon"], start: "09:00", end: "15:00" }] } }))).json();
    assert.equal(busy.options.length, 0);
    assert.ok(!JSON.stringify(busy).includes("PRIVATE LABEL"));
  } finally { globalThis.fetch = originalFetch; }
});

test("the API integrates diagnostics, anonymous constraints, persisted pins and replacements", async () => {
  const originalFetch = globalThis.fetch;
  const courses = {
    CMSC131: [makeSection("CMSC131", "0101", "10:00", "10:50"), makeSection("CMSC131", "0201", "14:00", "14:50")],
    MATH140: [makeSection("MATH140", "0101", "11:00", "11:50")],
  };
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    const match = url.pathname.match(/^\/v1\/courses\/([A-Z0-9]+)(\/sections)?$/);
    assert.ok(match, `Unexpected upstream: ${url.pathname}`);
    const id = match[1];
    return Response.json(match[2] ? courses[id] ?? [] : courses[id] ? [{ course_id: id, name: id, credits: "3" }] : []);
  };
  try {
    const base = { term: "202601", courseIds: ["CMSC131", "MATH140"] };
    const blocked = await (await POST(request({ ...base, preferences: { excludedDays: ["Mon"] } }))).json();
    assert.ok(blocked.diagnostics.some((d) => d.code === "excludedDay"));
    assert.ok(blocked.repairs.some((r) => r.kind === "allowDay"));
    const pinned = await (await POST(request({ ...base, sectionFilters: { CMSC131: { pinnedSectionId: "CMSC131-0101" } }, preferences: { busyBlocks: [{ id: "work", label: "SECRET EVENT", days: ["Mon"], start: "10:00", end: "11:00" }] } }))).json();
    assert.ok(pinned.repairs.some((r) => r.kind === "unpin"));
    assert.ok(!JSON.stringify(pinned).includes("SECRET EVENT"));
    const alternatives = await (await POST(request({ ...base, mode: "alternatives", selectedSectionIds: ["CMSC131-0101", "MATH140-0101"], replaceCourseId: "CMSC131", sectionFilters: { CMSC131: { pinnedSectionId: "CMSC131-0101" } } }))).json();
    assert.equal(alternatives.options[0].selectedSections.find((s) => s.course_id === "CMSC131").section_id, "CMSC131-0201");
    assert.equal(alternatives.options[0].selectedSections.find((s) => s.course_id === "MATH140").section_id, "MATH140-0101");
    const unavailable = await POST(request({ ...base, mode: "alternatives", selectedSectionIds: ["CMSC131-9999", "MATH140-0101"], replaceCourseId: "CMSC131" }));
    assert.equal(unavailable.status, 409);
    const missingCourse = await (await POST(request({ ...base, courseIds: [...base.courseIds, "MISS100"], preferences: { excludedDays: ["Mon"] } }))).json();
    assert.deepEqual(missingCourse.repairs, [], "no repair claim when an upstream course is missing");
  } finally { globalThis.fetch = originalFetch; }
});

test("the GPA deadline keeps finished results, cancels both lookup types and stops the queue", { timeout: 7_000 }, async (t) => {
  const courseId = "ENGL101";
  const names = ratingIndex.professors.filter(([, rating]) => rating >= 4.3).slice(0, 8).map(([name]) => name);
  const sections = names.map((name, index) => ({
    ...makeSection(courseId, `0${index + 1}01`, "10:00", "10:50"),
    instructors: [name],
  }));
  const gradeCalls = [];
  const cancelled = [];
  t.mock.method(globalThis, "fetch", async (input, { signal }) => {
    const url = new URL(String(input));
    if (url.hostname === "api.umd.io") {
      return Response.json(url.pathname.endsWith("/sections") ? sections : [{ course_id: courseId, name: courseId, credits: "3" }]);
    }
    assert.equal(url.pathname, "/api/v1/grades");
    const name = url.searchParams.get("professor");
    const inCourse = url.searchParams.has("course");
    gradeCalls.push({ name, signal });
    if (name === names[0]) return Response.json([{ A: 10 }]);
    if (name === names[1] && inCourse) return Response.json([]);

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve(Response.json([{ A: 10 }])), 5_000);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        cancelled.push({ name, inCourse });
        reject(signal.reason);
      }, { once: true });
    });
  });

  const response = await POST(request({ term: "202601", courseIds: [courseId], preferences: { preferGpa: true } }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.ok(body.warnings.some(({ code }) => code === "gpaLookupTimedOut"));
  assert.ok(body.options.some((option) => option.averageGpa === 4), "completed GPA data still ranks the options");
  assert.equal(new Set(gradeCalls.map(({ signal }) => signal)).size, 1, "course and fallback lookups share one signal");
  assert.ok(cancelled.some(({ name, inCourse }) => name === names[1] && !inCourse));
  assert.ok(cancelled.some(({ inCourse }) => inCourse));
  assert.ok(!gradeCalls.some(({ name }) => name === names.at(-1)), "queued work did not start after the deadline");
});

test("the planner is told who teaches each course, and keeping one instructor uses only their sections", async (t) => {
  const taught = (id, section, start, open_seats, instructors) => ({ ...makeSection(id, section, start, start.slice(0, 2) + ":50"), open_seats, instructors });
  const courses = {
    // The instructor with open seats would fill every option; the other one's sections are all full.
    ENEE244: [
      ...["08:00", "09:00", "10:00"].map((start, index) => taught("ENEE244", `010${index + 1}`, start, 5, ["Zed Open-Seats"])),
      taught("ENEE244", "0201", "15:00", 0, ["Amy Full-Sections"]), taught("ENEE244", "0202", "16:00", 0, ["amy  full-sections"]),
      taught("ENEE244", "0301", "17:00", 2, ["Instructor: TBA"]),
    ],
    MATH140: [taught("MATH140", "0101", "13:00", 3, ["Solo Teacher", "Zed Open-Seats"])],
  };
  t.mock.method(globalThis, "fetch", async (input) => {
    const url = new URL(String(input));
    if (!url.hostname.includes("umd.io")) return new Response("", { status: 404 });
    const path = url.pathname.split("/");
    return Response.json(path[4] === "sections" ? courses[path[3]] : [{ course_id: path[3], name: path[3], credits: "3" }]);
  });
  const base = { term: "202601", courseIds: Object.keys(courses) };
  const usual = await (await POST(request(base))).json();
  // Each named instructor once, however the name is spaced or capitalized; the unnamed section is not a choice.
  assert.deepEqual(usual.teachers.ENEE244.map(({ name, sections, full }) => ({ name, sections, full })), [{ name: "Amy Full-Sections", sections: 2, full: 2 }, { name: "Zed Open-Seats", sections: 3, full: 0 }]);
  assert.deepEqual(usual.teachers.MATH140.map((person) => person.name), ["Solo Teacher", "Zed Open-Seats"]);
  // Their full sections are named, for "email me when one of these opens".
  assert.deepEqual(usual.teachers.ENEE244.map((person) => person.fullIds), [["ENEE244-0201", "ENEE244-0202"], []]);
  assert.ok(usual.options.every((option) => option.selectedSections.find((section) => section.course_id === "ENEE244").instructors[0] !== "Amy Full-Sections"), "without a choice, the full instructor is never shown");

  const kept = await (await POST(request({ ...base, instructorFilters: { ENEE244: ["Amy Full-Sections"] } }))).json();
  assert.ok(kept.options.length >= 1);
  for (const option of kept.options) {
    const section = option.selectedSections.find((item) => item.course_id === "ENEE244");
    assert.match(section.section_id, /^ENEE244-020[12]$/);
    assert.deepEqual(option.fullSectionIds, [section.section_id], "their sections are full, and the option says so");
  }
  // The list still names everyone, so the choice can be changed.
  assert.equal(kept.teachers.ENEE244.length, 2);
  // With the course also named for the waitlist, the kept instructor's full sections are the options themselves.
  const waitlisted = await (await POST(request({ ...base, waitlistCourseId: "ENEE244", instructorFilters: { ENEE244: ["Amy Full-Sections"] } }))).json();
  assert.ok(waitlisted.options.length >= 1 && waitlisted.options.every((option) => /^ENEE244-020[12]$/.test(option.fullSectionIds[0])));
  assert.deepEqual(waitlisted.waitlist, { courseId: "ENEE244", status: "shown" });
});
