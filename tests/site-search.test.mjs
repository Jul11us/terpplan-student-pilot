import assert from "node:assert/strict";
import test from "node:test";
import { MAX_FAVORITES, isFavorite, parseFavorites, toggleFavorite } from "../lib/favorites.ts";
import { FAVORITES_KEY, STORAGE_KEY, parseSavedState, readSavedState, writeSavedState } from "../lib/saved-state.ts";
import { MAX_LOOKUP, lookUpCourses } from "../lib/site-search.ts";
import { MAX_WATCH_SECTIONS, parseWatchHandoff, watchHandoff, watchableSections } from "../lib/course-watch.ts";
import { GET as lookup } from "../app/api/course-lookup/route.ts";
import { readFileSync } from "node:fs";

test("the header search finds a course by code, by a spaced code and by its name", () => {
  assert.equal(lookUpCourses("CMSC131")[0].course_id, "CMSC131");
  assert.equal(lookUpCourses("cmsc 131")[0].course_id, "CMSC131");
  const byName = lookUpCourses("organic chemistry");
  assert.ok(byName.length > 0 && byName.every((course) => /organic chemistry/i.test(course.name)));
  assert.ok(lookUpCourses("CMSC131")[0].credits, "credits come with the match");
});

test("the header search covers both bundled terms, not only the one being registered for", async () => {
  const { catalogCourses } = await import("../lib/course-catalog.ts");
  const fallOnly = catalogCourses().list.find((course) => course.terms.length === 1 && course.terms[0] === "202608");
  assert.ok(fallOnly, "the catalogs hold a course listed for Fall only");
  assert.equal(lookUpCourses(fallOnly.course_id)[0].course_id, fallOnly.course_id);
});

test("the header search returns a short list and nothing for text that is too short or too long", () => {
  assert.ok(lookUpCourses("math").length <= MAX_LOOKUP);
  assert.equal(lookUpCourses("math", 3).length, 3);
  assert.deepEqual(lookUpCourses("m"), []);
  assert.deepEqual(lookUpCourses("x".repeat(61)), []);
  assert.deepEqual(lookUpCourses("zzzz999 no such course"), []);
});

test("/api/course-lookup answers from the bundled catalogs and can be kept by the browser", async () => {
  const response = await lookup(new Request("https://terpplan.com/api/course-lookup?q=cmsc131"));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control") ?? "", /max-age=3600/);
  assert.equal((await response.json()).results[0].course_id, "CMSC131");
  assert.equal((await lookup(new Request(`https://terpplan.com/api/course-lookup?q=${"x".repeat(61)}`))).status, 400);
  assert.deepEqual((await (await lookup(new Request("https://terpplan.com/api/course-lookup"))).json()).results, []);
});

test("starring a course puts it first, and starring it again removes it", () => {
  const one = toggleFavorite([], { courseId: "CMSC131", title: "Object-Oriented Programming I" });
  const two = toggleFavorite(one, { courseId: "MATH140", title: "Calculus I" });
  assert.deepEqual(two.map((item) => item.courseId), ["MATH140", "CMSC131"]);
  assert.ok(isFavorite(two, "CMSC131") && !isFavorite(two, "CMSC132"));
  assert.deepEqual(toggleFavorite(two, { courseId: "CMSC131", title: "" }).map((item) => item.courseId), ["MATH140"]);
});

test("past the limit the oldest star is dropped", () => {
  let list = [];
  for (let n = 0; n < MAX_FAVORITES + 2; n += 1) list = toggleFavorite(list, { courseId: `CMSC${100 + n}`, title: "" });
  assert.equal(list.length, MAX_FAVORITES);
  assert.equal(list[0].courseId, `CMSC${100 + MAX_FAVORITES + 1}`);
  assert.ok(!isFavorite(list, "CMSC100") && !isFavorite(list, "CMSC101"));
});

test("stored stars are checked: bad codes, repeats and other shapes are dropped", () => {
  assert.deepEqual(parseFavorites([{ courseId: "CMSC131", title: "A" }, { courseId: "cmsc132", title: "lower case" }, { courseId: "CMSC131", title: "again" }, { courseId: "<script>" }, null, "CMSC250", { courseId: "MATH140" }]),
    [{ courseId: "CMSC131", title: "A" }, { courseId: "MATH140", title: "" }]);
  assert.deepEqual(parseFavorites("CMSC131"), []);
  assert.equal(parseFavorites([{ courseId: "CMSC131", title: "x".repeat(500) }])[0].title.length, 160);
});

