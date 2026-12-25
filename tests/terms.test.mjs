import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { CURRENT_TERM, REGISTRATION_TERM } from "../lib/terms.ts";
import { DEFAULT_TERM, isTestudoTerm } from "../lib/umd.ts";
import { catalogCourses, registrationCatalog } from "../lib/course-catalog.ts";
import { TERM_CALENDARS } from "../lib/term-calendar.ts";
import { DEMO_TERM } from "../lib/demo.ts";

const root = new URL("../", import.meta.url);
const source = (path) => readFileSync(new URL(path, root), "utf8");

test("the two terms are regular terms, the one being registered for after the one in progress", () => {
  for (const term of [REGISTRATION_TERM, CURRENT_TERM]) assert.match(term, /^\d{4}(01|08)$/);
  assert.ok(REGISTRATION_TERM > CURRENT_TERM);
  assert.equal(DEFAULT_TERM, REGISTRATION_TERM);
  assert.equal(DEMO_TERM, REGISTRATION_TERM);
  assert.ok(isTestudoTerm(REGISTRATION_TERM) && isTestudoTerm(CURRENT_TERM));
});

test("each term has its data: a catalog file, the catalog imports and a calendar", () => {
  for (const term of [REGISTRATION_TERM, CURRENT_TERM]) {
    assert.ok(existsSync(new URL(`data/${term}-catalog.json`, root)), `data/${term}-catalog.json (scripts/add-catalog-details.mjs)`);
    assert.ok(TERM_CALENDARS[term], `lib/term-calendar.ts has no entry for ${term}`);
    assert.ok(catalogCourses().list.some((course) => course.terms.includes(term)), `no course is listed for ${term}`);
  }
  const imports = source("lib/course-catalog.ts");
  assert.match(imports, new RegExp(`import registrationTermCatalog from "@/data/${REGISTRATION_TERM}-catalog\.json"`), "lib/course-catalog.ts imports another term's file as the registration catalog");
  assert.match(imports, new RegExp(`import currentTermCatalog from "@/data/${CURRENT_TERM}-catalog\.json"`), "lib/course-catalog.ts imports another term's file as the current catalog");
  assert.ok(registrationCatalog.length > 1000);
});

// Tables that hold data for many terms by code; everything else takes the term from lib/terms.ts.
const TERM_TABLES = ["lib/terms.ts", "lib/course-catalog.ts", "lib/term-calendar.ts", "lib/term-dates.ts", "lib/final-exams.ts", "lib/cs-major.ts"];

test("no page, route or script names the two terms itself", () => {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(new URL(dir, root))) {
      const path = `${dir}/${name}`;
      if (statSync(new URL(path, root)).isDirectory()) walk(path);
      else if (/\.(ts|tsx|mjs)$/.test(name)) files.push(path);
    }
  };
  for (const dir of ["app", "lib", "scripts"]) walk(dir);
  const named = new RegExp(`["'\`/](${REGISTRATION_TERM}|${CURRENT_TERM})["'\`-]`);
  const offenders = files.filter((path) => !TERM_TABLES.includes(path))
    // Comments may give a term as an example ("202701 -> 202608").
    .filter((path) => source(path).split("\n").some((line) => !/^\s*(\/\/|\*)/.test(line) && named.test(line.replace(/\/\/.*$/, ""))));
  assert.deepEqual(offenders, [], "take the term from lib/terms.ts");
});
