import { decimal, GRADES, GRADE_POINTS, MAX_PLANNED_REPEATS, repeatCredits, repeatInputIssue, type GpaCourse, type PlannedRepeat, type Repeat, type Scored } from "@/lib/gpa";

const RULES = "https://registrar.umd.edu/grades-records/grades/course-repeats";
const POLICY = "https://policies.umd.edu/academic-affairs/university-of-maryland-undergraduate-student-course-repeat-policy";
type Translate = (cn: string, en: string) => string;

function EarlyCheck({ name, early, tr, change }: { name: string; early: boolean; tr: Translate; change: (early: boolean) => void }) {
  return <label className="gpa-check"><input type="checkbox" className="size-5" checked={early} onChange={(event) => change(event.target.checked)} />
    {tr("上次在 UMD 首个秋季或春季学期，或在累计尝试满 24 学分的学期及之前", "Earlier attempt in my first fall or spring at UMD, or by the term I reached 24 attempted credits")}<span className="sr-only"> · {name}</span></label>;
}

function RepeatRules({ tr }: { tr: Translate }) {
  return <p>{tr("24 学分含高中毕业后获得的转学分，不含 AP。", "Count post-high-school transfer credits toward 24, excluding AP. ")}{tr("一门课一般只能重修一次，重修总共不超过 18 学分。", "A course can normally be repeated once, and repeats are limited to 18 credits in all.")} <a href={RULES} target="_blank" rel="noopener noreferrer">{tr("重修规则", "Repeat rules")} ↗</a></p>;
}

export function WorseNote({ tr }: { tr: Translate }) {
  return <p className="gpa-caution">{tr("重修成绩更低时，这里按最近一次估算。", "For a lower repeat, this estimate uses the latest grade. ")}<a href={POLICY} target="_blank" rel="noopener noreferrer">{tr("校规", "UMD policy")} ↗</a>{tr("与", " and ")}<a href={RULES} target="_blank" rel="noopener noreferrer">{tr("注册处说明", "the Registrar")} ↗</a>{tr("（取较高分）有差异，请与学院顾问确认。", " (higher grade) differ. Check with your advisor.")}</p>;
}

// "I am repeating this course", under a course row: the earlier grade, and whether it leaves the GPA.
export function RepeatFields({ course, name, tr, change }: { course: GpaCourse; name: string; tr: Translate; change: (repeat: Repeat | undefined) => void }) {
  const { repeat } = course;
  const graded = course.grade && Object.hasOwn(GRADE_POINTS, course.grade) ? GRADE_POINTS[course.grade as Scored] : null;
  const worse = !!repeat?.early && !!repeat.grade && graded !== null && graded < GRADE_POINTS[repeat.grade];
  const issue = repeatInputIssue(course);
  const oldCredits = repeatCredits(course);
  const excluded = !!course.grade && graded === null;
  return <div className="gpa-repeat col-span-full">
    <label className="gpa-check"><input type="checkbox" className="size-5" checked={!!repeat} onChange={(event) => change(event.target.checked ? { grade: "", early: false } : undefined)} />
      {tr("这门是重修", "I am repeating this course")}<span className="sr-only"> · {name}</span></label>
    {repeat && <div className="gpa-repeat-fields">
      <label>{tr("上次成绩", "Earlier grade")}
        <select aria-invalid={issue === "grade"} aria-label={tr("上次成绩", "Earlier grade") + " · " + name} value={repeat.grade} onChange={(event) => change({ ...repeat, grade: event.target.value as Scored | "" })}>
          <option value="">{tr("请选择", "Choose")}</option>
          {GRADES.filter((grade) => grade !== "XF").map((grade) => <option key={grade}>{grade}</option>)}
        </select></label>
      <label>{tr("上次学分", "Earlier credits")}
        <input maxLength={8} inputMode="decimal" aria-label={tr("上次学分", "Earlier credits") + " · " + name} value={repeat.creditText ?? ""} placeholder={String(course.credits || "—")} aria-invalid={issue === "credits"}
          onChange={(event) => change({ ...repeat, creditText: event.target.value || undefined })} /></label>
      <EarlyCheck name={name} early={repeat.early} tr={tr} change={(early) => change({ ...repeat, early })} />
      <p className={issue ? "gpa-repeat-error" : undefined} role="status">
        {excluded ? tr(`${course.grade} 不计入 GPA，上次成绩保留。`, `${course.grade} is excluded. The earlier grade stays.`)
          : issue === "credits" ? tr("上次学分需大于 0、不超过 20。与本次相同可留空。", "Enter more than 0 and up to 20 earlier credits. Leave blank if unchanged.")
          : issue === "grade" ? tr("请选择上次成绩，再估算替换后的累计 GPA。", "Choose the earlier grade to estimate your adjusted GPA.")
          : !repeat.early ? tr("两次成绩都计入。上次成绩可选，成绩单应包含上次成绩。", "Both grades count. Earlier grade optional. Include it in your transcript GPA.")
          : !course.grade ? tr("本次成绩待定，暂保留上次成绩。目标试算会按替换计算。", "The earlier grade stays until graded. Target estimates assume replacement.")
          : tr(`用本次 ${course.grade} 替换上次 ${repeat.grade}（${oldCredits ?? "—"} 学分）。`, `${course.grade} replaces the earlier ${repeat.grade} (${oldCredits ?? "—"} credits).`)}
      </p>
      {worse && <WorseNote tr={tr} />}
      <RepeatRules tr={tr} />
    </div>}
  </div>;
}

