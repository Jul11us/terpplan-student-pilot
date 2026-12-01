import { getProfessorCard, ratingPrior } from "@/lib/planetterp";
import { getLeniency } from "@/lib/professor-baseline";
import { adjustedRating, type CompareCard, type Leniency } from "@/lib/professor-compare";
import { courseIdIsValid } from "@/lib/umd";

// One instructor's column on the compare page: the hover card's contents, plus the two numbers made for
// comparing (a rating adjusted for how few reviews it rests on, and grading next to the same courses' other
// instructors). The second takes a request per course, so a complete answer is kept at the edge: ratings
// move slowly and grades are published once a term.
const EDGE_CACHE_SECONDS = 6 * 60 * 60;

function edgeCache() {
  return (globalThis as { caches?: { default?: Cache } }).caches?.default ?? null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const name = (url.searchParams.get("name") ?? "").trim().replace(/\s+/g, " ");
  const courseId = (url.searchParams.get("course") ?? "").trim().toUpperCase();
  if (!name || name.length > 120) return Response.json({ error: "Choose an instructor first." }, { status: 400 });
  if (courseId && !courseIdIsValid(courseId)) return Response.json({ error: "Choose a valid course." }, { status: 400 });

  const cache = edgeCache();
  const cacheKey = new Request(`${url.origin}/api/professor-compare?name=${encodeURIComponent(name.toLowerCase())}&course=${courseId}`);
  try {
    const hit = await cache?.match(cacheKey);
    if (hit) return hit;
  } catch {
    // Cache unavailable: look it up below.
  }

  const card = await getProfessorCard(name, courseId);
  const prior = ratingPrior();
  let leniency: Leniency | null = null;
  let complete = card.status !== "failed";
  if (card.matched) {
    // PlanetTerp's own spelling of the name is what its grade data is keyed by.
    try { leniency = await getLeniency(card.name); } catch { complete = false; }
  }
  const body: CompareCard = { ...card, adjustedRating: card.matched ? adjustedRating(card.averageRating, card.reviewCount, prior) : null, ratingPrior: prior, leniency };
  // An answer missing a part PlanetTerp did not give this time is shown, but asked for again next time.
  const response = Response.json(body, { headers: { "Cache-Control": complete ? `public, max-age=300, s-maxage=${EDGE_CACHE_SECONDS}` : "no-store" } });
  if (complete) { try { await cache?.put(cacheKey, response.clone()); } catch { /* not cached */ } }
  return response;
}
