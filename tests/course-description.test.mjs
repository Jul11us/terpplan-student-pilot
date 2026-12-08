import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { courseDescription, descriptionSummary, forgetCourseDescriptions } from "../lib/course-description.ts";

const ORIGIN = "https://terpplan.test";
const NOW = Date.parse("2026-12-07T12:00:00Z");
beforeEach(() => forgetCourseDescriptions());

test("a course's description is read from its department's file, once per department", async (t) => {
  const asked = [];
  t.mock.method(globalThis, "fetch", async (input) => {
    asked.push(String(input));
    return Response.json({ ENEE244: "The design and analysis of combinational systems.", ENEE150: "  ", ENEE140: 7 });
  });
  assert.equal(await courseDescription("ENEE244", ORIGIN, NOW), "The design and analysis of combinational systems.");
  assert.equal(await courseDescription("ENEE488", ORIGIN, NOW), null, "the catalog has none for it");
  assert.equal(await courseDescription("ENEE150", ORIGIN, NOW), null, "blank text is no description");
  assert.equal(await courseDescription("ENEE140", ORIGIN, NOW), null, "nor is anything that is not text");
  assert.deepEqual(asked, ["https://terpplan.test/course-descriptions/ENEE.json"]);
  // Not a course code, or not an address to read from: nothing is asked.
  assert.equal(await courseDescription("../secrets", ORIGIN, NOW), null);
  assert.equal(await courseDescription("ENEE244", "", NOW), null);
  assert.equal(await courseDescription("ENEE244", "https://terpplan.test/elsewhere", NOW), null);
  assert.equal(asked.length, 1);
});

test("a department without a file is remembered as having none", async (t) => {
  let asked = 0;
  t.mock.method(globalThis, "fetch", async () => { asked += 1; return new Response("Not found", { status: 404 }); });
  assert.equal(await courseDescription("ZZZZ100", ORIGIN, NOW), null);
  assert.equal(await courseDescription("ZZZZ200", ORIGIN, NOW), null);
  assert.equal(asked, 1);
  // That is not a failure: another department is still read.
  assert.equal(await courseDescription("YYYY100", ORIGIN, NOW), null);
  assert.equal(asked, 2);
});

test("when the site cannot read its own files, pages stop waiting for them for a while", async (t) => {
  let asked = 0, answer = () => { throw new TypeError("fetch failed"); };
  t.mock.method(globalThis, "fetch", async () => { asked += 1; return answer(); });
  assert.equal(await courseDescription("ENEE244", ORIGIN, NOW), null);
  assert.equal(await courseDescription("CMSC131", ORIGIN, NOW + 60_000), null);
  assert.equal(asked, 1, "the second page did not wait");
  // An error page with a 200, as some hosts send, is a failure too.
  answer = () => new Response("<html>Sign in</html>", { headers: { "content-type": "text/html" } });
  assert.equal(await courseDescription("CMSC131", ORIGIN, NOW + 11 * 60_000), null);
  assert.equal(asked, 2);
  assert.equal(await courseDescription("MATH140", ORIGIN, NOW + 12 * 60_000), null);
  assert.equal(asked, 2);
  // Later it is tried again, and works.
  answer = () => Response.json({ MATH140: "Introduction to calculus." });
  assert.equal(await courseDescription("MATH140", ORIGIN, NOW + 22 * 60_000), "Introduction to calculus.");
});

test("the summary for a page's meta description ends at a sentence or a word", () => {
  assert.equal(descriptionSummary("Short and whole."), "Short and whole.");
  const long = "Introduction to programming and computer science. Emphasizes understanding and implementation of applications using object-oriented techniques. Develops skills such as program design and testing as well as implementation of programs using a graphical IDE.";
  assert.equal(descriptionSummary(long, 150), "Introduction to programming and computer science. Emphasizes understanding and implementation of applications using object-oriented techniques.");
  const oneSentence = "The design and analysis of combinational and synchronous sequential systems comprising digital logic gates and flip-flop memory devices; underlying tools such as switching.";
  const cut = descriptionSummary(oneSentence, 150);
  assert.ok(cut.length <= 150 && cut.endsWith("…") && oneSentence.startsWith(cut.slice(0, -1)) && !/\s…$/.test(cut));
  assert.equal(descriptionSummary("  Spaces \n and   lines.  "), "Spaces and lines.");
});
