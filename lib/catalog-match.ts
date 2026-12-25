// Course search over a bundled catalog, for the planner's search box, the header's and the four-year plan.
//
// Every typed word must be found in a course: in its title, or as its subject ("cs", "bio") or number. Words
// may come in any order and unfinished; "calculus 3" is Calculus III; the short names below are spelled out;
// and a word that no course has is read as the nearest title word.

type Matchable = { course_id: string; name: string; department?: string };

// What students call a subject, and its course prefix. The first group also stands for the subject itself, so
// "cs 131" and "bio" find its courses; the second only puts that subject's courses first.
const SUBJECT_NAMES = new Map(Object.entries({
  cs: "cmsc", compsci: "cmsc", bio: "bsci", ee: "enee", ece: "enee", gov: "gvpt", govt: "gvpt",
  polisci: "gvpt", psych: "psyc", soc: "socy", stats: "stat", kines: "knes", crim: "ccjs", bus: "bmgt",
}));
const SUBJECT_WORDS = new Map(Object.entries({
  computer: "cmsc", programming: "cmsc", software: "cmsc", algorithms: "cmsc", machine: "cmsc", government: "gvpt", political: "gvpt", politics: "gvpt", psychology: "psyc",
  biology: "bsci", sociology: "socy", statistics: "stat", kinesiology: "knes", criminology: "ccjs", business: "bmgt", accounting: "bmgt",
  calculus: "math", calc: "math", algebra: "math", chemistry: "chem", physics: "phys", economics: "econ", microeconomics: "econ",
  macroeconomics: "econ", history: "hist", philosophy: "phil", english: "engl", communication: "comm", linguistics: "ling",
  anthropology: "anth", astronomy: "astr", geology: "geol", geography: "geog", spanish: "span", french: "fren", chinese: "chin",
}));
// Short or everyday names for what titles call something else.
const PHRASES = new Map(Object.entries({
  stats: "statistics", orgo: "organic chemistry", pchem: "physical chemistry", ochem: "organic chemistry", diffeq: "differential equations",
  linalg: "linear algebra", multivariable: "calculus iii", oop: "object oriented programming", ai: "artificial intelligence", ml: "machine learning",
  os: "operating systems", hci: "human computer interaction", nlp: "natural language processing", compsci: "computer science",
  "public speaking": "oral communication", ds: "data science",
}));
const ROMAN = new Map(Object.entries({ i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8" }));
const FILLER = new Set(["a", "an", "and", "for", "in", "of", "on", "the", "to", "with"]);

const wordsOf = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((word) => ROMAN.get(word) ?? word);
const squeeze = (text: string) => text.toLowerCase().replace(/\s+/g, "");

type Entry = { id: string; subject: string; number: string; text: string; words: string[]; topic: number; rarity: number };
const entries = new WeakMap<Matchable, Entry>();
function entryOf(course: Matchable) {
  let entry = entries.get(course);
  if (!entry) {
    const id = squeeze(course.course_id);
    // "Special Topics in Economics; Sports Economics": the words after the semicolon are this section's topic.
    const [title = "", ...rest] = course.name.split(";");
    const first = wordsOf(title);
    entry = { id, subject: id.slice(0, 4), number: id.slice(4), text: `${course.course_id} ${course.name} ${course.department ?? ""}`.toLowerCase(), words: [...first, ...wordsOf(rest.join(" "))], topic: first.length,
      // Lower levels first; graduate courses and one-off topics are rarely what a student planning a term is after.
      rarity: Number(id[4]) / 10 + (id[4]! >= "6" ? 1.5 : 0) + (/special topics|selected topics|independent study|seminar/i.test(title) ? 1 : 0) || 0 };
    entries.set(course, entry);
  }
  return entry;
}

// How well one typed word fits a course; null when it is not there. Lower is better.
function wordCost(word: string, entry: Entry) {
  let best = SUBJECT_NAMES.get(word) === entry.subject || word === entry.subject || (/^\d{2,3}[a-z]{0,2}$/.test(word) && entry.number.startsWith(word)) ? 2 : Infinity;
  // A lone digit is a course's part ("Calculus 3"), not the start of a year; one letter is a whole word ("C").
  const whole = word.length < 2 || /^\d+$/.test(word);
  // "Networks" also finds "Network"; words like "physics" and "calculus" are no plurals.
  const single = word.length > 4 && /[^sciu]s$/.test(word) ? word.slice(0, -1) : word;
  entry.words.forEach((other, index) => {
    // "Economics" is as much the subject of "Microeconomics" as of "Economics".
    const fit = other === word || other === "micro" + word || other === "macro" + word ? 0 : whole ? Infinity : other.startsWith(single) ? 0.5 : word.length > 2 && other.includes(word) ? 3 : Infinity;
    best = Math.min(best, fit + (index >= entry.topic ? 1 : 0));
  });
  return best === Infinity ? null : best;
}

function titleCost(words: string[], entry: Entry) {
  let cost = 0;
  for (const word of words) {
    const one = wordCost(word, entry);
    if (one === null) return null;
    cost += one;
  }
  if (words.some((word) => (SUBJECT_NAMES.get(word) ?? SUBJECT_WORDS.get(word)) === entry.subject)) cost -= 2;
  if (words.length > 1 && (" " + entry.words.join(" ")).includes(" " + words.join(" "))) cost -= 1;
  return cost + entry.rarity;
}

const near = new WeakMap<readonly Matchable[], { titleWords: Map<string, number>; fixed: Map<string, string | null> }>();
// The title word a misspelled one most likely stands for: one slip in 6 or 7 letters, two in longer words, and
// the first letter right; the more common word when two are as near. Shorter words are too often a surname.
// Words with digits are left alone, so a wrong course number never finds another course.
function correct(word: string, courses: readonly Matchable[]) {
  if (word.length < 6 || /\d/.test(word)) return null;
  let known = near.get(courses);
  if (!known) {
    const titleWords = new Map<string, number>();
    for (const course of courses) for (const other of entryOf(course).words) titleWords.set(other, (titleWords.get(other) ?? 0) + 1);
    near.set(courses, known = { titleWords, fixed: new Map() });
  }
  const before = known.fixed.get(word);
  if (before !== undefined) return before;
  let best: string | null = null, slips = word.length < 8 ? 1 : 2, common = 0;
  for (const [other, times] of known.titleWords) {
    if (other[0] !== word[0] || Math.abs(other.length - word.length) > slips) continue;
    const count = slipsBetween(word, other);
    if (count < slips || (count === slips && times > common)) { best = other; slips = count; common = times; }
  }
  if (known.fixed.size >= 500) known.fixed.clear();
  known.fixed.set(word, best);
  return best;
}

// Letters added, dropped, changed or swapped with their neighbour.
function slipsBetween(a: string, b: string) {
  let older: number[] = [], last = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j]!, older[j - 2]! + 1);
    }
    older = last;
    last = row;
  }
  return last[b.length]!;
}

