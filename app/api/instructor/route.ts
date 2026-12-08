import { instructorTerm } from "@/lib/instructor";
import { keptJson } from "@/lib/kept-answers";
import { courseIdIsValid, DEFAULT_TERM } from "@/lib/umd";

// One instructor's sections this term, kept for a few minutes (lib/kept-answers), so the seat counts in it
// are a few minutes old at most.
const KEEP_SECONDS = 5 * 60;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const name = (url.searchParams.get("name") ?? "").trim().replace(/\s+/g, " ");
  const term = url.searchParams.get("term") ?? DEFAULT_TERM;
  const course = (url.searchParams.get("course") ?? "").trim().toUpperCase();
  if (!name || name.length > 120) return Response.json({ error: "Choose an instructor." }, { status: 400 });
  if (!/^\d{6}$/.test(term)) return Response.json({ error: "Choose a valid term." }, { status: 400 });
  const also = courseIdIsValid(course) ? [course] : [];

  try {
    const answer = await keptJson(`instructor:${name.toLowerCase()}:${term}:${also.join("")}`, KEEP_SECONDS, async () => {
      const result = await instructorTerm(name, term, also);
      // A name PlanetTerp does not know is answered but not kept, so typing cannot fill the store.
      return { body: { term, ...result, checkedAt: new Date().toISOString() }, keep: result.status !== "unmatched" };
    });
    return new Response(answer.text, { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=60, s-maxage=${KEEP_SECONDS}` } });
  } catch (error) {
    console.error("Instructor lookup failed", error instanceof Error ? error.message : "unknown");
    return Response.json({ error: "This instructor's sections could not be loaded. Try again shortly." }, { status: 503 });
  }
}
