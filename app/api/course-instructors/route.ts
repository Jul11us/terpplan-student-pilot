import { getCourseInstructors } from "@/lib/course-instructors";
import { keptJson } from "@/lib/kept-answers";
import { courseIdIsValid, DEFAULT_TERM } from "@/lib/umd";

// Who teaches a course this term and who taught it before, for picking instructors to compare. Sections
// gain and lose instructors rarely and grades arrive once a term, so a complete answer is kept for an hour
// (lib/kept-answers).
const KEEP_SECONDS = 60 * 60;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const courseId = (url.searchParams.get("id") ?? "").replace(/\s+/g, "").toUpperCase();
  const term = url.searchParams.get("term") ?? DEFAULT_TERM;
  if (!courseIdIsValid(courseId)) return Response.json({ error: "Enter a valid course code." }, { status: 400 });
  if (!/^\d{6}$/.test(term)) return Response.json({ error: "Choose a valid term." }, { status: 400 });

  let whole = true;
  const answer = await keptJson(`teaching:${courseId}:${term}`, KEEP_SECONDS, async () => {
    const { complete, ...body } = await getCourseInstructors(courseId, term);
    whole = complete;
    return { body, keep: complete };
  });
  return new Response(answer.text, { headers: { "Content-Type": "application/json", "Cache-Control": whole ? `public, max-age=300, s-maxage=${KEEP_SECONDS}` : "no-store" } });
}
