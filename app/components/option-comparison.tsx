"use client";

import { useSyncExternalStore } from "react";
import { coursePalette, duration, sectionChanges, weekPreviews } from "@/lib/schedule-overview";
import { isAsyncOnline, meetingDays, meetingMinutes } from "@/lib/meeting-time";
import { courseDeltas, differenceSummary, gapSummary, optionRisks } from "@/lib/schedule-decisions";
import type { BusyBlock } from "@/lib/personal-schedule";
import type { OptionSort } from "@/lib/option-sort";
import { shownScore } from "@/lib/score-display";
import { optionKey, comparisonPair } from "@/lib/option-sort";
import type { ScheduleOption, ScheduledSection } from "@/lib/planner";

type Language = "en" | "zh";
type Palette = ReturnType<typeof coursePalette>;
const days: Record<string, string> = { Mon: "一", Tue: "二", Wed: "三", Thu: "四", Fri: "五", Sat: "六", Sun: "日" };
const clock = (value: number) => Math.floor(value / 60) + ":" + String(value % 60).padStart(2, "0");

export function WeekPreview({ scale, index, busy = [], palette, zh }: {
  scale: ReturnType<typeof weekPreviews>; index: number; palette: Palette; zh: boolean; busy?: BusyBlock[];
}) {
  const { columns, days: labels, first, last } = scale;
  const blocks = columns[index];
  if (!blocks.length) return <span className="week-blank">{zh ? "无已知固定时间" : "No known class times"}</span>;
  return <div className="week-preview" aria-hidden="true">
    <div className="preview-hours"><span>{clock(first)}</span><span>{clock(last)}</span></div>
    {labels.map(day => <div key={day}>
      <span>{zh ? days[day] : day.slice(0, 2)}</span>
      <div className="preview-column">
        {busy.filter(b => b.days.includes(day)).map(b => {
          const start = Math.max(first,meetingMinutes(b.start) ?? last);
          const end = Math.min(last,meetingMinutes(b.end) ?? first);
          return end > start && <i key={b.id} className="reserved-slot" style={{top: (start-first)*100/(last-first)+"%", height: (end-start)*100/(last-first)+"%"}} />;
        })}
        {blocks.filter(block => block.day === day).map((block, i) => <i key={i} title={block.course + " " + clock(block.start) + "–" + clock(block.end)}
          style={{ top: (block.start - first) * 100 / (last - first) + "%", height: (block.end - block.start) * 100 / (last - first) + "%", backgroundColor: palette.get(block.course)?.[1] }} />)}
      </div>
    </div>)}
  </div>;
}

export function SectionSummary({ section, zh }: { section: ScheduledSection; zh: boolean }) {
  const count = section.open_seats;
  const known = count != null && /^\d+$/.test(String(count).trim());
  return <div className="section-summary">
    <strong>{section.section_id.split("-").at(-1)}</strong>
    <span className={known && Number(count) === 0 ? "seat-warning" : ""}>
      {known ? Number(count) === 0 ? (zh ? "已满" : "Full") : (zh ? "余 " + count : count + " open") : (zh ? "余位未知" : "Seats unknown")}
    </span>
    <p>{section.instructors?.join(", ") || (zh ? "老师待定" : "Instructor TBA")}</p>
    {!section.meetings?.length && <p>{zh ? "时间待定" : "Time TBA"}</p>}
    {section.meetings?.map((meeting, i) => {
      if (isAsyncOnline(meeting)) return <p key={i}>{zh ? "异步网课" : "Asynchronous online"}</p>;
      const start = meetingMinutes(meeting.start_time), end = meetingMinutes(meeting.end_time);
      const names = meetingDays(meeting.days).map(day => zh ? days[day] : day).join(zh ? "、" : " ");
      return <p key={i}>{names && (zh ? "周" : "") + names} {start === null || end === null || end <= start || !names ? (zh ? "时间待定" : "Time TBA") : clock(start) + "–" + clock(end)}
        {meeting.building && <span className="block">{/online/i.test([meeting.building,meeting.room].join(" ")) ? (zh ? "线上" : "Online") : [...new Set([meeting.building, meeting.room].filter(Boolean))].join(" ")}</span>}</p>;
    })}
  </div>;
}

