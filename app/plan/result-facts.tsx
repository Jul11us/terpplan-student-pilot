import type { ScheduleFit } from "@/lib/result-filters";
import type { SeatSummary } from "@/lib/seat-summary";
import { copy } from "@/app/plan/copy";

// Credits and open seats under a search result, so a course can be judged before it is opened.
export function ResultFacts({ credits, seats, gpa, fit, t }: { credits?: string; seats: SeatSummary | null | undefined; gpa?: number | null; fit?: ScheduleFit | null; t: (typeof copy)["en"] | (typeof copy)["zh"] }) {
  const creditText = credits ? `${credits} ${credits === "1" ? t.credit : t.creditsUnit}` : null;
  let seatText: string | null = null;
  let tone = "text-[#595959]";
  if (seats) {
    if (!seats.sections) seatText = t.resultNoSections;
    else if (seats.openSeats > 0) { seatText = `${seats.openSeats} ${seats.openSeats === 1 ? t.seat : t.seats}`; tone = "text-[#367047]"; }
    else if (seats.unknownSections > 0) seatText = t.resultSeatsUnknown;
    else { seatText = t.resultFull; tone = "text-[#c4122a]"; }
  }
  if (!creditText && !seatText) return null;
  return <span className="mt-1 block text-xs text-[#595959]">{creditText}{creditText && seatText ? " · " : ""}{seatText && <span className={`font-medium ${tone}`}>{seatText}</span>}{typeof gpa === "number" ? <span className="text-[#315c43]"> · {t.sortGpaShort} {gpa.toFixed(2)}</span> : null}{fit ? <span className={`block font-medium ${fit.fit ? "text-[#367047]" : fit.tba ? "text-[#595959]" : "text-[#c4122a]"}`}>{fit.fit ? t.fitSome.replace("{n}", String(fit.fit)) : fit.tba ? t.fitTba : t.fitNone}</span> : null}</span>;
}
