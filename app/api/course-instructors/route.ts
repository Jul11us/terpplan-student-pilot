import { getCourseInstructors } from "@/lib/course-instructors";
import { courseIdIsValid, DEFAULT_TERM } from "@/lib/umd";

// Who teaches a course this term and who taught it before, for picking instructors to compare. Sections
// gain and lose instructors rarely and grades arrive once a term, so a complete answer is kept for an hour.
const EDGE_CACHE_SECONDS = 60 * 60;

function edgeCache() {
  return (globalThis as { caches?: { default?: Cache } }).caches?.default ?? null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const courseId = (url.searchParams.get("id") ?? "").replace(/\s+/g, "").toUpperCase();
  const term = url.searchParams.get("term") ?? DEFAULT_TERM;
  if (!courseIdIsValid(courseId)) return Response.json({ error: "Enter a valid course code." }, { status: 400 });
  if (!/^\d{6}$/.test(term)) return Response.json({ error: "Choose a valid term." }, { status: 400 });

  const cache = edgeCache();
  const cacheKey = new Request(`${url.origin}/api/course-instructors?id=${courseId}&term=${term}`);
  try {
    const hit = await cache?.match(cacheKey);
    if (hit) return hit;
  } catch {
    // Cache unavailable: look it up below.
  }
  const { complete, ...body } = await getCourseInstructors(courseId, term);
  const response = Response.json(body, { headers: { "Cache-Control": complete ? `public, max-age=300, s-maxage=${EDGE_CACHE_SECONDS}` : "no-store" } });
  if (complete) { try { await cache?.put(cacheKey, response.clone()); } catch { /* not cached */ } }
  return response;
}
