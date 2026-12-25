import { GRADES, GRADE_POINTS, repeatCredits, type GpaCourse, type Repeat, type Scored } from "@/lib/gpa";

const RULES = "https://registrar.umd.edu/grades-records/grades/course-repeats";

// "I am repeating this course", under a course row: the earlier grade, and whether it leaves the GPA.
export function RepeatFields({ course, name, tr, change }: { course: GpaCourse; name: string; tr: (cn: string, en: string) => string; change: (repeat: Repeat | undefined) => void }) {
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
      <label className="gpa-check"><input type="checkbox" className="size-5" checked={repeat.early} onChange={(event) => change({ ...repeat, early: event.target.checked })} />
        {tr("上次是在入学第一学期，或累计修满 24 学分的那个学期及之前", "The earlier attempt was in my first semester, or no later than the term I reached 24 credits")}</label>
      <p>{!repeat.grade ? tr("选好上次成绩后才会计入。上面的累计 GPA 请填包含上次成绩的数值。", "Choose the earlier grade to count this. Your cumulative GPA should still include it.")
        : repeat.early ? tr(`有了新成绩后，累计 GPA 不再算上次的 ${repeat.grade}。24 学分含转学分，不含 AP。`, `Once the new grade is in, the earlier ${repeat.grade} no longer counts. The 24 credits include transfer credit but not AP.`)
          : tr(`上次的 ${repeat.grade} 和新成绩都计入累计 GPA。`, `Both the earlier ${repeat.grade} and the new grade count.`)}</p>
      {worse && <p className="gpa-caution">{tr("新成绩比上次低时，UMD 两处官方说明不一致：校规写按最近一次算，注册处写按较高的算。这里按最近一次算（结果较低），请向学院的学业顾问确认。", "When the repeat goes worse, UMD’s own pages differ: the policy counts the most recent grade, the Registrar’s page the higher one. This uses the most recent (the lower result). Check with your advisor.")}</p>}
      <p>{tr("一门课一般只能重修一次，重修总共不超过 18 学分。", "A course can normally be repeated once, and repeats are limited to 18 credits in all.")} <a href={RULES} target="_blank" rel="noopener noreferrer">{tr("重修规则", "Repeat rules")} ↗</a></p>
    </div>}
  </div>;
}
