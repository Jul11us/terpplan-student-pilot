"use client";

// On a course's page: the seats open right now in the term being registered for, and one button to be
// emailed when a seat opens in any of its sections. A signed-in student is watching after that one click;
// anyone else finishes on the planner, which has the sign-in and remembers which sections were asked for.

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { SeatSummary } from "@/lib/seat-summary";
import { formatTermName } from "@/lib/seat-trends";
import { countUse } from "@/lib/usage";
import { MAX_WATCH_SECTIONS, watchableSections, watchHandoff } from "@/lib/course-watch";

type Language = "en" | "zh";

const copy = {
  en: {
    now: "{term}, right now", loading: "Reading seats…", failed: "Seats for {term} could not be read just now.", noSections: "No sections are listed for {term} yet.",
    open: "{open} of {n} sections have open seats ({seats} seats)", full: "All {n} sections are full", unknown: "{n} sections, seat counts not listed",
    watch: "Email me when a seat opens", watching: "✓ Watching all {n} sections", saving: "Saving…",
    signedOut: "You sign in with your email on the next page; the sections are remembered.", openNow: "There are seats now, so you can go straight to the planner.",
    tooMany: "{n} sections is more than one watch can hold (20). Pick the ones you want in the planner →", sections: "See the sections →",
    saved: "Watching {n} sections. TerpPlan emails you when one opens.", manage: "Manage seat alerts →",
    limit: "You are already watching the most courses allowed (10 courses, 40 sections). Remove one first.", gone: "These sections changed just now. Reload the page and try again.", error: "Could not save the watch. Try again shortly.",
  },
  zh: {
    now: "{term} · 现在", loading: "正在读取余位…", failed: "暂时读不到 {term} 的余位。", noSections: "{term} 还没有列出班次。",
    open: "{n} 个班里 {open} 个有空位（共 {seats} 个空位）", full: "{n} 个班全部坐满", unknown: "{n} 个班，没有列出余位",
    watch: "有空位时发邮件提醒我", watching: "✓ 已关注全部 {n} 个班", saving: "正在保存…",
    signedOut: "下一步在排课页用邮箱登录，要关注的班会替你记着。", openNow: "现在就有空位，可以直接去排课。",
    tooMany: "这门课有 {n} 个班，超过一次能关注的数量（20 个）。到排课页挑要关注的班 →", sections: "看具体班次 →",
    saved: "已关注 {n} 个班，有空位时会发邮件给你。", manage: "管理余位提醒 →",
    limit: "你关注的课已经到上限（10 门课、40 个班次），请先移除一些。", gone: "这些班次刚刚有变化，刷新页面再试一次。", error: "没能保存，请稍后再试。",
  },
} as const;

const fill = (template: string, values: Record<string, string | number>) => template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));

