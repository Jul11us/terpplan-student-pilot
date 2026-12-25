import { decimal, GRADES, GRADE_POINTS, MAX_PLANNED_REPEATS, repeatCredits, type GpaCourse, type PlannedRepeat, type Repeat, type Scored } from "@/lib/gpa";

const RULES = "https://registrar.umd.edu/grades-records/grades/course-repeats";
type Translate = (cn: string, en: string) => string;

function EarlyCheck({ early, tr, change }: { early: boolean; tr: Translate; change: (early: boolean) => void }) {
  return <label className="gpa-check"><input type="checkbox" className="size-5" checked={early} onChange={(event) => change(event.target.checked)} />
    {tr("上次是在入学第一学期，或累计修满 24 学分的那个学期及之前", "The earlier attempt was in my first semester, or no later than the term I reached 24 credits")}</label>;
}

function RepeatRules({ tr }: { tr: Translate }) {
  return <p>{tr("一门课一般只能重修一次，重修总共不超过 18 学分。", "A course can normally be repeated once, and repeats are limited to 18 credits in all.")} <a href={RULES} target="_blank" rel="noopener noreferrer">{tr("重修规则", "Repeat rules")} ↗</a></p>;
}

function WorseNote({ tr }: { tr: Translate }) {
  return <p className="gpa-caution">{tr("新成绩比上次低时，UMD 两处官方说明不一致：校规写按最近一次算，注册处写按较高的算。这里按最近一次算（结果较低），请向学院的学业顾问确认。", "When the repeat goes worse, UMD’s own pages differ: the policy counts the most recent grade, the Registrar’s page the higher one. This uses the most recent (the lower result). Check with your advisor.")}</p>;
}

// "I am repeating this course", under a course row: the earlier grade, and whether it leaves the GPA.
export function RepeatFields({ course, name, tr, change }: { course: GpaCourse; name: string; tr: Translate; change: (repeat: Repeat | undefined) => void }) {
  const { repeat } = course;
  const graded = course.grade && Object.hasOwn(GRADE_POINTS, course.grade) ? GRADE_POINTS[course.grade as Scored] : null;
  const worse = !!repeat?.early && !!repeat.grade && graded !== null && graded < GRADE_POINTS[repeat.grade];
  return <div className="gpa-repeat col-span-full">
    <label className="gpa-check"><input type="checkbox" className="size-5" checked={!!repeat} onChange={(event) => change(event.target.checked ? { grade: "", early: false } : undefined)} />
      {tr("这门是重修", "I am repeating this course")}</label>
    {repeat && <div className="gpa-repeat-fields">
      <label>{tr("上次成绩", "Earlier grade")}
        <select aria-label={tr("上次成绩", "Earlier grade") + " · " + name} value={repeat.grade} onChange={(event) => change({ ...repeat, grade: event.target.value as Scored | "" })}>
          <option value="">{tr("请选择", "Choose")}</option>
          {GRADES.filter((grade) => grade !== "XF").map((grade) => <option key={grade}>{grade}</option>)}
        </select></label>
      <label>{tr("上次学分", "Earlier credits")}
        <input inputMode="decimal" aria-label={tr("上次学分", "Earlier credits") + " · " + name} value={repeat.creditText ?? ""} placeholder={String(course.credits || "—")} aria-invalid={repeatCredits(course) === null}
          onChange={(event) => change({ ...repeat, creditText: event.target.value || undefined })} /></label>
      <EarlyCheck early={repeat.early} tr={tr} change={(early) => change({ ...repeat, early })} />
      <p>{!repeat.grade ? tr("选好上次成绩后才会计入。上面的累计 GPA 请填包含上次成绩的数值。", "Choose the earlier grade to count this. Your cumulative GPA should still include it.")
        : repeat.early ? tr(`有了新成绩后，累计 GPA 不再算上次的 ${repeat.grade}。24 学分含转学分，不含 AP。`, `Once the new grade is in, the earlier ${repeat.grade} no longer counts. The 24 credits include transfer credit but not AP.`)
          : tr(`上次的 ${repeat.grade} 和新成绩都计入累计 GPA。`, `Both the earlier ${repeat.grade} and the new grade count.`)}</p>
      {worse && <WorseNote tr={tr} />}
      <RepeatRules tr={tr} />
    </div>}
  </div>;
}