type Metric = {
  sort?: OptionSort;
  title: string; values: (number | null)[]; show: (n: number) => string;
  difference?: (n: number) => string;
};

const compactScreen = () => window.matchMedia("(max-width: 46rem)");
function observeWidth(notify: () => void) {
  const media = compactScreen();
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

export function OptionComparison({ busy, term, prereqs, sort, relativeTo, setRelativeTo, target, setTarget, changesOnly, setChangesOnly, options: ranked, original, chosen, courseIds, language, preview, ready, onPick }: {
  relativeTo: string; setRelativeTo: (key: string) => void;
  target:string; setTarget:(key:string)=>void; changesOnly:boolean; setChangesOnly:(changed:boolean)=>void;
  busy: BusyBlock[]; term: string; prereqs: Record<string,string[]>; sort: OptionSort;
  options: ScheduleOption[]; original: ScheduleOption[]; chosen: ScheduleOption; courseIds: string[];
  language: Language; preview: boolean; ready: boolean; onPick: (option: ScheduleOption) => void;
}) {
  const zh = language === "zh";

  const compact = useSyncExternalStore(observeWidth, () => compactScreen().matches, () => false);
  const {reference,others,second}=comparisonPair(ranked,chosen,relativeTo,target);
  const options = compact ? [reference, second] : ranked;
  const baseIndex = options.indexOf(reference);
  const title = (option: ScheduleOption) => (zh ? "课表 " : "Option ") + (original.indexOf(option) + 1);
  const palette = coursePalette(courseIds);
  const scale = weekPreviews(options.map(option => option.selectedSections));
  const sections = sectionChanges(options, courseIds);
  const partial = options.map((option, index) => !!option.unknownSectionIds?.length || sections.some(row => !row.sections[index]));
  const time = (value: (option: ScheduleOption) => number | null) => options.map((option, i) => partial[i] ? null : value(option));
  const period = (n: number) => duration(n, zh);
  const decimal = (n: number) => n.toFixed(2);
  // Compare the rounded values visible in the table, including ratings and GPA.
  const rounded = (n: number | null) => n == null ? null : Number(decimal(n));
  const metrics: Metric[] = [
    { sort: "best", title: zh ? "综合分" : "Score", values: options.map(o => shownScore(o.score)), show: n => decimal(n / 100) },
    { sort: "fewestDays", title: zh ? "有课天数" : "Class days", values: time(o => o.campusDays.length), show: String },
    { sort: "latestStart", title: zh ? "最早上课" : "First start", values: time(o => meetingMinutes(o.earliestStart)), show: clock, difference: period },
    { title: zh ? "最晚下课" : "Last finish", values: time(o => meetingMinutes(o.latestEnd)), show: clock, difference: period },
    { sort: "fewestGaps", title: zh ? "每周空档" : "Weekly gaps", values: time(o => o.gapMinutes), show: period },
    { title: zh ? "最长单次空档" : "Longest gap", values: time(o => gapSummary(o,busy).longest), show: period },
    { sort: "leastWalking", title: zh ? "每周步行估计" : "Est. weekly walk", values: time(o => o.walkMinutes), show: period },
    { title: zh ? "赶场次数" : "Tight walks", values: time(o => o.tightWalkCount), show: String },
    { sort: "highestRating", title: zh ? "教师评分" : "Instructor rating", values: options.map(o => rounded(o.professorRating)), show: decimal },
    { title: zh ? "已满班次" : "Full sections", values: options.map(o => o.fullSectionIds.length), show: String },
  ];
  const unknownSeats = options.map(option => option.selectedSections.filter(section => section.open_seats == null || !/^\d+$/.test(String(section.open_seats).trim())).length);
  if (unknownSeats.some(Boolean)) metrics.push({ title: zh ? "余位未知" : "Unknown seats", values: unknownSeats, show: String });
  if (options.some(o => o.averageGpa != null)) metrics.push({ title: zh ? "平均 GPA" : "Avg. GPA", values: options.map(o => rounded(o.averageGpa)), show: decimal });
  if (options.some(o => o.timeFitPercent != null)) metrics.push({ title: zh ? "时段匹配" : "Time fit", values: time(o => o.timeFitPercent == null ? null : rounded(o.timeFitPercent)), show: n => n + "%", difference: n => Number(n.toFixed(2)) + (zh ? " 个百分点" : " pp") });
  const visible = metrics.filter(row => !changesOnly || row.sort === sort || new Set(row.values.map(n => n == null ? "—" : row.show(n))).size > 1)
    .sort((a,b) => Number(b.sort === sort) - Number(a.sort === sort));
  const courses = sections.filter(row => !changesOnly || row.changed);
  return <div className="option-compare">
    <p className="compare-pick">{preview ? (zh?"预览中":"Preview") : (zh?"当前保存对象":"Saving")} · <b>{title(chosen)}</b>
      {!options.includes(chosen) && <span>{zh?" · 不在下方两列，选用后再保存":" · Outside this pair. Choose a column to change it."}</span>}</p>
    {!options.includes(chosen) && <div className="flex flex-wrap gap-2">{options.map(o=><button key={optionKey(o)} type="button" disabled={!ready} className="min-h-11 rounded-lg border px-3 text-sm font-semibold" onClick={()=>onPick(o)}>{preview ? (zh?"预览":"Preview ") : (zh?"改用":"Use ")}{title(o)}</button>)}</div>}
    <div className="compare-controls">
      {relativeTo && ranked.some(o => optionKey(o) === relativeTo) && <button type="button" className="col-span-full justify-self-start min-h-11 text-sm underline" onClick={() => setRelativeTo("")}>{zh ? "跟随当前选择" : "Use selected option"}</button>}
      <label>{zh ? "对比基准" : "Compare against"}
        <select value={optionKey(reference)} onChange={e => {
          setTarget(optionKey(e.target.value === optionKey(second) ? reference : second));
          setRelativeTo(e.target.value);
        }}>
          {ranked.map(o => <option key={optionKey(o)} value={optionKey(o)}>{title(o)}</option>)}
        </select>
      </label>
      {compact && others.length > 1 && <label>{zh ? "对比课表" : "Compare with"}
        <select value={optionKey(second)} onChange={e => setTarget(e.target.value)}>
          {others.map(o => <option key={optionKey(o)} value={optionKey(o)}>{title(o)}</option>)}
        </select>
      </label>}
      <label><input type="checkbox" checked={changesOnly} onChange={e => setChangesOnly(e.target.checked)} />{zh ? "只看差异" : "Differences only"}</label>
    </div>
    <div className="compare-synopsis" aria-live="polite">
      {options.map((o,i) => {
        if (o === reference) return null;
        const changes = differenceSummary(reference,o,zh,partial[i] || partial[baseIndex]);
        const swaps=courseDeltas(reference,o,zh);
        const sameCourses=reference.selectedSections.length===o.selectedSections.length &&
          reference.selectedSections.every(s=>o.selectedSections.some(v=>v.course_id===s.course_id));
        if(swaps.length && sameCourses) changes.shift();
        if (o.fullSectionIds.length || reference.fullSectionIds.length) changes.unshift([reference,o].filter(v=>v.fullSectionIds.length).map(v=>title(v)+(zh?" 需候补":" needs waitlist")).join(", "));
        return <div className="compare-delta" key={optionKey(o)}>
          <p><b>{title(o)} {zh ? "对比" : "vs"} {title(reference)}</b>
            {changes.length ? " · "+changes.join(" · ") : !swaps.length && (zh ? " · 课程和班次相同" : " · Same sections")}</p>
          {swaps.length>0 && <ul>{swaps.map(([code,...details])=>
            <li key={code}><b>{code}</b>{details.length>0 && <span>{details.join(" · ")}</span>}</li>
          )}</ul>}
        </div>;
      })}
    </div>
    <p className="comparison-note">{zh ? "更换基准不会改动已选课表。小图仅显示已知时段。" : "The baseline does not change your pick. Previews show known times."}
      {!!busy.length && (zh ? " 斜纹为固定日程，已从空档扣除。" : " Stripes show commitments, excluded from gaps.")}</p>
    <div className="preview-legend">{courseIds.map(id => <span key={id}><i style={{ backgroundColor: palette.get(id)?.[1] }}/>{id}</span>)}</div>
    <div key={options.map(optionKey).join(";") + relativeTo + sort} className="comparison-scroll" tabIndex={0} role="region" aria-label={zh ? "并排对比课表" : "Side-by-side schedules"}>
      <table className="result-matrix" style={{ minWidth: compact ? undefined : (options.length * 11 + 8) + "rem" }}>
        <thead><tr><th scope="col">{zh ? "每周课表" : "Weekly classes"}</th>
          {options.map(o => <th scope="col" key={optionKey(o)} data-base={o === reference}>
            <strong>{title(o)}</strong>
            {o === reference && <small>{zh ? "基准" : "Baseline"}</small>}
            <button type="button" aria-label={(preview ? (zh ? "预览" : "Preview ") : o === chosen ? (zh ? "返回" : "Back to ") : (zh ? "选用" : "Choose ")) + title(o)} disabled={!ready} onClick={() => onPick(o)}>
              {preview ? (zh ? "预览" : "Preview") : o === chosen ? (zh ? "返回课表" : "View") : (zh ? "选用" : "Choose")}
            </button>
          </th>)}
        </tr></thead>
        <tbody>
          <tr><th scope="row">{zh ? "上课时段" : "Class times"}{compact && <span className="block font-normal">{clock(scale.first)} – {clock(scale.last)}</span>}</th>
            {options.map((o, i) => <td key={optionKey(o)} data-base={i === baseIndex}>
              <WeekPreview busy={busy} scale={scale} index={i} palette={palette} zh={zh} />
              {optionRisks(o,term,prereqs,zh).notices.filter(n=>!/(满员|Full |时间待定|Time TBA)/.test(n)).map(n=><p key={n} className="seat-warning">{n}</p>)}
              {partial[i] && <p className="seat-warning">{zh ? "有缺课或时间待定" : "Missing course or time TBA"}</p>}
              {o.fullSectionIds.length > 0 && <p className="seat-warning">{zh ? "满员 " : "Full "}{o.fullSectionIds.join(", ")}</p>}
            </td>)}
          </tr>
          {visible.map(row => <tr key={row.title}><th scope="row">{row.title}</th>{row.values.map((n, i) => {
            const base = row.values[baseIndex];
            const delta = n != null && base != null && row.show(n) !== row.show(base) ? n - base : 0;
            return <td key={optionKey(options[i])} data-base={i === baseIndex}>
              {n == null ? "—" : row.show(n)}
              {delta !== 0 && <span className="metric-change">{delta > 0 ? "+" : "−"}{(row.difference ?? row.show)(Math.abs(delta))}</span>}
            </td>;
          })}</tr>)}
          {courses.map(row => <tr key={row.id} className="compare-course"><th scope="row">
            <i style={{ backgroundColor: palette.get(row.id)?.[1] }} />{row.id}
          </th>{row.sections.map((section, i) => <td key={optionKey(options[i])} data-base={i === baseIndex}>
            {section ? <SectionSummary section={section} zh={zh} /> : <span className="seat-warning">{zh ? "未排入" : "Not placed"}</span>}
          </td>)}</tr>)}
        </tbody>
      </table>
    </div>
    {changesOnly && !courses.length && <p className="comparison-note">{zh ? "各方案的班次相同。" : "All options use the same sections."}</p>}
  </div>;
}
