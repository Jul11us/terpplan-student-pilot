import { leaveDemo } from "@/lib/demo";

export const DEMO_COPY = {
  en: {
    title: "You are trying a sample plan",
    body: "A sophomore's spring plan: 4 courses (14 credits), a campus job Tuesday and Thursday 1–4pm, MATH140 and CMSC131 already done. Change anything; your own plan is kept aside and comes back when you leave.",
    steps: ["These are the schedules built from this sample course list", "Change a preference (no Friday classes, a longer shift) and see what changes", "Click a class in the timetable to swap sections", "Open Watch seats to see why COMM107 is worth a seat alert"],
    schedule: "View schedules", leave: "Leave sample", details: "About this sample",
    short: "Try changes freely; your own plan is kept aside.",
  },
  zh: {
    title: "你正在试用示例课表",
    body: "一位大二学生的春季计划：4 门课（14 学分），周二、周四下午 1–4 点要打工，已修 MATH140 和 CMSC131。可以随便改，你自己的课表已经单独保存好，退出示例后就会回来。",
    steps: ["这就是按示例课程排好的方案", "改一个偏好（比如周五不上课、打工时间更长），看看结果怎么变", "点课表里的一门课换班次", "打开“关注余位”，看看为什么 COMM107 值得开余位提醒"],
    schedule: "查看课表", leave: "退出示例", details: "示例说明",
    short: "示例可以随便改，你自己的课表保持原样。",
  },
} as const;

export function DemoBanner({ language, onSchedule }: { language: "en" | "zh"; onSchedule: () => void }) {
  const t = DEMO_COPY[language];
  return <div role="region" aria-label={t.title} className="border-b border-[#ecd67a] bg-[#fff8d9]"><div className="mx-auto max-w-[76rem] px-5 py-3 sm:px-8">
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[#574400]">{t.title}</p>
        <p className="mt-0.5 text-xs leading-5 text-[#665000]">{t.short}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button type="button" onClick={onSchedule} className="rounded-lg bg-[#e21833] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#b5122b]">{t.schedule}</button>
        <button type="button" onClick={leaveDemo} className="rounded-lg border border-[#d4a300] bg-white px-3 py-1.5 text-xs font-semibold text-[#574400] hover:bg-[#fafafa]">{t.leave}</button>
      </div>
    </div>
    <details className="mt-1.5 text-xs text-[#665000]">
      <summary className="w-fit cursor-pointer py-1 font-semibold">{t.details}</summary>
      <p className="mt-1 max-w-3xl leading-5">{t.body}</p>
      <ol className="mt-2 grid gap-x-5 gap-y-1 text-xs text-[#574400] sm:grid-cols-2">{t.steps.map((step, index) => <li key={step} className="flex gap-1.5"><span className="font-semibold">{index + 1}.</span><span>{step}</span></li>)}</ol>
    </details>
  </div></div>;
}
