import { getProfessorCard, ratingPrior } from "@/lib/planetterp";
import { getLeniency } from "@/lib/professor-baseline";
import { adjustedRating, type CompareCard, type Leniency } from "@/lib/professor-compare";
import { courseIdIsValid } from "@/lib/umd";

// One instructor's column on the compare page: the hover card's contents, plus the two numbers made for
// comparing (a rating adjusted for how few reviews it rests on, and grading next to the same courses' other
// instructors). The second takes a request per course, so a complete answer is kept at the edge: ratings
// move slowly and grades are published once a term.
//
// The page asks in two steps so a column does not wait for its slowest number: ?part=card is everything but
// the grading comparison, ?part=leniency (with the name as PlanetTerp spells it, from the card) is that one
// number. Without `part` the answer holds both.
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
  const asked = url.searchParams.get("part") ?? "";
  if (asked !== "" && asked !== "card" && asked !== "leniency") return Response.json({ error: "Unknown part." }, { status: 400 });
  const part = asked as "" | "card" | "leniency";

  const cache = edgeCache();
  const cacheKey = new Request(`${url.origin}/api/professor-compare?name=${encodeURIComponent(name.toLowerCase())}&course=${part === "leniency" ? "" : courseId}&part=${part}`);
  try {
    const hit = await cache?.match(cacheKey);
    if (hit) return hit;
  } catch {
    // Cache unavailable: look it up below.
  }

  let complete = true;
  let body: CompareCard | { leniency: Leniency | null };
  if (part === "leniency") {
    let leniency: Leniency | null = null;
    try { leniency = await getLeniency(name); } catch { complete = false; }
    body = { leniency };
  } else {
    const card = await getProfessorCard(name, courseId);
    const prior = ratingPrior();
    complete = card.status !== "failed";
    let leniency: Leniency | null = null;
    if (card.matched && part === "") {
      // PlanetTerp's own spelling of the name is what its grade data is keyed by.
      try { leniency = await getLeniency(card.name); } catch { complete = false; }
    }
    // In the card-only answer the comparison is left out (not null): it has not been asked for yet.
    body = { ...card, adjustedRating: card.matched ? adjustedRating(card.averageRating, card.reviewCount, prior) : null, ratingPrior: prior, ...(part === "card" ? {} : { leniency }) };
  }
  // An answer missing a part PlanetTerp did not give this time is shown, but asked for again next time.
  const response = Response.json(body, { status: part === "leniency" && !complete ? 503 : 200, headers: { "Cache-Control": complete ? `public, max-age=300, s-maxage=${EDGE_CACHE_SECONDS}` : "no-store" } });
  if (complete) { try { await cache?.put(cacheKey, response.clone()); } catch { /* not cached */ } }
  return response;
}
