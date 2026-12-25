"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ReferenceSchedule } from "@/app/components/gened-finder";
import RegistrationChecklist from "@/app/components/registration-checklist";
import PlanComparison from "@/app/components/plan-comparison";
import { buildIcs, type IcsMeeting } from "@/lib/ics";
import { reportDetails } from "@/lib/report-link";
import { openFeedback } from "@/lib/feedback";
import { roomLabel } from "@/lib/room";
import { TERM_CALENDARS } from "@/lib/term-calendar";
import { parseSavedState, readSavedState, STORAGE_KEY, writeOptionChoice, writeSavedState, type SavedPlanCourse } from "@/lib/saved-state";
import { storageKey } from "@/lib/demo";
import { formatSeatReadTime } from "@/lib/seat-time";
import { clock24, isAsyncOnline, meetingDays as dayNames, meetingMinutes as minutes } from "@/lib/meeting-time";
import { buildingFor, CAMPUS_AREA_KEYS, mapsUrl, tightWalks } from "@/lib/campus-walk";
import ProfessorDetailCard from "@/app/components/professor-card";
import { optionHighlights } from "@/lib/option-highlights";
import { optionKey, OPTION_SORTS, sortOptions, type OptionSort } from "@/lib/option-sort";
import "./schedule-results.css";
import { OptionComparison } from "./option-comparison";
import { ToolIcon } from "./tool-heading";
import { coursePalette, duration, sectionChanges } from "@/lib/schedule-overview";
import { oneCourseChanges, optionRisks, shortClock, shortDuration } from "@/lib/schedule-decisions";
import { formatScore } from "@/lib/score-display";
import { PRESET_KEYS, presetActive, togglePreset, type PresetFields, type PresetKey } from "@/lib/schedule-presets";
import { planKey } from "@/lib/plan-key";
import { optionSectionIds, savedOptionSections } from "@/lib/option-choice";
import { commitCurrentOption, optionCommitKey, optionSelection, requestPreferences, storedOptionContext, type OptionPreview } from "@/lib/option-confirmation";
import { sharePath } from "@/lib/shared-schedule";
import ScheduleDestinations, {type WeekUndo} from "./schedule-destinations";
import type { BusyBlock } from "@/lib/personal-schedule";
import type { SectionPreferences } from "@/lib/section-preferences";
import type { CourseTeacher, ScheduleOption, ScheduledSection, PlanDiagnosis, PlanRepair, SimilarReason, WaitlistOutcome } from "@/lib/planner";
import { normalizeProfessorName } from "@/lib/professor-name";
import { gpaTimeoutText, PersonalSchedule, repairText, ScheduleRecovery, SectionSwap, SimilarOptions } from "@/app/components/schedule-tools";
import { SeasonNote, useOfferingSeasons } from "@/app/components/season-note";
import { FillRiskNote, useFillRisks } from "@/app/components/fill-risk-note";
import { PrintSchedule, printHint } from "@/app/components/print-sheet";
import { WorkloadCard } from "@/app/components/workload-card";
import { ShareImage } from "@/app/components/share-image";
import { FinalExamsCard } from "@/app/components/final-exams-card";
import { examCoursesFromSections } from "@/lib/final-exams";
import { CreditMeter, WeekLoadChart } from "@/app/components/plan-insights";
import type { CreditMeter as CreditMeterData } from "@/lib/plan-credits";
import { countUse } from "@/lib/usage";
export type { ScheduledSection } from "@/lib/planner";

type Language = "en" | "zh";
type PlanCourse = SavedPlanCourse;
// Mirrors PlanWarning in lib/planner.ts.
type PlanWarning = { code: string; courseId?: string; sectionId?: string; count?: number; checkedAt?: string };

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const copy = {
  en: {
    courses: "Courses in this plan", addCourse: "Add a course from search to generate options.", remove: "Remove", instructorTba: "Instructor TBA",
    generate: "Generate schedules", generating: "Finding conflict-free schedules…", preferences: "Schedule preferences",
    earliest: "Earliest class start", excluded: "Avoid these days", window: "Preferred time window",
    start: "From", end: "To", strict: "Keep every class inside this window", options: "Top schedule options",
    ranking: "The first option has the best overall score. The others are picked to differ from it where possible: fewer days, a later start, an earlier finish, shorter gaps or classes at other hours, for a slightly lower score. Scores come from instructor ratings, early starts and walks between buildings. Breaks between classes do not lower the score. Options with full sections come last; with the same score, less walking and waiting between classes comes first.",
    scoreHow: "How this score is built", scoreTotal: "Score", scoreNote: "Higher is better. The score only compares these options with each other.",
    scorePart: { base: "Starting points", rating: "Average instructor rating", gpa: "Average GPA instructors gave (±0.2 per 0.1 from 3.0)", longWalks: "Walks over 10 min ({count} extra min a week × −0.10)", early: "Classes before {time} ({count} × −0.70)", unknown: "Unknown times or unrated instructors ({count} × −0.35)", window: "Time outside your preferred window ({count} min)", full: "Full sections ({count} × −2.50)", walks: "Hard-to-reach classes ({count} a week)", days: "Days on campus ({count} × −1.20)", walkTime: "Walking between buildings ({count} min a week × −0.025)" },
    highlight: { noRush: "No tight walks", rating: "Top rating", days: "Fewest days", gaps: "Shortest gaps", lateStart: "Latest start", earlyEnd: "Earliest finish", window: "Best time fit", balanced: "Best balance", onlyOne: "Only match", nearby: "Least walking" },
    option: "Option", score: "Score", rating: "Instructor rating", gaps: "Between-class gaps", days: "Campus days", firstClass: "earliest class",
    sortLabel: "Order",
    presetsTitle: "Quick setups",
    presetsNote: "Each button fills in the preferences below, so you can adjust or undo any part of it. Tap again to turn it off.",
    preset: { noFriday: "No Friday classes", noEarly: "No classes before 10am", noEvening: "Nothing after 5pm", fewerDays: "Fewest days on campus", nearby: "Keep classes close together" },
    presetHint: {
      noFriday: "Adds Friday to the days to avoid. Sections that meet on Friday are left out.",
      noEarly: "Sets the earliest class start to 10:00. Sections starting earlier are left out.",
      noEvening: "Keeps every class inside 8:00–17:00. Sections that run past 5pm are left out.",
      fewerDays: "Ranks schedules that fit into fewer days higher. It does not leave any section out.",
      nearby: "Ranks schedules with less walking between buildings higher. It does not leave any section out.",
    },
    preferFewerDays: "Prefer fewer days on campus (ranking only, no section is left out)",
    preferNearby: "Prefer less walking between buildings (ranking only, no section is left out)",
    areasTitle: "Parts of campus to stay in",
    areasNote: "With none ticked, classes anywhere on campus are used. Ticking some leaves out sections that meet elsewhere; online classes and rooms with no listed building are always kept.",
    area: { engineering: "Engineering & sciences", north: "North campus", mall: "McKeldin Mall & libraries", south: "South campus", west: "West campus" },
    areaExample: { engineering: "Iribe, Kim, Chemistry, Math", north: "Public Health, the hill, recreation", mall: "Tydings, McKeldin, St. John, Union", south: "Van Munching, Architecture, LeFrak", west: "UMUC, Knight Hall" },
    walkWeek: "Walking between classes", perWeek: "a week",
    areasLabel: "Campus areas",
    sortedNote: "Same options, in the order you chose. Options without a value for it come last.",
    optionSort: { best: "Best overall", fewestDays: "Fewest days on campus", latestStart: "Latest first class", fewestGaps: "Fewest gaps", highestRating: "Highest instructor rating", leastWalking: "Least walking" },
    openOnly: "Only use sections with confirmed open seats", preferGpa: "Prefer instructors who give higher grades (PlanetTerp average GPA in the course)", avgGpa: "Avg GPA", fullIn: "Full", seatsUnknown: "Seats unknown", full: "Full", seat: "seat open", seatsOpen: "seats open", waitlisted: "{n} waitlisted", holdfiled: "{n} on hold file", noWaitlist: "nobody waitlisted yet",
    waitlistCourse: "Course allowed to use a waitlist", waitlistDefault: "Use regular seat preferences", waitlistRule: "Only {course} may use a full section. Every other course must have a confirmed open seat.", waitlistCandidate: "Waitlist backup", checkTestudo: "Check waitlist availability in Testudo",
    waitlistOutcome: { shown: "The option tagged “Waitlist backup” below uses a full section of {course}.", noFull: "No section of {course} is full right now, so the options are the same as without this.", noFit: "The full sections of {course} do not fit with your other courses or preferences, so no option uses one." },
    windowHint: "Classes outside this window lower the ranking; tick the box to exclude them.",
    oddTime: "{field} is set to {time}, which looks like a typo: UMD classes run between about 7am and 10pm.", clearTime: "Clear it",
    earlyLabel: "Early classes lose points if they start before", earlyOff: "Don't count early classes", earlyDefault: "(default)",
    earlyHint: "Each class that starts earlier costs 0.7 points. Pick an earlier time if you don't mind 8am classes.",
    resetPrefs: "Clear preferences", resetDone: "Preferences cleared.", undo: "Undo",
    resetHint: "Clears the preferences above. Your personal schedule and class buffer stay.",
    includeFc: "I'm in the Freshman Connection program (include FC sections)",
    exportCalendar: "Export to calendar (.ics)", saveTitle: "Save or share this schedule", saveHelp: "What each of these does",
    registerView: "Registration-day view ↗", registerHint: "Course and section numbers, each course's backups and a countdown on one page to keep next to Testudo. It is also linked at the top of the home page.",
    shareSchedule: "Copy share link", shareCopied: "Link copied", shareReady: "Share link", shareCopyFailed: "Copy the link below to share this schedule.",
    shareHint: "Anyone with this link can see these sections. Times and seats are refreshed when they open it. A friend who saved their own schedule for this term as My week can also compare the gaps in both timetables.",
    shareCompare: "Send it to a friend: once they save their own schedule for this term as My week, the link shows the gaps in both timetables and the sections you share.",
    exportHelp: "Apple Calendar / Outlook: open the downloaded file. Google Calendar: on a computer, Settings → Import & export → Import.",
    exportUnavailable: "Calendar export is not available for this term yet.",
    exportSkipped: "Left out (time TBA):",
    exportNote: "Regular class weeks only, without holidays or final exams. Confirm times and rooms in Testudo.",
    onlineAsync: "Online, no set time (not shown on the grid):", onlineNoTime: "Online · no set time",
    pickedTag: "Your pick",
    pickedGone: "Your previous sections ({ids}) could not be restored with the current courses and preferences. Your registration checklist and its registered marks are kept. Review a candidate below, then confirm your new pick.",
    checkingPick: "Checking your previous pick against the latest courses and preferences. Your registration checklist is kept while this is checked.",
    uncheckedPick: "Your previous pick could not be checked. Your registration checklist and its registered marks are kept; retry generation or adjust the preferences.",
    previewTag: "Preview", previewTitle: "Schedule preview · not confirmed", confirmReplacement: "Use this schedule",
    confirmHint: "This changes your plan only. Update your week or registration list separately under Save and share.",
    confirmationChanged: "The plan, preferences or pick changed in another page. Wait for the latest options and review them before confirming again.",
    confirmationUnavailable: "The browser could not read the latest saved plan. Keep this page open and retry before changing your pick.", reloadPlan: "Reload latest plan",
    incompleteTag: "Missing", incompleteTitle: "This schedule is incomplete",
    incompleteBody: "These courses could not be placed and are not in this schedule, its share link, calendar file, or registration checklist:",
    updating: "Updating options for your latest changes…", autoNote: "Options update automatically when you change courses or preferences.",
    staleOptions: "Your preferences changed since these options were generated. Generate again to apply them.",
    pinnedNote: "Sections you required are kept even when full, seats are unknown or they are Freshman Connection.",
    onlyInstructors: "Only", minutes: "min", credits: "credits", credit: "credit", lecture: "Lecture", discussion: "Discussion", lab: "Lab",
    // Short forms for the narrow timetable blocks.
    lectureShort: "LEC", discussionShort: "DIS", labShort: "LAB",
    select: "View this schedule", calendar: "Weekly timetable", unknown: "Times to confirm", noUnknown: "All meeting times are listed.", useWeek: "Use as my week", weekSaved: "Saved. Open My week →", weekHint: "My week lists each day's classes with building map links and works without internet; each term is kept on its own. You can add it to your phone's home screen.", reportSchedule: "Something wrong in this schedule (a time, room or map link)? Report it",
    noOptions: "No conflict-free schedule was found. Remove a preference or course and try again.",
    fit: "Preferred-window fit", warning: "Some meeting times are missing, so those sections cannot be fully checked.",
    loadError: "Schedule options could not be generated. Please try again.", invalidWindow: "Enter both ends of the preferred window, with the start before the end.", back: "← Back to course search",
    weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    teacherPick: "Instructor", teacherAny: "Any", teacherChoose: (n: number) => `Choose from ${n}`, teacherSections: (n: number) => `${n} ${n === 1 ? "section" : "sections"}`, teacherAllFull: "all full", teacherSomeFull: "{n} full", teacherGone: "no sections this term",
    teacherFullNote: "Every section taught by {names} is full right now, so these schedules use a full section and you would be on its waitlist.",
    pinned: "Required section", excludedSections: "Excluded sections", changeSections: "Change in course search",
    seatReadAt: "Seat data read", seatReadHint: "“Seat data read” is when TerpPlan read the source, not when UMD updated it.",
    tightWalks: "Hard-to-reach classes", times: "a week",
    prereqNeeds: "Prerequisite not met yet: {needs}",
    prefsSet: "{n} set", prefsShow: "Show all", prefsHide: "Hide",
    openMap: "Open in Google Maps", walkTitle: "Classes that may be hard to reach in time",
    walkLine: "{day}: {from} ({fromBuilding}) ends {end}, {to} ({toBuilding}) starts {start}. {gap} min between them, about {walk} min walk.",
    walkNote: "Walking time is a rough estimate from the distance between buildings (about 80 m a minute along paths), not a route. Tap a building in the timetable to see it on a map.",
  },
  zh: {
    courses: "待排课程", addCourse: "请先从找课中添加课程，再生成方案。", remove: "移除", instructorTba: "教师待定",
    generate: "生成排课方案", generating: "正在寻找无时间冲突的方案…", preferences: "排课偏好",
    earliest: "最早上课时间", excluded: "希望避开的日期", window: "偏好上课时间段",
    start: "开始", end: "结束", strict: "所有课程都必须在此时间段内", options: "推荐课表",
    ranking: "第一个是综合分最高的方案；另外两个在分数相差不大时，会尽量选到校天数更少、上课更晚、放学更早、空档更短，或上课时间明显不同的。综合分看教师评分、早课和换楼步行时间；课间休息不扣分，有已满班次的方案排在最后。分数相同时，走路和课间等待加起来少的在前。",
    scoreHow: "分数是怎么算的", scoreTotal: "综合分", scoreNote: "分数越高越好，只用来比较这几个方案。",
    scorePart: { base: "基础分", rating: "教师平均评分", gpa: "老师给出的平均 GPA（比 3.0 每高 / 低 0.1，加 / 减 0.2 分）", longWalks: "走路超过 10 分钟（每周多走 {count} 分钟 × −0.10）", early: "{time} 前的课（{count} 节 × −0.70）", unknown: "时间待定或没有评分的老师（{count} 项 × −0.35）", window: "超出时间偏好（{count} 分钟）", full: "已满班次（{count} 个 × −2.50）", walks: "课间来不及走（每周 {count} 处）", days: "到校天数（{count} 天 × −1.20）", walkTime: "楼之间的步行时间（每周 {count} 分钟 × −0.025）" },
    highlight: { noRush: "不用赶场换楼", rating: "教师评分最高", days: "到校天数最少", gaps: "课间空档最少", lateStart: "第一节课最晚", earlyEnd: "放学最早", window: "最符合时间偏好", balanced: "综合最均衡", onlyOne: "唯一能排下的方案", nearby: "课间步行最少" },
    option: "课表", score: "综合分", rating: "教师评分", gaps: "课间空档", days: "到校天数", firstClass: "最早上课",
    sortLabel: "排序",
    presetsTitle: "快捷设置",
    presetsNote: "每个按钮都会填进下面的偏好，你可以再逐项调整或撤销。再点一次即可关闭。",
    preset: { noFriday: "周五无课", noEarly: "上午 10 点前无课", noEvening: "下午 5 点后无课", fewerDays: "到校天数最少", nearby: "上课地点集中" },
    presetHint: {
      noFriday: "把周五加入“避开这些日期”，周五上课的班次会被排除。",
      noEarly: "把“最早上课时间”设为 10:00，更早开始的班次会被排除。",
      noEvening: "把所有课限制在 8:00–17:00，超过 17:00 的班次会被排除。",
      fewerDays: "让到校天数更少的方案排在前面，不会排除任何班次。",
      nearby: "让楼之间步行更少的方案排在前面，不会排除任何班次。",
    },
    preferFewerDays: "优先到校天数少的方案（只影响排序，不排除班次）",
    preferNearby: "优先楼之间步行少的方案（只影响排序，不排除班次）",
    areasTitle: "希望集中的校园区域",
    areasNote: "不勾选时使用全校的班次。勾选后，在其他区域上课的班次会被排除；线上课程和没有标注楼的教室始终保留。",
    area: { engineering: "工程与理科区", north: "北校区", mall: "McKeldin 草坪与图书馆", south: "南校区", west: "西校区" },
    areaExample: { engineering: "Iribe、Kim、化学楼、数学楼", north: "公共卫生、宿舍山、体育中心", mall: "Tydings、McKeldin、St. John、学生会", south: "Van Munching、建筑楼、LeFrak", west: "UMUC、Knight Hall" },
    walkWeek: "课间步行", perWeek: "每周",
    areasLabel: "校园区域",
    sortedNote: "方案不变，只是换了顺序。该指标没有数据的方案排在最后。",
    optionSort: { best: "综合最佳", fewestDays: "到校天数最少", latestStart: "第一节课最晚", fewestGaps: "课间空档最少", highestRating: "教师评分最高", leastWalking: "课间步行最少" },
    openOnly: "只使用确认有空位的班次", preferGpa: "优先选给分高的老师（按 PlanetTerp 上该课的平均 GPA）", avgGpa: "平均 GPA", fullIn: "已满", seatsUnknown: "余位未知", full: "已满", seat: "个空位", seatsOpen: "个空位", waitlisted: "候补 {n} 人", holdfiled: "Hold file {n} 人", noWaitlist: "还没有人候补",
    waitlistCourse: "允许候补的课程", waitlistDefault: "按常规余位偏好排课", waitlistRule: "仅 {course} 可以排入满班。其他课程必须有确认的空位。", waitlistCandidate: "候补备选 · 已满", checkTestudo: "去 Testudo 确认可否加入候补",
    waitlistOutcome: { shown: "下面标着“候补备选”的方案用的是 {course} 的满班。", noFull: "{course} 现在没有已满的班，所以方案和不设置时一样。", noFit: "{course} 的满班和其他课或你的偏好排不到一起，所以没有方案用到它。" },
    windowHint: "时间段外的课程会降低排名；勾选后会直接排除。",
    oddTime: "{field}设成了 {time}，看起来像输错了：UMD 的课一般在早上 7 点到晚上 10 点之间。", clearTime: "清除",
    earlyLabel: "几点前开始的课算早课并扣分", earlyOff: "早课不扣分", earlyDefault: "（默认）",
    earlyHint: "每节早课扣 0.7 分。不介意早八的话，可以选更早的时间。",
    resetPrefs: "清空偏好", resetDone: "偏好已清空。", undo: "撤销",
    resetHint: "清空上面的偏好设置，个人日程和课间缓冲不变。",
    includeFc: "我参加了 Freshman Connection 项目（包含 FC 班次）",
    exportCalendar: "导出到日历（.ics）", saveTitle: "保存和分享这份课表", saveHelp: "这几个按钮分别做什么",
    registerView: "选课当天页面 ↗", registerHint: "课号、班号、每门课的备选班次和倒计时都在一页，注册时开在 Testudo 旁边。首页顶部也有入口。",
    shareSchedule: "复制分享链接", shareCopied: "链接已复制", shareReady: "分享链接", shareCopyFailed: "请复制下方链接分享这个课表。",
    shareHint: "拿到链接的人可以查看这些班次；打开时会重新读取上课时间与余位。朋友把自己这学期的课表存为“我的一周”后，还能对比两份课表的空档。",
    shareCompare: "发给朋友：TA 把自己这学期的课表存为“我的一周”后，打开链接就能对比两份课表的空档，以及你们同一个班的课。",
    exportHelp: "Apple 日历 / Outlook：直接打开下载的文件。Google 日历：在电脑上进入 设置 → 导入和导出 → 导入。",
    exportUnavailable: "这个学期的校历还没配置，暂时无法导出。",
    exportSkipped: "未导出（时间待定）：",
    exportNote: "只包含正常上课周，已去掉假期，不含期末考试。请以 Testudo 的时间和教室为准。",
    onlineAsync: "线上、无固定时间（不显示在课表格子里）：", onlineNoTime: "线上 · 无固定时间",
    pickedTag: "你选的方案",
    pickedGone: "按当前课程和偏好，没能恢复原来的班次（{ids}）。原选课清单和已注册勾选已保留。请先查看下方候选，再确认选用哪份课表。",
    checkingPick: "正在按最新课程和偏好核对之前的选择。核对期间会保留原选课清单。",
    uncheckedPick: "暂时没能核对之前的选择，原选课清单和已注册勾选已保留。请重新生成或调整偏好。",
    previewTag: "预览", previewTitle: "课表预览 · 尚未确认", confirmReplacement: "选用这份课表",
    confirmHint: "确认只改变排课选择。更新周课表或选课清单，请前往“保存和分享”。",
    confirmationChanged: "方案、偏好或选择已在其他页面更新。请等待最新结果，查看后再确认。",
    confirmationUnavailable: "浏览器暂时无法读取最新保存的方案。请保持页面打开，重试后再选用课表。", reloadPlan: "重新载入最新方案",
    incompleteTag: "缺少", incompleteTitle: "这个方案不完整",
    incompleteBody: "下面这些课没能排进来，不在这个方案里，也不会出现在分享链接、日历文件和选课清单中：",
    updating: "正在根据最新的改动更新方案…", autoNote: "修改课程或排课偏好后，方案会自动更新。",
    staleOptions: "排课偏好在生成这些方案后改过了。请重新生成，新的偏好才会生效。",
    pinnedNote: "你指定的班次即使已满、余位未知或属于 FC，也会保留在方案里。",
    onlyInstructors: "只排", minutes: "分钟", credits: "学分", credit: "学分", lecture: "讲课", discussion: "讨论课", lab: "实验课",
    lectureShort: "讲课", discussionShort: "讨论课", labShort: "实验课",
    select: "查看此方案", calendar: "每周课表", unknown: "需要确认的时间", noUnknown: "所有班次均列出了上课时间。", useWeek: "设为我的一周", weekSaved: "已保存，打开“我的一周” →", weekHint: "“我的一周”按天列出每节课和楼的地图链接，没有网络也能看，每个学期分开保存。可以添加到手机主屏幕。", reportSchedule: "课表里有信息不对（时间、教室或地图链接）？告诉我们",
    noOptions: "没有找到无冲突方案。可以移除一项偏好或课程后重试。",
    fit: "符合时间偏好的比例", warning: "部分班次时间缺失，无法完整验证这些课程是否冲突。",
    loadError: "暂时无法生成排课方案，请重试。", invalidWindow: "请填写完整的偏好时间段，并确保开始时间早于结束时间。", back: "← 返回找课",
    weekdays: ["周一", "周二", "周三", "周四", "周五", "周六", "周日"],
    teacherPick: "任课老师", teacherAny: "不限", teacherChoose: (n: number) => `从 ${n} 位里选`, teacherSections: (n: number) => `${n} 个班`, teacherAllFull: "全满", teacherSomeFull: "{n} 个满", teacherGone: "这学期没有班",
    teacherFullNote: "{names} 的班现在都满了，所以排出来的方案用的是满班，需要候补。",
    pinned: "指定班次", excludedSections: "已排除班次", changeSections: "返回找课修改班次",
    seatReadAt: "余位数据读取于", seatReadHint: "“余位数据读取于”是 TerpPlan 读取数据的时间，不代表 UMD 更新数据的时间。",
    tightWalks: "课间来不及走", times: "处/周",
    prereqNeeds: "先修课还没满足：{needs}",
    prefsSet: "已设 {n} 项", prefsShow: "展开全部", prefsHide: "收起",
    openMap: "在 Google 地图中打开", walkTitle: "这些课之间可能来不及走过去",
    walkLine: "{day}：{from}（{fromBuilding}）{end} 下课，{to}（{toBuilding}）{start} 上课。课间 {gap} 分钟，步行约 {walk} 分钟。",
    walkNote: "步行时间是按楼与楼之间的距离粗略估算的（沿路约每分钟 80 米），不是实际路线。点课表里的教学楼可以在地图上查看。",
  },
} as const;

