"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_BUSY_BLOCKS, WEEKDAYS, validBusyBlocks, type BusyBlock } from "@/lib/personal-schedule";
import type { PlanDiagnosis, PlanRepair, ScheduleOption, ScheduledSection, SimilarReason } from "@/lib/planner";
import { previewChanges, shortClock } from "@/lib/schedule-decisions";
import { meetingDays } from "@/lib/meeting-time";
import { roomLabel } from "@/lib/room";
import { formatSeatReadTime } from "@/lib/seat-time";

type Language = "en" | "zh";
const weekdays = { en: WEEKDAYS, zh: ["周一", "周二", "周三", "周四", "周五", "周六", "周日"] };
const field = "min-w-0 rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-sm text-[#1f1f1f]";
const button = "rounded-lg border border-[#8c8c8c] px-3 py-2 text-xs font-semibold text-[#404040] hover:bg-[#eeeeee] disabled:opacity-50";
const dayLabel = (day: string, language: Language) => weekdays[language][WEEKDAYS.indexOf(day as typeof WEEKDAYS[number])] ?? day;

export function PersonalSchedule({ blocks, buffer, onBlocks, onBuffer, language }: { blocks: BusyBlock[]; buffer: number; onBlocks: (blocks: BusyBlock[]) => void; onBuffer: (buffer: number) => void; language: Language }) {
  const zh = language === "zh";
  const [editing, setEditing] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [days, setDays] = useState<string[]>(["Mon"]);
  const [start, setStart] = useState("12:00");
  const [end, setEnd] = useState("13:00");
  const [invalid, setInvalid] = useState(false);
  const reset = () => { setEditing(null); setLabel(""); setInvalid(false); };
  return <section className="mt-5 border-t border-[#e2e2e2] pt-5">
    <h4 className="font-semibold">{zh ? "个人日程与课间缓冲" : "Personal schedule & class buffer"}</h4>
    <p className="mt-1 text-xs leading-5 text-[#595959]">{zh ? "固定日程每周重复，排课和换班会避开这些时段。日程名称不会随排课请求发送；登录后会和方案一起同步到你的账号。" : "Weekly commitments reserve these times when generating or changing sections. Event names are not sent with scheduling requests; when you are signed in, they sync to your account with your plan."}</p>
    <label className="mt-3 flex flex-wrap items-center gap-3 text-xs font-medium text-[#595959]">{zh ? "两次上课之间至少留出" : "Minimum time between classes"}
      <select aria-label={zh ? "课间缓冲" : "Class buffer"} value={buffer} onChange={(event) => onBuffer(Number(event.target.value))} className={field}>
        {[...new Set([0, 5, 10, 15, 20, 30, 45, 60, 90, 120, buffer])].sort((a, b) => a - b).map((value) => <option key={value} value={value}>{value} {zh ? "分钟" : "min"}</option>)}
      </select>
    </label>
    <p className="mt-1 text-xs leading-5 text-[#595959]">{zh ? "缓冲用于上课之间，不扩展个人日程；这是你设定的预留时间，不是步行时间估算。" : "The buffer applies between classes, without extending personal commitments. It reserves your chosen time; it is not a walking-time estimate."}</p>
    {blocks.length > 0 && <ul className="mt-4 space-y-2">{blocks.map((block) => <li key={block.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#eeeeee] px-3 py-2 text-xs">
      <div><strong>{block.label || (zh ? "固定日程" : "Commitment")}</strong><span className="ml-2 text-[#595959]">{block.days.map((day) => dayLabel(day, language)).join(" / ")} · {block.start}–{block.end}</span></div>
      <div className="flex gap-2"><button type="button" className={button} onClick={() => { setEditing(block.id); setLabel(block.label ?? ""); setDays(block.days); setStart(block.start); setEnd(block.end); setInvalid(false); }}>{zh ? "编辑" : "Edit"}</button><button type="button" className={button} onClick={() => { onBlocks(blocks.filter((item) => item.id !== block.id)); if (editing === block.id) reset(); }}>{zh ? "删除" : "Delete"}</button></div>
    </li>)}</ul>}
    <form className="mt-4 space-y-3" onSubmit={(event) => {
      event.preventDefault();
      const block: BusyBlock = { id: editing ?? crypto.randomUUID(), label: label.trim(), days, start, end };
      if (!validBusyBlocks([block])) { setInvalid(true); return; }
      const next = editing ? blocks.map((item) => item.id === editing ? block : item) : [...blocks, block];
      if (!validBusyBlocks(next)) { setInvalid(true); return; }
      onBlocks(next); reset();
    }}>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-xs text-[#595959]">{zh ? "日程名称（可选）" : "Event name (optional)"}<input aria-label={zh ? "日程名称" : "Event name"} value={label} maxLength={80} onChange={(event) => setLabel(event.target.value)} placeholder={zh ? "例如：打工、午饭" : "e.g. work, lunch"} className={field} /></label>
        <label className="grid gap-1 text-xs text-[#595959]">{zh ? "日程开始" : "Commitment starts"}<input type="time" value={start} onChange={(event) => setStart(event.target.value)} className={field} /></label>
        <label className="grid gap-1 text-xs text-[#595959]">{zh ? "日程结束" : "Commitment ends"}<input type="time" value={end} onChange={(event) => setEnd(event.target.value)} className={field} /></label>
      </div>
      <fieldset><legend className="mb-2 text-xs text-[#595959]">{zh ? "重复日期" : "Repeats on"}</legend><div className="flex flex-wrap gap-2">{WEEKDAYS.map((day) => <label key={day} className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" checked={days.includes(day)} onChange={(event) => setDays((current) => event.target.checked ? [...current, day] : current.filter((item) => item !== day))} />{dayLabel(day, language)}</label>)}</div></fieldset>
      {invalid && <p role="alert" className="text-xs text-[#a50f22]">{zh ? "请选择至少一天，并填写开始早于结束的同一天时段；最多保存 24 项日程。" : "Choose at least one day and a same-day interval with start before end. Save up to 24 commitments."}</p>}
      <div className="flex gap-2"><button type="submit" className={button} disabled={!editing && blocks.length >= MAX_BUSY_BLOCKS}>{editing ? (zh ? "保存日程" : "Save commitment") : (zh ? "添加固定日程" : "Add commitment")}</button>{editing && <button type="button" className={button} onClick={reset}>{zh ? "取消" : "Cancel"}</button>}</div>
    </form>
  </section>;
}

function diagnosisText(item: PlanDiagnosis, blocks: BusyBlock[], language: Language) {
  const zh = language === "zh", courses = item.courseIds.join(" / ");
  const event = blocks.find((block) => block.id === item.blockId);
  if (item.code === "bufferConflict" && item.courseIds.length === 1) return zh ? `${courses} 的讲课、讨论课或实验课之间无法留出要求的课间缓冲。` : `${courses} has meetings that leave less than your required class buffer.`;
  switch (item.code) {
    case "excludedDay": return zh ? `${courses} 的班次被“避开${dayLabel(item.day!, language)}”限制排除。` : `${courses}: sections are excluded by avoiding ${item.day}.`;
    case "earliestStart": return zh ? `${courses} 有班次早于最早上课时间 ${item.time}。` : `${courses}: sections start before your ${item.time} cutoff.`;
    case "timeWindow": return zh ? `${courses} 有班次不在你要求的时间段内，或时间待定。` : `${courses}: sections fall outside the required window or have unconfirmed times.`;
    case "busyBlock": return zh ? `${courses} 与“${event?.label || "固定日程"}”${event ? `（${event.start}–${event.end}）` : ""}重叠。` : `${courses} overlaps ${event?.label || "a commitment"}${event ? ` (${event.start}–${event.end})` : ""}.`;
    case "fullSections": return zh ? `${courses} 的已满或余位未知班次被排除。` : `${courses}: your filter excludes full sections and those without confirmed seats.`;
    case "waitlistSeatUnavailable": return zh ? `${courses} 没有符合当前候补规则的班次。请核对余位或调整选定的候补课程。` : `${courses} has no section that meets your waitlist rule. Check its seat counts or change the waitlist course.`;
    case "fcSections": return zh ? `${courses} 有 FC 班次，需要参加 Freshman Connection 才能选择。` : `${courses} has FC sections reserved for Freshman Connection students.`;
    case "campusAreas": return zh ? `${courses} 的班次都在你选择的校园区域之外。` : `${courses}: its sections meet outside the parts of campus you chose.`;
    case "sectionFilters": return zh ? `${courses} 没有符合指定班次、排除班次或教师筛选的班次。` : `${courses}: no section matches your required section, exclusions or instructor choices.`;
    case "courseConflict": return zh ? `${courses} 的可选班次全部互相冲突，例如 ${item.sectionIds?.join(" / ")}。` : `Every eligible combination of ${courses} overlaps, including ${item.sectionIds?.join(" / ")}.`;
    case "bufferConflict": return zh ? `${courses} 的所有组合都会重叠或无法留出要求的课间缓冲，例如 ${item.sectionIds?.join(" / ")}。` : `Every combination of ${courses} overlaps or leaves less than your required class buffer, including ${item.sectionIds?.join(" / ")}.`;
    case "combinationConflict": return zh ? `这些课程和限制组合起来，尚未找到完整课表：${courses}。` : `No complete schedule was found for this combination of courses and constraints: ${courses}.`;
  }
}

export function repairText(repair: PlanRepair, blocks: BusyBlock[], language: Language, pinned: Record<string, string | undefined> = {}) {
  const zh = language === "zh";
  switch (repair.kind) {
    case "allowDay": return zh ? `允许${dayLabel(repair.day!, language)}上课` : `Allow classes on ${repair.day}`;
    case "clearEarliest": return zh ? "取消最早上课时间限制" : "Remove earliest-start cutoff";
    case "relaxWindow": return zh ? "将时间段改为偏好" : "Make the time window a preference";
    case "clearBuffer": return zh ? "将课间缓冲设为 0 分钟" : "Set the class buffer to 0 min";
    case "removeBlock": return zh ? `移除日程：${blocks.find((block) => block.id === repair.blockId)?.label || "固定日程"}` : `Remove commitment: ${blocks.find((block) => block.id === repair.blockId)?.label || "Commitment"}`;
    case "allowFull": return zh ? "允许已满或余位未知的班次" : "Include full sections or those with unknown seats";
    case "clearCampusAreas": return zh ? "取消校园区域限制" : "Allow classes anywhere on campus";
    case "unpin": {
      const from = pinned[repair.courseId!]?.split("-")[1];
      const to = repair.preview?.find((item) => item.courseId === repair.courseId)?.sectionId.split("-")[1];
      if (from && to) return zh ? `把 ${repair.courseId} 从 ${from} 班换成 ${to} 班` : `Switch ${repair.courseId} from section ${from} to ${to}`;
      return zh ? `取消 ${repair.courseId} 的指定班次` : `Unpin ${repair.courseId}`;
    }
    case "resetFilters": return zh ? `重置 ${repair.courseId} 的班次和教师筛选` : `Reset section & instructor filters for ${repair.courseId}`;
    case "removeCourse": return zh ? `从本次计划移除 ${repair.courseId}` : `Remove ${repair.courseId} from this plan`;
  }
}

// What the student gives up with a fix, in one line.
function tradeOff(repair: PlanRepair, blocks: BusyBlock[], language: Language) {
  const zh = language === "zh";
  const label = blocks.find((block) => block.id === repair.blockId)?.label || (zh ? "这项日程" : "this commitment");
  switch (repair.kind) {
    case "unpin": return zh ? "只换这一门课的班次，其他课都不变。" : "Only this course changes section; everything else stays.";
    case "resetFilters": return zh ? `${repair.courseId} 可能会换成你之前排除的班次或老师。` : `${repair.courseId} may use a section or instructor you had ruled out.`;
    case "clearBuffer": return zh ? "有些课之间会没有空档，下课直接去下一节。" : "Some classes may be back to back, with no gap between them.";
    case "relaxWindow": return zh ? "有些课可能落在你设的时间段之外。" : "Some classes may fall outside your preferred hours.";
    case "clearEarliest": return zh ? "可能会有比你设定更早的课。" : "You may have a class earlier than your cutoff.";
    case "allowDay": return zh ? `需要${dayLabel(repair.day!, language)}去上课。` : `You would have class on ${repair.day}.`;
    case "clearCampusAreas": return zh ? "有些课可能在你选的校区范围之外。" : "Some classes may be outside the parts of campus you chose.";
    case "allowFull": return zh ? "有些班次已满或余位未知，注册前请在 Testudo 确认。" : "Check full or unconfirmed sections in Testudo before registering.";
    case "removeBlock": return zh ? `课会和“${label}”的时间重叠。` : `Classes may overlap ${label}.`;
    case "removeCourse": return zh ? `这学期不上 ${repair.courseId}。` : `You would not take ${repair.courseId} this term.`;
  }
}

function previewTime(meeting: { days: string; start: string; end: string }, zh: boolean) {
  const days=meetingDays(meeting.days);
  if (!days.length || !meeting.start || !meeting.end) return zh ? "时间待定" : "TBA";
  return `${days.map(day=>dayLabel(day,zh?"zh":"en")).join("/")} ${shortClock(meeting.start,zh)}–${shortClock(meeting.end,zh)}`;
}

type AdjustmentProps = {
  repair:PlanRepair; selected?:ScheduledSection[]; blocks:BusyBlock[]; language:Language;
  pinned:Record<string,string|undefined>; disabled:boolean; apply:()=>void; cancel:()=>void;
};

function AdjustmentPreview({repair, selected=[], blocks, pinned, language, disabled, apply, cancel}:AdjustmentProps) {
  const zh=language==="zh";
  const block=repair.kind==="removeBlock" ? blocks.find(b=>b.id===repair.blockId) : undefined;
  const items=previewChanges(repair,selected,blocks);
  return <div className="schedule-adjustment mt-2 rounded-lg border border-[#dedede] bg-white p-3 text-sm">
    {block && <p className="mb-2 font-semibold text-[#9f1226]">
      {zh?"确认后将移除固定日程":"Applying removes this commitment"} · {block.label} {block.days.map(d=>dayLabel(d,language)).join("/")} {block.start}–{block.end}
    </p>}
    {items.length>0 && <>
      <p className="font-semibold">{zh?"调整后的课表示例":"One possible schedule"}</p>
      <ul className="my-2 space-y-1">{items.map(item=>{
        const changed=selected.length ? item.changed : item.courseId===repair.courseId || (pinned[item.courseId] && pinned[item.courseId]!==item.sectionId);
        return <li key={item.sectionId} className={`grid gap-0.5 rounded px-2 py-1 ${item.overlaps?"bg-[#fceef0]":changed?"bg-[#fff5cf]":"bg-[#f6f6f6]"}`}>
          <div className="flex flex-wrap gap-x-2">
            <b>{changed && item.previous ? item.previous+" → "+item.sectionId.split("-").at(-1) : item.sectionId}</b>
            {changed && !item.previous && <b>{zh?"变动":"Changed"}</b>}
            {item.overlaps && <b className="text-[#9f1226]">{zh?"与日程冲突":"Overlaps commitment"}</b>}
            {item.full && <b className="text-[#9f1226]">{zh?"已满":"Full"}</b>}
          </div>
          <span className="text-[#535353]">{item.meetings.length ? item.meetings.map(m=>previewTime(m,zh)).join(" · ") : "TBA"}</span>
        </li>;
      })}</ul>
      {repair.kind==="removeCourse" && <p className="text-[#9f1226]">{zh ? `不包含 ${repair.courseId}。` : `Without ${repair.courseId}.`}</p>}
      <p className="text-xs text-[#595959]">{zh?"确认后会重新排课，实际班次可能不同。":"Applying regenerates options. The final sections may differ."}</p>
    </>}
    <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" disabled={disabled} className="rounded-lg bg-[#bd1029] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" onClick={apply}>
        {block ? (zh?"移除日程并重排":"Remove and regenerate") : (zh?"确认应用":"Apply this fix")}
      </button>
      <button type="button" className={button} onClick={cancel}>{zh?"取消":"Cancel"}</button>
    </div>
  </div>;
}

// Under options that are nearly the same week: what keeps them alike, and which setting would change that.
export function SimilarOptions({ selected, single: only, reason, blocks, pinned, language, disabled, onRepair }: { selected: ScheduledSection[]; single: boolean; reason: SimilarReason; blocks: BusyBlock[]; pinned: Record<string, string | undefined>; language: Language; disabled: boolean; onRepair: (repair: PlanRepair) => void }) {
  const zh = language === "zh";
  const [previewing,setPreviewing]=useState<PlanRepair|null>(null);
  const full = reason.oneTime.filter((item) => item.fullTimes > 0 && !item.unused).map((item) => item.courseId);
  const single = reason.oneTime.filter((item) => !item.fullTimes).map((item) => item.courseId);
  const unused = reason.oneTime.flatMap((item) => item.unused ? [{ courseId: item.courseId, clash: item.unused }] : []);
  const title = only ? (zh ? "为什么只有一种课表？" : "Why is there only one option?") : (zh ? "为什么有些课表比较像？" : "Why are some options alike?");
  return <section aria-label={title} className="mt-3 rounded-xl border border-[#e2e2e2] bg-[#f5f5f5] px-4 py-3 text-sm text-[#404040]">
    <h4 className="font-semibold text-[#1f1f1f]">{title}</h4>
    {full.length > 0 && <p className="mt-1">{zh ? `${full.join("、")} 只有一种上课时间还有空位，其他时间都满了。` : `${full.join(", ")}: only one meeting time still has seats; the others are full.`}</p>}
    {unused.map(({ courseId, clash }) => <p key={courseId} className="mt-1">{zh
      ? `${courseId} 只有一种上课时间还有空位，${clash.length ? `但和 ${clash.join("、")} 时间冲突` : "但这里的课表没有用到它"}，所以排的是已满的班次。`
      : `${courseId}: only one meeting time still has seats, ${clash.length ? `but it conflicts with ${clash.join(", ")}` : "but no option here uses it"}, so a full section is shown.`}</p>)}
    {single.length > 0 && <p className="mt-1">{zh ? `按你现在的设置，${single.join("、")} 只有一种上课时间可选。` : `${single.join(", ")}: only one meeting time fits your current settings.`}</p>}
    {reason.loosen.length > 0 ? <>
      <p className="mt-1">{zh ? "先预览其他时段，确认后才会更改设置。":"Preview other times. Your settings stay as they are until you confirm."}</p>
      <ul className="mt-2 space-y-2">{reason.loosen.map(repair=>{
        const open=previewing===repair;
        const cancel=()=>setPreviewing(null);
        return <li key={`${repair.kind}-${repair.courseId ?? repair.day ?? repair.blockId ?? ""}`} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <button type="button" disabled={disabled} aria-expanded={open} className={`${button} min-h-11 bg-white`} onClick={()=>setPreviewing(open?null:repair)}>
            {zh?"预览 · ":"Preview · "}{repairText(repair, blocks, language, pinned)}
          </button>
          <span className="text-xs text-[#595959]">{tradeOff(repair, blocks, language)}</span>
          {open && <AdjustmentPreview {...{repair,selected,blocks,pinned,language,disabled,cancel}} apply={()=>{cancel();onRepair(repair);}}/>}
        </li>;
      })}</ul>
    </> : <p className="mt-1">{zh ? "已经专门找过上课时间不同的组合，没有找到同样合适的。换一门课，或者等有班次放出空位后再排，选择会更多。" : "We also looked for weeks at other hours and found none that fit as well. Swapping a course, or trying again when seats open, gives more choice."}</p>}
  </section>;
}

export function ScheduleRecovery({ diagnostics, repairs, blocks, pinned, language, disabled, onRepair, onBack }: { diagnostics: PlanDiagnosis[]; repairs: PlanRepair[]; blocks: BusyBlock[]; pinned: Record<string, string | undefined>; language: Language; disabled: boolean; onRepair: (repair: PlanRepair) => void; onBack: () => void }) {
  const zh = language === "zh";
  const [previewing, setPreviewing] = useState<number | null>(null);
  if (!diagnostics.length) return null;
  const primary = diagnostics.find(d=>d.code==="excludedDay" && repairs[0]?.kind==="allowDay" && d.day===repairs[0].day) ?? diagnostics[0];
  const sameDay = primary.code === "excludedDay" ? [...new Set(diagnostics.filter(d=>d.code==="excludedDay" && d.day===primary.day).flatMap(d=>d.courseIds))] : [];
  return <section aria-label={zh ? "排课问题与解法" : "Schedule issues & fixes"} className="mt-5 rounded-xl border border-[#ecd67a] bg-[#fff8d9] p-4 sm:p-5">
    <h3 className="font-semibold text-[#665000]">{repairs.length ? (zh ? "试试这些可行调整" : "Suggested changes") : (zh ? "哪些条件限制了排课？" : "What blocked this schedule?")}</h3>
    <p className="mt-2 text-sm">{diagnosisText(sameDay.length ? {...primary,courseIds:sameDay}:primary,blocks,language)}</p>
    {(diagnostics.length>1 || diagnostics[0].sample) && <details className="mt-1"><summary className="py-2 text-sm font-semibold">{zh?"查看所有限制":"Show all constraints"}</summary>
    <ul className="mt-3 list-disc space-y-2 pl-5 text-xs leading-5 text-[#665000]">{diagnostics.map((item, index) => <li key={index}>{diagnosisText(item, blocks, language)}{item.sample && <p className="mt-1 text-xs">{item.sample.days.map((day) => dayLabel(day, language)).join(" / ")} · {item.sectionIds?.[0]} {item.sample.leftStart}–{item.sample.leftEnd} · {item.sectionIds?.[1]} {item.sample.rightStart}–{item.sample.rightEnd}</p>}</li>)}</ul>
    </details>}
    {!repairs.length && <p className="mt-2 text-sm">{zh?"尝试放宽多个限制，或返回找课调整班次。":"Review sections or relax more than one preference."}</p>}
    <div className="mt-3 space-y-2">{repairs.map((repair, index) => {
      const open = previewing === index;
      const full = repair.preview?.filter((item) => item.full).length ?? 0;
      return <div key={`${repair.kind}-${repair.courseId ?? repair.day ?? repair.blockId ?? ""}`} className={`rounded-lg border bg-white p-3 ${index === 0 ? "border-[#b3b3b3]" : "border-[#e2e2e2]"}`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#1f1f1f]">{repairText(repair, blocks, language, pinned)}</p>
            <p className="mt-1 text-xs leading-4 text-[#595959]">{tradeOff(repair, blocks, language)}{full > 0 && repair.kind !== "allowFull" ? (zh ? ` 示例课表里有 ${full} 个班已满。` : ` ${full} section${full > 1 ? "s" : ""} in the example ${full > 1 ? "are" : "is"} full.`) : ""}</p>
          </div>
          {index === 0 && <span className="shrink-0 rounded-full bg-[#e3f0e8] px-2 py-0.5 text-xs font-semibold text-[#24523a]">{zh ? "推荐 · 改动最小" : "Recommended · smallest change"}</span>}
        </div>
        {open ? <AdjustmentPreview {...{repair,blocks,pinned,language,disabled}}
          cancel={()=>setPreviewing(null)} apply={()=>{setPreviewing(null);onRepair(repair);}}/> :
          <button type="button" disabled={disabled} className={button+" mt-3 min-h-11"} onClick={()=>setPreviewing(index)}>{zh ? "预览这个调整" : "Preview this fix"}</button>}
      </div>;
    })}</div>
    <button type="button" onClick={onBack} className="mt-3 text-xs font-medium text-[#665000] underline underline-offset-2">{zh ? "返回找课修改班次" : "Review sections in course search"}</button>
  </section>;
}

function meetingSummary(section: ScheduledSection, language: Language) {
  const lines = (section.meetings ?? []).map((meeting) => `${meeting.days || "TBA"} ${shortClock(meeting.start_time ?? null,language==="zh")}–${shortClock(meeting.end_time ?? null,language==="zh")} · ${roomLabel(meeting.building, meeting.room, language)}`);
  return lines.length ? lines : [language === "zh" ? "时间待定" : "Time TBA"];
}

export function gpaTimeoutText(language: Language) {
  return language === "zh" ? "部分 GPA 数据查询超时，本次排序只使用已取得的数据。" : "Some GPA lookups timed out. These results use the GPA data available so far.";
}

export function SectionSwap({ section, language, request, disabled, forceOpen, onApply }: { section: ScheduledSection; language: Language; request: Record<string, unknown>; disabled: boolean; forceOpen: boolean; onApply: (option: ScheduleOption) => void }) {
  const zh = language === "zh";
  const [open, setOpen] = useState(forceOpen);
  const [result, setResult] = useState<{ current: ScheduleOption; options: ScheduleOption[]; total: number; warnings?: { code: string }[] } | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const load = async () => {
    controller.current?.abort();
    const abort = new AbortController(); controller.current = abort;
    setOpen(true); setLoading(true); setError(false);
    try {
      const response = await fetch("/api/schedules/generate", { method: "POST", headers: { "content-type": "application/json" }, signal: abort.signal,
        body: JSON.stringify({ ...request, mode: "alternatives", replaceCourseId: section.course_id }) });
      if (!response.ok) throw new Error("Changed schedule");
      const payload: NonNullable<typeof result> = await response.json();
      if (!abort.signal.aborted) setResult(payload);
    } catch { if (!abort.signal.aborted) setError(true); }
    finally { if (!abort.signal.aborted) setLoading(false); }
  };
  return <div className="mt-3 border-t border-[#eeeeee] pt-3">
    <button id={`section-swap-${section.section_id}`} type="button" className={button} disabled={disabled || loading} onClick={() => { if (open && result) setOpen(false); else void load(); }}>{loading ? (zh ? "正在检查备选班次…" : "Checking alternatives…") : (open && result ? (zh ? "收起备选班次" : "Hide alternatives") : (zh ? "直接换班" : "Change section"))}</button>
    {open && <div className="mt-3 space-y-3">
      <p className="text-xs leading-5 text-[#595959]">{zh ? "只替换这门课，其他课程的班号保持原样。备选班次符合当前筛选、个人日程和课间缓冲；替换后会保存为指定班次。" : "Replace this course while keeping every other section. Alternatives respect your filters, commitments and buffer. The replacement becomes your required section."}</p>
      {error && <p role="alert" className="text-xs text-[#a50f22]">{zh ? "无法刷新备选班次，或课表数据已变化。请重新生成课表后再试。" : "Alternatives could not be refreshed or the schedule changed. Regenerate your schedule and try again."}</p>}
      {result?.warnings?.some(({ code }) => code === "gpaLookupTimedOut") && <p role="status" className="text-xs text-[#665000]">{gpaTimeoutText(language)}</p>}
      {result?.options.length === 0 && <p role="status" className="text-xs text-[#665000]">{zh ? "没有找到兼容的其他班次。可返回找课调整教师或排除班次，或放宽时间限制。" : "No other compatible section was found. Review instructor/section filters or relax time constraints."}</p>}
      {result?.options.map((option) => {
        const candidate = option.selectedSections.find((item) => item.course_id === section.course_id)!;
        const original = result.current.selectedSections.find((item) => item.course_id === section.course_id)!;
        const seats = candidate.open_seats;
        const known = seats !== null && seats !== undefined && seats !== "";
        return <article key={candidate.section_id} className="rounded-lg border border-[#e2e2e2] bg-[#fafafa] p-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><strong className="text-sm">{candidate.section_id}</strong><span className="text-xs text-[#595959]">{known ? (Number(seats) === 0 ? (zh ? "已满" : "Full") : `${seats} ${zh ? "个空位" : "seats open"}`) : (zh ? "余位未知" : "Seats unknown")}</span></div>
          <div className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 text-xs leading-5 text-[#595959]"><span>{zh ? "原班次：" : "Before:"}</span><div>{meetingSummary(original, language).map((line, index) => <p key={index}>{line}</p>)}</div></div>
          <div className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 text-xs leading-5 text-[#315c43]"><span>{zh ? "换班后：" : "After:"}</span><div>{meetingSummary(candidate, language).map((line, index) => <p key={index}>{line}</p>)}</div></div>
          <p className="mt-2 text-xs text-[#595959]">{candidate.instructorRatings.map((rating) => `${rating.name}${rating.averageRating === null ? "" : ` · ${rating.averageRating.toFixed(2)}/5`}`).join(" · ") || (zh ? "教师待定" : "Instructor TBA")}</p>
          <p className="mt-1 text-xs text-[#595959]">{zh ? "整周课间空档：" : "Weekly gaps: "}{result.current.gapMinutes} → {option.gapMinutes} {zh ? "分钟" : "min"} · {zh ? "到校天数：" : "Campus days: "}{result.current.campusDays.length} → {option.campusDays.length}{result.current.tightWalkCount || option.tightWalkCount ? <>{zh ? " · 课间来不及走：" : " · Hard-to-reach classes: "}{result.current.tightWalkCount ?? 0} → {option.tightWalkCount ?? 0}</> : null}</p>
          {formatSeatReadTime(candidate.seatCheckedAt, language) && <p className="mt-1 text-xs text-[#595959]">{zh ? "余位读取于：" : "Seats read: "}{formatSeatReadTime(candidate.seatCheckedAt, language)}</p>}
          {option.unknownSectionIds.length > 0 && <p className="mt-2 text-xs text-[#665000]">{zh ? "部分上课时间待定，请先核实。" : "Some meeting times are unconfirmed; check them before registering."}</p>}
          <button type="button" disabled={disabled} className={`${button} mt-3`} onClick={() => onApply(option)}>{zh ? `换成 ${candidate.section_id}` : `Use ${candidate.section_id}`}</button>
        </article>;
      })}
      {result && result.total > result.options.length && <p className="text-xs text-[#595959]">{zh ? `显示 ${result.options.length} / ${result.total} 个兼容班次。` : `Showing ${result.options.length} of ${result.total} compatible sections.`}</p>}
    </div>}
  </div>;
}