// Courses to repeat in a later term, on the graduation tab. Their new credits are added to the credits left.
export function PlannedRepeats({ rows, credits, issue, expected, tr, change }: { rows: PlannedRepeat[]; credits: number; issue: "credits" | "twice" | "mismatch" | null; expected: Scored; tr: Translate; change: (rows: PlannedRepeat[]) => void }) {
  const set = (index: number, next: Partial<PlannedRepeat>) => change(rows.map((row, i) => i === index ? { ...row, ...next } : row));
  const worse = rows.some((row) => row.early && row.grade && GRADE_POINTS[expected] < GRADE_POINTS[row.grade]);
  return <div className="gpa-repeat gpa-planned">
    {rows.length > 0 && <p>{tr("重修的学分会自动加上。上次成绩必须已计入起点 GPA，重修前后按相同学分估算。","Repeat credits are added automatically. Include the earlier grade in your starting GPA. This assumes equal credits for both attempts.")}</p>}
    {rows.map((row, index) => {
      const name = row.id || "#" + (index + 1);
      const amount = decimal(row.creditText, 20);
      return <div className="gpa-repeat-fields" key={index}>
        <label>{tr("课程", "Course")}<input aria-label={tr("重修课程", "Repeat course") + " " + (index + 1)} value={row.id} maxLength={40} placeholder="MATH140" autoCapitalize="characters" autoComplete="off" onChange={(event) => set(index, { id: event.target.value.toUpperCase() })} /></label>
        <label>{tr("学分", "Credits")}<input maxLength={8} inputMode="decimal" aria-label={tr("学分", "Credits") + " · " + name} value={row.creditText} placeholder="4" aria-invalid={!!row.creditText.trim() && !amount} onChange={(event) => set(index, { creditText: event.target.value })} /></label>
        <label>{tr("上次成绩", "Earlier grade")}
          <select aria-label={tr("上次成绩", "Earlier grade") + " · " + name} value={row.grade} onChange={(event) => set(index, { grade: event.target.value as Scored | "" })}>
            <option value="">{tr("请选择", "Choose")}</option>
            {GRADES.filter((grade) => grade !== "XF").map((grade) => <option key={grade}>{grade}</option>)}
          </select></label>
        <button type="button" className="gpa-undo" aria-label={tr("移除重修 · ", "Remove repeat · ") + name} onClick={() => change(rows.filter((_, i) => i !== index))}>{tr("移除", "Remove")}</button>
        <EarlyCheck name={name} early={row.early} tr={tr} change={(early) => set(index, { early })} />
        <p>{!row.grade || !amount ? tr("填好学分和上次成绩后才会计入。", "Add the credits and the earlier grade to count this.")
          : row.early ? tr(`重修后不再算上次的 ${row.grade}。24 学分含转学分，不含 AP。`, `After the repeat, the earlier ${row.grade} no longer counts. The 24 credits include transfer credit but not AP.`)
            : tr(`上次的 ${row.grade} 和新成绩都会计入。`, `Both the earlier ${row.grade} and the new grade will count.`)}</p>
      </div>;
    })}
    {issue && <p role="alert">{issue === "credits" ? tr("重修课的学分应大于 0、不超过 20。", "Credits for a repeat must be above 0 and at most 20.")
      : issue === "mismatch" ? tr("上次成绩或学分与本学期同一门课不符，请核对两处输入。", "Earlier grade or credits don’t match this term’s course. Check both entries.")
      : tr("同一门课填了两次重修（包括本学期课程里标的重修），请删掉一个。", "One course is listed as a repeat twice, counting the ones marked this term. Remove one.")}</p>}
    {credits > 18 && <p className="gpa-caution">{tr("填写的重修共 ", "Repeats entered: ")}{Number(credits.toFixed(3))} {tr("学分，超过了一般的 18 学分上限。", "credits, above the usual limit of 18.")}</p>}
    {worse && <WorseNote tr={tr} />}
    {rows.length > 0 && <RepeatRules tr={tr} />}
    {rows.length < MAX_PLANNED_REPEATS && <button type="button" className="gpa-undo" onClick={() => change([...rows, { id: "", grade: "", creditText: "", early: false }])}>+ {tr("以后要重修的课", "Course to repeat later")}</button>}
  </div>;
}
