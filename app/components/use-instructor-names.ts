"use client";

import { useEffect, useState } from "react";

// Instructor names matching what is typed, from PlanetTerp's list (/api/instructor/search), asked for once
// typing pauses. `found` is null until the answer for the text now in the box is in, so a slow answer to an
// earlier spelling is never shown; `searching` is true in between.
export function useInstructorNames(text: string) {
  const query = text.trim();
  const [answer, setAnswer] = useState<{ query: string; names: string[]; more: boolean } | null>(null);
  useEffect(() => {
    if (query.length < 3) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      fetch(`/api/instructor/search?q=${encodeURIComponent(query)}`)
        .then(async (response) => response.ok ? (await response.json()) as { results?: Array<{ name: string }>; more?: boolean } : null)
        .catch(() => null)
        .then((data) => { if (!cancelled) setAnswer({ query, names: (data?.results ?? []).map((item) => item.name), more: Boolean(data?.more) }); });
    }, 300);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query]);
  const found = answer?.query === query && query.length >= 3 ? answer : null;
  return { query, found, searching: query.length >= 3 && !found };
}
