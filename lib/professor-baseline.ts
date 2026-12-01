// "Does this instructor grade more generously than others teaching the same course?" An instructor's plain
// average GPA mostly says which courses they teach: a 3.6 in a senior seminar and a 2.8 in CMSC131 are not
// comparable. So each of their courses is set against the other instructors of that same course, and the
// differences are averaged, weighted by how many students they had in each.
//
// The course average is worked out here from PlanetTerp's grade rows rather than taken from its course
// page, whose average counts a withdrawal as an F: CMSC131 reads 2.49 there and about 3.0 by the letter
// grades this site uses everywhere else.

import { BoundedCache } from "@/lib/bounded-cache";
import { getCourseGradeRows, getProfessorGradeRows, gradeTotals } from "@/lib/planetterp";
import { MIN_STUDENTS, type Leniency } from "@/lib/professor-compare";
import { normalizeProfessorName } from "@/lib/professor-name";

export type GradeTotals = { points: number; students: number };
// `label`: the course or instructor as PlanetTerp spells it. `latest`: the last term (YYYYMM) with a row
// in the group, "" when no row says.
export type GroupTotals = GradeTotals & { label: string; latest: string };

// One request per course, so only the instructor's largest courses: for nearly everyone these hold almost
// all of their students, and `coverage` says how much when they do not.
export const MAX_BASELINE_COURSES = 8;
// Grades are published once a term.
const BASELINE_TTL_MS = 6 * 60 * 60_000;

// Grade rows summed per course, or per instructor (rows with no instructor named share the key "").
export function totalsBy(rows: unknown[], field: "course" | "professor"): Map<string, GroupTotals> {
  const groups = new Map<string, { label: string; latest: string; rows: unknown[] }>();
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const record = row as Record<string, unknown>;
    const text = typeof record[field] === "string" ? (record[field] as string).trim().replace(/\s+/g, " ") : "";
    const key = field === "course" ? text.replace(/\s+/g, "").toUpperCase() : normalizeProfessorName(text);
    if (field === "course" && !key) continue;
    const semester = typeof record.semester === "string" && /^\d{6}$/.test(record.semester) ? record.semester : "";
    const group = groups.get(key);
    if (group) { group.rows.push(row); if (semester > group.latest) group.latest = semester; }
    else groups.set(key, { label: field === "course" ? key : text, latest: semester, rows: [row] });
  }
  return new Map([...groups].map(([key, group]) => [key, { ...gradeTotals(group.rows), label: group.label, latest: group.latest }] as const));
}

// `own`: the instructor's totals per course. `courses`: for each course compared, every instructor's
// totals. A course is used when its other instructors graded enough students to be a baseline; one only
// this instructor has taught is left out, and so is one missing from `courses`.
export function leniencyFrom(own: Map<string, GradeTotals>, courses: Map<string, Map<string, GradeTotals>>, professorKey: string): Leniency | null {
  let ahead = 0, students = 0, compared = 0, all = 0;
  for (const [courseId, mine] of own) {
    all += mine.students;
    const everyone = courses.get(courseId);
    if (!everyone || !mine.students) continue;
    let otherPoints = 0, otherStudents = 0;
    for (const [professor, totals] of everyone) if (professor !== professorKey) { otherPoints += totals.points; otherStudents += totals.students; }
    if (otherStudents < MIN_STUDENTS) continue;
    // Grade points this instructor's students earned beyond what the other instructors' average would give.
    ahead += mine.points - mine.students * (otherPoints / otherStudents);
    students += mine.students;
    compared += 1;
  }
  if (!students) return null;
  return { delta: Math.round((ahead / students) * 100) / 100, students, courses: compared, coverage: Math.round((students / all) * 100) };
}

// Per course: every instructor's totals. The promise is what is kept, so four instructors of one course
// asked about together share one request; a failed one is dropped so the next ask tries again.
const baselines = new BoundedCache<string, { expiresAt: number; value: Promise<Map<string, GroupTotals>> }>(300);

export function courseBaseline(courseId: string) {
  const cached = baselines.get(courseId);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const value = getCourseGradeRows(courseId).then((rows) => totalsBy(rows, "professor"));
  baselines.set(courseId, { expiresAt: Date.now() + BASELINE_TTL_MS, value });
  value.catch(() => { if (baselines.get(courseId)?.value === value) baselines.delete(courseId); });
  return value;
}

// Null when there is nothing to compare (no grades, or nobody else has taught their courses). Throws when
// PlanetTerp cannot be reached, so the caller can tell "no answer" from "no data" and not cache the former.
export async function getLeniency(name: string): Promise<Leniency | null> {
  const own = totalsBy(await getProfessorGradeRows(name), "course");
  const largest = [...own].sort((a, b) => b[1].students - a[1].students || a[0].localeCompare(b[0])).slice(0, MAX_BASELINE_COURSES).map(([courseId]) => courseId);
  const courses = new Map(await Promise.all(largest.map(async (courseId) => [courseId, await courseBaseline(courseId)] as const)));
  return leniencyFrom(own, courses, normalizeProfessorName(name));
}
