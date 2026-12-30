/**
 * All learner state, persisted to localStorage.
 *
 * There is deliberately no account system, so this file is the only thing standing
 * between a learner and losing months of work. That shapes three decisions:
 *
 *  - **Versioned schema.** `version` is checked on read and unknown versions are migrated
 *    or discarded explicitly, so a future format change cannot silently wipe progress.
 *  - **Never throws.** A corrupt or unparseable value falls back to an empty state rather
 *    than taking the whole page down — a broken store must not make the site unusable.
 *  - **Exportable.** `exportState`/`importState` back the JSON download button, because
 *    browser storage is easy to clear by accident and there is no server copy.
 *
 * Only raw facts live here. Percentages and statuses are computed in `curriculum.ts`.
 *
 * New fields are added **additively**: `reconcile` fills in a default for anything an
 * older save lacks, so `SCHEMA_VERSION` only needs to move when an existing field changes
 * meaning. That happened once, for schema 2 (v1.0.0-beta.2): the hash inside every part key
 * stopped covering punctuation. A schema-1 save's ticks are set aside in `legacyParts` and
 * moved over by `migrate.ts`, which loads a table of the old wording on demand.
 */

import { PHASE_WITH_LESSONS, topicById } from "./curriculum.ts";
import { EDITION } from "./edition.ts";

/** The `v1` here names the storage slot, not the schema: renaming it would orphan every save. */
const STORAGE_KEY = "lai:progress:v1";
const SCHEMA_VERSION = 2;

export interface ExerciseRecord {
  passed: boolean;
  passedAt?: string;
  /** The learner's in-progress editor content, so a half-finished drill survives a reload. */
  draft?: string;
}

/**
 * Year-end planner settings — see `sprint.ts`.
 *
 * Only the learner's own input is stored. The plan itself is recomputed from today on every
 * view, so it can never go stale: tick something and every date moves.
 */
export interface PlanSettings {
  /** How many hours a week the learner says they have, or null if never set. */
  hoursPerWeek: number | null;
  /** The learner's own finish date (`YYYY-MM-DD`), or null to use the edition's deadline. */
  finishBy: string | null;
}

/** Where the learner last did something, which is what "Continue" goes back to. */
export interface LastWorked {
  /** Phase slug, e.g. `04-rag`. */
  phase: string;
  /** Lesson slug, when the work was in a Part A topic. */
  topic?: string;
  /** Section id within the phase doc, when the work was a ticked part. */
  section?: string;
  at: string;
}

/** The learner's own picks. Anything missing means "the recommended one", see `choices.ts`. */
export interface PathSettings {
  cloud?: string;
  language?: string;
  /** Tool category id to option id. */
  tools: Record<string, string>;
}

export interface ProgressState {
  version: number;
  /** The roadmap edition this progress was made against — see `edition.ts`. */
  edition: string;
  exercises: Record<string, ExerciseRecord>;
  lessons: Record<string, { readAt: string }>;
  checks: Record<string, { correct: boolean; attempts: number }>;
  criteria: Record<string, boolean>;
  /** Ticked parts of the phase docs, keyed by `Part.key` (see `parts.ts`). */
  parts: Record<string, boolean>;
  /**
   * What each ticked part and criterion said when it was ticked, by key.
   *
   * Counts only include items that still exist, so without this a reworded item's tick
   * would leave the total with no explanation. With it, the progress page can say which
   * item it was.
   */
  wording: Record<string, string>;
  /** Ticks from a schema-1 save still waiting to be moved. Absent once they have been. */
  legacyParts?: Record<string, boolean>;
  /**
   * Part A topics the learner already knows, keyed by topic id. Counted as complete but
   * kept apart from `exercises`, so "tested out" is never mistaken for "passed the tests".
   */
  testedOut: Record<string, { at: string }>;
  sqlDrills: Record<string, { done: boolean }>;
  plan: PlanSettings;
  path: PathSettings;
  lastWorked?: LastWorked;
}

export function emptyState(): ProgressState {
  return {
    version: SCHEMA_VERSION,
    edition: EDITION,
    exercises: {},
    lessons: {},
    checks: {},
    criteria: {},
    parts: {},
    wording: {},
    testedOut: {},
    sqlDrills: {},
    plan: { hoursPerWeek: null, finishBy: null },
    path: { tools: {} },
  };
}

/** A week has 168 hours; anything outside 1–112 (16 a day) is a typo, not a plan. */
export const MAX_HOURS_PER_WEEK = 112;

function reconcilePlan(value: unknown): PlanSettings {
  const plan = typeof value === "object" && value !== null ? (value as Partial<PlanSettings>) : {};
  const hours = plan.hoursPerWeek;
  return {
    hoursPerWeek:
      typeof hours === "number" && Number.isFinite(hours) && hours >= 1 && hours <= MAX_HOURS_PER_WEEK
        ? Math.round(hours)
        : null,
    finishBy: isCalendarDate(plan.finishBy) ? plan.finishBy : null,
  };
}