// Courses to repeat in a later term, on the graduation tab. Their new credits are added to the credits left.
export function PlannedRepeats({ rows, credits, issue, expected, tr, change }: { rows: PlannedRepeat[]; credits: number; issue: "credits" | "twice" | null; expected: Scored; tr: Translate; change: (rows: PlannedRepeat[]) => void }) {
  const set = (index: number, next: Partial<PlannedRepeat>) => change(rows.map((row, i) => i === index ? { ...row, ...next } : row));
  const worse = rows.some((row) => row.early && row.grade && GRADE_POINTS[expected] < GRADE_POINTS[row.grade]);
  return <div className="gpa-repeat gpa-planned">
    {rows.length > 0 && <p>{tr("以后要重修的课。重修的学分会自动加上，不用填进剩余学分；上次成绩要已经算在起点的 GPA 里。", "Courses to repeat later. Their credits are added for you, so leave them out of the credits left. The earlier grade must already be in your starting GPA.")}</p>}
    {rows.map((row, index) => {
      const name = row.id || "#" + (index + 1);
      const amount = decimal(row.creditText, 20);
      return <div className="gpa-repeat-fields" key={index}>
        <label>{tr("课程", "Course")}<input value={row.id} maxLength={40} placeholder="MATH140" autoCapitalize="characters" autoComplete="off" onChange={(event) => set(index, { id: event.target.value.toUpperCase() })} /></label>
        <label>{tr("学分", "Credits")}<input inputMode="decimal" aria-label={tr("学分", "Credits") + " · " + name} value={row.creditText} placeholder="4" aria-invalid={!!row.creditText.trim() && !amount} onChange={(event) => set(index, { creditText: event.target.value })} /></label>
        <label>{tr("上次成绩", "Earlier grade")}
          <select aria-label={tr("上次成绩", "Earlier grade") + " · " + name} value={row.grade} onChange={(event) => set(index, { grade: event.target.value as Scored | "" })}>
            <option value="">{tr("请选择", "Choose")}</option>
            {GRADES.filter((grade) => grade !== "XF").map((grade) => <option key={grade}>{grade}</option>)}
          </select></label>
        <button type="button" className="gpa-undo" aria-label={tr("移除重修 · ", "Remove repeat · ") + name} onClick={() => change(rows.filter((_, i) => i !== index))}>{tr("移除", "Remove")}</button>
        <EarlyCheck early={row.early} tr={tr} change={(early) => set(index, { early })} />
        <p>{!row.grade || !amount ? tr("填好学分和上次成绩后才会计入。", "Add the credits and the earlier grade to count this.")
          : row.early ? tr(`重修后不再算上次的 ${row.grade}。24 学分含转学分，不含 AP。`, `After the repeat, the earlier ${row.grade} no longer counts. The 24 credits include transfer credit but not AP.`)
            : tr(`上次的 ${row.grade} 和新成绩都会计入。`, `Both the earlier ${row.grade} and the new grade will count.`)}</p>
      </div>;
    })}
    {issue && <p role="alert">{issue === "credits" ? tr("重修课的学分应大于 0、不超过 20。", "Credits for a repeat must be above 0 and at most 20.")
      : tr("同一门课填了两次重修（包括本学期课程里标的重修），请删掉一个。", "One course is listed as a repeat twice, counting the ones marked this term. Remove one.")}</p>}
    {credits > 18 && <p className="gpa-caution">{tr("填写的重修共 ", "Repeats entered: ")}{Number(credits.toFixed(3))} {tr("学分，超过了一般的 18 学分上限。", "credits, above the usual limit of 18.")}</p>}
    {worse && <WorseNote tr={tr} />}
    {rows.length > 0 && <RepeatRules tr={tr} />}
    {rows.length < MAX_PLANNED_REPEATS && <button type="button" className="gpa-undo" onClick={() => change([...rows, { id: "", grade: "", creditText: "", early: false }])}>+ {tr("以后要重修的课", "Course to repeat later")}</button>}
  </div>;
}
