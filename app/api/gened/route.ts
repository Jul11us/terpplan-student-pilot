import { registrationCatalog } from "@/lib/course-catalog";
import { REGISTRATION_TERM } from "@/lib/terms";
import { getGenEdCourses, isGenEdCode } from "@/lib/gened";
import { keptJson } from "@/lib/kept-answers";

// Prerequisite rules (only the catalog of the term being registered for has them), for the "prerequisites met" filter.
const rules = new Map(registrationCatalog.map((course) => [course.course_id, course.pr ?? null]));

// A category takes a few Testudo requests to build, and each Worker instance has its own memory,
// so finished lists are also kept in the store every instance shares (lib/kept-answers). A list too large
// for it is still answered from this instance's memory (lib/gened).
const KEEP_SECONDS = 15 * 60;

// Courses in one Gen Ed category for a term, with their sections, for the Gen Ed finder.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const term = url.searchParams.get("term") ?? "";
  const code = (url.searchParams.get("code") ?? "").toUpperCase();
  if (!/^\d{4}(01|05|08|12)$/.test(term)) return Response.json({ error: "Choose a valid term." }, { status: 400 });
  if (!isGenEdCode(code)) return Response.json({ error: "Choose a Gen Ed category." }, { status: 400 });

  try {
    const answer = await keptJson(`gened:${term}:${code}:v4`, KEEP_SECONDS, async () => {
      const { courses: listed, seatCheckedAt } = await getGenEdCourses(term, code);
      const courses = term === REGISTRATION_TERM ? listed.map((course) => ({ ...course, pr: rules.get(course.course_id) ?? null })) : listed;
      return { body: { term, code, courses, seatCheckedAt }, keep: true };
    });
    // The header shows whether the shared store answered.
    return new Response(answer.text, { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=0, s-maxage=${KEEP_SECONDS}`, "X-TerpPlan-Cache": answer.stored ? "hit" : "miss" } });
  } catch (error) {
    console.error("Gen Ed lookup failed", term, code, error);
    return Response.json({ error: "Gen Ed courses could not be loaded. Try again shortly." }, { status: 503 });
  }
}