type Props = {
  courses: PlanCourse[];
  term: string;
  // English term name such as "Spring 2027", used for the calendar name and file name.
  termName: string;
  language: Language;
  onRemove: (courseId: string) => void;
  // Running credit total for the plan, before any option is generated.
  creditsLabel?: string;
  creditWarning?: string;
  creditMeter?: CreditMeterData | null;
  // Unmet prerequisites per course, already worded (empty when met or not checked).
  prereqNeeds?: Record<string, string[]>;
  // Where the student enters the courses they've taken, shown above the course list.
  takenEditor?: React.ReactNode;
  // The Plan A / Plan B switch, owned by the page.
  planSwitch?: React.ReactNode;
  otherPlanCourses?: SavedPlanCourse[];
  // Where the picked option is kept: this term and plan ("202701:A").
  choiceKey?: string;
  onBack: () => void;
  onUpdateCourse: (courseId: string, patch: Partial<PlanCourse>) => void;
  onWaitlistCourseChange: (courseId: string) => void;
  // Puts a course back at its place in the plan (undoing "remove this course" from a fix).
  onRestoreCourse?: (course: PlanCourse, index: number) => void;
  // Reports the option being viewed so the Gen Ed finder can check conflicts against it.
  onChosenChange?: (schedule: ReferenceSchedule | null) => void;
  // Reports the preferences that rule sections out, so the Gen Ed finder can follow them too.
  onPreferencesChange?: (preferences: SectionPreferences) => void;
};

// Day names as Testudo writes them, so meeting-time parsing reads personal commitments like classes.
const BUSY_DAY_CODES: Record<string, string> = { Mon: "M", Tue: "Tu", Wed: "W", Thu: "Th", Fri: "F", Sat: "Sa", Sun: "Su" };

export { dayNames, minutes };

export function displayClock(value: number, language: Language = "en") {
  if (language === "zh") return clock24(value);
  const hour = Math.floor(value / 60);
  return (hour % 12 || 12) + ":" + String(value % 60).padStart(2, "0") + (hour < 12 ? "am" : "pm");
}

// Hour lines on the timetable: "9am", "12pm". Short enough not to be cut off when text is enlarged.
function rangeTime(raw: string, language: Language) {
  const value = minutes(raw);
  return value === null ? raw : displayClock(value, language);
}

function hourLabel(value: number, language: Language) {
  if (language === "zh") return clock24(value);
  const hour = Math.floor(value / 60);
  return (hour % 12 || 12) + (hour < 12 || hour === 24 ? "am" : "pm");
}

