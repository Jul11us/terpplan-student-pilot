// Every course listed in the term in progress or the term being registered for (lib/terms.ts), from the two
// bundled term catalogs (scripts/add-catalog-details.mjs), for planning further ahead than one term. A course
// takes the newer term's title, credits, Gen Ed codes and prerequisite when that term lists it; `terms` says
// which terms do. A course the newer catalog keeps without credits is no longer listed there, so it only
// counts for the other term.

// These two files are the catalogs of CURRENT_TERM and REGISTRATION_TERM (tests/terms.test.mjs checks the names).
import currentTermCatalog from "@/data/202608-catalog.json";
import registrationTermCatalog from "@/data/202701-catalog.json";
import { CURRENT_TERM, REGISTRATION_TERM } from "@/lib/terms";
import type { CatalogItem } from "@/lib/umd";

export type CatalogCourse = CatalogItem & { terms: string[] };

// The catalog of the term being registered for: course search, credits and prerequisite rules.
export const registrationCatalog = registrationTermCatalog as CatalogItem[];

const SOURCES: Array<[string, CatalogItem[]]> = [[REGISTRATION_TERM, registrationCatalog], [CURRENT_TERM, currentTermCatalog as CatalogItem[]]];

let merged: { byId: Map<string, CatalogCourse>; list: CatalogCourse[] } | null = null;

export function catalogCourses() {
  if (merged) return merged;
  const byId = new Map<string, CatalogCourse>();
  for (const [term, courses] of SOURCES) {
    for (const course of courses) {
      if (!course.credits) continue;
      const known = byId.get(course.course_id);
      if (known) known.terms.push(term);
      else byId.set(course.course_id, { ...course, terms: [term] });
    }
  }
  const list = [...byId.values()].sort((a, b) => a.course_id.localeCompare(b.course_id, "en", { numeric: true }));
  for (const course of list) course.terms.sort();
  merged = { byId, list };
  return merged;
}