/** True for a real `YYYY-MM-DD` date. "2027-02-30" has the shape but is not one. */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function reconcilePath(value: unknown): PathSettings {
  const path = typeof value === "object" && value !== null ? (value as Partial<PathSettings>) : {};
  const tools: Record<string, string> = {};
  if (typeof path.tools === "object" && path.tools !== null) {
    for (const [category, option] of Object.entries(path.tools)) {
      if (typeof option === "string") tools[category] = option;
    }
  }
  return {
    ...(typeof path.cloud === "string" ? { cloud: path.cloud } : {}),
    ...(typeof path.language === "string" ? { language: path.language } : {}),
    tools,
  };
}

/** Read `lastWorked`, or the `lastVisited` lesson that schema 1 kept instead. */
function reconcileLastWorked(value: unknown, lastVisited: unknown): LastWorked | undefined {
  if (typeof value === "object" && value !== null) {
    const { phase, topic, section, at } = value as Partial<LastWorked>;
    if (typeof phase === "string") {
      return {
        phase,
        ...(typeof topic === "string" ? { topic } : {}),
        ...(typeof section === "string" ? { section } : {}),
        at: typeof at === "string" ? at : "",
      };
    }
  }
  if (typeof lastVisited === "object" && lastVisited !== null) {
    const { lessonSlug, at } = lastVisited as { lessonSlug?: unknown; at?: unknown };
    if (typeof lessonSlug === "string") {
      return { phase: PHASE_WITH_LESSONS, topic: lessonSlug, at: typeof at === "string" ? at : "" };
    }
  }
  return undefined;
}

/**
 * Coerce whatever came out of storage into a valid state.
 *
 * Every field is rebuilt rather than trusted: a hand-edited or partially-written value
 * must not be able to crash a component that assumes `state.exercises` is an object.
 */
function reconcile(input: unknown): ProgressState {
  const base = emptyState();
  if (typeof input !== "object" || input === null) return base;

  const candidate = input as Partial<ProgressState> & { lastVisited?: unknown };
  const record = <T>(value: unknown): Record<string, T> =>
    typeof value === "object" && value !== null ? (value as Record<string, T>) : {};

  // Schema 1 keys hash punctuation, so they are set aside for `migrate.ts` instead of being
  // read as current ones. `legacyParts` on a schema-2 save means an earlier move was
  // interrupted (offline, say), and simply gets picked up again.
  const savedParts = record<boolean>(candidate.parts);
  const isOld = typeof candidate.version !== "number" || candidate.version < SCHEMA_VERSION;
  const legacyParts = { ...record<boolean>(candidate.legacyParts), ...(isOld ? savedParts : {}) };
  const lastWorked = reconcileLastWorked(candidate.lastWorked, candidate.lastVisited);

  return {
    version: SCHEMA_VERSION,
    // A save from before editions existed was made against the 2026 curriculum.
    edition:
      typeof candidate.edition === "string" && candidate.edition !== "" ? candidate.edition : EDITION,
    exercises: record<ExerciseRecord>(candidate.exercises),
    lessons: record<{ readAt: string }>(candidate.lessons),
    checks: record<{ correct: boolean; attempts: number }>(candidate.checks),
    criteria: record<boolean>(candidate.criteria),
    parts: isOld ? {} : savedParts,
    wording: record<string>(candidate.wording),
    ...(Object.keys(legacyParts).length > 0 ? { legacyParts } : {}),
    testedOut: record<{ at: string }>(candidate.testedOut),
    sqlDrills: record<{ done: boolean }>(candidate.sqlDrills),
    plan: reconcilePlan(candidate.plan),
    path: reconcilePath(candidate.path),
    ...(lastWorked ? { lastWorked } : {}),
  };
}

let state: ProgressState = emptyState();
let loaded = false;
const listeners = new Set<() => void>();

/** Server-side rendering has no localStorage; the store stays empty until hydration. */
const canPersist = (): boolean => typeof window !== "undefined" && "localStorage" in window;

function load(): void {
  if (loaded || !canPersist()) return;
  loaded = true;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) state = reconcile(JSON.parse(stored));
  } catch {
    // Corrupt JSON, or storage blocked entirely (Safari private mode, strict cookie
    // settings). Either way an in-memory session is better than a broken page.
    state = emptyState();
  }
  void finishMigration();
}

/**
 * Move any schema-1 ticks onto current keys.
 *
 * Asynchronous because the table it needs is downloaded only for the saves that need it.
 * Nothing is lost if that fails: `legacyParts` stays in the save and in exports, and the
 * next page load tries again. Ticks made while it was loading are merged with, not replaced.
 */