function seatCount(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

function seatText(value: string | number | null | undefined, t: (typeof copy)[Language]) {
  const open = seatCount(value);
  if (open === null) return t.seatsUnknown;
  if (open === 0) return t.full;
  return open + " " + (open === 1 ? t.seat : t.seatsOpen);
}

function warningText(warning: PlanWarning, language: Language) {
  if (warning.code === "gpaLookupTimedOut") return gpaTimeoutText(language);
  const course = warning.courseId ?? "";
  const count = warning.count ?? 0;
  if (language === "zh") {
    switch (warning.code) {
      case "courseNotFound": return course + " 在本学期找不到。";
      case "noSectionsListed": return course + " 本学期没有开设班次。";
      case "sectionsSkipped": return course + "：有 " + count + " 个班次因课程数据缺少可用的班号而未纳入排课。";
      case "noValidSections": return course + " 本学期没有可用班号的班次。";
      case "courseLoadFailed": return course + " 加载失败，已从方案中略去。";
      case "earlierReading": return course + "：Testudo 暂时没有响应，这里用的是 " + (formatSeatReadTime(warning.checkedAt, "zh") || "之前") + " 读到的数据，余位可能已经变了。";
      case "ratingsLimited": return "有 " + count + " 位老师这次没查到评分，按教师评分的排序仅供参考。";
      case "noEligibleSections": return course + " 没有符合当前排课偏好的班次。";
      case "noSelectedInstructors": return course + " 本学期没有你选中的老师开的班次。";
      case "pinnedSectionUnavailable": return (warning.sectionId ?? course) + " 已不在本学期班次列表中，请重新指定。";
      case "pinnedSectionPreferenceConflict": return "你指定的 " + (warning.sectionId ?? course) + " 和你的日期或时间偏好冲突。请调整偏好或指定其他班次。";
      case "allSectionsExcluded": return course + " 的所有班次均被排除，请重新纳入至少一个班次。";
      case "someCoursesOmitted": return "部分课程无法排入，方案只包含有可选班次的课程。";
      case "noConflictFree": return "这些课程找不到没有时间冲突的组合。";
      case "searchLimit": return "搜索达到了安全上限。结果是已找到的最佳方案，但不保证是完整排名。";
      case "allOptionsFull": return "每个方案都至少包含一个已满的班次。可以关注这些班次的余位，或换其他课程。";
      case "tbaTimes": return "部分班次的上课时间待定或不完整，方案中可能仍有未能核实的时间冲突。";
    }
  }
  switch (warning.code) {
    case "courseNotFound": return course + " was not found for this term.";
    case "noSectionsListed": return course + " has no sections listed for this term.";
    case "sectionsSkipped": return course + ": " + count + (count === 1 ? " section was" : " sections were") + " left out because the course data did not include a usable section number.";
    case "noValidSections": return course + " has no sections with valid section IDs for this term.";
    case "courseLoadFailed": return course + " could not be loaded. It was left out of the options.";
    case "earlierReading": return course + ": Testudo is not responding right now, so this uses data read " + (formatSeatReadTime(warning.checkedAt, "en") || "earlier") + ". Seats may have changed since.";
    case "ratingsLimited": return count + (count === 1 ? " instructor's rating" : " instructors' ratings") + " couldn't be loaded this time, so rating-based ordering is approximate.";
    case "noEligibleSections": return course + " has no sections that satisfy the selected schedule preferences.";
    case "noSelectedInstructors": return course + " has no sections taught by the instructors you kept.";
    case "pinnedSectionUnavailable": return (warning.sectionId ?? course) + " is no longer listed for this term. Choose another required section.";
    case "pinnedSectionPreferenceConflict": return "Your required section " + (warning.sectionId ?? course) + " conflicts with your day or time preferences. Adjust your preferences or choose another section.";
    case "allSectionsExcluded": return "All sections of " + course + " are excluded. Allow at least one section.";
    case "someCoursesOmitted": return "Some requested courses could not be included; the options cover only courses with eligible sections.";
    case "noConflictFree": return "No conflict-free combination was found for these courses.";
    case "searchLimit": return "The search reached its safety limit. Results are the best options found, not a proven complete ranking.";
    case "allOptionsFull": return "Every option includes at least one full section. Watch those sections or try different courses.";
    case "tbaTimes": return "Some selected sections have TBA or incomplete meeting times; the schedule may still contain an unverified conflict.";
    default: return language === "zh" ? "排课时出现了一个问题。" : "Something needs attention in this schedule.";
  }
}

function meetingType(raw: string | null | undefined) {
  const type = raw?.trim().toLowerCase();
  if (type === "discussion") return "discussion";
  if (type === "lab") return "lab";
  if (!type || type === "lecture") return "lecture";
  return null;
}

// The parts of one option's score, as the planner computed them; they add up to the score shown.
function ScoreBreakdown({ option, language }: { option: ScheduleOption; language: Language }) {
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

const fill = (template: string, values: Record<string, string | number>) => template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));

// A meeting's room label; the building opens in Google Maps when TerpPlan knows where it is.
function RoomLink({ building, room, language, className = "" }: { building?: string | null; room?: string | null; language: Language; className?: string }) {
  const label = roomLabel(building, room, language);
  const place = /online|tba|tbd/i.test(label) ? null : buildingFor(building);
  if (!place) return <span className={className}>{label}</span>;
  return <a href={mapsUrl(place)} target="_blank" rel="noopener noreferrer" title={`${place.name} · ${copy[language].openMap}`} className={`pointer-events-auto relative z-10 underline decoration-dotted underline-offset-2 hover:text-[#c4122a] ${className}`}>{label}</a>;
}

