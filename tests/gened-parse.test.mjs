import assert from "node:assert/strict";
import test from "node:test";
import { genEdGroupsIn, testudoRelatedCourses } from "../lib/umd.ts";

// Testudo pads the Gen Ed element with a lot of whitespace; the codes come after more than 1500 characters.
const padding = "\t".repeat(2000);
const page = (codes) => `<div class="course-title">X</div><div class="gen-ed-codes-group six columns">${padding}<div>${padding}<span class="course-info-label"><abbr title="General Education"><span>GenEd</span></abbr></span>:${padding}${codes}</div></div><div class="approved-course-texts-container"><div>Credit only granted for: HESP120 or LING200. DSHU in the description is not a code.</div></div>`;
const sub = (code) => `<span class="course-subcategory"><a href="#" title="${code}">${code}</a></span>`;

test("Gen Ed codes are read from the whole element, however much whitespace pads it", () => {
  assert.deepEqual(genEdGroupsIn(page(sub("DSHS"))), [["DSHS"]]);
  assert.deepEqual(genEdGroupsIn(page(`${sub("DSHS")} or ${sub("DSHU")}`)), [["DSHS", "DSHU"]]);
  assert.deepEqual(genEdGroupsIn(page(`${sub("FSAR")}, ${sub("FSMA")}`)), [["FSAR"], ["FSMA"]]);
  assert.deepEqual(genEdGroupsIn("<div class=\"course-title\">No Gen Ed</div>"), []);
});

test("cross-listings and credit-only-once courses are read from the course text", () => {
  const block = `<div class="approved-course-texts-container"><div class="row"><div class="twelve columns"><div class="approved-course-text"><div><div><div class="crosslisted-as"><strong>Cross-listed with:</strong> ENGL234. </div><div><strong>Credit only granted for:</strong> ENGL234, AAAS234 or AASP298L.</div></div></div></div></div></div><div class="row"><div class="approved-course-text">An exploration of AAAS stories.</div></div></div><div class="toggle-sections-link-container"></div>`;
  assert.deepEqual(testudoRelatedCourses(block, "AAAS234"), { crossListed: ["ENGL234"], creditOnlyFor: ["ENGL234", "AASP298L"] });
  assert.deepEqual(testudoRelatedCourses("<div class=\"course-title\">No notes</div>", "AAAS100"), { crossListed: [], creditOnlyFor: [] });
});

test("a department page gives each course's description, not its requirement lines", async () => {
  const { testudoDepartmentDescriptions } = await import("../lib/umd.ts");
  const course = (id, texts) => `<div id="${id}" class="course"> <span class="course-title">X</span> <div class="approved-course-texts-container"> ${texts.map((text) => `<div class="row"> <div class="twelve columns"> <div class="approved-course-text">${text}</div> </div> </div>`).join(" ")} </div> <div class="course-texts-container"> </div> <div class="toggle-sections-link-container"></div> </div>`;
  const requirements = "<div><div><div><strong>Prerequisite:</strong> Permission of the department. </div><div><strong>Restriction:</strong> Must be in Engineering: Electrical program.</div></div></div>";
  const page = `<html><body>${[
    course("ENEE140", [requirements, "Introduction to the programming environment: editing, compiling &amp; UNIX."]),
    course("ENEE244", [requirements, "The design and analysis of combinational systems.", "Arbitrary radix conversion."]),
    course("ENEE488", [requirements]),
    course("ENEE499H", []),
  ].join("")}</body></html>`;
  assert.deepEqual(testudoDepartmentDescriptions(page), {
    // A description that itself starts with "Words:" is still a description.
    ENEE140: "Introduction to the programming environment: editing, compiling & UNIX.",
    ENEE244: "The design and analysis of combinational systems. Arbitrary radix conversion.",
  });
  assert.deepEqual(testudoDepartmentDescriptions("<html></html>"), {});
});

test("the saved descriptions are one small file per department, keyed by course id", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const folder = new URL("../public/course-descriptions/", import.meta.url);
  const files = readdirSync(folder);
  assert.ok(files.length > 100 && files.every((name) => /^[A-Z]{4}\.json$/.test(name)));
  const cmsc = JSON.parse(readFileSync(new URL("CMSC.json", folder), "utf8"));
  assert.match(cmsc.CMSC131, /programming/i);
  for (const name of files) {
    const text = readFileSync(new URL(name, folder), "utf8");
    assert.ok(text.length < 200_000, `${name} stays small enough to fetch for one course`);
    for (const [courseId, description] of Object.entries(JSON.parse(text))) assert.ok(courseId.startsWith(name.slice(0, 4)) && typeof description === "string" && description.length > 0 && description.length <= 1500, `${name} ${courseId}`);
  }
});
