// What a course's own page shows from the bundled data, with no upstream request: its title, credits, the
// terms that list it, Gen Ed categories, prerequisites, how full it has been, and the courses it leads to.
//
// "What does this unlock?" is the prerequisite rules read backwards: every course whose rule names this
// one. A course named outright is `needed` for it; one named among alternatives ("CMSC131 or CMSC133", or
// "2 of these") is only an `option`, since the student may get there another way.

import hardCourseData from "@/data/hard-courses.json";
import { catalogCourses } from "@/lib/course-catalog";
import { isFull, type HardCourseData } from "@/lib/hard-courses";
import type { PrereqNode } from "@/lib/programs";

export type CourseRef = { id: string; title: string | null; credits: string | null };
// `rule`: the unlocked course's whole prerequisite, to show what else it needs. `sameTerm`: this course
// may be taken alongside it rather than before.
export type Unlock = CourseRef & { how: "needed" | "option"; sameTerm: boolean; rule: PrereqNode };
export type SeatReading = { term: string; seats: number; open: number; full: boolean };

export type CoursePage = {
  id: string;
  title: string;
  credits: string | null;
  // Bundled terms (YYYYMM) that list the course, oldest first.
  terms: string[];
  genEd: string[][];
  prerequisite: PrereqNode | null;
  // The courses its prerequisite names, for linking to them.
  requires: CourseRef[];
  unlocks: Unlock[];
  // Seats left once registration had settled, per recent term; empty for a course too small to be tracked.
  seats: SeatReading[];
};

type Listed = { course_id: string; name: string; credits?: string; pr?: unknown };

const base = (code: string) => /^([A-Z]{4}\d{3})[A-Z]*$/.exec(code)?.[1] ?? code;

// Every course a rule names, and whether the rule can be met without it.
export function prerequisiteLeaves(rule: PrereqNode, optional = false): Array<{ code: string; optional: boolean; sameTerm: boolean }> {
  if (typeof rule === "string") return [{ code: rule.replace(/^~/, "").replace(/\+$/, ""), optional, sameTerm: rule.startsWith("~") }];
  const [kind, ...children] = rule;
  // "Any one of one" and "3 of these 3" leave no choice, so they are requirements like an "all".
  const all = kind === "&" || children.length === 1 || (typeof kind === "number" && kind >= children.length);
  return (children as PrereqNode[]).flatMap((child) => prerequisiteLeaves(child, optional || !all));
}

// For each course code named in any rule: the courses whose rules name it.
export function unlockIndex(courses: Listed[]): Map<string, Unlock[]> {
  const index = new Map<string, Unlock[]>();
  for (const course of courses) {
    if (!course.course_id || !course.pr) continue;
    const rule = course.pr as PrereqNode;
    const named = new Map<string, { optional: boolean; sameTerm: boolean }>();
    // Named twice in one rule, a course is needed if either mention needs it.
    for (const leaf of prerequisiteLeaves(rule)) {
      const known = named.get(leaf.code);
      named.set(leaf.code, known ? { optional: known.optional && leaf.optional, sameTerm: known.sameTerm && leaf.sameTerm } : leaf);
    }
    for (const [code, leaf] of named) {
      if (code === course.course_id) continue;
      const unlock: Unlock = { id: course.course_id, title: course.name || null, credits: course.credits ?? null, how: leaf.optional ? "option" : "needed", sameTerm: leaf.sameTerm, rule };
      const list = index.get(code);
      if (list) list.push(unlock); else index.set(code, [unlock]);
    }
  }
  return index;
}

// The courses a course leads to: needed-for first, then by course number. An honors or other suffixed
// version (CMSC131H) also leads wherever the plain course does, as the prerequisite check treats it.
// A rule asking for "MATH113 or higher" is listed under MATH113 only, not under every higher course.
export function unlocksFor(index: Map<string, Unlock[]>, courseId: string): Unlock[] {
  const found = new Map<string, Unlock>();
  for (const code of new Set([courseId, base(courseId)])) {
    for (const unlock of index.get(code) ?? []) {
      if (unlock.id === courseId) continue;
      const known = found.get(unlock.id);
      if (!known || (known.how === "option" && unlock.how === "needed")) found.set(unlock.id, unlock);
    }
  }
  return [...found.values()].sort((a, b) => Number(b.how === "needed") - Number(a.how === "needed") || a.id.localeCompare(b.id, "en", { numeric: true }));
}

let unlocks: Map<string, Unlock[]> | null = null;
let seatsById: Map<string, HardCourseData["courses"][number]> | null = null;

export function coursePage(rawId: string): CoursePage | null {
  const id = rawId.replace(/\s+/g, "").toUpperCase();
  const catalog = catalogCourses();
  const course = catalog.byId.get(id);
  if (!course) return null;
  unlocks ??= unlockIndex(catalog.list);
  const seatData = hardCourseData as HardCourseData;
  seatsById ??= new Map(seatData.courses.map((item) => [item.id, item]));
  const rule = (course.pr as PrereqNode | undefined) ?? null;
  const ref = (code: string): CourseRef => ({ id: code, title: catalog.byId.get(code)?.name ?? null, credits: catalog.byId.get(code)?.credits ?? null });
  const tracked = seatsById.get(id);
  return {
    id,
    title: course.name,
    credits: course.credits ?? null,
    terms: course.terms,
    genEd: course.ge ?? [],
    prerequisite: rule,
    requires: rule ? [...new Set(prerequisiteLeaves(rule).map((leaf) => leaf.code))].map(ref) : [],
    unlocks: unlocksFor(unlocks, id),
    seats: tracked ? seatData.terms.flatMap((term) => tracked.terms[term] ? [{ term, seats: tracked.terms[term].seats, open: tracked.terms[term].open, full: isFull(tracked.terms[term].seats, tracked.terms[term].open) }] : []) : [],
  };
}

// Every course with a page, for the sitemap.
export function coursePageIds(): string[] {
  return catalogCourses().list.map((course) => course.course_id);
}
