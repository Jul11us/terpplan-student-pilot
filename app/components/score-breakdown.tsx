import { formatScore } from "@/lib/score-display";
import type { ScheduleOption } from "@/lib/planner";
import { copy, fill, type Language } from "@/app/components/schedule-copy";

// The parts of one option's score, as the planner computed them; they add up to the score shown.
export function ScoreBreakdown({ option, language }: { option: ScheduleOption; language: Language }) {
  const t = copy[language];
  const parts = (option.scoreParts ?? []).filter((part) => part.key === "base" || part.key === "rating" || Math.abs(part.points) >= 0.005);
  const signed = (value: number) => (value < 0 ? "−" : "+") + Math.abs(value).toFixed(2);
  return <div className="mt-3 rounded-lg border border-[#e2e2e2] bg-white/80 p-3 text-xs leading-5 text-[#595959]">
    <p className="font-semibold text-[#404040]">{t.scoreHow}</p>
    <ul className="mt-1">{parts.map((part) => <li key={part.key} className="flex justify-between gap-3"><span>{fill(t.scorePart[part.key], { count: part.count ?? 0, time: part.at ?? "" })}</span><span className="tabular-nums">{signed(part.points)}</span></li>)}</ul>
    <p className="mt-1 flex justify-between gap-3 border-t border-[#e2e2e2] pt-1 font-semibold text-[#404040]"><span>{t.scoreTotal}</span><span className="tabular-nums">{formatScore(option.score)}</span></p>
    <p className="mt-1 text-[#595959]">{t.scoreNote}</p>
  </div>;
}