export async function finishMigration(): Promise<void> {
  if (!state.legacyParts) return;
  try {
    const { upgradeTicks } = await import("./migrate.ts");
    const { legacyParts, ...current } = state;
    if (!legacyParts) return;
    const upgraded = upgradeTicks(legacyParts);
    commit({
      ...current,
      parts: { ...upgraded.parts, ...current.parts },
      wording: { ...upgraded.wording, ...current.wording },
    });
  } catch {
    // Offline or a blocked download. Keep the old ticks for the next visit.
  }
}

function persist(): void {
  if (!canPersist()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Quota exceeded — most likely a very large set of drafts. Keep the in-memory state
    // so the current session still works.
  }
}

function commit(next: ProgressState): void {
  state = next;
  persist();
  for (const listener of listeners) listener();
}

export function getState(): ProgressState {
  load();
  return state;
}

export function subscribe(listener: () => void): () => void {
  load();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Other tabs are the same learner. Without this, two open lessons silently overwrite
// each other's progress on the next write.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY) return;
    state = reconcile(event.newValue ? JSON.parse(event.newValue) : null);
    for (const listener of listeners) listener();
    void finishMigration();
  });
}

// --------------------------------------------------------------------------------------
// Actions
// --------------------------------------------------------------------------------------

const now = (): string => new Date().toISOString();

/** Exercise and SQL drill keys start with the topic id, `01_core_mechanics.last_n_messages`. */
function workedOnTopic(exerciseKey: string): LastWorked {
  const topic = topicById(exerciseKey.split(".")[0] ?? "");
  return { phase: PHASE_WITH_LESSONS, ...(topic ? { topic: topic.lessonSlug } : {}), at: now() };
}

/** Record a pass or a fail for one exercise. A pass is sticky: it never reverts to false. */
export function setExerciseResult(key: string, passed: boolean): void {
  const current = getState().exercises[key];
  // Once earned, a pass stays. Re-running a suite while editing the *next* exercise
  // should not un-complete work that was already green.
  const alreadyPassed = current?.passed ?? false;
  commit({
    ...state,
    exercises: {
      ...state.exercises,
      [key]: {
        ...current,
        passed: passed || alreadyPassed,
        passedAt: passed && !alreadyPassed ? now() : current?.passedAt,
      },
    },
    lastWorked: workedOnTopic(key),
  });
}

export function saveDraft(key: string, draft: string): void {
  const current = getState().exercises[key];
  commit({
    ...state,
    exercises: {
      ...state.exercises,
      [key]: { ...current, passed: current?.passed ?? false, draft },
    },
  });
}

export function clearDraft(key: string): void {
  const current = getState().exercises[key];
  if (!current) return;
  const { draft: _discarded, ...rest } = current;
  commit({ ...state, exercises: { ...state.exercises, [key]: rest } });
}

export function markLessonRead(slug: string): void {
  const existing = getState().lessons[slug];
  const at = now();
  // Keep the original readAt: it marks when the lesson was first opened.
  commit({
    ...state,
    lessons: { ...state.lessons, [slug]: existing ?? { readAt: at } },
    lastWorked: { phase: PHASE_WITH_LESSONS, topic: slug, at },
  });
}

export function recordCheck(id: string, correct: boolean): void {
  const current = getState().checks[id];
  commit({
    ...state,
    checks: {
      ...state.checks,
      [id]: { correct: correct || (current?.correct ?? false), attempts: (current?.attempts ?? 0) + 1 },
    },
  });
}

/**
 * Tick or untick an exit criterion.
 *
 * @param text - The criterion's wording, remembered so a later edit to it can be pointed out.
 */
export function setCriterion(key: string, done: boolean, text?: string): void {
  const current = getState();
  const criteria = { ...current.criteria };
  const wording = { ...current.wording };
  if (done) {
    criteria[key] = true;
    if (text) wording[key] = text;
  } else {
    delete criteria[key];
    delete wording[key];
  }
  // `criterionKey` is `<phase>.<index>`, and a phase slug has no dots.
  const lastWorked = done ? { phase: key.split(".")[0] ?? "", at: now() } : current.lastWorked;
  commit({ ...state, criteria, wording, lastWorked });
}

export function setSqlDrillDone(key: string, done: boolean): void {
  const sqlDrills = { ...getState().sqlDrills };
  if (done) sqlDrills[key] = { done: true };
  else delete sqlDrills[key];
  commit({ ...state, sqlDrills, lastWorked: done ? workedOnTopic(key) : state.lastWorked });
}

/** A part to tick, with the wording to remember alongside it. */
export interface Tick {
  key: string;
  text?: string;
}

