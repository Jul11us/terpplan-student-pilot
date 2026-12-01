import { lookUpCourses } from "@/lib/site-search";

// Courses matching what was typed in the header's search box, from the bundled catalogs only: no upstream
// request, so the answer can be kept by the browser until the next deploy changes the catalogs.
export async function GET(request: Request) {
  const query = (new URL(request.url).searchParams.get("q") ?? "").trim();
  if (query.length > 60) return Response.json({ error: "Search text is too long." }, { status: 400 });
  return Response.json({ results: lookUpCourses(query) }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
