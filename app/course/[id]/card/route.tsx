import { coursePage } from "@/lib/course-page";
import { formatTermName } from "@/lib/seat-trends";

// The picture a course's link shows when it is pasted into a chat (1200x630): its code, title, credits, the
// terms that list it and what the page answers. Everything on it comes from the bundled catalogs. If the
// picture cannot be drawn, the link falls back to the site's own picture rather than showing none.
//
// Drawing takes about a tenth of a second of CPU (layout, then rasterising to PNG). The edge cache below would
// spare repeats, but on the host the site is published on it never returns what was put in it (see
// lib/kept-answers), and a picture is too large for that store. So for now each request draws its picture;
// chat apps keep their own copy of a link's picture, and the response says it may be kept for a day.

const SIZE = { width: 1200, height: 630 };
const FALLBACK = "/og-image.png";
// The catalogs only change with a deploy.
const CACHE = "public, max-age=86400, s-maxage=86400";

function edgeCache() {
  return (globalThis as { caches?: { default?: Cache } }).caches?.default ?? null;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const course = coursePage(decodeURIComponent((await params).id));
  const fallback = () => Response.redirect(new URL(FALLBACK, request.url), 302);
  if (!course) return fallback();
  const cache = edgeCache();
  const cacheKey = new Request(new URL(`/course/${course.id}/card`, request.url));
  try {
    const hit = await cache?.match(cacheKey);
    if (hit) return hit;
  } catch {
    // Cache unavailable: draw it below.
  }
  try {
    const { ImageResponse } = await import("next/og");
    const chips = [
      course.credits ? `${course.credits} credit${course.credits === "1" ? "" : "s"}` : null,
      course.terms.length ? course.terms.map((term) => formatTermName(term, "en")).join(" · ") : null,
      course.genEd.length ? `Gen Ed ${course.genEd.map((group) => group.join("/")).join(", ")}` : null,
    ].filter((chip): chip is string => Boolean(chip));
    const title = course.title.length > 90 ? course.title.slice(0, 88).trimEnd() + "…" : course.title;
    const image = new ImageResponse(
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", backgroundColor: "#f5f3ef", padding: "64px 72px", color: "#202728" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 64, height: 64, borderRadius: 18, backgroundColor: "#bd302f", color: "#ffffff", fontSize: 38 }}>T</div>
          <div style={{ display: "flex", marginLeft: 20, fontSize: 34 }}>TerpPlan</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 44, letterSpacing: 4, color: "#9a5040" }}>{course.id}</div>
          <div style={{ display: "flex", marginTop: 12, fontSize: title.length > 48 ? 58 : 76, lineHeight: 1.12, color: "#1c2422" }}>{title}</div>
          <div style={{ display: "flex", flexWrap: "wrap", marginTop: 30 }}>
            {chips.map((chip, index) => <div key={chip} style={{ display: "flex", marginRight: 16, marginBottom: 12, padding: "10px 22px", borderRadius: 999, fontSize: 28, backgroundColor: index === 0 ? "#dfece3" : "#e9e6de", color: index === 0 ? "#315c43" : "#48534f" }}>{chip}</div>)}
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 26, color: "#5d6561" }}>Prerequisites · what it unlocks · who teaches it · the grades they give · how fast it fills</div>
      </div>,
      SIZE,
    );
    // Drawn here, not while streaming, so a failure can still fall back.
    const bytes = await image.arrayBuffer();
    if (!bytes.byteLength) return fallback();
    const response = new Response(bytes, { headers: { "Content-Type": "image/png", "Cache-Control": CACHE } });
    try { await cache?.put(cacheKey, response.clone()); } catch { /* not cached */ }
    return response;
  } catch {
    return fallback();
  }
}