/** Tick or untick one part. */
export function setPart(key: string, done: boolean, text?: string): void {
  setParts([{ key, text }], done);
}

/**
 * Tick or untick many parts in one write: "mark this section done".
 *
 * One commit rather than a loop of `setPart` calls: every commit notifies every island on
 * the page and rewrites localStorage, and a section can hold a dozen parts.
 */
export function setParts(ticks: readonly Tick[], done: boolean): void {
  const current = getState();
  const parts = { ...current.parts };
  const wording = { ...current.wording };
  for (const { key, text } of ticks) {
    if (done) {
      parts[key] = true;
      if (text) wording[key] = text;
    } else {
      delete parts[key];
      delete wording[key];
    }
  }
  // `Part.key` is `<phase>/<section>/<hash>`. Clearing a tick is not "working on" a phase.
  const [phase, section] = ticks[0]?.key.split("/") ?? [];
  const lastWorked = done && phase ? { phase, section, at: now() } : current.lastWorked;
  commit({ ...state, parts, wording, lastWorked });
}

/**
 * Fill in the wording of ticks made before wording was kept.
 *
 * Pages call this with the items they are showing. Only ticked items without a wording are
 * touched, and an already remembered wording is never overwritten: the difference between
 * it and today's text is how a rewording is noticed.
 *
 * @param items - Current items as `{ key: text }`.
 */
export function rememberWording(items: Record<string, string>): void {
  const current = getState();
  const missing = Object.entries(items).filter(
    ([key, text]) =>
      text !== "" && !current.wording[key] && (current.parts[key] || current.criteria[key]),
  );
  if (missing.length === 0) return;
  commit({ ...current, wording: { ...current.wording, ...Object.fromEntries(missing) } });
}

/** Accept an item's new wording, so it stops being pointed out as changed. */
export function acceptWording(key: string, text: string): void {
  commit({ ...getState(), wording: { ...state.wording, [key]: text } });
}

/** Drop ticks for good, by key. Used to clear retired ones from the progress page. */
export function forgetTicks(keys: readonly string[]): void {
  const current = getState();
  const parts = { ...current.parts };
  const criteria = { ...current.criteria };
  const wording = { ...current.wording };
  for (const key of keys) {
    delete parts[key];
    delete criteria[key];
    delete wording[key];
  }
  commit({ ...current, parts, criteria, wording });
}

/**
 * Mark a Part A topic as already known — or take that back.
 *
 * Testing out counts the topic as complete for progress, but nothing is written to
 * `exercises`: the drills stay unpassed, so undoing it restores exactly the previous state.
 */
export function setTestedOut(topicId: string, testedOut: boolean): void {
  const next = { ...getState().testedOut };
  if (testedOut) next[topicId] = { at: now() };
  else delete next[topicId];
  commit({ ...state, testedOut: next, lastWorked: testedOut ? workedOnTopic(topicId) : state.lastWorked });
}

/** Save the hours a week the learner can give the plan; null (or nonsense) clears it. */
export function setHoursPerWeek(hours: number | null): void {
  const { plan } = getState();
  commit({ ...state, plan: reconcilePlan({ ...plan, hoursPerWeek: hours }) });
}

/** Save the learner's own finish date; null (or an invalid date) goes back to the edition's. */
export function setFinishBy(date: string | null): void {
  const { plan } = getState();
  commit({ ...state, plan: reconcilePlan({ ...plan, finishBy: date }) });
}

/** Pick a cloud or a language. */
export function setPathChoice(kind: "cloud" | "language", option: string): void {
  commit({ ...getState(), path: { ...state.path, [kind]: option } });
}

/** Pick the tool to use for one category. */
export function setToolChoice(category: string, option: string): void {
  const { path } = getState();
  commit({ ...state, path: { ...path, tools: { ...path.tools, [category]: option } } });
}

/** Go back to the recommended pick everywhere. */
export function resetPath(): void {
  commit({ ...getState(), path: { tools: {} } });
}

export function resetAll(): void {
  commit(emptyState());
}

// --------------------------------------------------------------------------------------
// Export / import
// --------------------------------------------------------------------------------------

export function exportState(): string {
  return JSON.stringify(getState(), null, 2);
}

/**
 * Replace all progress from an exported file.
 *
 * @param json - The contents of a previously exported file.
 * @returns True if the import was applied; false if the text was not valid progress data.
 */
export function importState(json: string): boolean {
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed !== "object" || parsed === null) return false;
    if (!("exercises" in parsed) && !("criteria" in parsed) && !("parts" in parsed)) return false;
    commit(reconcile(parsed));
    // A backup made by beta.1 holds beta.1 keys, and gets the same treatment as a stored save.
    void finishMigration();
    return true;
  } catch {
    return false;
  }
}
