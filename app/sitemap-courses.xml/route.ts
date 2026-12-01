import { coursePageIds } from "@/lib/course-page";

// Every course page, listed from the bundled catalogs so it never falls behind them. Named in robots.txt
// next to the hand-kept sitemap of the tool pages.
export function GET() {
  const urls = coursePageIds().map((id) => `  <url><loc>https://terpplan.com/course/${id}</loc></url>`).join("\n");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=86400" },
  });
}
