// Short reasons shown on each schedule option instead of its raw score: what this option does best
// compared with the other options on the page. A reason is only given when the options actually differ,
// so three schedules with the same instructors never all claim "Highest-rated instructors".

import { meetingMinutes } from "@/lib/meeting-time";

export type Highlight = "noRush" | "rating" | "days" | "gaps" | "lateStart" | "earlyEnd" | "window" | "balanced" | "onlyOne" | "nearby";

type OptionStats = {
  unknownSectionIds?: string[];
  professorRating: number | null;
  gapMinutes: number;
  tightWalkCount?: number;
  campusDays: string[];
  earliestStart: string | null;
  latestEnd?: string | null;
  timeFitPercent: number | null;
  walkMinutes?: number;
};

const MAX_PER_OPTION = 2;

// Index of the options that are best on a measure, or [] when every option scores about the same. The figures are
// shown next to the reason, so only options that tie at the precision shown share it.
function bestOf(values: Array<number | null>, better: "high" | "low", margin: number, tie = 0.5) {
  const known = values.filter((value): value is number => value !== null);
  if (known.length < 2) return [];
  const best = better === "high" ? Math.max(...known) : Math.min(...known);
  const worst = better === "high" ? Math.min(...known) : Math.max(...known);
  if (Math.abs(best - worst) < margin) return [];
  return values.flatMap((value, index) => value !== null && Math.abs(value - best) < tie ? [index] : []);
}

export function optionHighlights(options: OptionStats[]): Highlight[][] {
  if (!options.length) return [];
  if (options.length === 1) return [["onlyOne"]];
  const result: Highlight[][] = options.map(() => []);
  const give = (indexes: number[], highlight: Highlight) => {
    for (const index of indexes) if (result[index].length < MAX_PER_OPTION) result[index].push(highlight);
  };
  // "Latest start" on two of three options tells the student nothing, so only an option alone in front says so.
  const lead = (indexes: number[], highlight: Highlight) => { if (indexes.length === 1) give(indexes, highlight); };
  const walks = options.map(option => option.unknownSectionIds?.length ? null : option.tightWalkCount ?? 0);
  if (walks.some((count) => count !== null && count > 0)) give(walks.flatMap((count, index) => count === 0 ? [index] : []), "noRush");
  lead(bestOf(options.map(option => option.unknownSectionIds?.length ? null : option.campusDays.length), "low", 1), "days");
  lead(bestOf(options.map(option => option.unknownSectionIds?.length ? null : meetingMinutes(option.earliestStart)), "high", 30), "lateStart");
  lead(bestOf(options.map(option => option.unknownSectionIds?.length ? null : meetingMinutes(option.latestEnd ?? null)), "low", 30), "earlyEnd");
  lead(bestOf(options.map(option => option.unknownSectionIds?.length ? null : option.gapMinutes), "low", 30), "gaps");
  lead(bestOf(options.map((option) => option.professorRating), "high", 0.05, 0.005), "rating");
  lead(bestOf(options.map(option => option.unknownSectionIds?.length ? null : option.timeFitPercent), "high", 5), "window");
  // 10 minutes a week is the smallest difference worth claiming; below that the schedules walk about the same.
  lead(bestOf(options.map(option => option.unknownSectionIds?.length ? null : option.walkMinutes ?? null), "low", 10), "nearby");
  // The first option is first because it balances everything best, even if it leads on nothing alone.
  if (!result[0].length) result[0].push("balanced");
  return result;
}
