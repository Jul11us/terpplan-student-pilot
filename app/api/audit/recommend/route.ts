import { compareAuditCandidates, summarizeAuditCandidate } from "@/lib/audit-recommendations";
import { bundledAverageGpa } from "@/lib/course-averages";
import { getGenEdCourses, isGenEdCode } from "@/lib/gened";
import { readCourse } from "@/lib/course-source";
import { courseIdIsValid } from "@/lib/umd";

import { readJsonObject, sameOriginMutation } from "@/lib/request-security";

export async function POST(request: Request) {
  const denied = sameOriginMutation(request);
  if (denied) return denied;
  const parsed = await readJsonObject(request, 32768);
  if (parsed.error) return parsed.error;
  const body = parsed.value;
  const term = typeof body.term === "string" ? body.term : "";
  const genEdCode = typeof body.genEdCode === "string" ? body.genEdCode.toUpperCase() : "";
  const validGenEdCode = isGenEdCode(genEdCode) ? genEdCode : null;
  const courseIds = Array.isArray(body.courseIds)
    ? [...new Set(body.courseIds.filter((value): value is string => typeof value === "string").map((value) => value.trim().toUpperCase()))]
    : [];
  if (!/^\d{4}(01|05|08|12)$/.test(term) || (genEdCode && !validGenEdCode)
    || courseIds.length > 30 || courseIds.some((id) => !courseIdIsValid(id))
    || (!genEdCode && !courseIds.length)) return Response.json({ error: "Choose a valid term and requirement." }, { status: 400 });

  try {
    let candidates;
    if (validGenEdCode) {
      candidates = (await getGenEdCourses(term, validGenEdCode)).courses.map((course) => summarizeAuditCandidate(course.course_id, course.name, course.credits, course.sections));
    } else {
      const loaded: Array<ReturnType<typeof summarizeAuditCandidate> | null> = new Array(courseIds.length).fill(null);
      let next = 0;
      await Promise.all(Array.from({ length: Math.min(4, courseIds.length) }, async () => {
        while (next < courseIds.length) {
          const index = next++;
          const id = courseIds[index];
          try {
            const detail = await readCourse(id, term);
            if (!detail) continue;
            const course = detail.course as Record<string, unknown>;
            loaded[index] = summarizeAuditCandidate(id, String(course.name ?? course.title ?? id), course.credits, detail.sections);
          } catch { /* Keep other candidates when one course source fails. */ }
        }
      }));
      candidates = loaded.filter((candidate) => candidate !== null);
    }

    // Every course of the category, so the browser can sort them all by GPA and remove courses already completed
    // without sending the student's completed-course list to this endpoint.
    for (const candidate of candidates) candidate.averageGpa = bundledAverageGpa(candidate.courseId) ?? null;
    candidates.sort(compareAuditCandidates);
    return Response.json({ term, candidates, totalCandidates: candidates.length });
  } catch {
    return Response.json({ error: "Course recommendations are temporarily unavailable." }, { status: 503 });
  }
}