export function CourseSeatWatch({ courseId, term, language }: { courseId: string; term: string; language: Language }) {
  const t = copy[language];
  const router = useRouter();
  const [seats, setSeats] = useState<SeatSummary | "failed" | null>(null);
  // null until /api/watches has answered; `watched` holds this term's watched section ids.
  const [account, setAccount] = useState<{ signedIn: boolean; watched: string[] } | null>(null);
  const [status, setStatus] = useState<"" | "saving" | "saved" | "limit" | "gone" | "error">("");

  useEffect(() => {
    let active = true;
    fetch(`/api/seats?term=${encodeURIComponent(term)}&ids=${encodeURIComponent(courseId)}`)
      .then(async (response) => response.ok ? ((await response.json()) as { seats?: Record<string, SeatSummary> }).seats?.[courseId] ?? "failed" as const : "failed" as const)
      .catch(() => "failed" as const)
      .then((value) => { if (active) setSeats(value); });
    fetch("/api/watches")
      .then(async (response) => response.ok ? (await response.json()) as { authenticated?: boolean; watches?: Array<{ term: string; sectionId: string }> } : null)
      .catch(() => null)
      .then((payload) => { if (active && payload) setAccount({ signedIn: payload.authenticated === true, watched: (payload.watches ?? []).filter((watch) => watch.term === term).map((watch) => watch.sectionId) }); });
    return () => { active = false; };
  }, [courseId, term]);

  const termName = formatTermName(term, language);
  const planHref = `/plan?course=${courseId}`;
  const box = "mt-2 rounded-2xl border border-[#e0ddd5] bg-white p-4";
  const heading = <p className="text-xs font-semibold text-[#48534f]">{fill(t.now, { term: termName })}</p>;
  if (!seats) return <div className={box}>{heading}<p className="mt-1.5 text-sm text-[#5d6561]">{t.loading}</p></div>;
  if (seats === "failed") return <div className={box}>{heading}<p className="mt-1.5 text-sm text-[#5d6561]">{fill(t.failed, { term: termName })} <a href={planHref} className="font-semibold text-[#a34a39] hover:underline">{t.sections}</a></p></div>;
  if (!seats.sections) return <div className={box}>{heading}<p className="mt-1.5 text-sm text-[#5d6561]">{fill(t.noSections, { term: termName })}</p></div>;

  const ids = watchableSections(courseId, seats.slots ?? []);
  const allFull = seats.openSections === 0 && seats.unknownSections === 0;
  const line = seats.openSections > 0 ? fill(t.open, { n: seats.sections, open: seats.openSections, seats: seats.openSeats })
    : allFull ? fill(t.full, { n: seats.sections }) : fill(t.unknown, { n: seats.sections });
  const watchingAll = ids.length > 0 && ids.every((id) => account?.watched.includes(id));
  const handoff = watchHandoff(courseId, term);

  const watch = async () => {
    // Signed out: the planner has the sign-in form, and watches the sections once it is done.
    if (account && !account.signedIn) { router.push(handoff); return; }
    setStatus("saving");
    try {
      const response = await fetch("/api/watches", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ courseId, term, sectionIds: ids }) });
      if (response.status === 401) { router.push(handoff); return; }
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { code?: string } | null;
        setStatus(payload?.code === "watchLimit" ? "limit" : response.status === 404 ? "gone" : "error");
        return;
      }
      setAccount((current) => ({ signedIn: true, watched: [...new Set([...(current?.watched ?? []), ...ids])] }));
      setStatus("saved");
      countUse("alert");
    } catch { setStatus("error"); }
  };

  return <div className={`${box} ${allFull ? "!border-[#e6cfc8] !bg-[#fdf6f4]" : ""}`}>
    {heading}
    <p className={`mt-1.5 text-sm font-medium ${allFull ? "text-[#8f4538]" : "text-[#24312d]"}`}>{line} <a href={planHref} className="ml-1 whitespace-nowrap text-xs font-semibold text-[#a34a39] hover:underline">{t.sections}</a></p>
    {ids.length > MAX_WATCH_SECTIONS
      ? <a href={planHref} className="mt-3 inline-block text-xs font-semibold text-[#a34a39] hover:underline">{fill(t.tooMany, { n: ids.length })}</a>
      : ids.length > 0 && <div className="mt-3">
        <button type="button" onClick={() => void watch()} disabled={watchingAll || status === "saving"} className={`rounded-lg px-4 py-2.5 text-xs font-semibold disabled:cursor-default ${watchingAll ? "bg-[#eaf4ec] text-[#367047]" : "bg-[#273c38] text-white hover:bg-[#1d2d2a] disabled:opacity-60"}`}>
          {watchingAll ? fill(t.watching, { n: ids.length }) : status === "saving" ? t.saving : t.watch}
        </button>
        <div aria-live="polite" className="mt-2 text-[11px] leading-5 text-[#646c68]">
          {status === "saved" ? <p className="text-[#367047]">{fill(t.saved, { n: ids.length })} <a href="/plan?step=watch" className="font-semibold text-[#a34a39] hover:underline">{t.manage}</a></p>
            : status === "limit" || status === "gone" || status === "error" ? <p role="alert" className="text-[#8f4538]">{t[status]}{status === "limit" ? <> <a href="/plan?step=watch" className="font-semibold text-[#a34a39] hover:underline">{t.manage}</a></> : null}</p>
            : watchingAll ? <a href="/plan?step=watch" className="font-semibold text-[#a34a39] hover:underline">{t.manage}</a>
            : <p>{seats.openSections > 0 ? t.openNow + " " : ""}{account && !account.signedIn ? t.signedOut : ""}</p>}
        </div>
      </div>}
  </div>;
}
