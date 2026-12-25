"use client";

import Link from "next/link";
import "./home.css";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useDocumentLanguage } from "@/lib/document-language";
import { readLanguage, readSavedState, writeSavedState } from "@/lib/saved-state";
import { CONTACT_EMAIL } from "@/lib/site-config";
import { openFeedback } from "@/lib/feedback";
import { SEAT_CHECK_MINUTES } from "@/lib/seat-cadence";
import homeReviews from "@/data/home-reviews.json";
import { isDemo } from "@/lib/demo";
import { readRegistrationDay, savedReminder } from "@/lib/registration-day";
import { RegistrationCountdown } from "@/app/components/registration-countdown";
import { RoadmapSketch } from "@/app/components/roadmap-sketch";
import { TimetableSketch } from "@/app/components/timetable-sketch";
import { SiteHeader } from "@/app/components/site-header";

type Language = "en" | "zh";

// Small line icons for the steps and the tool cards.
const ICONS: Record<string, ReactNode> = {
  cap: <><path d="M1 6 8 2.5 15 6 8 9.5Z M4 8v3.5q4 3 8 0V8 M15 6v5"/></>,
  play: <><circle cx="8" cy="8" r="6.5"/><path d="m6.5 5 4.5 3-4.5 3Z" fill="currentColor" stroke="none"/></>,
  search: <><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></>,
  calendar: <><rect x="2.5" y="3.5" width="11" height="10" rx="2" /><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" /></>,
  bell: <><path d="M4 11V7a4 4 0 0 1 8 0v4l1.2 1.5H2.8z" /><path d="M6.5 14a1.5 1.5 0 0 0 3 0" /></>,
  audit: <><rect x="3.5" y="2.5" width="9" height="11.5" rx="1.5" /><path d="M6 2.5h4v2H6zM6 9.2l1.5 1.5 2.8-3" /></>,
  door: <><path d="M9.5 2.5h3v11h-3" /><path d="M2.5 8h7M7 5.5 9.5 8 7 10.5" /></>,
  gauge: <><path d="M2.5 11.5a5.5 5.5 0 1 1 11 0" /><path d="M8 11.5l2.6-3.6" /></>,
  grades: <><path d="M2 2v12h12M5 10V8m4 2V4m4 6V6"/></>,
  layers: <><path d="m8 2.5 5.5 3L8 8.5l-5.5-3z" /><path d="m2.5 8.5 5.5 3 5.5-3" /></>,
  pin: <><path d="M8 14s4.5-4.2 4.5-7.5a4.5 4.5 0 0 0-9 0C3.5 9.8 8 14 8 14z" /><circle cx="8" cy="6.5" r="1.6" /></>,
  more: <><path d="M6 4.5h7.5M6 8h7.5M6 11.5h7.5" /><path d="M2.5 4.5h.5M2.5 8h.5M2.5 11.5h.5" /></>,
  check: <path d="m3.5 8.5 3 3 6-7" />,
};
const Icon = ({ name, className = "h-4 w-4" }: { name: string; className?: string }) => <svg aria-hidden="true" viewBox="0 0 16 16" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{ICONS[name]}</svg>;
const iconTile = "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#eeeeee] text-[#315c43]";
const card = "flex gap-3 rounded-2xl border border-[#e2e2e2] bg-white p-4 sm:flex-col sm:p-5";

