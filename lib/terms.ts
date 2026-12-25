// The two terms the site is built around. A new registration season is set here; no other code names a term.
//   REGISTRATION_TERM  the term students are registering for: the planner's default, live seats, seat alerts,
//                      prerequisite rules and the sample plan
//   CURRENT_TERM       the term in progress: My week, empty rooms, and the courses that run only in that season
// Term codes are YYYYMM: 01 spring, 05 summer, 08 fall, 12 winter.
//
// A term also needs its data. tests/terms.test.mjs fails until each of these is there:
//   data/<term>-catalog.json   node --import tsx scripts/add-catalog-details.mjs [term]
//   lib/course-catalog.ts      the two imports at the top name these catalog files
//   lib/term-calendar.ts       the term's first and last day of classes and its days off
//   lib/term-dates.ts          the term's refund, add/drop and withdrawal deadlines
// Not checked by a test, and worth running again with a new term (course pages show these):
//   public/course-descriptions/   node --import tsx scripts/build-course-descriptions.mjs
export const REGISTRATION_TERM = "202701";
export const CURRENT_TERM = "202608";
