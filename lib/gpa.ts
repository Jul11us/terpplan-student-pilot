// GPA arithmetic by UMD's rules (Undergraduate Catalog, "Computation of Grade Point Average", checked
// 2026-12-24): quality points over credits attempted, counting A+ through F and XF; P, S, I, NGR, W and
// transfer credit are left out. GPA and grades stay in this browser.

import { storageKey } from "@/lib/demo";

export const GRADE_POINTS = { "A+": 4, A: 4, "A-": 3.7, "B+": 3.3, B: 3, "B-": 2.7, "C+": 2.3, C: 2, "C-": 1.7, "D+": 1.3, D: 1, "D-": 0.7, F: 0 } as const;
export type Grade = keyof typeof GRADE_POINTS;
export const GRADES = Object.keys(GRADE_POINTS) as Grade[];
export const validGrade = (value: unknown): value is Grade => typeof value === "string" && Object.hasOwn(GRADE_POINTS, value);

// grade "" : not guessed yet, so it counts nowhere but in "what do I still need".
export type GpaCourse = { id: string; credits: number; grade: Grade | "" };
export type GpaRecord = { gpa: number | null; credits: number };

export function termGpa(courses: GpaCourse[]): GpaRecord {
  const graded = courses.filter((course) => course.grade !== "" && course.credits > 0);
  const credits = graded.reduce((sum, course) => sum + course.credits, 0);
  const points = graded.reduce((sum, course) => sum + course.credits * GRADE_POINTS[course.grade as Grade], 0);
  return { gpa: credits ? points / credits : null, credits };
}

export function combinedGpa(before: GpaRecord, after: GpaRecord): GpaRecord {
  const credits = (before.gpa === null ? 0 : before.credits) + (after.gpa === null ? 0 : after.credits);
  if (!credits) return { gpa: null, credits: 0 };
  return { gpa: ((before.gpa ?? 0) * (before.gpa === null ? 0 : before.credits) + (after.gpa ?? 0) * (after.gpa === null ? 0 : after.credits)) / credits, credits };
}

export type Needed =
  | { state: "none" } // no course is left without a grade
  | { state: "reached" } // the target holds even with an F in every open course
  | { state: "impossible"; best: number } // straight As end at `best`
  | { state: "needed"; average: number; grade: Grade; credits: number };

// What the courses without a guessed grade must average for the cumulative GPA to reach the target, and the
// lowest grade that does it when every one of them gets the same.
export function neededAverage(target: number, before: GpaRecord, courses: GpaCourse[]): Needed {
  const open = courses.filter((course) => course.grade === "" && course.credits > 0).reduce((sum, course) => sum + course.credits, 0);
  if (!open) return { state: "none" };
  const known = combinedGpa(before, termGpa(courses));
  const points = (known.gpa ?? 0) * known.credits;
  const average = (target * (known.credits + open) - points) / open;
  if (average <= 1e-9) return { state: "reached" };
  if (average > 4 + 1e-9) return { state: "impossible", best: (points + 4 * open) / (known.credits + open) };
  const grade = [...GRADES].reverse().find((item) => GRADE_POINTS[item] >= average - 1e-9) ?? "A";
  return { state: "needed", average, grade, credits: open };
}

// Three decimals, cut rather than rounded, so 3.4999 never reads as having reached 3.5.
export const showGpa = (value: number) => (Math.floor(value * 1000 + 1e-6) / 1000).toFixed(3);

// What the number fields keep of what is typed: digits and one point, three decimals (what parseSavedGpa reads back).
export const cleanDecimal = (value: string) => /^\d{0,3}(?:\.\d{0,3})?/.exec(value.replace(",", ".").replace(/[^\d.]/g, ""))![0];

export const GPA_KEY = "terpplan:gpa";
export const MAX_GPA_COURSES = 12;
export type SavedGpa = { current: string; credits: string; target: string; courses: GpaCourse[] };

export function parseSavedGpa(raw: unknown): SavedGpa | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const text = (item: unknown) => typeof item === "string" && /^\d{0,3}(\.\d{0,3})?$/.test(item) ? item : "";
  const courses = (Array.isArray(value.courses) ? value.courses : []).flatMap((item): GpaCourse[] => {
    const course = item as Partial<GpaCourse> | null;
    if (!course || typeof course.id !== "string" || typeof course.credits !== "number" || !(course.credits >= 0 && course.credits <= 20)) return [];
    return [{ id: course.id.slice(0, 40), credits: course.credits, grade: validGrade(course.grade) ? course.grade : "" }];
  }).slice(0, MAX_GPA_COURSES);
  return { current: text(value.current), credits: text(value.credits), target: text(value.target), courses };
}

export function readGpa(): SavedGpa | null {
  try { return parseSavedGpa(JSON.parse(window.localStorage.getItem(storageKey(GPA_KEY)) ?? "null")); } catch { return null; }
}
export function writeGpa(value: SavedGpa) {
  try { window.localStorage.setItem(storageKey(GPA_KEY), JSON.stringify(value)); } catch { /* the page still works, it just will not remember */ }
}