export function WeeklyCalendar({ sections: courseSections, language, busyBlocks = [], onSelectSection, courseOrder }: { courseOrder?: string[]; sections: ScheduledSection[]; language: Language; busyBlocks?: BusyBlock[]; onSelectSection?: (section: ScheduledSection) => void }) {
  const t = copy[language];
  const personalIds = new Set(busyBlocks.map((block) => `personal-${block.id}`));
  const sections: ScheduledSection[] = [...courseSections, ...busyBlocks.map((block) => ({ course_id: `personal-${block.id}`, section_id: `personal-${block.id}`, course_title: block.label || (language === "zh" ? "固定日程" : "Commitment"), credits: null, instructorRatings: [], meetings: [{ days: block.days.join(" "), start_time: block.start, end_time: block.end }] }))];
  const knownStarts = sections.flatMap((section) => (section.meetings ?? []).flatMap((meeting) => minutes(meeting.start_time) === null ? [] : [minutes(meeting.start_time)!]));
  const knownEnds = sections.flatMap((section) => (section.meetings ?? []).flatMap((meeting) => minutes(meeting.end_time) === null ? [] : [minutes(meeting.end_time)!]));
  // The grid covers the hours that have classes (at least five), not a fixed 8am–10pm, so a schedule of
  // late-morning classes is not a short strip above a tall empty column.
  const firstMinute = knownStarts.length ? Math.floor(Math.min(...knownStarts) / 60) * 60 : 8 * 60;
  const lastMinute = Math.min(24 * 60, Math.max(firstMinute + 5 * 60, knownEnds.length ? Math.ceil(Math.max(...knownEnds) / 60) * 60 : 17 * 60));
  // Saturday and Sunday columns only when something meets then.
  const weekend = new Set(sections.flatMap((section) => (section.meetings ?? []).flatMap((meeting) => isAsyncOnline(meeting) ? [] : dayNames(meeting.days))));
  const gridDays = DAYS.filter((day) => (day !== "Sat" && day !== "Sun") || weekend.has(day));
  // 75px an hour, so a 50-minute class has room for its two lines even with enlarged text.
  const pixelsPerMinute = 1.25;
  const height = (lastMinute - firstMinute) * pixelsPerMinute;
  const unknown = new Set<string>();
  const online = new Set<string>();
  const walks = tightWalks(courseSections);
  for (const section of sections) if (!section.meetings?.length) unknown.add(section.section_id);
  const tones = coursePalette(courseOrder ?? courseSections.map(section => section.course_id));
  const colors = new Map(sections.map(section => [section.course_id, tones.get(section.course_id)?.[0] ?? "#eeeeee"]));
  const accent = (course: string) => tones.get(course)?.[1] ?? "#8c8c8c";
  const [mobileDay, setMobileDay] = useState("");
  const columnClass = "relative border-l border-[#e2e2e2] bg-[linear-gradient(to_bottom,transparent_74px,#e7e4dc_75px)] bg-[length:100%_75px]";
  // Phones show the week as a list by day; the 900px grid would need sideways scrolling there.
  const byDay = DAYS.map((day, dayIndex) => ({
    day,
    label: t.weekdays[dayIndex],
    items: sections.flatMap((section) => (section.meetings ?? []).flatMap((meeting, index) => {
      const start = minutes(meeting.start_time), end = minutes(meeting.end_time);
      if (isAsyncOnline(meeting) || start === null || end === null || end <= start || !dayNames(meeting.days).includes(day)) return [];
      const kind = meetingType(meeting.classtype);
      return [{ key: `${section.section_id}-${index}`, section, start, end, type: kind ? t[kind] : null, meeting }];
    })).sort((a, b) => a.start - b.start),
  })).filter((entry) => entry.items.length);
  const dayFilter = byDay.some(entry => entry.day === mobileDay) ? mobileDay : "";
  return <div className="weekly-calendar overflow-x-auto rounded-xl border border-[#e2e2e2] bg-white">
    {byDay.length > 1 && <div className="day-selector hidden" role="group" aria-label={language === "zh" ? "按天查看" : "Filter by day"}>
      <button type="button" aria-pressed={!dayFilter} onClick={() => setMobileDay("")}>{language === "zh" ? "全部" : "All"}</button>
      {byDay.map(entry => <button key={entry.day} type="button" aria-pressed={entry.day === dayFilter} onClick={() => setMobileDay(entry.day)}>{entry.label}</button>)}
    </div>}
    <div className="divide-y divide-[#eeeeee] sm:hidden">{byDay.filter(entry => !dayFilter || entry.day === dayFilter).map((entry) => <div key={entry.day} className="px-4 py-3">
      <p className="text-xs font-semibold tracking-wide text-[#595959]">{entry.label}</p>
      <div className="mt-2 space-y-2">{entry.items.map((item) => <div key={item.key} className="relative flex w-full gap-3 rounded-lg border border-[#eeeeee] p-2.5 text-left">
        {/* The whole card opens the section swap; the building is a separate link on top of it. */}
        <button type="button" disabled={!onSelectSection || personalIds.has(item.section.section_id)} onClick={() => onSelectSection?.(item.section)} aria-label={`${item.section.section_id} · ${displayClock(item.start, language)}–${displayClock(item.end, language)}`} className="absolute inset-0 rounded-lg enabled:hover:bg-[#f5f5f5]" />
        <span aria-hidden="true" className="pointer-events-none relative w-1 shrink-0 rounded-full" style={{ backgroundColor: accent(item.section.course_id) }} />
        <span className="pointer-events-none relative min-w-0 text-sm leading-5">
          <strong className="block text-[#1f1f1f]">{displayClock(item.start, language)}–{displayClock(item.end, language)}</strong>
          <span className="block text-[#595959]">{personalIds.has(item.section.section_id) ? item.section.course_title : item.section.section_id}{!personalIds.has(item.section.section_id) && item.type ? ` · ${item.type}` : ""}</span>
          {!personalIds.has(item.section.section_id) && <RoomLink building={item.meeting.building} room={item.meeting.room} language={language} className="block w-fit text-[#595959]" />}
        </span>
      </div>)}</div>
    </div>)}</div>
    <div className="hidden sm:grid" style={{ gridTemplateColumns: `58px repeat(${gridDays.length}, minmax(0, 1fr))`, minWidth: 58 + gridDays.length * 120 }}>
      <div className="sticky top-0 z-10 bg-white p-3 text-center text-xs text-[#595959]">ET</div>
      {gridDays.map((day) => <div key={day} className="sticky top-0 z-10 border-l border-[#e2e2e2] bg-white p-3 text-center text-xs font-semibold text-[#595959]">{t.weekdays[DAYS.indexOf(day)]}</div>)}
      <div className="relative" style={{ height }}>
        {/* Labels sit centred on their hour line, except the first and last, which would be half hidden under the day header or past the bottom edge. */}
        {Array.from({ length: (lastMinute - firstMinute) / 60 + 1 }, (_, index) => <span key={index} className={`absolute right-2 text-xs text-[#595959] ${index === 0 ? "translate-y-0.5" : index === (lastMinute - firstMinute) / 60 ? "-translate-y-full" : "-translate-y-1/2"}`} style={{ top: index * 60 * pixelsPerMinute }}>{hourLabel(firstMinute + index * 60, language)}</span>)}
      </div>
      {gridDays.map((day) => <div key={day} className={columnClass} style={{ height }}>
        {sections.flatMap((section) => (section.meetings ?? []).flatMap((meeting, index) => {
          const start = minutes(meeting.start_time);
          const end = minutes(meeting.end_time);
          const meetingDays = dayNames(meeting.days);
          if (isAsyncOnline(meeting)) { online.add(section.section_id); return []; }
          if (start === null || end === null || end <= start || !meetingDays.length) {
            unknown.add(section.section_id);
            return [];
          }
          if (!meetingDays.includes(day)) return [];
          const clippedStart = Math.max(start, firstMinute);
          const clippedEnd = Math.min(end, lastMinute);
          if (clippedEnd <= clippedStart) return [];
          const kind = meetingType(meeting.classtype);
          const shortType = kind ? t[`${kind}Short`] : null;
          const sectionNumber = section.section_id.slice(section.course_id.length + 1) || section.section_id;
          const room = roomLabel(meeting.building, meeting.room, language);
          const personal = personalIds.has(section.section_id);
          const title = (personal ? section.course_title : section.section_id) + " · " + displayClock(start, language) + "–" + displayClock(end, language) + (personal ? "" : " · " + room);
          return [<div key={section.section_id + "-" + day + "-" + index} className="class-block absolute inset-x-1 flex flex-col justify-center-safe overflow-hidden rounded-md border border-white/80 text-center text-xs leading-tight text-[#1f1f1f] shadow-sm" style={{ top: (clippedStart - firstMinute) * pixelsPerMinute, height: Math.max(30, (clippedEnd - clippedStart) * pixelsPerMinute), backgroundColor: colors.get(section.course_id), borderLeftColor: accent(section.course_id) }}>
            {/* The block opens the section swap; the building is a separate link on top of it. */}
            <button type="button" disabled={!onSelectSection || personal} onClick={() => onSelectSection?.(section)} title={title} aria-label={title} className="absolute inset-0 rounded-md enabled:hover:ring-2 enabled:hover:ring-inset enabled:hover:ring-[#8c8c8c]" />
            <div className="pointer-events-none relative px-1.5 py-1"><strong className="block truncate">{personal ? section.course_title : `${section.course_id} · ${sectionNumber}`}</strong>{/* Every block reads the same three lines: course, time, room · type. Enlarged text that does not fit
                loses the last line first (the room is also in the tooltip and the list below). */}<span className="block truncate">{displayClock(start, language)}–{displayClock(end, language)}</span>{!personal && <span className="block truncate"><RoomLink building={meeting.building} room={meeting.room} language={language} />{shortType ? " · " + shortType : ""}</span>}</div>
          </div>];
        }))}
      </div>)}
    </div>
    <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-[#e2e2e2] px-4 py-3 text-xs text-[#595959]">
      {[...colors].filter(([courseId]) => !personalIds.has(courseId)).map(([courseId]) => <span key={courseId} className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: accent(courseId) }} />{courseId}</span>)}
      {busyBlocks.length > 0 && <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm bg-[#e2e2e2]" />{language === "zh" ? "个人日程" : "Personal commitments"}</span>}
    </div>
    {unknown.size > 0 ? <p className="border-t border-[#e2e2e2] bg-[#fff8d9] px-4 py-3 text-xs text-[#665000]">{t.warning} {t.unknown}: {[...unknown].join(", ")}</p> : <p className="border-t border-[#e2e2e2] px-4 py-3 text-xs text-[#595959]">{t.noUnknown}</p>}
    {online.size > 0 && <p className="border-t border-[#e2e2e2] px-4 py-3 text-xs text-[#595959]">{t.onlineAsync} {[...online].join(", ")}</p>}
    {walks.length > 0 && <div className="border-t border-[#e2e2e2] bg-[#fff8d9] px-4 py-3 text-xs text-[#665000]">
      <p className="font-semibold">{t.walkTitle}</p>
      <ul className="mt-1 list-disc space-y-1 pl-4">{walks.map((walk) => <li key={walk.day + walk.from.sectionId + walk.to.sectionId}>{fill(t.walkLine, { day: t.weekdays[DAYS.indexOf(walk.day as (typeof DAYS)[number])] ?? walk.day, from: walk.from.sectionId, fromBuilding: walk.from.building, end: displayClock(walk.from.end, language), to: walk.to.sectionId, toBuilding: walk.to.building, start: displayClock(walk.to.start, language), gap: walk.gapMinutes, walk: walk.walkMinutes })}</li>)}</ul>
      <p className="mt-2 text-xs text-[#665000]">{t.walkNote}</p>
    </div>}
  </div>;
}

// `compact`: the button alone, for the planner's row of save and share buttons (its help is shown there).
export function CalendarExport({ sections, term, termName, language, incomplete, children, compact = false }: { sections: ScheduledSection[]; term: string; termName: string; language: Language; incomplete: boolean; children?: React.ReactNode; compact?: boolean }) {
  const t = copy[language];
  const calendar = TERM_CALENDARS[term];
  const [skipped, setSkipped] = useState<string[]>([]);

  const download = () => {
    if (!calendar) return;
    const meetings: IcsMeeting[] = [];
    const tba: string[] = [];
    for (const section of sections) {
      (section.meetings ?? []).forEach((meeting, index) => {
        const start = minutes(meeting.start_time), end = minutes(meeting.end_time), days = dayNames(meeting.days);
        // Asynchronous online work has no slot to put on a calendar and is not missing information.
        if (isAsyncOnline(meeting)) return;
        if (start === null || end === null || end <= start || !days.length) { tba.push(section.section_id); return; }
        const kind = meetingType(meeting.classtype);
        meetings.push({
          uid: `${term}-${section.section_id}-${index}@terpplan.com`,
          summary: `${section.course_id} ${kind ? t[kind] : ""}`.trim(),
          location: roomLabel(meeting.building, meeting.room, language),
          description: [`${section.section_id} · ${section.course_title}`, (section.instructors ?? []).join(", "), t.exportNote].filter(Boolean).join("\n"),
          days,
          start,
          end,
        });
      });
      if (!section.meetings?.length) tba.push(section.section_id);
    }
    setSkipped([...new Set(tba)]);
    const ics = buildIcs(meetings, calendar, `TerpPlan · ${termName}${incomplete ? (language === "zh" ? "（不完整）" : " (incomplete)") : ""}`);
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `terpplan-${termName.toLowerCase().replace(/\s+/g, "-")}.ics`;
    link.click(); countUse("calendar");
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const button = <button onClick={download} disabled={!calendar} className="rounded-lg bg-[#e21833] px-3 py-2 text-xs font-semibold text-white hover:bg-[#b5122b] disabled:opacity-50">{t.exportCalendar}</button>;
  // In a row of buttons, the notes go to their own line after the buttons.
  if (compact) return <>
    {button}
    {!calendar && <p className="order-last basis-full text-xs leading-5 text-[#595959]">{t.exportUnavailable}</p>}
    {skipped.length > 0 && <p className="order-last basis-full text-xs text-[#665000]">{t.exportSkipped} {skipped.join(", ")}</p>}
  </>;
  return <div className="mb-3 rounded-xl border border-[#e2e2e2] bg-white p-3 sm:p-4">
    <div className="flex flex-wrap items-center gap-3">
      {button}
      <p className="w-full text-xs leading-5 text-[#595959] sm:w-auto sm:min-w-0 sm:flex-1">{calendar ? t.exportHelp : t.exportUnavailable}</p>
    </div>
    {calendar && <p className="mt-2 text-xs leading-5 text-[#595959]">{t.exportNote}</p>}
    {skipped.length > 0 && <p className="mt-2 text-xs text-[#665000]">{t.exportSkipped} {skipped.join(", ")}</p>}
    {children && <div className="mt-3 border-t border-[#eeeeee] pt-3">{children}</div>}
  </div>;
}

export default function SchedulePlanner({ courses, term, termName, language, creditsLabel, creditWarning, creditMeter, prereqNeeds = {}, takenEditor, planSwitch, otherPlanCourses = [], choiceKey = `${term}:A`, onRemove, onBack, onChosenChange, onPreferencesChange, onUpdateCourse, onWaitlistCourseChange, onRestoreCourse }: Props) {
  const t = copy[language];
  // Who teaches each course in the term on screen, from the last runs (see "only this instructor" below).
  const [teachers, setTeachers] = useState<{ term: string; byCourse: Record<string, CourseTeacher[]> }>({ term: "", byCourse: {} });
  const [generated, setGenerated] = useState<{ requestKey: string; choiceKey: string; savedKey: string; prefsKey: string; options: ScheduleOption[]; warnings: PlanWarning[]; diagnostics?: PlanDiagnosis[]; repairs?: PlanRepair[]; waitlist?: WaitlistOutcome; similar?: SimilarReason }>({ requestKey: "", choiceKey: "", savedKey: "", prefsKey: "", options: [], warnings: [] });
  // The option picked for each term and plan, kept in saved state so a reload or new options bring it back.
  const [savedChoices, setSavedChoices] = useState(() => readSavedState().chosen ?? {});
  const [previewPick, setPreviewPick] = useState<OptionPreview | null>(null);
  const [confirmationError, setConfirmationError] = useState<{ context: string; message: string } | null>(null);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== storageKey(STORAGE_KEY)) return;
      setSavedChoices(readSavedState().chosen ?? {});
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const [comparePlan, setComparePlan] = useState<string | null>(null);
  const [baseline, setBaseline] = useState<Record<string,string>>({});
  const [compareWith,setCompareWith]=useState<Record<string,string>>({});
  const [changesOnly,setChangesOnly]=useState(true);
  const [weekUndo,setWeekUndo]=useState<WeekUndo|null>(null);
  const setTarget=(key:string)=>setCompareWith(old=>({...old,[choiceKey]:key}));
  const comparing = comparePlan === choiceKey;
  const setComparing = (on: boolean) => setComparePlan(on ? choiceKey : null);
  const [optionSort, setOptionSort] = useState<OptionSort>("best");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [shareCopied, setShareCopied] = useState(false);
  // This panel only mounts after the page has loaded in the browser, so it can read saved preferences directly.
  const [savedPreferences] = useState(() => readSavedState().preferences);
  const [excludedDays, setExcludedDays] = useState<string[]>(savedPreferences?.excludedDays ?? []);
  const [earliestStart, setEarliestStart] = useState(savedPreferences?.earliestStart ?? "");
  const [earlyBefore, setEarlyBefore] = useState(savedPreferences?.earlyBefore ?? "");
  const courseSeasons = useOfferingSeasons(courses.map((course) => course.courseId));
  const courseRisks = useFillRisks(courses.map((course) => course.courseId), term);
  const [windowStart, setWindowStart] = useState(savedPreferences?.windowStart ?? "");
  const [windowEnd, setWindowEnd] = useState(savedPreferences?.windowEnd ?? "");
  const [strictTime, setStrictTime] = useState(savedPreferences?.strictTime ?? false);
  const [openSeatsOnly, setOpenSeatsOnly] = useState(savedPreferences?.openSeatsOnly ?? false);
  const [preferGpa, setPreferGpa] = useState(savedPreferences?.preferGpa ?? false);
  const [preferFewerDays, setPreferFewerDays] = useState(savedPreferences?.preferFewerDays ?? false);
  const [preferNearbyClasses, setPreferNearbyClasses] = useState(savedPreferences?.preferNearbyClasses ?? false);
  const [campusAreas, setCampusAreas] = useState<string[]>(savedPreferences?.campusAreas ?? []);
  const [includeFreshmanConnection, setIncludeFreshmanConnection] = useState(savedPreferences?.includeFreshmanConnection ?? false);
  const [busyBlocks, setBusyBlocks] = useState<BusyBlock[]>(savedPreferences?.busyBlocks ?? []);
  const [bufferMinutes, setBufferMinutes] = useState(savedPreferences?.bufferMinutes ?? 0);
  // Phones show the preferences folded; this counts what is set, so a folded form still says something.
  // Folded by default; each browser remembers whether the student keeps it open.
  const [prefsOpen, setPrefsOpen] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (window.localStorage.getItem("terpplan:prefs-open") === "1") setPrefsOpen(true);
    } catch { /* storage blocked: stays folded */ }
  }, []);
  const togglePrefs = (open: boolean) => {
    setPrefsOpen(open);
    try { window.localStorage.setItem("terpplan:prefs-open", open ? "1" : "0"); } catch { /* not remembered */ }
  };
  const prefsSet = [earliestStart, earlyBefore, windowStart || windowEnd, excludedDays.length, openSeatsOnly, preferGpa, preferFewerDays, preferNearbyClasses, campusAreas.length, includeFreshmanConnection, busyBlocks.length, bufferMinutes].filter(Boolean).length;
  // The preferences form (not the personal schedule or buffer), so "Clear preferences" can reset and undo it.
  const formPrefs = { excludedDays, earliestStart, earlyBefore, windowStart, windowEnd, strictTime, openSeatsOnly, preferGpa, preferFewerDays, preferNearbyClasses, campusAreas, includeFreshmanConnection };
  const formPrefsSet = Object.values(formPrefs).some((value) => Array.isArray(value) ? value.length > 0 : Boolean(value));
  const [clearedPrefs, setClearedPrefs] = useState<typeof formPrefs | null>(null);
  const setFormPrefs = (value: typeof formPrefs) => {
    setExcludedDays(value.excludedDays); setEarliestStart(value.earliestStart); setEarlyBefore(value.earlyBefore); setWindowStart(value.windowStart); setWindowEnd(value.windowEnd); setStrictTime(value.strictTime);
    setOpenSeatsOnly(value.openSeatsOnly); setPreferGpa(value.preferGpa); setPreferFewerDays(value.preferFewerDays); setPreferNearbyClasses(value.preferNearbyClasses); setCampusAreas(value.campusAreas); setIncludeFreshmanConnection(value.includeFreshmanConnection);
  };
  const clearPrefs = () => {
    setClearedPrefs(formPrefs);
    setFormPrefs({ excludedDays: [], earliestStart: "", earlyBefore: "", windowStart: "", windowEnd: "", strictTime: false, openSeatsOnly: false, preferGpa: false, preferFewerDays: false, preferNearbyClasses: false, campusAreas: [], includeFreshmanConnection: false });
  };

  useEffect(() => {
    writeSavedState({ preferences: { excludedDays, earliestStart, earlyBefore, windowStart, windowEnd, strictTime, openSeatsOnly, preferGpa, preferFewerDays, preferNearbyClasses, campusAreas, includeFreshmanConnection, busyBlocks, bufferMinutes } });
  }, [excludedDays, earliestStart, earlyBefore, windowStart, windowEnd, strictTime, openSeatsOnly, preferGpa, preferFewerDays, preferNearbyClasses, campusAreas, includeFreshmanConnection, busyBlocks, bufferMinutes]);
  useEffect(() => {
    onPreferencesChange?.({ excludedDays, earliestStart, windowStart, windowEnd, strictTime, busyBlocks, campusAreas, bufferMinutes });
  }, [onPreferencesChange, excludedDays, earliestStart, windowStart, windowEnd, strictTime, busyBlocks, campusAreas, bufferMinutes]);
  // Results belong to the course list and term they were generated for; hide them once either changes.
  const requestKey = useMemo(() => planKey(courses, term), [courses, term]);
  // Preferences only mark results as out of date: the options stay visible with a notice to regenerate.
  const preferences = requestPreferences({ earliestStart, earlyBefore, excludedDays, windowStart, windowEnd, strictTime, openSeatsOnly, preferGpa, preferFewerDays, preferNearbyClasses, campusAreas, includeFreshmanConnection, busyBlocks, bufferMinutes });
  const prefsKey = JSON.stringify(preferences);
  const savedSectionIds = savedOptionSections(savedChoices[choiceKey], courses.map((course) => course.courseId));
  const savedKey = savedSectionIds.join("|");
  const waitlistCourseId = courses.find((course) => course.allowWaitlist)?.courseId;
  // "Only this instructor": the names kept for a course are the ones pressed; none pressed means anyone.
  const sameTeacher = (a: string, b: string) => normalizeProfessorName(a) === normalizeProfessorName(b);
  const toggleTeacher = (course: PlanCourse, name: string) => {
    const kept = course.instructors ?? [];
    const next = kept.some((item) => sameTeacher(item, name)) ? kept.filter((item) => !sameTeacher(item, name)) : [...kept, name];
    onUpdateCourse(course.courseId, { instructors: next.length ? next : undefined });
  };
  const scheduleRequest = { courseIds: courses.map((course) => course.courseId), term, preferences, waitlistCourseId,
    savedSectionIds,
    instructorFilters: Object.fromEntries(courses.filter((course) => course.instructors?.length).map((course) => [course.courseId, course.instructors])),
    sectionFilters: Object.fromEntries(courses.filter((course) => course.pinnedSectionId || course.excludedSectionIds?.length).map((course) => [course.courseId, { pinnedSectionId: course.pinnedSectionId, excludedSectionIds: course.excludedSectionIds }])) };
  const options = useMemo(() => generated.requestKey === requestKey && generated.choiceKey === choiceKey ? generated.options : [], [generated, requestKey, choiceKey]);
  const commitContext = { choiceKey, requestKey, prefsKey, savedIds: savedChoices[choiceKey] ?? [] };
  const commitContextKey = optionCommitKey(commitContext);
  const confirmationDomain = JSON.stringify([choiceKey, requestKey, prefsKey]);
  // Left to the React Compiler to memoize: `chosen` is one of `options` either way, so its identity is stable.
  const selection = optionSelection(options, savedChoices[choiceKey], courses.map((course) => course.courseId), commitContextKey, previewPick);
  const savedMatch = selection.match;
  // Reasons are worked out on the planner's own order (where the first option is the balanced one), then
  // looked up by option, so changing the sort never moves a reason onto a different schedule.
  const highlightFor = useMemo(() => new Map(optionHighlights(options).map((list, index) => [optionKey(options[index]), list])), [options]);
  const sortedOptions = useMemo(() => sortOptions(options, optionSort), [options, optionSort]);
  // The score details belong to the displayed option in this result set.
  const [scoreHelpFor, setScoreHelpFor] = useState<{ requestKey: string; key: string } | null>(null);
  const scoreHelp = scoreHelpFor?.requestKey === requestKey ? scoreHelpFor.key : null;
  const warnings = generated.requestKey === requestKey && generated.choiceKey === choiceKey ? generated.warnings : [];
  // Only for the options on screen, and only while they are for the course now chosen.
  const waitlistOutcome = generated.requestKey === requestKey && generated.choiceKey === choiceKey && generated.waitlist?.courseId === waitlistCourseId ? generated.waitlist?.status : undefined;

  const presetFields: PresetFields = { excludedDays, earliestStart, windowStart, windowEnd, strictTime, preferFewerDays, preferNearbyClasses };
  // A preset writes the same fields the form below writes, so the form always shows what is in effect.
  const applyPreset = (key: PresetKey) => {
    const patch = togglePreset(key, presetFields);
    if (patch.excludedDays !== undefined) setExcludedDays(patch.excludedDays);
    if (patch.earliestStart !== undefined) setEarliestStart(patch.earliestStart);
    if (patch.windowStart !== undefined) setWindowStart(patch.windowStart);
    if (patch.windowEnd !== undefined) setWindowEnd(patch.windowEnd);
    if (patch.strictTime !== undefined) setStrictTime(patch.strictTime);
    if (patch.preferFewerDays !== undefined) setPreferFewerDays(patch.preferFewerDays);
    if (patch.preferNearbyClasses !== undefined) setPreferNearbyClasses(patch.preferNearbyClasses);
  };

  const windowValid = !((windowStart || windowEnd || strictTime) && (!windowStart || !windowEnd || windowStart >= windowEnd));
  // Each run gets a number; a slower, older response is ignored so it cannot replace newer options.
  const generationSeq = useRef(0);
  const generate = async () => {
    if (!courses.length) return;
    if (!windowValid) {
      setError(t.invalidWindow);
      return;
    }
    const seq = ++generationSeq.current;
    setLoading(true);
    setError("");
    setGenerated((current) => ({ ...current, warnings: [] }));
    try {
      const response = await fetch("/api/schedules/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(scheduleRequest),
      });
      const payload = await response.json() as { error?: string; options?: ScheduleOption[]; warnings?: PlanWarning[]; diagnostics?: PlanDiagnosis[]; repairs?: PlanRepair[]; waitlist?: WaitlistOutcome; similar?: SimilarReason; teachers?: Record<string, CourseTeacher[]> };
      if (seq !== generationSeq.current) return;
      if (!response.ok) throw new Error(payload.error || t.loadError);
      // Kept across runs (a course that failed to load this time keeps its list), dropped when the term changes.
      if (payload.teachers) setTeachers((current) => ({ term, byCourse: { ...(current.term === term ? current.byCourse : {}), ...payload.teachers } }));
      setGenerated({ requestKey, choiceKey, savedKey, prefsKey, options: payload.options ?? [], warnings: payload.warnings ?? [], diagnostics: payload.diagnostics ?? [], repairs: payload.repairs ?? [], waitlist: payload.waitlist, similar: payload.similar });
      // How the run ended, for /admin: a full schedule, only options missing a course, or nothing that fits.
      if (payload.options?.length) {
        countUse("schedule");
        countUse(payload.options.some((option) => courses.every((course) => option.selectedSections.some((section) => section.course_id === course.courseId))) ? "complete" : "partial");
      } else countUse("noSolution");
      setShareUrl("");
      setShareCopied(false);
    } catch {
      if (seq !== generationSeq.current) return;
      countUse("loadFailed");
      setError(t.loadError);
      setGenerated({ requestKey, choiceKey, savedKey, prefsKey, options: [], warnings: [] });
    } finally {
      if (seq === generationSeq.current) setLoading(false);
    }
  };

  // Regenerate on its own shortly after the plan or preferences change (this panel stays mounted while hidden,
  // so edits made in course search update the options too). A failed run is recorded, so it does not retry in a loop.
  // Clicking an existing card needs no extra request. A different pick arriving from another tab does,
  // if this result set has not independently checked it yet. A/B requests stay separate even for identical courses.
  const upToDate = generated.requestKey === requestKey && generated.choiceKey === choiceKey && generated.prefsKey === prefsKey
    && (generated.savedKey === savedKey || !savedKey || Boolean(savedMatch.option));
  const generateRef = useRef(generate);
  useEffect(() => { generateRef.current = generate; });
  useEffect(() => {
    if (!courses.length || upToDate || !windowValid) return;
    const timer = window.setTimeout(() => void generateRef.current(), 600);
    return () => window.clearTimeout(timer);
  }, [courses.length, upToDate, windowValid, requestKey, choiceKey, prefsKey, savedKey]);

  // An unavailable saved pick leaves its replacement as a preview. Browsing those cards does not change
  // saved choices or the registration list until the student confirms a current candidate.
  const chosen = selection.option;
  const zh = language === "zh";
  const optionTitle = (option: ScheduleOption) => t.option + " " + (options.indexOf(option) + 1);
  const reference = options.find(o=>optionKey(o)===baseline[choiceKey]) ?? chosen;
  const compareTo = reference ? options.indexOf(reference)+1 : 0;
  const replacementRequired = selection.replacementRequired;
  const ready = upToDate && !loading && windowValid && !error;
  const canUseChosen = Boolean(chosen && ready && !replacementRequired);
  const pickedKey = savedMatch.option ? optionKey(savedMatch.option) : "";
  const commitOption = (option: ScheduleOption, checkedOptions = options) => {
    let latest: ReturnType<typeof parseSavedState> | null = null;
    if (replacementRequired) {
      try {
        latest = parseSavedState(JSON.parse(window.localStorage.getItem(storageKey(STORAGE_KEY)) ?? "null"));
      } catch {
        setConfirmationError({ context: confirmationDomain, message: t.confirmationUnavailable });
        return false;
      }
    }
    const committed = commitCurrentOption(option, checkedOptions, commitContext, latest ? storedOptionContext(latest, term) : null, Boolean(ready), (candidate) => {
      const next = writeOptionChoice(choiceKey, optionSectionIds(candidate), savedChoices);
      setSavedChoices(next); setPreviewPick(null); setConfirmationError(null);
      setShareUrl(""); setShareCopied(false); countUse("pick");
    }, replacementRequired);
    if (!committed && latest) {
      setSavedChoices(latest.chosen ?? {});
      setConfirmationError({ context: confirmationDomain, message: t.confirmationChanged });
    }
    return committed;
  };
  const pickOption = (option: ScheduleOption) => {
    if (!ready) return;
    if(reference && option!==chosen){
      // Keep the inspected pair together when the comparison panel reopens.
      const pinnedBase=optionKey(reference)===baseline[choiceKey];
      // When the pinned baseline itself is picked, keep the other column.
      if (!pinnedBase || reference!==option) setTarget(optionKey(pinnedBase ? option : reference));
    }
    if (replacementRequired) {
      setPreviewPick({ context: commitContextKey, sectionIds: optionSectionIds(option) });
      setConfirmationError(null); setShareUrl(""); setShareCopied(false);
    } else commitOption(option);
  };
  const prefsChanged = options.length > 0 && generated.prefsKey !== prefsKey;
  // Courses in the plan that an option could not place; an option missing any is incomplete.
  const missingFrom = (option: ScheduleOption) => courses.map((course) => course.courseId).filter((courseId) => !option.selectedSections.some((section) => section.course_id === courseId));
  const chosenMissing = chosen ? missingFrom(chosen) : [];
  const riskFor = (option: ScheduleOption) => optionRisks(option, term, prereqNeeds, zh);
  const risks = chosen ? riskFor(chosen) : null;
  const riskList = risks && (risks.notices.length > 0 || chosenMissing.length > 0) ? <div className="risk-strip">
    {!!chosenMissing.length && <strong>{zh?"未排入 ":"Not scheduled "}{chosenMissing.join(", ")}</strong>}
    {risks.notices.map(n => <span key={n}>{n}</span>)}
    {risks.exams > 0 && <a href="#plan-exams">{zh ? "核对考试时间" : "Review exams"} ↓</a>}
  </div> : null;
  const gpaLink = "/gpa?source=" + encodeURIComponent(choiceKey);
  const hasDiagnosis = generated.choiceKey === choiceKey && generated.requestKey === requestKey && !!generated.diagnostics?.length;
  const visibleWarnings = hasDiagnosis ? warnings.filter(w => !["noEligibleSections","someCoursesOmitted","noConflictFree"].includes(w.code)) : warnings;
  const primaryValue = (o: ScheduleOption) => {
    if (optionSort === "best") return formatScore(o.score);
    if (optionSort === "highestRating") return o.professorRating?.toFixed(2) ?? "—";
    if (missingFrom(o).length || o.unknownSectionIds.length) return "—";
    if (optionSort === "fewestDays") return String(o.campusDays.length);
    if (optionSort === "latestStart") return shortClock(o.earliestStart,zh);
    return shortDuration(optionSort === "fewestGaps" ? o.gapMinutes : o.walkMinutes,zh);
  };
  const primaryLabel = { best:t.score, highestRating:zh?"评分":"Rating", fewestDays:zh?"有课天数":"Days", latestStart:zh?"最早上课":"Start", fewestGaps:zh?"每周空档":"Gaps/wk", leastWalking:zh?"每周步行":"Walk/wk" }[optionSort];
  const sameValue = options.length>1 && new Set(options.map(primaryValue)).size === 1 && primaryValue(options[0]) !== "—";
  const jump = (id:string) => requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:"start"}));
  // The last fix applied from "What is blocking this schedule?", with what it changed, so it can be undone.
  const [undo, setUndo] = useState<{ label: string; restore: () => void } | null>(null);
  const pinned = Object.fromEntries(courses.map((course) => [course.courseId, course.pinnedSectionId]));
  const applyRepair = (repair: PlanRepair) => {
    generationSeq.current++;
    setShareUrl(""); setShareCopied(false);
    const before = { excludedDays, earliestStart, strictTime, bufferMinutes, busyBlocks, openSeatsOnly, campusAreas };
    const index = courses.findIndex((course) => course.courseId === repair.courseId);
    const course = courses[index];
    setUndo({ label: repairText(repair, busyBlocks, language, pinned), restore: () => {
      generationSeq.current++;
      setExcludedDays(before.excludedDays); setEarliestStart(before.earliestStart); setStrictTime(before.strictTime); setBufferMinutes(before.bufferMinutes);
      setBusyBlocks(before.busyBlocks); setOpenSeatsOnly(before.openSeatsOnly); setCampusAreas(before.campusAreas);
      if (course && repair.kind === "removeCourse") onRestoreCourse?.(course, index);
      else if (course) onUpdateCourse(course.courseId, { pinnedSectionId: course.pinnedSectionId, excludedSectionIds: course.excludedSectionIds, instructors: course.instructors });
    } });
    switch (repair.kind) {
      case "allowDay": setExcludedDays((current) => current.filter((day) => day !== repair.day)); break;
      case "clearEarliest": setEarliestStart(""); break;
      case "relaxWindow": setStrictTime(false); break;
      case "clearBuffer": setBufferMinutes(0); break;
      case "removeBlock": setBusyBlocks((current) => current.filter((block) => block.id !== repair.blockId)); break;
      case "allowFull": setOpenSeatsOnly(false); break;
      case "clearCampusAreas": setCampusAreas([]); break;
      // "Switch to section 0201": pin the section the preview showed, so the result is what was promised.
      case "unpin": onUpdateCourse(repair.courseId!, { pinnedSectionId: repair.preview?.find((item) => item.courseId === repair.courseId)?.sectionId }); break;
      case "resetFilters": onUpdateCourse(repair.courseId!, { pinnedSectionId: undefined, excludedSectionIds: [], instructors: undefined }); break;
      case "removeCourse": onRemove(repair.courseId!); break;
    }
  };
  const applySwap = (option: ScheduleOption, courseId: string) => {
    const replacement = option.selectedSections.find((section) => section.course_id === courseId);
    if (!replacement || !chosen || !canUseChosen || missingFrom(option).length) return;
    const originalIds = chosen.selectedSections.filter((section) => section.course_id !== courseId).map((section) => section.section_id).sort();
    const nextIds = option.selectedSections.filter((section) => section.course_id !== courseId).map((section) => section.section_id).sort();
    if (JSON.stringify(originalIds) !== JSON.stringify(nextIds)) return;
    if (!commitOption(option, [option])) return;
    generationSeq.current++;
    onUpdateCourse(courseId, { pinnedSectionId: replacement.section_id });
    const nextCourses = courses.map((course) => course.courseId === courseId ? { ...course, pinnedSectionId: replacement.section_id } : course);
    setGenerated({ requestKey: planKey(nextCourses, term), choiceKey, savedKey: optionSectionIds(option).join("|"), prefsKey, options: [option], warnings: [], diagnostics: [], repairs: [] });
    setShareUrl(""); setShareCopied(false);
  };
  useEffect(() => {
    if (!onChosenChange) return;
    if (!chosen || !canUseChosen) { onChosenChange(null); return; }
    // Personal commitments are taken time too; only their days and times are passed on, never their names.
    const busyMeetings = busyBlocks.map((block) => ({ personal: true, days: block.days.map((day) => BUSY_DAY_CODES[day] ?? "").join(""), start_time: block.start, end_time: block.end }));
    onChosenChange({ term, bufferMinutes, planKey: requestKey, sectionIds: chosen.selectedSections.map((section) => section.section_id), meetings: [...chosen.selectedSections.flatMap((section) => section.meetings ?? []), ...busyMeetings] });
  }, [chosen, canUseChosen, term, requestKey, onChosenChange, busyBlocks, bufferMinutes]);
  const shareSchedule = async () => {
    if (!chosen || !canUseChosen) return;
    const url = window.location.origin + sharePath(term, chosen.selectedSections.map((section) => section.section_id), language, chosenMissing);
    setShareUrl(url); countUse("share");
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
    } catch {
      setShareCopied(false);
    }
  };
  // The oldest reading among the chosen sections, so the line never claims fresher seats than one of them has.
  const seatRead = formatSeatReadTime(chosen?.selectedSections.map((section) => section.seatCheckedAt).filter((value): value is string => Boolean(value)).sort()[0], language);
  return <section className={"schedule-panel tool-panel" + (courses.length ? " has-plan-dock" : "")}>
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs font-semibold  text-[#c4122a]">{zh ? "选课计划 " : "Plan "}{choiceKey.endsWith(":B") ? "B" : "A"}</p><h2 className="mt-2 font-serif text-3xl">{t.courses}</h2></div>
      <button onClick={onBack} className="rounded-lg border border-[#d4d4d4] px-3 py-2 text-sm font-medium hover:bg-white">{t.back}</button>
    </div>
    {courses.length > 0 && <nav className="tool-jumps" aria-label={language === "zh" ? "排课快捷入口" : "Schedule shortcuts"}>
      <a href="#schedule-options">{t.preferences}</a>
      <a href="#schedule-results">{language === "zh" ? "查看排课结果" : "View schedules"}</a>
    </nav>}
    {planSwitch && <div className="mt-4">{planSwitch}</div>}
    {otherPlanCourses.length > 0 && <PlanComparison term={term} language={language} activeSlot={choiceKey.endsWith(":B") ? "B" : "A"} currentCourses={courses} otherCourses={otherPlanCourses} preferences={preferences} choices={savedChoices} />}
    {!courses.length ? <p id="schedule-results" data-ready="true" className="mt-6 scroll-mt-6 rounded-xl bg-[#eeeeee] p-5 text-sm text-[#595959]">{t.addCourse}</p> : <>
      {creditMeter && <CreditMeter meter={creditMeter} language={language} />}
      {creditsLabel && <p className={`${creditMeter ? "mt-2" : "mt-6"} text-xs font-medium text-[#595959]`}>{creditsLabel}</p>}
      {creditWarning && <p role="status" className="mt-2 rounded-lg bg-[#fff8d9] px-3 py-2 text-xs leading-5 text-[#665000]">⚠ {creditWarning}</p>}
      {takenEditor && <div className="mt-2">{takenEditor}</div>}
      <div className={`${creditsLabel ? "mt-2" : "mt-6"} grid items-start gap-2 md:grid-cols-2`}>{courses.map((course) => <article key={course.courseId} className="flex items-start justify-between gap-4 rounded-xl border border-[#e2e2e2] bg-white px-4 py-3"><div className="min-w-0"><p className="font-semibold">{course.courseId}</p><p className="mt-0.5 text-xs text-[#595959]">{course.courseTitle}</p><SeasonNote season={courseSeasons[course.courseId]} term={term} language={language} /><FillRiskNote risk={courseRisks[course.courseId]} language={language} />{prereqNeeds[course.courseId]?.length ? <p className="mt-1 text-xs font-medium text-[#665000]">⚠ {t.prereqNeeds.replace("{needs}", prereqNeeds[course.courseId].join("; "))}</p> : null}{(() => {
        const kept = course.instructors ?? [];
        const listed = teachers.term === term ? teachers.byCourse[course.courseId] : undefined;
        // Before the first run has answered, with a section pinned (which already decides the instructor), or
        // with one instructor and no choice made, there is nothing to pick: the kept names are just listed.
        if (!listed || course.pinnedSectionId || (listed.length < 2 && !kept.length)) return kept.length ? <p className="mt-1 text-xs text-[#595959]">{t.onlyInstructors}: {kept.join(", ")}</p> : null;
        // A kept instructor with no section this term still shows, so it can be taken off.
        const people = [...listed, ...kept.filter((name) => !listed.some((person) => sameTeacher(person.name, name))).map((name) => ({ name, sections: 0, full: 0, rating: null }))];
        const chosen = people.filter((person) => kept.some((name) => sameTeacher(name, person.name)));
        const allFull = chosen.length > 0 && chosen.some((person) => person.sections > 0) && chosen.every((person) => person.full >= person.sections);
        const chip = (on: boolean) => `rounded-full border px-2.5 py-1 text-left text-xs ${on ? "border-[#1f1f1f] bg-[#1f1f1f] text-white" : "border-[#d4d4d4] bg-white text-[#404040] hover:border-[#8c8c8c]"}`;
        // Folded: popular courses list over forty instructors, which would push the schedules far down the page.
        return <div className="mt-2">
          <details className="teacher-pick">
          <summary id={`teachers-${course.courseId}`}>{t.teacherPick}{language === "zh" ? "：" : ": "}<strong>{chosen.length ? chosen.map((person) => person.name).join(language === "zh" ? "、" : ", ") : t.teacherAny}</strong><span className="teacher-count">{t.teacherChoose(listed.length)}</span></summary>
          <div role="group" aria-labelledby={`teachers-${course.courseId}`} className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" aria-pressed={!kept.length} onClick={() => onUpdateCourse(course.courseId, { instructors: undefined })} className={chip(!kept.length)}>{t.teacherAny}</button>
            {people.map((person) => {
              const on = chosen.includes(person);
              const facts = [person.rating !== null ? `★ ${person.rating.toFixed(2)}` : null, person.sections ? t.teacherSections(person.sections) : t.teacherGone, person.sections && person.full >= person.sections ? t.teacherAllFull : person.full ? t.teacherSomeFull.replace("{n}", String(person.full)) : null].filter(Boolean).join(" · ");
              return <button key={person.name} type="button" aria-pressed={on} onClick={() => toggleTeacher(course, person.name)} className={chip(on)}><span className="font-semibold">{person.name}</span><span className={`ml-1.5 ${on ? "text-[#e2e2e2]" : "text-[#595959]"}`}>{facts}</span></button>;
            })}
          </div>
          </details>
          {allFull && <p role="status" className="mt-1.5 text-xs leading-5 text-[#665000]">{t.teacherFullNote.replace("{names}", chosen.map((person) => person.name).join(language === "zh" ? "、" : ", "))}</p>}
        </div>;
      })()}{course.pinnedSectionId && <p className="mt-1 text-xs font-medium text-[#315c43]">{t.pinned}: {course.pinnedSectionId}</p>}{course.excludedSectionIds?.length ? <p className="mt-1 text-xs text-[#c4122a]">{t.excludedSections}: {course.excludedSectionIds.join(", ")}</p> : null}{(course.pinnedSectionId || course.excludedSectionIds?.length) && <button onClick={onBack} className="mt-1 text-xs font-medium text-[#595959] underline underline-offset-2">{t.changeSections}</button>}</div><button onClick={() => onRemove(course.courseId)} className="shrink-0 whitespace-nowrap rounded-lg border border-[#d4d4d4] px-3 py-2 text-xs font-medium text-[#595959] hover:bg-[#f5f5f5]">{t.remove}</button></article>)}</div>
      <details open={waitlistCourseId ? true : undefined} className="mt-3 rounded-xl border border-[#e2e2e2] bg-white px-4 py-3">
        <summary className="text-sm font-semibold">{t.waitlistCourse}</summary>
        <select id="waitlist-course" aria-label={t.waitlistCourse} value={waitlistCourseId ?? ""} onChange={(event) => onWaitlistCourseChange(event.target.value)} aria-describedby={waitlistCourseId ? "waitlist-course-rule" : undefined} className="mt-2 w-full max-w-sm rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-sm">
          <option value="">{t.waitlistDefault}</option>
          {courses.map((course) => <option key={course.courseId} value={course.courseId}>{course.courseId} · {course.courseTitle}</option>)}
        </select>
        {waitlistCourseId && <p id="waitlist-course-rule" className="mt-2 text-xs leading-5 text-[#595959]">{t.waitlistRule.replace("{course}", waitlistCourseId)}</p>}
        {/* What the choice did to the options below, said here because often the options look the same. */}
        <p role="status" className={`text-xs leading-5 ${waitlistOutcome ? "mt-1.5" : ""} ${waitlistOutcome === "shown" ? "font-medium text-[#665000]" : "text-[#595959]"}`}>{waitlistCourseId && waitlistOutcome ? t.waitlistOutcome[waitlistOutcome].replace("{course}", waitlistCourseId) : ""}</p>
      </details>
      <div id="schedule-options" className="mt-3 rounded-xl border border-[#e2e2e2] bg-white p-4 sm:p-5">
        {/* The full form is long enough to push the schedules far down, so it folds; the quick settings stay out. */}
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={() => togglePrefs(!prefsOpen)} aria-expanded={prefsOpen} aria-controls="schedule-preferences-form" className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-left"><span className="whitespace-nowrap font-semibold">{t.preferences}</span>{prefsSet ? <span className="whitespace-nowrap text-xs text-[#595959]">· {t.prefsSet.replace("{n}", String(prefsSet))}</span> : null}<span className="whitespace-nowrap rounded-md border border-[#d4d4d4] px-2 py-0.5 text-xs font-medium text-[#595959]">{prefsOpen ? t.prefsHide : t.prefsShow} <span aria-hidden="true">{prefsOpen ? "▲" : "▼"}</span></span></button>
          {formPrefsSet && <button type="button" onClick={clearPrefs} title={t.resetHint} className="shrink-0 rounded-lg border border-[#d4d4d4] px-3 py-1.5 text-xs font-semibold text-[#595959] hover:bg-[#f5f5f5]">{t.resetPrefs}</button>}
        </div>
        {clearedPrefs && !formPrefsSet && <p role="status" className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-[#eeeeee] px-3 py-2 text-xs text-[#315c43]">{t.resetDone}<button type="button" onClick={() => { setFormPrefs(clearedPrefs); setClearedPrefs(null); }} className="font-semibold underline underline-offset-2">{t.undo}</button></p>}
        <div className="mt-4">
          <p className="mb-2 text-xs font-medium text-[#595959]">{t.presetsTitle}</p>
          <div className="flex flex-wrap gap-2">{PRESET_KEYS.map((key) => { const on = presetActive(key, presetFields); return <button key={key} type="button" aria-pressed={on} onClick={() => applyPreset(key)} title={t.presetHint[key]} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${on ? "border-[#8c8c8c] bg-[#eeeeee] text-[#404040]" : "border-[#d4d4d4] bg-white text-[#595959] hover:bg-[#f5f5f5]"}`}>{on ? "✓ " : ""}{t.preset[key]}</button>; })}</div>
          {prefsOpen && <p className="mt-2 text-xs leading-5 text-[#595959]">{t.presetsNote}</p>}
        </div>
        <div id="schedule-preferences-form" hidden={!prefsOpen}>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1.5 text-xs font-medium text-[#595959]">{t.earliest}<input type="time" value={earliestStart} onChange={(event) => setEarliestStart(event.target.value)} className="rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-sm text-[#1f1f1f]" /></label>
          <label className="grid gap-1.5 text-xs font-medium text-[#595959]">{t.window} · {t.start}<input type="time" value={windowStart} onChange={(event) => setWindowStart(event.target.value)} className="rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-sm text-[#1f1f1f]" /></label>
          <label className="grid gap-1.5 text-xs font-medium text-[#595959]">{t.window} · {t.end}<input type="time" value={windowEnd} onChange={(event) => setWindowEnd(event.target.value)} className="rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-sm text-[#1f1f1f]" /></label>
          <label className="flex items-end gap-2 pb-2 text-xs text-[#595959]"><input type="checkbox" checked={strictTime} disabled={!windowStart || !windowEnd} onChange={(event) => setStrictTime(event.target.checked)} />{t.strict}</label>
        </div>
        {/* A time no class meets at (a slip of the time picker, like 02:06) quietly filters everything, so it is pointed out. */}
        {([[t.earliest, earliestStart, setEarliestStart], [`${t.window} · ${t.start}`, windowStart, setWindowStart], [`${t.window} · ${t.end}`, windowEnd, setWindowEnd]] as const)
          .filter(([, value]) => value && (value < "06:00" || value > "23:00"))
          .map(([field, value, clear]) => <p key={field} role="status" className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-[#fff8d9] px-3 py-2 text-xs text-[#665000]">⚠ {fill(t.oddTime, { field, time: displayClock(minutes(value) ?? 0, language) })}<button type="button" onClick={() => clear("")} className="font-semibold underline underline-offset-2">{t.clearTime}</button></p>)}
        <div className="mt-4">
          <label className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#595959]">{t.earlyLabel}
            <select value={earlyBefore} onChange={(event) => setEarlyBefore(event.target.value)} className="rounded-lg border border-[#d4d4d4] bg-white px-3 py-1.5 text-sm text-[#1f1f1f]">
              <option value="off">{t.earlyOff}</option>
              <option value="08:00">8:00am</option>
              <option value="08:30">8:30am</option>
              <option value="">9:00am {t.earlyDefault}</option>
              <option value="09:30">9:30am</option>
              <option value="10:00">10:00am</option>
              <option value="11:00">11:00am</option>
            </select>
          </label>
          <p className="mt-1 text-xs leading-5 text-[#595959]">{t.earlyHint}</p>
        </div>
        <div className="mt-4"><p className="mb-2 text-xs font-medium text-[#595959]">{t.excluded}</p><div className="flex flex-wrap gap-2">{DAYS.map((day, index) => <label key={day} className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#e2e2e2] bg-[#fafafa] px-3 py-2 text-xs"><input type="checkbox" checked={excludedDays.includes(day)} onChange={(event) => setExcludedDays((current) => event.target.checked ? [...current, day] : current.filter((item) => item !== day))} />{t.weekdays[index]}</label>)}</div></div>
        {!waitlistCourseId && <label className="mt-4 inline-flex items-center gap-2 text-xs text-[#595959]"><input type="checkbox" checked={openSeatsOnly} onChange={(event) => setOpenSeatsOnly(event.target.checked)} />{t.openOnly}</label>}
        <label className="mt-2 flex items-start gap-2 text-xs text-[#595959]"><input type="checkbox" className="mt-0.5" checked={preferGpa} onChange={(event) => setPreferGpa(event.target.checked)} />{t.preferGpa}</label>
        <label className="mt-2 flex items-start gap-2 text-xs text-[#595959]"><input type="checkbox" className="mt-0.5" checked={preferFewerDays} onChange={(event) => setPreferFewerDays(event.target.checked)} />{t.preferFewerDays}</label>
        <label className="mt-2 flex items-start gap-2 text-xs text-[#595959]"><input type="checkbox" className="mt-0.5" checked={preferNearbyClasses} onChange={(event) => setPreferNearbyClasses(event.target.checked)} />{t.preferNearby}</label>
        <fieldset className="mt-4">
          <legend className="mb-2 text-xs font-medium text-[#595959]">{t.areasTitle}</legend>
          <div className="flex flex-wrap gap-2">{CAMPUS_AREA_KEYS.map((area) => <label key={area} className="inline-flex cursor-pointer items-start gap-2 rounded-lg border border-[#e2e2e2] bg-[#fafafa] px-3 py-2 text-xs">
            <input type="checkbox" className="mt-0.5" checked={campusAreas.includes(area)} onChange={(event) => setCampusAreas((current) => event.target.checked ? [...current, area] : current.filter((item) => item !== area))} />
            <span>{t.area[area]}<span className="block text-xs text-[#595959]">{t.areaExample[area]}</span></span>
          </label>)}</div>
          <p className="mt-2 text-xs leading-5 text-[#595959]">{t.areasNote}</p>
        </fieldset>
        <label className="mt-2 flex items-center gap-2 text-xs text-[#595959]"><input type="checkbox" checked={includeFreshmanConnection} onChange={(event) => setIncludeFreshmanConnection(event.target.checked)} />{t.includeFc}</label>
        <p className="mt-3 text-xs leading-5 text-[#595959]">{t.windowHint}</p>
        {courses.some((course) => course.pinnedSectionId) && <p className="mt-1 text-xs leading-5 text-[#595959]">{t.pinnedNote}</p>}
        <PersonalSchedule blocks={busyBlocks} buffer={bufferMinutes} onBlocks={setBusyBlocks} onBuffer={setBufferMinutes} language={language} />
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-end gap-3"><p className="text-xs text-[#595959]">{t.autoNote}</p><button onClick={event => {
        const trigger = event.currentTarget;
        void generate().then(() => requestAnimationFrame(() => {
          const results = document.getElementById("schedule-results");
          // Avoid moving someone who has already left the generator while a request was pending.
          if (trigger && trigger.getBoundingClientRect().bottom > 0 && trigger.getBoundingClientRect().top < window.innerHeight) {
            results?.scrollIntoView({ block: "start" });
          }
        }));
      }} disabled={loading} className="rounded-lg bg-[#e21833] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#b5122b] disabled:opacity-60">{loading ? t.generating : t.generate}</button></div>
    </>}
    {undo && <div role="status" className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[#d4d4d4] bg-[#eeeeee] px-4 py-3 text-sm text-[#404040]">
      <span className="min-w-0 flex-1">{language === "zh" ? `已应用 · ${undo.label}` : `Applied: ${undo.label}`}</span>
      <button type="button" onClick={() => { undo.restore(); setUndo(null); }} className="rounded-lg border border-[#8c8c8c] bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#f5f5f5]">{language === "zh" ? "撤销" : "Undo"}</button>
      <button type="button" onClick={() => setUndo(null)} aria-label={language === "zh" ? "关闭" : "Dismiss"} className="rounded-lg px-2 py-1 text-xs text-[#595959] hover:bg-white">✕</button>
    </div>}
    <div id={courses.length ? "schedule-results" : undefined} className={undo ? "scroll-mt-28" : "scroll-mt-6"} data-ready={(upToDate || !windowValid) && !loading ? "true" : "false"} data-loading={loading ? "true" : "false"} aria-busy={loading}>
    {loading && <p role="status" className="mt-5 text-sm text-[#595959]">{t.generating}</p>}
    {error && <p role="alert" className="mt-4 rounded-xl border border-[#f0bcc4] bg-[#fdeef0] px-4 py-3 text-sm text-[#a50f22]">{error}</p>}
    {!windowValid && !error && <p role="alert" className="mt-4 rounded-xl border border-[#f0bcc4] bg-[#fdeef0] px-4 py-3 text-sm text-[#a50f22]">{t.invalidWindow}</p>}
    {visibleWarnings.length > 0 && <ul className="mt-5 space-y-2 rounded-xl border border-[#ecd67a] bg-[#fff8d9] p-4 text-sm text-[#665000]">{visibleWarnings.map((warning, index) => <li key={index}>{warningText(warning, language)}</li>)}</ul>}
    {commitContext.savedIds.length > 0 && !canUseChosen && <div id="review-pick" role="status" className="mt-4 rounded-xl border border-[#ecd67a] bg-[#fff8d9] px-4 py-3 text-sm text-[#665000]">
      <p>{ready ? t.pickedGone.replace("{ids}", [...commitContext.savedIds].sort().join(", ")) : error || !windowValid ? t.uncheckedPick : t.checkingPick}</p>
      {replacementRequired && chosen && ready && <>
        <p className="mt-2 text-sm font-semibold">{optionTitle(chosen)} · {chosen.selectedSections.length}/{courses.length} {zh?"门已排":"placed"}
          {chosenMissing.length>0 && <span className="block text-[#a50f22]">{zh?"未排入 ":"Missing "}{chosenMissing.join(", ")}</span>}
        </p>
        <p className="mt-2 text-xs leading-5">{t.confirmHint}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={()=>jump("chosen-week")} className="min-h-11 rounded-lg border bg-white px-3 text-sm">{zh?"查看预览":"Inspect"}</button>
          <button type="button" onClick={()=>{if(commitOption(chosen)) jump("chosen-week");else jump("review-pick");}} className="min-h-11 rounded-lg bg-[#bd1228] px-3 text-sm font-semibold text-white">
            {chosenMissing.length?(zh?"选用部分课表 ":"Use partial #"):(zh?"选用课表 ":"Use #")}{options.indexOf(chosen)+1}
          </button>
        </div>
      </>}
    </div>}
    {confirmationError?.context === confirmationDomain && <p role="alert" className="mt-3 rounded-xl border border-[#f0bcc4] bg-[#fdeef0] px-4 py-3 text-xs leading-5 text-[#a50f22]">{confirmationError.message}{confirmationError.message === t.confirmationChanged && <> <button type="button" onClick={() => window.location.reload()} className="font-semibold underline underline-offset-2">{t.reloadPlan}</button></>}</p>}
    {generated.requestKey === requestKey && generated.choiceKey === choiceKey && <ScheduleRecovery key={requestKey + generated.prefsKey} diagnostics={generated.diagnostics ?? []} repairs={generated.repairs ?? []} blocks={busyBlocks} pinned={pinned} language={language} disabled={loading || !upToDate} onRepair={applyRepair} onBack={onBack} />}
    {courses.length > 0 && options.length === 0 && !hasDiagnosis && !loading && !error && warnings.length > 0 && <p className="mt-4 text-sm text-[#595959]">{t.noOptions}</p>}
    {options.length > 0 && <div className="mt-8">
      <div id="plan-picker" className="results-header" tabIndex={-1}>
        <h3>{t.options}</h3>
        {options.length > 1 && <>
          <div className="results-mode" role="group" aria-label={zh ? "课表视图" : "Schedule view"}>
            <button type="button" aria-pressed={!comparing} onClick={() => setComparing(false)}>
              <ToolIcon name="calendar" />{zh ? "周课表" : "Timetable"}
            </button>
            <button type="button" aria-pressed={comparing} onClick={() => setComparing(true)}>
              <ToolIcon name="chart" />{zh ? "对比课表" : "Compare"}
            </button>
          </div>
          <label>{t.sortLabel}<select value={optionSort} onChange={event => setOptionSort(event.target.value as OptionSort)}>
            {OPTION_SORTS.map(value => <option key={value} value={value}>{t.optionSort[value]}</option>)}
          </select></label>
        </>}
      </div>
      <details className="ranking-note">
        <summary>{zh ? "排序与评分说明" : "How ranking works"}</summary>
        <p>{t.ranking} {optionSort !== "best" && t.sortedNote}</p>
      </details>
      {prefsChanged && windowValid && <p role="status" className="mt-3 rounded-xl border border-[#e2e2e2] bg-[#f5f5f5] px-4 py-3 text-sm text-[#315c43]">{t.updating}</p>}
      {prefsChanged && !windowValid && <p role="status" className="mt-3 rounded-xl border border-[#ecd67a] bg-[#fff8d9] px-4 py-3 text-sm text-[#665000]">{t.staleOptions}</p>}
      {sameValue && <p className="schedule-tie">{zh ? "各课表的"+primaryLabel+"相同" : "Same "+primaryLabel.toLowerCase()+" across options"} · {primaryValue(options[0])}</p>}
      {comparing && options.length > 1 && chosen ?
        <OptionComparison target={compareWith[choiceKey]??""} setTarget={setTarget} changesOnly={changesOnly} setChangesOnly={setChangesOnly}
          busy={busyBlocks} term={term} prereqs={prereqNeeds} sort={optionSort} relativeTo={baseline[choiceKey] ?? ""} setRelativeTo={key => setBaseline(old => ({...old, [choiceKey]: key}))} options={sortedOptions} original={options} chosen={chosen} courseIds={scheduleRequest.courseIds}
          language={language} preview={replacementRequired} ready={ready} onPick={option => {
            if (option !== chosen) pickOption(option);
            setComparing(false);
            document.querySelector<HTMLElement>(".results-header")?.focus({ preventScroll: true });
            jump("chosen-week");
          }} /> :
        <div className="result-picker" role="group" aria-label={t.options}>
          {sortedOptions.map(option => {
            const key = optionKey(option);
            const active = option === chosen;
            const reasons = highlightFor.get(key) ?? [];
            const change = reference && reference !== option ? oneCourseChanges([reference,option])[1] : null;
            const diffCount = reference && reference!==option ? sectionChanges([reference,option],scheduleRequest.courseIds).filter(r=>r.changed).length : 0;
            const changedSection = change && option.selectedSections.find(section => section.course_id === change.courseId)?.section_id.split("-").at(-1);
            const flags = riskFor(option);
            const missing = missingFrom(option);
            const incomplete = missing.length > 0 || option.unknownSectionIds.length > 0;
            return <button key={key} type="button" disabled={!ready} aria-pressed={active}
              aria-label={optionTitle(option)} aria-describedby={`option-data-${options.indexOf(option)} option-score-${options.indexOf(option)} option-change-${options.indexOf(option)} option-summary-${options.indexOf(option)}`} onClick={() => pickOption(option)}>
              {!!option.fullSectionIds.length && <span className="waitlist-label">{zh?"已满 · 需候补":"Full · Waitlist"}</span>}
              <span className="result-name">
                <strong>{optionTitle(option)}</strong>
                {active && <svg aria-hidden="true" viewBox="0 0 16 16" width="18" height="18" fill="none"><circle cx="8" cy="8" r="8" fill="#1f1f1f" /><path d="M4 8l2.6 2.6L12 5" stroke="white" strokeWidth="1.7"/></svg>}
                <span className="result-score" id={`option-score-${options.indexOf(option)}`}>{primaryLabel} <b>{primaryValue(option)}</b></span>
              </span>
              <span id={`option-data-${options.indexOf(option)}`} className="mobile-option-data">
                {optionSort === "latestStart"
                  ? <span>{zh ? "步行" : "Walk"} <b>{incomplete ? "—" : shortDuration(option.walkMinutes,zh)}</b></span>
                  : <span>{zh ? "最早" : "Start"} <b>{incomplete ? "—" : shortClock(option.earliestStart,zh)}</b></span>}
                <span>{zh ? "最晚" : "End"} <b>{incomplete ? "—" : shortClock(option.latestEnd,zh)}</b></span>
                {optionSort === "fewestGaps"
                  ? <span>{zh ? "步行" : "Walk"} <b>{incomplete ? "—" : shortDuration(option.walkMinutes,zh)}</b></span>
                  : <span>{zh ? "空档" : "Gaps"} <b>{incomplete ? "—" : shortDuration(option.gapMinutes,zh)}</b></span>}
                {optionSort === "fewestDays"
                  ? <span>{zh ? "步行" : "Walk"} <b>{incomplete ? "—" : shortDuration(option.walkMinutes,zh)}</b></span>
                  : <span>{zh ? "有课" : "Days"} <b>{incomplete ? "—" : option.campusDays.length + (zh ? " 天" : "")}</b></span>}
              </span>
              <span className="result-metrics">
                <span>{zh ? "最早–最晚" : "Earliest–latest"}<b>{incomplete || !option.earliestStart || !option.latestEnd ? "—" : `${rangeTime(option.earliestStart, language)}–${rangeTime(option.latestEnd, language)}`}</b></span>
                <span>{zh ? "每周空档" : "Gaps/wk"}<b>{incomplete ? "—" : duration(option.gapMinutes, zh)}</b></span>
                <span>{zh ? "每周步行" : "Walk/wk"}<b>{incomplete ? "—" : duration(option.walkMinutes, zh)}</b></span>
              </span>
              <span className="result-change" id={`option-change-${options.indexOf(option)}`}>
                {reference===option ? (zh ? "对比基准" : "Baseline") : reference && diffCount>0 ? <>
                  <span className="change-short">{zh?"比":"vs "}{compareTo} · {change ? <><b>{change.courseId}</b><span className="changed-section"> #{changedSection}</span></> : <b>{diffCount+(zh?" 门不同":" changes")}</b>}</span>
                  <span className="change-full">{change
                    ? <>{zh ? `与${optionTitle(reference)} 相比，只换了 ` : `Same as ${optionTitle(reference)} except `}<b>{change.courseId}</b>{zh ? `（班次 ${changedSection}）` : ` (section ${changedSection})`}</>
                    : <>{zh ? `与${optionTitle(reference)} 相比，有 ` : `Compared with ${optionTitle(reference)}: `}<b>{zh ? `${diffCount} 门不同` : `${diffCount} courses differ`}</b></>}</span>
                </> : null}
              </span>
              <span className="result-tags" id={`option-summary-${options.indexOf(option)}`}>
                {flags.exams > 0 && <span className="seat-warning">{zh ? "期末风险" : "Exam risk"} {flags.exams}</span>}
                {flags.checks > 0 && <span className="seat-warning">{zh ? "先修" : "Prereqs"} {flags.checks}</span>}
                {!incomplete && reasons.map(reason => <span key={reason}>{t.highlight[reason]}</span>)}
                {missing.length > 0 && <span className="seat-warning">{t.incompleteTag} {missing.join(", ")}</span>}
                {option.unknownSectionIds.length > 0 && <span className="seat-warning">{zh ? "时间待定" : "Time TBA"}</span>}
                {option.fullSectionIds.length > 0 && <span className="seat-warning">{option.fullSectionIds.join(", ")}</span>}
              </span>
            </button>;
          })}
        </div>}
      {generated.similar && <SimilarOptions single={options.length === 1} reason={generated.similar} blocks={busyBlocks} pinned={pinned} language={language} disabled={!ready} onRepair={applyRepair} />}
      {chosen && <div id="chosen-week" className="mt-6">
        {waitlistCourseId && chosen.fullSectionIds?.length > 0 && <p className="mb-4 rounded-lg bg-[#fff8d9] px-3 py-2 text-sm text-[#665000]">
          {t.waitlistCandidate} {chosen.fullSectionIds.join(", ")} · <a className="font-semibold underline underline-offset-2" href="https://app.testudo.umd.edu/main/dropAdd" target="_blank" rel="noreferrer">{t.checkTestudo}</a>
        </p>}
        {replacementRequired && <p className="mb-3 rounded-lg bg-[#fff8d9] px-3 py-2 text-sm font-semibold text-[#665000]">{t.previewTitle} · {optionTitle(chosen)} <button type="button" className="min-h-11 font-semibold underline" onClick={()=>jump("review-pick")}>{zh?"核对并选用":"Review selection"} ↑</button></p>}
        {chosenMissing.length > 0 && <div role="alert" className="mb-4 rounded-xl border border-[#f0bcc4] bg-[#fdeef0] px-4 py-3 text-sm text-[#a50f22]"><p className="font-semibold">{t.incompleteTitle}</p><p className="mt-1 text-xs leading-5">{t.incompleteBody} <strong>{chosenMissing.join(", ")}</strong></p></div>}
        <div className="week-title">
          <h4>{optionTitle(chosen)} · {t.calendar}</h4>
          {optionKey(chosen) === pickedKey && <span className="picked-label">{t.pickedTag}</span>}
          {replacementRequired && <span className="seat-warning">{t.previewTag}</span>}
          <button type="button" aria-expanded={scoreHelp === optionKey(chosen)}
            onClick={() => setScoreHelpFor(scoreHelp === optionKey(chosen) ? null : { requestKey, key: optionKey(chosen) })}>
            {t.scoreHow}
          </button>
          {canUseChosen && <a href="#schedule-save">{zh ? "保存课表 " : "Save #"}{options.indexOf(chosen)+1}</a>}
        </div>
        {scoreHelp === optionKey(chosen) && <ScoreBreakdown option={chosen} language={language} />}
        <div className="week-summary">
          {chosen.totalCredits > 0 && <span>{chosen.totalCredits} {chosen.totalCredits === 1 ? t.credit : t.credits}</span>}
          <span>{t.rating} {chosen.professorRating === null ? "—" : chosen.professorRating.toFixed(2) + " / 5"}</span>
          {chosen.averageGpa != null && <span>{t.avgGpa} {chosen.averageGpa.toFixed(2)}</span>}
          {chosen.timeFitPercent != null && !chosen.unknownSectionIds.length && !chosenMissing.length && <span>{t.fit} {Number(chosen.timeFitPercent.toFixed(2))}%</span>}
          {chosen.unknownSectionIds.length === 0 && !chosenMissing.length && <>
            <span>{t.days} {chosen.campusDays.length}</span>
            {chosen.earliestStart && chosen.latestEnd && <span>{rangeTime(chosen.earliestStart, language)} – {rangeTime(chosen.latestEnd, language)}</span>}
          </>}
          {chosen.tightWalkCount > 0 && <span className="seat-warning">{t.tightWalks} {chosen.tightWalkCount} {t.times}</span>}
        </div>
        {riskList}
        <p className="calendar-hint">{zh ? "点击课程可换班。个人日程不会出现在分享链接或日历导出中。" : "Select a class to see alternatives. Shared links and calendar exports exclude personal commitments."}</p>
        <WeeklyCalendar courseOrder={scheduleRequest.courseIds} sections={chosen.selectedSections} language={language} busyBlocks={busyBlocks} onSelectSection={(section) => { const control = document.getElementById(`section-swap-${section.section_id}`); control?.scrollIntoView({ block: "center", behavior: "smooth" }); control?.click(); }} />
        <button type="button" onClick={() => openFeedback({ kind: "problem", context: reportDetails({ term: termName, sectionIds: chosen.selectedSections.map((section) => section.section_id) }) })} className="mt-2 inline-block text-xs font-medium text-[#c4122a] hover:underline">{t.reportSchedule}</button>
        {/* Saving and sharing come after the timetable, once the student has looked the schedule over: one row of
            buttons, with what each does folded away under it. Notes that follow a click (the share link, My week
            saved) take their own line after the buttons. */}
        {canUseChosen && (() => {
          const button = "rounded-lg border border-[#8c8c8c] px-3 py-2 text-xs font-semibold text-[#404040] hover:bg-[#eeeeee]";
          const colon = language === "zh" ? "：" : ": ";
          return <div id="schedule-save" className="mb-3 mt-5 rounded-xl border border-[#e2e2e2] bg-white p-3 sm:p-4">
            <h4 className="font-semibold">{t.saveTitle}</h4>
            <ScheduleDestinations undo={weekUndo?.week.term===term ? weekUndo:null} setUndo={setWeekUndo} plannedCredits={creditsLabel} key={choiceKey+optionKey(chosen)+chosenMissing.join()} option={chosen} others={options.filter(o=>o!==chosen)}
              slot={choiceKey.endsWith(":B")?"B":"A"} title={optionTitle(chosen)} risks={risks?.notices ?? []} zh={zh} missing={chosenMissing} term={term} termName={termName}
              filters={Object.fromEntries(courses.map(c=>[c.courseId,{pinnedSectionId:c.pinnedSectionId,excludedSectionIds:c.excludedSectionIds}]))} />
            {chosenMissing.length===0 && <a className="plan-gpa-link" href={gpaLink}>{zh ? "用这份课表算 GPA" : "Estimate GPA for this schedule"} <span>↗</span></a>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <CalendarExport compact key={chosen.selectedSections.map((section) => section.section_id).join("|")} sections={chosen.selectedSections} term={term} termName={termName} language={language} incomplete={chosenMissing.length > 0} />
              <PrintSchedule compact option={chosen} busyBlocks={busyBlocks} request={{ ...scheduleRequest, selectedSectionIds: chosen.selectedSections.map((item) => item.section_id) }} termName={termName} language={language} canLoadBackups={!loading && upToDate && chosenMissing.length === 0} />
              <button type="button" onClick={() => void shareSchedule()} className={button}>{shareCopied ? "✓ " + t.shareCopied : t.shareSchedule}</button>
              <ShareImage sections={chosen.selectedSections} busyBlocks={busyBlocks} term={term} language={language} path={sharePath(term, chosen.selectedSections.map((section) => section.section_id), language, chosenMissing)} buttonClass={button} />
              {shareUrl && <div className="order-last basis-full"><label htmlFor="share-schedule-url" className="text-xs font-medium text-[#595959]">{shareCopied ? t.shareReady : t.shareCopyFailed}</label><input id="share-schedule-url" readOnly value={shareUrl} onFocus={(event) => event.target.select()} className="mt-1 w-full rounded-lg border border-[#d4d4d4] bg-[#fafafa] px-3 py-2 text-xs text-[#404040]" /><p className="mt-1 text-xs leading-5 text-[#595959]">{t.shareCompare}</p></div>}
            </div>
            <details className="mt-3 text-xs leading-5 text-[#595959]">
              <summary className="min-h-6 cursor-pointer font-medium text-[#595959]">{t.saveHelp}</summary>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                <li><span className="font-semibold text-[#595959]">{t.exportCalendar}</span>{colon}{TERM_CALENDARS[term] ? `${t.exportHelp} ${t.exportNote}` : t.exportUnavailable}</li>
                <li><span className="font-semibold text-[#595959]">{language === "zh" ? "打印 / 存为 PDF" : "Print / save as PDF"}</span>{colon}{printHint(language)}</li>
                <li><span className="font-semibold text-[#595959]">{t.shareSchedule}</span>{colon}{t.shareHint}</li>
                <li><span className="font-semibold text-[#595959]">{language === "zh" ? "生成分享图片" : "Share as image"}</span>{colon}{language === "zh" ? "把这周的课表画成一张图（普通 4:5 或 Instagram Story 竖版），带 TerpPlan 标识和分享链接的二维码。个人日程默认不显示。" : "Draws this week as a picture (a 4:5 post or an Instagram Story) with the TerpPlan mark and a QR code of the share link. Personal commitments are left out unless you turn them on."}</li>
                <li><span className="font-semibold text-[#595959]">{t.useWeek}</span>{colon}{t.weekHint}</li>
                <li><span className="font-semibold text-[#595959]">{t.registerView.replace(" ↗", "")}</span>{colon}{t.registerHint}</li>
              </ul>
            </details>
          </div>;
        })()}
        {chosen.campusAreas?.length > 0 && <p className="calendar-areas">{t.areasLabel} · {chosen.campusAreas.map(area => t.area[area]).join(zh ? "、" : ", ")}</p>}
        <div className="mt-4 grid items-start gap-x-3 md:grid-cols-2">
        <WorkloadCard courses={chosen.selectedSections.map((section) => ({ courseId: section.course_id, credits: section.credits }))} language={language} />
        <div id="plan-exams"><FinalExamsCard term={term} courses={examCoursesFromSections(chosen.selectedSections)} language={language} /></div>
        </div>
        <details className="mb-3 rounded-xl border border-[#e2e2e2] bg-white px-4 py-3">
          <summary className="text-sm font-semibold">{zh ? "每天上多少课" : "Class hours by day"}</summary>
          <div className="mt-3"><WeekLoadChart sections={chosen.selectedSections} busyBlocks={busyBlocks} language={language} /></div>
        </details>
        <div className="mt-4 space-y-2">{chosen.selectedSections.map((section) => <article key={section.section_id} className="rounded-xl border border-[#e2e2e2] bg-white p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">{section.course_id} · {section.course_title}</p><p className="mt-1 text-sm text-[#595959]">{section.section_id}</p>{/* One line per meeting (lecture, lab, discussion), so the times do not run together. */}<ul className="mt-1 space-y-0.5 text-sm text-[#595959]">{((section.meetings ?? []).length ? (section.meetings ?? []).map((meeting) => {
          const start = minutes(meeting.start_time), end = minutes(meeting.end_time);
          const kind = meetingType(meeting.classtype);
          const type = kind ? t[kind] : null;
          const days = dayNames(meeting.days).map((day) => t.weekdays[DAYS.indexOf(day as (typeof DAYS)[number])] ?? day);
          if (isAsyncOnline(meeting)) return (type ? type + " · " : "") + t.onlineNoTime;
          return start === null || end === null || !days.length ? (language === "zh" ? "时间待定" : "Time TBA") : (type ? type + " · " : "") + days.join(" ") + " " + displayClock(start, language) + "–" + displayClock(end, language) + " · " + roomLabel(meeting.building, meeting.room, language);
        }) : [language === "zh" ? "时间待定" : "Time TBA"]).map((line, index) => <li key={index}>{line}</li>)}</ul>
        {/* Each instructor in the chosen schedule opens the same details card as in course search. An
            instructor PlanetTerp has no page for keeps a plain name, since a card would have nothing in it. */}
        {section.instructorRatings.length === 0 && section.instructors?.length ? <p className="mt-2 text-xs text-[#595959]">{t.instructorTba}</p> : null}
        {section.instructorRatings.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#595959]">{section.instructorRatings.map((item) => {
          const label = item.name + (item.averageRating === null ? "" : " · " + item.averageRating.toFixed(2) + " / 5");
          return item.status === "unmatched" || item.status === "tba"
            ? <span key={item.name}>{label}</span>
            : <ProfessorDetailCard key={item.name} name={item.name} courseId={section.course_id} language={language}><span>{label}</span></ProfessorDetailCard>;
        })}</div>}
        </div><div className="text-right"><span className={`inline-block rounded-full px-2.5 py-1 text-xs ${seatCount(section.open_seats) === 0 ? "bg-[#fdeef0] font-semibold text-[#c4122a]" : "bg-[#eeeeee] text-[#595959]"}`}>{seatText(section.open_seats, t)}</span>{seatCount(section.open_seats) === 0 && <p className="mt-1 text-xs text-[#c4122a]">{[seatCount(section.waitlist) ? t.waitlisted.replace("{n}", String(seatCount(section.waitlist))) : seatCount(section.waitlist) === 0 ? t.noWaitlist : "", seatCount(section.holdfile) ? t.holdfiled.replace("{n}", String(seatCount(section.holdfile))) : ""].filter(Boolean).join(" · ")}</p>}</div></div>
        <SectionSwap key={`${requestKey}:${prefsKey}:${chosen.selectedSections.map((item) => item.section_id).join("|")}`} section={section} language={language} request={{ ...scheduleRequest, selectedSectionIds: chosen.selectedSections.map((item) => item.section_id) }} disabled={!canUseChosen || chosenMissing.length > 0} forceOpen={false} onApply={(option) => applySwap(option, section.course_id)} />
        </article>)}</div>
        <p className="mt-3 text-xs leading-5 text-[#595959]">{seatRead && `${t.seatReadAt}: ${seatRead}. `}{t.seatReadHint}</p>
        {canUseChosen && <RegistrationChecklist option={chosen} others={options.filter((option) => option !== chosen)} missingCourseIds={chosenMissing} language={language} termName={termName} term={term} />}
      </div>}
    </div>}
    </div>
    {!!courses.length && <nav className="plan-dock" aria-label={zh ? "排课快捷操作" : "Schedule shortcuts"}>
      <button type="button" onClick={()=>jump("schedule-options")}>{zh?"偏好":"Preferences"}</button>
      <button type="button" onClick={()=>{if (options.length>1) setComparing(!comparing); jump(options.length>1?"plan-picker":"schedule-results");}}>
        {options.length>1 ? (comparing ? (zh?"看课表":"Timetable") : (zh?"对比课表":"Compare")) : (zh?"看结果":"Results")}
      </button>
      {canUseChosen && chosen ? <button type="button" onClick={()=>jump("schedule-save")}>{zh?"保存课表 ":"Save #"}{options.indexOf(chosen)+1}</button> :
        replacementRequired && ready && chosen ? <button type="button" onClick={()=>jump("review-pick")}>{zh?"核对课表 ":"Review #"}{options.indexOf(chosen)+1}</button> :
        <button type="button" onClick={onBack}>{zh?"找课程":"Courses"}</button>}
    </nav>}
  </section>;
}