// The typed words, and the same with a short name spelled out.
function readings(text: string) {
  const all = wordsOf(text);
  const words = all.filter((word) => !FILLER.has(word));
  const typed = words.length ? words : all;
  const plain = " " + typed.join(" ") + " ";
  const spelled = [...PHRASES].reduce((line, [short, long]) => line.replace(` ${short} `, ` ${wordsOf(long).join(" ")} `), plain);
  return spelled === plain ? [typed] : [typed, spelled.trim().split(" ")];
}

// Course codes beat titles: "MATH" should list MATH courses before AMSC "Mathematical Modeling".
// Order: exact code, code prefix, code contains, then titles by how well they fit.
export function matchCourses<T extends Matchable>(courses: T[], query: string, limit: number): T[] {
  const text = query.trim().toLowerCase();
  if (text.length < 2) return [];
  const compact = squeeze(text);
  // "cs 131" is CMSC131, and "cs" the CMSC courses.
  const [, letters = "", rest = ""] = /^([a-z]+)(\d.*)?$/.exec(compact) ?? [];
  const code = SUBJECT_NAMES.has(letters) ? SUBJECT_NAMES.get(letters)! + rest : compact;
  // A full course code means that course only: when it is not listed, the page says so.
  const onlyCode = /^[a-z]{4}\d{3}[a-z0-9]{0,2}$/.test(code);

  const search = (tries: string[][]) => courses.flatMap((course) => {
    const entry = entryOf(course);
    let cost = entry.id === code ? -40 : entry.id.startsWith(code) ? -30 : entry.id.startsWith(compact) ? -20 : null;
    // "ml" is machine learning before it is the start of MLAW.
    if (cost !== null && code.length < 4 && PHRASES.has(code)) cost = 5;
    if (cost === null && (code.length > 3 || /\d/.test(code)) && entry.id.includes(code)) cost = -10;
    if ((cost === null || cost > 0) && !onlyCode) {
      const fits = tries.map((words) => titleCost(words, entry)).filter((fit) => fit !== null);
      if (text.length > 2 && entry.text.includes(text)) fits.push(3);
      if (fits.length) cost = Math.min(cost ?? Infinity, ...fits);
    }
    return cost === null ? [] : [{ course, cost }];
  });

  // Text with signs the words leave out, such as "C++", is looked for as it stands when a title has it.
  const signs = /[+#]/.test(text) && courses.some((course) => entryOf(course).text.includes(text));
  const tries = onlyCode || signs ? [] : readings(text).filter((words) => words.length);
  let found = search(tries);
  if (!found.length && tries.length) {
    const fixed = tries[0]!.map((word) => courses.some((course) => wordCost(word, entryOf(course)) !== null) ? word : correct(word, courses));
    if (fixed.every((word) => word !== null) && fixed.join(" ") !== tries[0]!.join(" ")) found = search([fixed as string[]]);
  }
  return found
    .sort((a, b) => a.cost - b.cost || a.course.course_id.localeCompare(b.course.course_id, "en", { numeric: true }))
    .slice(0, limit)
    .map(({ course }) => course);
}