// "Between classes, find a room": a way into /rooms, with how many rooms are free right now. The count is asked
// for only once the card scrolls into view, so the home page itself loads nothing extra.
function RoomsCard({ t }: { t: { roomsTitle: string; roomsBody: string; roomsLive: (rooms: number, buildings: number) => string; roomsButton: string } }) {
  const [now, setNow] = useState<{ show: boolean; rooms: number; buildings: number } | null>(null);
  const element = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const target = element.current;
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      void fetch("/api/rooms/now").then((response) => response.ok ? response.json() as Promise<{ show: boolean; rooms: number; buildings: number }> : null).then(setNow).catch(() => undefined);
    }, { rootMargin: "200px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);
  return <Link href="/rooms" className={`group ${card} hover:border-[#8c8c8c] lg:col-span-2`}>
    <span className={iconTile}><Icon name="pin" /></span>
    <span ref={element} className="min-w-0">
      <span className="block font-semibold text-[#1f1f1f]">{t.roomsTitle}</span>
      <span className="mt-1 block leading-6 text-[#595959]">{t.roomsBody}</span>
      {now?.show && now.rooms > 0 && <span className="mt-1.5 flex items-center gap-2 text-xs font-semibold text-[#404040]"><span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-[#3f9b6e]" />{t.roomsLive(now.rooms, now.buildings)}</span>}
      <span className="mt-2 block text-sm font-semibold text-[#c4122a] group-hover:underline">{t.roomsButton}</span>
    </span>
  </Link>;
}

// The planner used to live at "/", so links already sent out (QR-code posters aside, which carry only ?ref=)
// can still point here with planner parameters: a sample (?demo=1), a seat alert (?opening=), a course
// (?course=), Gen Ed categories (?gened=) or a plan moved from another device (#move=). Those go straight on to
// /plan, before the home page renders.
const PLANNER_PARAMS = ["demo", "opening", "course", "gened"];
if (typeof window !== "undefined") {
  const params = new URLSearchParams(window.location.search);
  if (PLANNER_PARAMS.some((key) => params.has(key)) || window.location.hash.startsWith("#move=")) {
    window.location.replace("/plan" + window.location.search + window.location.hash);
  }
}

const copy = {
  en: {
    eyebrow: "University of Maryland",
    title: "Your semester,", emphasis: "your way.",
    lead: "Find UMD courses, build a conflict-free schedule around your life, and get email alerts when seats open.",
    start: "Start planning", continue: "Continue planning", sample: "Try a sample",
    startNote: "Free to use", account: "No account needed",
    stepsTitle: "How it works",
    steps: [
      ["search", "Find your courses", "Search by course or instructor. Compare open seats, reviews and average GPAs."],
      ["calendar", "Build your schedule", "Set aside time for work or clubs and compare schedules that fit."],
      ["bell", "Track open seats", "Watch a full section and get an email when a spot opens up."],
    ],
    roadmapEyebrow: "Four-year plan", roadmapTitle: "Map your path to graduation",
    roadmapLead: "Lay out every term from now to graduation. Credits, prerequisites, Gen Eds and your major are checked as you go.",
    roadmapPoints: [
      "Your major, line by line: Computer Science by the department's own rules, and 100+ other majors from the catalog.",
      "Upload your degree audit, and what it says is unfinished is matched against the terms ahead.",
      "Print it as the department's graduation plan form, ready for your advisor.",
    ],
    roadmapCta: "Open the 4-year plan",
    reviewsTitle: "What students say about these classes", nextReviews: "More reviews", pause: "Pause", play: "Play",
    reviewsLead: "Reviews from PlanetTerp. Select a course to read more about it.",
    whyTitle: "More planning tools",
    why: [
      ["audit", "Can you take it?", "Prerequisites and credit rules checked against your degree audit, read in your browser.", "/audit", "Check your audit"],
      ["door", "Can you get in?", "Courses still full after registration in recent terms, so you line up backups early.", "/hard-courses", "See the hardest courses"],
      ["gauge", "Will it be too much?", "A workload estimate from each course's historical GPA, and your hours in class each day.", "/plan", "Build a schedule"],
      ["grades", "What grades do you need?", "Compare GPA forecasts, see which grades matter most and plan for graduation.", "/gpa", "GPA calculator"],
      ["layers", "Minor or double major?", "What already counts, what is left, and how much it overlaps with your major.", "/minor", "Explore minors"],
    ],
    roomsTitle: "Between classes, find a room", roomsBody: "Check nearby classrooms for listed classes and events. Confirm access when you arrive.",
    roomsLive: (rooms: number, buildings: number) => `Right now ${rooms} classrooms in ${buildings} buildings have no class.`, roomsButton: "Find an empty room",
    extrasTitle: "Also included",
    extras: ["Plan A and Plan B for each term", "Export to Apple or Google Calendar, or print", "\"My week\" on your phone, even offline", "Share a schedule with a link", "Your plan on every device once you sign in", "English and 中文"],
    footer: "TerpPlan is an independent student project, not affiliated with the University of Maryland. Always confirm sections and register in Testudo.",
    contact: "Feedback or ideas:", feedbackButton: "Send feedback", orEmail: "or email",
    closing: "Registration is coming. Have a backup plan ready.",
    registrationDay: "Registration day", sampleTag: " (sample)", registrationOpen: "Open your section numbers and backups",
    faqTitle: "Questions",
    faq: [
      ["Is TerpPlan official?", "No. It is an independent project by UMD students, not affiliated with the university. You still register in Testudo, and Testudo is the final word on sections, times and seats."],
      ["Does it cost anything?", "No. TerpPlan is free, and you can plan without an account."],
      ["Which majors does the four-year plan check?", "Computer Science is checked against the department's own rules, with its four specializations and the LEP benchmarks. Other majors are checked against the course lists in the undergraduate catalog, and rules the catalog writes only in words are shown for you to check. Upload your degree audit to match any major's unfinished requirements as well."],
      ["Can I give the printout to my advisor?", "Yes. Print or save the four-year plan as a PDF: it is laid out like the department's graduation plan form, in English, with the Gen Ed table and a summary of your major's requirements. It is a planning aid; your advisor and your uAchieve audit have the final word."],
      ["Where is my plan stored?", "In your browser. If you sign in with your email, your plan, preferences and courses taken are also kept in your account so they open on your other devices; you can delete that copy. Degree audit PDFs are read in your browser and never uploaded."],
      ["How fresh are the seat counts?", `With seat emails on, watched sections are checked about every ${SEAT_CHECK_MINUTES} minutes, sometimes later at busy times. While the planner is open it reads seats at most once a minute. A seat can fill again before you see it, so register right away.`],
      ["Where does the course data come from?", "Courses, sections and seats come from UMD's Schedule of Classes (Testudo) and umd.io. Instructor ratings, reviews and average GPAs come from PlanetTerp."],
      ["Are the empty rooms accurate?", "A room on the empty-room page has no class scheduled at that time, from this term's Testudo schedule. It can still be used for an exam, a review session or an event, and some rooms are locked outside class hours, so treat it as a good place to look, not a booking."],
      ["Is there a Chinese version?", "Yes. Switch to 中文 at the top of any page."],
    ] as Array<[string, string]>,
  },
  zh: {
    eyebrow: "马里兰大学 · UMD",
    title: "下学期的课表，", emphasis: "按你的节奏排",
    lead: "查课程、比老师，排出一份避开打工和社团时间的课表。满员的班次有空位时，还能收到邮件提醒。",
    start: "开始排课", continue: "继续排课", sample: "试用示例课表",
    startNote: "免费使用", account: "无需注册",
    stepsTitle: "如何使用",
    steps: [
      ["search", "查找课程", "按课号、课名或老师搜索，对比余位、评价和往年平均 GPA。"],
      ["calendar", "安排课表", "留出打工和社团活动的时间，对比几份没有时间冲突的方案。"],
      ["bell", "订阅余位提醒", "关注已满员的班次，有空位时就能收到邮件提醒。"],
    ],
    roadmapEyebrow: "四年规划", roadmapTitle: "从下学期排到毕业",
    roadmapLead: "把到毕业的每个学期都排出来，学分、先修、Gen Ed 和专业要求边排边检查。",
    roadmapPoints: [
      "专业要求逐项检查：计算机科学按系里的规则，另外 100 多个专业按 catalog。",
      "上传 degree audit，自动对照审计里还没完成的要求。",
      "一键打印成系里的毕业规划表（Graduation Plan），直接交给 advisor。",
    ],
    roadmapCta: "打开四年规划",
    reviewsTitle: "同学怎么评价这些课", nextReviews: "下一组评价", pause: "暂停滚动", play: "继续滚动",
    reviewsLead: "评价来自 PlanetTerp，点击课程即可查看更多评价。",
    whyTitle: "更多选课工具",
    why: [
      ["audit", "能不能上？", "对照学位审计检查先修课和学分要求，PDF 只在你的浏览器里读取。", "/audit", "查看学位审计"],
      ["door", "抢不抢得到？", "最近几个学期注册后仍满员的课，提前准备备选和余位提醒。", "/hard-courses", "看最难抢的课"],
      ["gauge", "会不会太累？", "按往年平均 GPA 估算学期负担，还能看每天要上几小时课。", "/plan", "去排课"],
      ["grades", "这学期要拿多少分？", "试算学期 GPA，看哪门课提分最有用，倒推毕业所需成绩。", "/gpa", "打开 GPA 计算器"],
      ["layers", "修辅修 / 双专业？", "已修的课能算进去多少、还差什么、和主修重合多少。", "/minor", "评估辅修"],
    ],
    roomsTitle: "课间去哪自习？", roomsBody: "按课表和已知预约找附近的自习教室，到场前请核实开放情况。",
    roomsLive: (rooms: number, buildings: number) => `现在有 ${buildings} 栋楼的 ${rooms} 间教室没有排课。`, roomsButton: "找空教室",
    extrasTitle: "还有这些",
    extras: ["每学期两个方案（A / B）", "导出到苹果或谷歌日历，或打印", "手机上的“我的一周”，离线也能看", "用链接分享课表", "登录后所有设备看到同一份方案", "中文和 English"],
    footer: "TerpPlan 是学生独立开发的项目，与马里兰大学没有隶属关系。班次以 Testudo 为准，并在 Testudo 完成注册。",
    contact: "反馈和建议：", feedbackButton: "写反馈", orEmail: "或发邮件到",
    closing: "下学期选课前，先排好一份备选方案。",
    registrationDay: "选课当天", sampleTag: "（示例）", registrationOpen: "打开课号、班号和备选清单",
    faqTitle: "常见问题",
    faq: [
      ["TerpPlan 是官方的吗？", "不是。这是 UMD 学生做的独立项目，与学校没有隶属关系。最终仍要在 Testudo 注册，班次、时间和余位以 Testudo 为准。"],
      ["要钱吗？", "不要，完全免费，不注册账号也能排课。"],
      ["四年规划能检查哪些专业？", "计算机科学按系里的规则逐条检查，包括四个方向和 LEP Benchmark；其他专业按本科 catalog 列出的课程检查，catalog 只用文字描述的要求会列出来让你自己核对。上传 degree audit 后，任何专业都能对照审计里还没完成的要求。"],
      ["打印版能直接交给 advisor 吗？", "可以。四年规划可以打印或存成 PDF，按系里毕业规划表（Graduation Plan）的格式排版，英文，附 Gen Ed 表和专业要求摘要。它是规划工具，最终以 advisor 和 uAchieve 审计为准。"],
      ["我的数据存在哪？", "默认存在你的浏览器里。用邮箱登录后，方案、偏好和已修课程也会保存到账号，换设备登录就能看到，你也可以删除这份副本。学位审计 PDF 只在你的浏览器里读取，不会上传。"],
      ["余位多久更新一次？", `开通邮件提醒后，关注的班次大约每 ${SEAT_CHECK_MINUTES} 分钟检查一次，高峰时可能更晚。排课页打开时，最多每分钟读取一次余位。空位可能很快又被抢走，收到提醒请尽快注册。`],
      ["课程数据从哪来？", "课程、班次和余位来自 UMD 官方课表（Testudo）和 umd.io；老师评分、评论和平均 GPA 来自 PlanetTerp。"],
      ["空教室准吗？", "列出的教室只表示这个时段没有排课（根据 Testudo 本学期的课表）。它仍可能被考试、习题课或活动占用，有些教室课后会上锁，所以把它当作“值得去看看”的地方，而不是预约。"],
      ["有中文吗？", "有，在任意页面右上角切换。"],
    ] as Array<[string, string]>,
  },
} as const;

// One scrollable set for every screen size. Shuffle after hydration to keep server and client markup consistent.
type HomeReview = { course: string; rating: number; excerpt: string };
const REVIEWS = (homeReviews as { reviews: HomeReview[] }).reviews;

function ReviewCard({ review, duplicate }: { review: HomeReview; duplicate: boolean }) {
  return <a aria-hidden={duplicate || undefined} tabIndex={duplicate ? -1 : undefined} href={`https://planetterp.com/course/${review.course}`} target="_blank" rel="noreferrer"
    className="flex flex-col justify-between rounded-2xl border border-[#e2e2e2] bg-white p-5 hover:border-[#8c8c8c]">
    <p lang="en" className="leading-6 text-[#404040]">“{review.excerpt}”</p>
    <p className="mt-3 flex items-center justify-between gap-2 text-xs text-[#595959]">
      <span className="font-semibold text-[#404040]">{review.course}</span>
      <span className="shrink-0 tracking-wider" aria-label={`${review.rating} / 5`}><span className="text-[#d4a300]">{"★".repeat(review.rating)}</span><span className="text-[#d4d4d4]">{"★".repeat(5 - review.rating)}</span></span>
    </p>
  </a>;
}

function ReviewStream({ t }: { t: { reviewsTitle: string; reviewsLead: string; nextReviews: string; pause: string; play: string } }) {
  const row = useRef<HTMLDivElement>(null);
  const [order, setOrder] = useState(REVIEWS);
  useEffect(() => {
    // A new mix each visit, shuffled after the first render so the server and client HTML match.
    const shuffled = [...REVIEWS];
    for (let index = shuffled.length - 1; index > 0; index -= 1) { const other = Math.floor(Math.random() * (index + 1)); [shuffled[index], shuffled[other]] = [shuffled[other]!, shuffled[index]!]; }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrder(shuffled);
  }, []);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setPaused(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const list = row.current;
    if (!list || paused) return;
    let frame = 0, previous = 0, fraction = 0;
    let distance = 0;
    const measure = () => {
      const first = list.children[0] as HTMLElement;
      const repeat = list.children[12] as HTMLElement;
      distance = repeat.offsetLeft - first.offsetLeft;
    };
    const resize = new ResizeObserver(measure);
    resize.observe(list);
    measure();
    const canHover = window.matchMedia("(hover: hover)");
    const move = (time: number) => {
      frame = requestAnimationFrame(move);
      const elapsed = previous ? Math.min(64, time - previous) : 0;
      previous = time;
      if (!distance || list.matches(":focus-within") || (canHover.matches && list.matches(":hover"))) return;
      fraction += elapsed * .027;
      if (fraction < 1) return;
      list.scrollLeft = (list.scrollLeft + Math.floor(fraction)) % distance;
      fraction %= 1;
    };
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      previous = 0;
      if (entry?.isIntersecting) frame = requestAnimationFrame(move);
    });
    observer.observe(list);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); resize.disconnect(); };
  }, [paused, order]);
  const moreReviews = () => {
    setOrder(current => [...current.slice(12), ...current.slice(0, 12)]);
    row.current?.scrollTo({ left: 0 });
  };
  return <section aria-labelledby="reviews-title" className="mx-auto max-w-[76rem] px-5 py-12 sm:px-8">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 id="reviews-title" className="font-serif text-3xl">{t.reviewsTitle}</h2>
        <p className="mt-2 leading-6 text-[#595959]">{t.reviewsLead}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="home-button home-demo" onClick={() => setPaused(!paused)} aria-controls="home-reviews">
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d={paused ? "M3 1 14 8 3 15Z" : "M3 2h3v12H3zM10 2h3v12h-3z"} /></svg>
          {paused ? t.play : t.pause}
        </button>
        <button type="button" onClick={moreReviews} className="home-button home-demo">{t.nextReviews}</button>
      </div>
    </div>
    <div ref={row} id="home-reviews" className="review-row" onTouchStart={() => setPaused(true)} onWheel={event => { if (event.deltaX) setPaused(true); }}>
      {[...order.slice(0, 12), ...order.slice(0, 3)].map((review, i) => <ReviewCard key={i} review={review} duplicate={i >= 12} />)}
    </div>
  </section>;
}