test("stars are part of what the browser remembers and what syncs, and are left out when there are none", () => {
  const state = parseSavedState({ plans: {}, favorites: [{ courseId: "CMSC131", title: "OOP I" }, { courseId: "nope" }] });
  assert.deepEqual(state.favorites, [{ courseId: "CMSC131", title: "OOP I" }]);
  assert.equal("favorites" in parseSavedState({ plans: {}, favorites: [] }), false);
  assert.equal("favorites" in parseSavedState({ plans: {} }), false);
});

test("stars are stored apart from the plan, so a tab from before stars existed cannot drop them", () => {
  const storage = new Map();
  const previous = globalThis.window;
  globalThis.window = { localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) }, dispatchEvent: () => true };
  try {
    writeSavedState({ plans: { 202701: [{ courseId: "CMSC131", courseTitle: "OOP I" }] }, favorites: [{ courseId: "ENEE244", title: "Digital Logic Design" }] });
    assert.equal("favorites" in JSON.parse(storage.get(STORAGE_KEY)), false);
    assert.deepEqual(JSON.parse(storage.get(FAVORITES_KEY)), [{ courseId: "ENEE244", title: "Digital Logic Design" }]);
    // An old tab rewrites the plan with only the fields it knows.
    storage.set(STORAGE_KEY, JSON.stringify({ plans: { 202701: [{ courseId: "MATH140", courseTitle: "Calculus I" }] } }));
    assert.deepEqual(readSavedState().favorites, [{ courseId: "ENEE244", title: "Digital Logic Design" }]);
    assert.equal(readSavedState().plans["202701"][0].courseId, "MATH140");
    // Saving something else keeps them; removing the last one sticks.
    writeSavedState({ language: "zh" });
    assert.equal(readSavedState().favorites.length, 1);
    writeSavedState({ favorites: [] });
    assert.equal("favorites" in readSavedState(), false);
    // Stars saved inside the plan's own entry (before they had their key) are still read, then moved.
    storage.clear();
    storage.set(STORAGE_KEY, JSON.stringify({ plans: {}, favorites: [{ courseId: "CMSC131", title: "OOP I" }] }));
    assert.equal(readSavedState().favorites[0].courseId, "CMSC131");
    writeSavedState({ language: "en" });
    assert.deepEqual(JSON.parse(storage.get(FAVORITES_KEY)), [{ courseId: "CMSC131", title: "OOP I" }]);
  } finally { globalThis.window = previous; }
});

test("the sections watched from a course's page: this course's, in order, without Freshman Connection", () => {
  assert.deepEqual(watchableSections("CMSC131", [{ id: "CMSC131-0201" }, { id: "cmsc131-0101" }, { id: "CMSC131-FC01" }, { id: "CMSC132-0101" }, { id: "CMSC131-0101" }, { id: "CMSC131-01" }, {}, { id: null }]),
    ["CMSC131-0101", "CMSC131-0201"]);
  assert.deepEqual(watchableSections("CMSC131", []), []);
  // The page's copy of the limit has to match the one the watch API enforces.
  // (lib/alerts cannot be loaded outside the Worker, so its source is read.)
  const enforced = /MAX_SECTIONS_PER_REQUEST = (\d+)/.exec(readFileSync(new URL("../lib/alerts.ts", import.meta.url), "utf8"));
  assert.equal(MAX_WATCH_SECTIONS, Number(enforced?.[1]));
});

test("the planner reads back the watch link a course's page makes", () => {
  const href = watchHandoff("CMSC131", "202701");
  assert.equal(href, "/plan?course=CMSC131&watch=all&term=202701");
  assert.deepEqual(parseWatchHandoff(href.slice(href.indexOf("?"))), { term: "202701" });
  assert.deepEqual(parseWatchHandoff("?course=CMSC131&watch=all&term=spring"), { term: null });
  assert.equal(parseWatchHandoff("?course=CMSC131"), null);
  assert.equal(parseWatchHandoff("?course=CMSC131&watch=1"), null);
});
