// Builds data/course-averages.json: PlanetTerp's historical average GPA for every course it lists. Lists sorted
// by GPA read it from here, so they compare every course at once instead of looking up the first few dozen.
// null: PlanetTerp has the course but no grades. A course missing from the file is still looked up live.
// Run: node scripts/build-course-averages.mjs   (about five minutes; rerun once a term, with professor-ratings)
import { writeFileSync } from "node:fs";

const PAGE = 100;
const rows = [];
for (let offset = 0; ; offset += PAGE) {
  let page;
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(`https://planetterp.com/api/v1/courses?limit=${PAGE}&offset=${offset}`, { signal: AbortSignal.timeout(30_000) });
    if (response.ok) { page = await response.json(); break; }
    if (attempt >= 3) throw new Error(`PlanetTerp returned ${response.status} at offset ${offset}.`);
    await new Promise((resolve) => setTimeout(resolve, 2_000 * attempt));
  }
  if (!Array.isArray(page)) throw new Error("PlanetTerp returned an unexpected body.");
  rows.push(...page);
  if (page.length < PAGE) break;
}

const courses = {};
for (const row of rows) {
  const id = `${row?.department ?? ""}${row?.course_number ?? ""}`.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{4}\d{3}[A-Z0-9]{0,3}$/.test(id)) continue;
  const average = row.average_gpa;
  const value = typeof average === "number" && average > 0 && average <= 4 ? Math.round(average * 100) / 100 : null;
  courses[id] = value ?? courses[id] ?? null;
}

const ids = Object.keys(courses).sort();
if (ids.length < 5000) throw new Error(`Only ${ids.length} courses were returned; not overwriting the file.`);
writeFileSync(new URL("../data/course-averages.json", import.meta.url), JSON.stringify({
  builtAt: new Date().toISOString().slice(0, 10),
  courses: Object.fromEntries(ids.map((id) => [id, courses[id]])),
}) + "\n");
console.log(`${ids.length} courses (${ids.filter((id) => courses[id] !== null).length} with an average) from ${rows.length} rows`);
