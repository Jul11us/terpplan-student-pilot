// Course lookup for the search box in the page header and the course pages' own box: every course with a
// page (Fall 2026 or Spring 2027, lib/course-catalog), matched the way the planner's search matches. The
// planner's /api/search covers one term at a time; this one answers "is there such a course at all".

import { matchCourses } from "@/lib/catalog-match";
import { catalogCourses } from "@/lib/course-catalog";

export const MAX_LOOKUP = 8;

export type LookupCourse = { course_id: string; name: string; credits?: string };

export function lookUpCourses(query: string, limit = MAX_LOOKUP): LookupCourse[] {
  const text = query.trim().replace(/\s+/g, " ");
  if (text.length < 2 || text.length > 60) return [];
  return matchCourses(catalogCourses().list, text, Math.min(Math.max(1, limit), MAX_LOOKUP))
    .map((course) => ({ course_id: course.course_id, name: course.name, ...(course.credits ? { credits: course.credits } : {}) }));
}
