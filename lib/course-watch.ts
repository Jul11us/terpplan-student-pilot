// Watching every section of a course from its own page (app/components/course-seat-watch). Client-safe:
// only the shapes and the address, no upstream code.

// The most sections one watch request takes (lib/alerts' MAX_SECTIONS_PER_REQUEST, repeated here so the
// page does not bundle the mail code that file carries).
export const MAX_WATCH_SECTIONS = 20;

const SECTION_ID = /^[A-Z]{4}\d{3}[A-Z0-9]*-[A-Z0-9]{4}$/;

// The section ids of a course that "any section opens" watches. Freshman Connection sections (FC01…) are
// left out: they are only open to students in that program. Ids of another course or of an unexpected shape
// are dropped.
export function watchableSections(courseId: string, slots: Array<{ id?: string | null }>): string[] {
  const ids = slots.map((slot) => (slot.id ?? "").trim().toUpperCase()).filter((id) => SECTION_ID.test(id) && id.startsWith(courseId + "-") && !/-FC[A-Z0-9]*$/.test(id));
  return [...new Set(ids)].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}

// Where a signed-out student finishes: the planner opens the course in that term, remembers its sections
// and shows the sign-in.
export function watchHandoff(courseId: string, term: string): string {
  return `/plan?${new URLSearchParams({ course: courseId, watch: "all", term })}`;
}

// What the planner reads back from that address: the term to open the course in, or null when the link
// does not ask for a watch.
export function parseWatchHandoff(search: string): { term: string | null } | null {
  const params = new URLSearchParams(search);
  if (params.get("watch") !== "all") return null;
  const term = params.get("term") ?? "";
  return { term: /^\d{6}$/.test(term) ? term : null };
}