export default function Home() {
  const [language, setLanguage] = useState<Language>("en");
  useDocumentLanguage(language);
  const [hasPlan, setHasPlan] = useState(false);
  const [sample, setSample] = useState(false);
  // Shown only to students whose planner saved a registration-day list (and their own registration time).
  const [registration, setRegistration] = useState<{ date: string; time: string } | null>(null);
  const t = copy[language];

  useEffect(() => {
    // Read after the first render, so the server and client HTML match.
    const saved = readSavedState();
    /* eslint-disable react-hooks/set-state-in-effect */
    setLanguage(readLanguage(saved));
    setSample(isDemo());
    setHasPlan(Object.values(saved.plans).some((courses) => courses.length > 0));
    const day = readRegistrationDay();
    if (day?.courses.length) setRegistration(savedReminder(day.termName));
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const switchLanguage = () => { const next = language === "en" ? "zh" : "en"; setLanguage(next); writeSavedState({ language: next }); };
  const primary = "home-button home-primary";

  return <main className="tp-home min-h-screen text-[#1f1f1f]" lang={language}>
    <SiteHeader language={language} onLanguage={switchLanguage} actions={
      <Link href="/plan" className="home-button home-header-link">{hasPlan ? t.continue : t.start}</Link>
    } />

    <section className="home-hero" aria-labelledby="home-title">
      <div className="hero-grid">
        <div className="hero-copy">
          {registration && <Link href="/register" className="mb-5 block rounded-xl border border-[#d4d4d4] bg-[#eeeeee] px-4 py-3 hover:border-[#8c8c8c]">
            <span className="block text-sm font-semibold">{t.registrationDay}{sample && t.sampleTag}</span>
            {registration.date && registration.time && <RegistrationCountdown date={registration.date} time={registration.time} language={language} />}
            <span className="text-sm font-semibold text-[#c4122a]">{t.registrationOpen}</span>
          </Link>}
          <p className="hero-school"><Icon name="cap" className="size-5" />{t.eyebrow}</p>
          <h1 id="home-title">{t.title} <em>{t.emphasis}</em></h1>
          <p className="hero-lead">{t.lead}</p>
          <div className="hero-links">
            <Link href="/plan" className={primary}><Icon name="calendar" className="size-5" />{hasPlan ? t.continue : t.start}</Link>
            {/* A full page load lets the sample initialize before reading the local plan. */}
            <a href="/plan?demo=1" className="home-button home-demo"><Icon name="play" className="size-5" />{t.sample}</a>
          </div>
          <p className="hero-note"><Icon name="check" />{t.startNote}<span aria-hidden="true">·</span>{t.account}<span aria-hidden="true">·</span><Link href="/gpa" className="inline-flex min-h-10 items-center font-semibold text-[#a50f22] hover:underline">{language==="zh" ? "GPA 计算器" : "GPA calculator"} ↗</Link></p>
        </div>
        <TimetableSketch language={language} />
      </div>
    </section>

    <section aria-labelledby="steps-title" className="home-steps">
      <h2 id="steps-title" className="sr-only">{t.stepsTitle}</h2>
      <ol>{t.steps.map(([icon, title, body]) => <li key={icon}>
        <span className="step-icon"><Icon name={icon} className="size-6" /></span>
        <div><h3>{title}</h3><p>{body}</p></div>
      </li>)}</ol>
    </section>

    {/* The four-year plan: every term to graduation, checked against the major and the degree audit. */}
    <section aria-labelledby="roadmap-title" className="border-y border-[#e2e2e2] bg-[#fafafa]">
      <div className="mx-auto grid max-w-[76rem] items-center gap-10 px-5 py-14 sm:px-8 lg:grid-cols-[1fr_1.05fr]">
        <div>
          <p className="text-xs font-semibold  text-[#c4122a]">{t.roadmapEyebrow}</p>
          <h2 id="roadmap-title" className="mt-3 max-w-xl whitespace-pre-line text-balance font-serif text-3xl leading-tight sm:text-4xl">{t.roadmapTitle}</h2>
          <p className="mt-4 max-w-xl text-base leading-7 text-[#595959]">{t.roadmapLead}</p>
          <ul className="mt-5 max-w-xl space-y-3">{t.roadmapPoints.map((point) => <li key={point} className="flex gap-3 leading-6 text-[#404040]">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#eeeeee] text-[#315c43]"><Icon name="check" className="h-3 w-3" /></span>{point}
          </li>)}</ul>
          <Link href="/roadmap" className={`mt-7 ${primary}`}>{t.roadmapCta}</Link>
        </div>
        <RoadmapSketch language={language} />
      </div>
    </section>

    <ReviewStream t={t} />

    <section className="mx-auto max-w-[76rem] px-5 pb-12 sm:px-8">
      <h2 className="font-serif text-3xl">{t.whyTitle}</h2>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-6">
        {t.why.map(([icon, title, body, href, link]) => <Link key={title} href={href} className={`group ${card} hover:border-[#8c8c8c] lg:col-span-2`}>
          <span className={iconTile}><Icon name={icon} /></span>
          <span className="min-w-0">
            <span className="block font-semibold text-[#1f1f1f]">{title}</span>
            <span className="mt-1 block leading-6 text-[#595959]">{body}</span>
            <span className="mt-2 block text-sm font-semibold text-[#c4122a] group-hover:underline">{link}</span>
          </span>
        </Link>)}
        <RoomsCard t={t} />
      </div>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-3">
        <h3 className="flex shrink-0 items-center gap-2 text-xs font-semibold  text-[#595959] sm:pt-1.5"><Icon name="more" className="h-3.5 w-3.5 text-[#595959]" />{t.extrasTitle}</h3>
        <ul className="flex flex-wrap gap-2">{t.extras.map((item) => <li key={item} className="rounded-full border border-[#e2e2e2] bg-white px-3 py-1.5 text-xs text-[#595959]">{item}</li>)}</ul>
      </div>
      <h2 className="mt-12 font-serif text-3xl">{t.faqTitle}</h2>
      <div className="mt-4 divide-y divide-[#e2e2e2] rounded-2xl border border-[#e2e2e2] bg-white">{t.faq.map(([question, answer]) => <details key={question} className="group px-5 py-4">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-[#1f1f1f]">{question}<span aria-hidden="true" className="text-[#595959] transition-transform group-open:rotate-45">+</span></summary>
        <p className="mt-2 leading-6 text-[#595959]">{answer}</p>
      </details>)}</div>
      <div className="mt-12 flex flex-col items-start gap-4 rounded-2xl bg-[#1f1f1f] p-6 text-white sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <p className="font-serif text-2xl">{t.closing}</p>
        <Link href="/plan" className="inline-flex shrink-0 items-center rounded-xl bg-white px-5 py-3 text-sm font-semibold text-[#404040] hover:bg-[#eeeeee]">{hasPlan ? t.continue : t.start}</Link>
      </div>
    </section>

    <footer className="border-t border-[#e2e2e2]"><div className="mx-auto max-w-[76rem] px-5 py-6 text-xs leading-5 text-[#595959] sm:px-8">
      <p>{t.footer}</p>
      <p className="mt-1">{t.contact} <button type="button" onClick={() => openFeedback({ kind: "idea" })} className="-my-1 py-1 font-medium text-[#c4122a] hover:underline">{t.feedbackButton}</button> {t.orEmail} <a href={`mailto:${CONTACT_EMAIL}`} className="py-[5px] font-medium text-[#c4122a] hover:underline">{CONTACT_EMAIL}</a></p>
    </div></footer>
  </main>;
}
