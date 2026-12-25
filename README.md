<a href="https://terpplan.com/"><img src="assets/readme/college-park.svg" alt="TerpPlan — Course planning for UMD students. College Park at sunset." width="100%"></a>

<p align="center">
  <strong><a href="https://terpplan.com/">Open TerpPlan ↗</a></strong> &nbsp; · &nbsp;
  <a href="https://terpplan.com/plan?demo=1">Try a sample week</a> &nbsp; · &nbsp;
  <a href="https://terpplan.com/gpa">GPA calculator</a> &nbsp; · &nbsp;
  <a href="docs/product-guide.md">Product guide</a> &nbsp; · &nbsp;
  <a href="#中文介绍">中文</a>
</p>

**TerpPlan** is a free, independent planner for University of Maryland students. Compare sections around your work shifts, see what a retake could do to your GPA, and check how this semester fits into your degree. Start in English or Chinese without an account.

## One section swap, six hours back

The [sample week](https://terpplan.com/plan?demo=1) pairs **14 credits** with a **1 to 4 pm shift** every Tuesday and Thursday. Both options fit. The difference is how long you wait between classes.

<p><a href="https://terpplan.com/plan?demo=1"><picture><source media="(max-width: 600px)" srcset="assets/readme/section-swap-mobile.svg"><img src="assets/readme/section-swap.svg" width="100%" alt="Tuesday and Thursday example. Moving COMM107 from 5 pm to 11 am reduces weekly gaps from 7 hours 50 minutes to 1 hour 50 minutes. MATH141, ENGL101 and the work shift stay put."></picture></a></p>

Moving **COMM107 from 5 pm to 11 am** cuts weekly gaps from **7h 50m to 1h 50m**. The other three courses stay put. Both totals exclude work hours.

[Compare schedules →](https://terpplan.com/plan) &nbsp; See which instructors, seats and walking times change before you switch.

## What would a retake change?

Start with a **3.000 GPA over 20 credits**, including a **D** in a four-credit class. If you retake it for an **A** and earn no other letter grades this term, the result depends on how the earlier attempt counts.

| Retake rule | Calculation | GPA |
| :--- | :--- | ---: |
| Both grades count | (60 + 16) ÷ 24 | **3.166** |
| A replaces D | (60 − 4 + 16) ÷ 20 | **3.600** |

[Try a different grade](https://terpplan.com/gpa?view=impact) to see which course moves your GPA most, or [set a graduation target](https://terpplan.com/gpa?view=graduation) to work out the average you’ll need. Check [repeat eligibility](docs/product-guide.md#work-out-your-gpa) with your advisor before relying on a projection.

## Around campus

| Student question | Where to start |
| :--- | :--- |
| Which section fits? | [Look up a course](https://terpplan.com/course) · [Compare instructors](https://terpplan.com/instructor/compare) |
| What counts toward my degree? | [Read a uAchieve audit](https://terpplan.com/audit) · [Explore a minor or second major](https://terpplan.com/minor) |
| When should I take a prerequisite? | [Map the next 4–6 years](https://terpplan.com/roadmap) |
| What if a class fills up? | [See past demand](https://terpplan.com/hard-courses) · [Prepare registration backups](https://terpplan.com/register) |
| Where can I study between classes? | [Open My Week](https://terpplan.com/week) · [Find a study room](https://terpplan.com/rooms) |

<details>
<summary><strong>Privacy, syncing and shared schedules</strong></summary>

- **Grades and GPA** stay in this browser. Course lookups send course codes and term information.
- **Degree audits** are read on your device. The PDF and its full text stay out of storage and uploads. You can save a short audit summary locally.
- **Optional sync** includes plans, preferences and personal event names. Public schedule links and course calendars leave out personal commitments. Anyone with a shared link can view the schedule.

[What gets saved, shared and synced →](docs/product-guide.md#privacy-and-data)

</details>

<details>
<summary><strong>Where the data comes from</strong></summary>

UMD/Testudo and umd.io provide course and section data. PlanetTerp supplies instructor reviews and historical grades. Classroom availability reflects schedules and, when available, UMD 25Live bookings. Seats and room availability can change.

TerpPlan is an independent student project. Complete registration in [Testudo](https://app.testudo.umd.edu/) and confirm degree requirements with your advisor.

[Seat alerts and timing →](docs/product-guide.md#watch-seats-and-act-on-an-opening)

</details>

## 中文介绍

**TerpPlan 是为马里兰大学学生开发的免费选课工具。** 支持中英文，打开就能用，无需注册。

- **[排课与对比](https://terpplan.com/plan?demo=1)**　先留出打工和社团时间，再比较班次、余位、老师和步行时间。上面的示例只把 COMM107 从下午 5 点换到上午 11 点，每周就少等 6 小时。
- **[GPA 与重修](https://terpplan.com/gpa)**　分别试算两次成绩都计入、旧成绩被替换的结果。[单科影响](https://terpplan.com/gpa?view=impact)能帮你安排复习重点，[毕业规划](https://terpplan.com/gpa?view=graduation)能倒推剩余课程需要的平均成绩。
- **[学位与选课](https://terpplan.com/roadmap)**　用 [uAchieve 审计](https://terpplan.com/audit)核对未完成的要求，安排未来学期，在[选课当天](https://terpplan.com/register)查看班号和备选方案。

成绩和 GPA 只保存在当前浏览器。正式选课请前往 Testudo，重修资格和毕业要求请与学院顾问核实。[完整中文指南 →](docs/product-guide.md#中文介绍)

## Development

TypeScript · React · Vinext · Tailwind CSS · Cloudflare Workers · D1 · PDF.js

<details>
<summary><strong>Run locally and check a change</strong></summary>

Use **Node.js 22.13 or newer**.

```sh
npm install
npm run dev
```

If the local database is missing tables, stop the server and run `npm run db:local` before restarting it.

```sh
npx tsc --noEmit
npm run lint
npm test
npm run build
```

[GitHub Actions](https://github.com/Jul11us/terpplan-student-pilot/actions/workflows/ci.yml) checks the code and database migrations. The [live site](https://terpplan.com/) and [seat checker](workers/seat-cron/README.md) deploy separately.

[Developer notes](docs/product-guide.md#development) · [Cover illustration](assets/readme/college-park.svg) · [Schedule diagram](assets/readme/section-swap.svg)

</details>

Thanks to [umd-course-recommender](https://github.com/wonder4hth/umd-course-recommender) for permission to use its degree-audit workflow as an early reference.

[Report an issue](https://github.com/Jul11us/terpplan-student-pilot/issues) &nbsp; · &nbsp; [terpplan@proton.me](mailto:terpplan@proton.me) &nbsp; · &nbsp; [terpplan.com ↗](https://terpplan.com/)
