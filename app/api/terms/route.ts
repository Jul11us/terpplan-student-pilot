import { keptJson } from "@/lib/kept-answers";
import { availableTerms, DEFAULT_TERM } from "@/lib/umd";

// The term list changes a few times a year, but umd.io takes most of a second to answer, and every page
// load asks for it. So it is kept in this Worker's memory, in the store every instance shares
// (lib/kept-answers), and in the browser.
const MEMORY_MS = 6 * 60 * 60_000;
const KEEP_SECONDS = 6 * 60 * 60;
let memory: { expiresAt: number; text: string } | null = null;

const headers = { "Content-Type": "application/json", "Cache-Control": `public, max-age=3600, s-maxage=${KEEP_SECONDS}` };

export async function GET() {
  if (memory && memory.expiresAt > Date.now()) return new Response(memory.text, { headers });
  try {
    const answer = await keptJson("terms:v1", KEEP_SECONDS, async () => {
      // Students only plan for current and recent terms; the full umd.io history goes back years.
      const terms = (await availableTerms()).slice(0, 6);
      return { body: { terms, defaultTerm: terms[0] ?? DEFAULT_TERM }, keep: terms.length > 0 };
    });
    memory = { expiresAt: Date.now() + MEMORY_MS, text: answer.text };
    return new Response(answer.text, { headers });
  } catch {
    return Response.json({ error: "Could not load the current term list from umd.io." }, { status: 503 });
  }
}
