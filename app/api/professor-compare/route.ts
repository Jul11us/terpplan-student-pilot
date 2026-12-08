import { keptJson } from "@/lib/kept-answers";
import { getProfessorCard, ratingPrior } from "@/lib/planetterp";
import { getLeniency } from "@/lib/professor-baseline";
import { adjustedRating, type CompareCard, type Leniency } from "@/lib/professor-compare";
import { courseIdIsValid } from "@/lib/umd";

// One instructor's column on the compare page: the hover card's contents, plus the two numbers made for
// comparing (a rating adjusted for how few reviews it rests on, and grading next to the same courses' other
// instructors). The second takes a request per course, so a complete answer is kept (lib/kept-answers):
// ratings move slowly and grades are published once a term.
//
// The page asks in two steps so a column does not wait for its slowest number: ?part=card is everything but
// the grading comparison, ?part=leniency (with the name as PlanetTerp spells it, from the card) is that one
// number. Without `part` the answer holds both.
const KEEP_SECONDS = 6 * 60 * 60;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const name = (url.searchParams.get("name") ?? "").trim().replace(/\s+/g, " ");
  const courseId = (url.searchParams.get("course") ?? "").trim().toUpperCase();
  if (!name || name.length > 120) return Response.json({ error: "Choose an instructor first." }, { status: 400 });
  if (courseId && !courseIdIsValid(courseId)) return Response.json({ error: "Choose a valid course." }, { status: 400 });
  const asked = url.searchParams.get("part") ?? "";
  if (asked !== "" && asked !== "card" && asked !== "leniency") return Response.json({ error: "Unknown part." }, { status: 400 });
  const part = asked as "" | "card" | "leniency";

  // False when PlanetTerp did not give a part this time: the answer is shown, but asked for again next time.
  let complete = true;
  const key = `compare:${part || "full"}:${name.toLowerCase()}:${part === "leniency" ? "" : courseId}`;
  const answer = await keptJson(key, KEEP_SECONDS, async () => {
    if (part === "leniency") {
      let leniency: Leniency | null = null;
      try { leniency = await getLeniency(name); } catch { complete = false; }
      // Kept only when there is a number: "nothing to compare" is also what a made-up name gets.
      return { body: { leniency }, keep: complete && leniency !== null };
    }
    const card = await getProfessorCard(name, courseId);
    const prior = ratingPrior();
    complete = card.status !== "failed";
    let leniency: Leniency | null = null;
    if (card.matched && part === "") {
      // PlanetTerp's own spelling of the name is what its grade data is keyed by.
      try { leniency = await getLeniency(card.name); } catch { complete = false; }
    }
    // In the card-only answer the comparison is left out (not null): it has not been asked for yet.
    const body: CompareCard = { ...card, adjustedRating: card.matched ? adjustedRating(card.averageRating, card.reviewCount, prior) : null, ratingPrior: prior, ...(part === "card" ? {} : { leniency }) };
    // A name PlanetTerp does not know is not kept either, so typing cannot fill the store.
    return { body, keep: complete && card.matched };
  });
  return new Response(answer.text, {
    status: part === "leniency" && !complete ? 503 : 200,
    headers: { "Content-Type": "application/json", "Cache-Control": complete ? `public, max-age=300, s-maxage=${KEEP_SECONDS}` : "no-store" },
  });
}
