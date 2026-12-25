// "Who teaches this course?" for the compare page, which starts from a course: the instructors on this
// term's sections, then the ones who taught it before, each with their PlanetTerp rating and the average
// GPA they gave in this course. One course-wide grade request answers the GPA for all of them, and is also
// where the earlier instructors come from, so the list still has names when this term's sections cannot
// be read.

import { catalogCourses } from "@/lib/course-catalog";
import { getProfessorSummaries, type ProfessorSummary } from "@/lib/planetterp";
import { courseBaseline, type GroupTotals } from "@/lib/professor-baseline";
import { compareNames } from "@/lib/professor-compare";
import { normalizeProfessorName } from "@/lib/professor-name";
import { readCourse } from "@/lib/course-source";

// Earlier instructors offered: the most recent, which are the ones a student may meet again.
export const MAX_PAST = 12;

export type CourseInstructor = {
  name: string;
  // On a section of the term asked about.
  teaching: boolean;
  rating: number | null;
  // Average GPA they gave in this course and how many students that covers; null when they have no grades in it.
  gpa: number | null;
  students: number;
  // The last term (YYYYMM) they have grades for in this course; null when none.
  latest: string | null;
};

export type CourseInstructors = {
  courseId: string;
  term: string;
  title: string | null;
  credits: string | null;
  // False when this term's sections could not be read, so "nobody is teaching it" is not claimed.
  sectionsRead: boolean;
  // The average GPA across everyone who has taught it, and the graded students behind it; null with no grades.
  averageGpa: number | null;
  gradedStudents: number;
  people: CourseInstructor[];
};

// The earlier instructors to offer: named, with graded students, not teaching now; most recent first.
export function pastInstructors(graded: Map<string, GroupTotals> | null, current: string[]): GroupTotals[] {
  const now = new Set(current.map(normalizeProfessorName));
  return [...(graded ?? [])].filter(([key, totals]) => key && totals.students > 0 && !now.has(key)).map(([, totals]) => totals)
    .sort((a, b) => b.latest.localeCompare(a.latest) || b.students - a.students || a.label.localeCompare(b.label))
    .slice(0, MAX_PAST);
}

// This term's instructors best rated first (unrated last), then the earlier ones in the order given.
export function listCourseInstructors(current: string[], past: GroupTotals[], graded: Map<string, GroupTotals> | null, ratings: Record<string, ProfessorSummary>): CourseInstructor[] {
  const person = (name: string, teaching: boolean): CourseInstructor => {
    const key = normalizeProfessorName(name);
    const totals = graded?.get(key);
    const rating = ratings[key];
    return {
      // PlanetTerp's spelling when it knows them, so the name matches what the comparison then shows.
      name: rating?.matched ? rating.name : name,
      teaching,
      rating: rating?.averageRating ?? null,
      gpa: totals?.students ? Math.round((totals.points / totals.students) * 100) / 100 : null,
      students: totals?.students ?? 0,
      latest: totals?.latest || null,
    };
  };
  const teaching = current.map((name) => person(name, true)).sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || a.name.localeCompare(b.name));
  return [...teaching, ...past.map((totals) => person(totals.label, false))];
}

// `complete` is false when a part could not be asked for (this term's sections, or the grade data), so the
// caller shows what there is without keeping it.
export async function getCourseInstructors(courseId: string, term: string): Promise<CourseInstructors & { complete: boolean }> {
  const [detail, graded] = await Promise.all([
    readCourse(courseId, term).then((found) => ({ found }), () => null),
    courseBaseline(courseId).catch(() => null),
  ]);
  const listed = catalogCourses().byId.get(courseId);
  const course = detail?.found?.course as { name?: unknown } | undefined;
  const current = compareNames((detail?.found?.sections ?? []).flatMap((section) => section.instructors ?? []), Infinity);
  const past = pastInstructors(graded, current);
  const ratings = await getProfessorSummaries([...current, ...past.map((totals) => totals.label)]);
  let points = 0, students = 0;
  for (const totals of graded?.values() ?? []) { points += totals.points; students += totals.students; }
  return {
    courseId,
    term,
    title: listed?.name ?? (typeof course?.name === "string" ? course.name : null),
    credits: listed?.credits ?? null,
    sectionsRead: detail !== null,
    averageGpa: students ? Math.round((points / students) * 100) / 100 : null,
    gradedStudents: students,
    people: listCourseInstructors(current, past, graded, ratings),
    complete: detail !== null && graded !== null,
  };
}
