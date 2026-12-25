import { examCoursesFromSections, examPlan } from "@/lib/final-exams";
import { isAsyncOnline, meetingDays, meetingMinutes, clock24 } from "@/lib/meeting-time";
import type { BusyBlock } from "@/lib/personal-schedule";
import type { ScheduleOption } from "@/lib/planner";
import { weekLoad } from "@/lib/week-load";

export function gapSummary(option: ScheduleOption, busy: BusyBlock[]) {
  const {days} = weekLoad(option.selectedSections,busy);
  return { weekly: days.reduce((sum,d)=>sum+d.gapMinutes,0), longest: Math.max(...days.map(d=>d.longestGap),0) };
}

export function optionRisks(option: ScheduleOption, term: string, prereqs: Record<string,string[]>, zh: boolean) {
  const exams = examPlan(term,examCoursesFromSections(option.selectedSections));
  const checks = option.selectedSections.flatMap(s=>prereqs[s.course_id]?.length ? [s.course_id+" → "+prereqs[s.course_id].join(" / ")] : []);
  const notices = [];
  if (checks.length) notices.push((zh ? "先修待核对 " : "Check prerequisites ") + checks.join(", "));
  if (exams?.clashes.length) notices.push((exams.official ? (zh ? "期末冲突 " : "Exam clash ") : (zh ? "预计期末冲突 " : "Possible exam clash ")) + exams.clashes.map(pair=>pair.join(" / ")).join(", "));
  if (option.fullSectionIds.length) notices.push((zh ? "满员 " : "Full ") + option.fullSectionIds.join(", "));
  if (option.unknownSectionIds.length) notices.push((zh ? "时间待定 " : "Time TBA ") + option.unknownSectionIds.join(", "));
  return { notices, exams: exams?.clashes.length ?? 0, checks: checks.length };
}

export function shortClock(raw: string | null, zh: boolean) {
  const n = meetingMinutes(raw);
  if (n === null) return "—";
  if (zh) return clock24(n);
  return String((Math.floor(n/60)%12)||12) + (n%60 ? ":" + String(n%60).padStart(2,"0") : "") + (n<720 ? "am" : "pm");
}
export function shortDuration(n: number, zh: boolean) {
  const h = Math.floor(n/60), m = n%60;
  if (!h) return m + (zh ? "分钟" : "m");
  return h + (zh ? "时" : "h") + (m ? String(m) + (zh ? "分" : "m") : "");
}

// For each option, the first one listed before it that has every section the same but one, and that course.
// Two such weeks can look identical on their cards, so the card names the one class that differs.
export function oneCourseChanges(options: ScheduleOption[]): Array<{ from: number; courseId: string } | null> {
  return options.map((option, index) => {
    for (let from = 0; from < index; from++) {
      const base = new Map(options[from].selectedSections.map(s=>[s.course_id,s.section_id]));
      if (base.size !== option.selectedSections.length || option.selectedSections.some(s=>!base.has(s.course_id))) continue;
      const changed = option.selectedSections.filter(s=>base.get(s.course_id) !== s.section_id);
      if (changed.length === 1) return { from, courseId: changed[0].course_id };
    }
    return null;
  });
}

export function differenceSummary(base: ScheduleOption, other: ScheduleOption, zh: boolean, partial = false) {
  const changed = other.selectedSections.filter(s=>!base.selectedSections.some(b=>b.section_id===s.section_id));
  const removed = base.selectedSections.filter(s=>!other.selectedSections.some(o=>o.course_id===s.course_id));
  const codes = [...changed,...removed].map(s=>s.course_id);
  const changes = codes.length ? [(zh ? "变动 " : "Changes ") + codes.join(", ")] : [];
  if (partial || base.unknownSectionIds.length || other.unknownSectionIds.length) return changes;
  for (const s of changed) {
    const prev = base.selectedSections.find(b=>b.course_id===s.course_id);
    if (!prev) continue;
    const online = (section: typeof s) => new Set((section.meetings??[]).filter(m=>!isAsyncOnline(m) && /online/i.test([m.building,m.room].join(" "))).flatMap(m=>meetingDays(m.days)));
    const from = online(prev), to = online(s);
    for (const day of new Set([...from,...to])) {
      if (from.has(day) === to.has(day)) continue;
      const label = zh ? "周"+"一二三四五六日"["Mon Tue Wed Thu Fri Sat Sun".split(" ").indexOf(day)] : day;
      changes.push((codes.length>1 ? s.course_id+" " : "")+label+(to.has(day) ? (zh?"改为线上":" now online") : (zh?"不再线上":" no longer online")));
    }
  }
  for (const [label,delta] of [[zh?"空档":"Gaps",other.gapMinutes-base.gapMinutes],[zh?"步行":"Walk",other.walkMinutes-base.walkMinutes]] as const) {
    if(delta) changes.push(label+" "+(delta>0?"+":"−")+shortDuration(Math.abs(delta),zh));
  }
  if (base.latestEnd && other.latestEnd && base.latestEnd!==other.latestEnd) changes.push((zh?"最晚下课 ":"Finish ")+shortClock(other.latestEnd,zh));
  if(base.professorRating!=null && other.professorRating!=null) {
    const delta=Number(other.professorRating.toFixed(2))-Number(base.professorRating.toFixed(2));
    if (delta) changes.push((zh?"教师评分 ":"Instructor rating ")+(delta>0?"+":"")+delta.toFixed(2));
  }
  return changes;
}
