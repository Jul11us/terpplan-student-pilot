// Writes each course's catalog description to public/course-descriptions/<DEPT>.json ({ "CMSC131": "…" }),
// one file per department. A course's page (app/course/[id]) reads its department's file, so the text costs
// the Worker nothing: it is a static file, not part of the bundled catalogs.
// Run: node --import tsx scripts/build-course-descriptions.mjs
// Source: Testudo's department pages for the two bundled terms (lib/terms.ts). Where both list a course, the
// term being registered for wins. A department that cannot be read keeps the entries its file already has.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { CURRENT_TERM, REGISTRATION_TERM } from "../lib/terms.ts";
import { testudoDepartmentDescriptions } from "../lib/umd.ts";

const OUT = new URL("../public/course-descriptions/", import.meta.url);
const MAX_LENGTH = 1500;

async function page(path) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await fetch(`https://app.testudo.umd.edu/soc/${path}`, { signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error(`Testudo returned ${response.status}`);
      return await response.text();
    } catch (error) {
      if (attempt >= 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
}

// department -> course id -> description; the registration term is read last, so its text replaces the other's.
const byDepartment = new Map();
const failed = [];
for (const term of [CURRENT_TERM, REGISTRATION_TERM]) {
  const index = await page(term);
  const departments = [...new Set([...index.matchAll(new RegExp(`href="${term}/([A-Z]{4})"`, "g"))].map((match) => match[1]))];
  if (!departments.length) throw new Error(`No departments listed for ${term}.`);
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < departments.length) {
      const department = departments[next++];
      try {
        const found = testudoDepartmentDescriptions(await page(`${term}/${department}`));
        const known = byDepartment.get(department) ?? {};
        for (const [courseId, text] of Object.entries(found)) known[courseId] = text.length > MAX_LENGTH ? text.slice(0, MAX_LENGTH - 1).trimEnd() + "…" : text;
        byDepartment.set(department, known);
      } catch (error) {
        failed.push(`${term} ${department} (${error.message})`);
      }
    }
  }));
  console.log(`${term}: ${departments.length} departments read`);
}

mkdirSync(OUT, { recursive: true });
let courses = 0, bytes = 0, files = 0;
for (const [department, found] of [...byDepartment].sort(([a], [b]) => a.localeCompare(b))) {
  const file = new URL(`${department}.json`, OUT);
  // What an earlier run found stays unless this run read it again (a department page that failed, a course
  // that is not listed this time).
  const before = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const merged = { ...before, ...found };
  const ids = Object.keys(merged).sort();
  if (!ids.length) continue;
  const text = JSON.stringify(Object.fromEntries(ids.map((id) => [id, merged[id]])));
  writeFileSync(file, text + "\n");
  courses += ids.length; bytes += text.length; files += 1;
}
console.log(`${courses} descriptions in ${files} files, ${Math.round(bytes / 1024)} KB`);
if (failed.length) { console.error(`Could not read: ${failed.join(", ")}`); process.exitCode = 1; }
