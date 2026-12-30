import { beforeEach, describe, expect, it } from "vitest";
import beta1Parts from "../data/beta1-parts.json" with { type: "json" };
import { upgradePartKey } from "./parts.ts";
import {
  acceptWording,
  clearDraft,
  emptyState,
  exportState,
  finishMigration,
  forgetTicks,
  getState,
  importState,
  markLessonRead,
  recordCheck,
  rememberWording,
  resetAll,
  resetPath,
  saveDraft,
  setCriterion,
  setExerciseResult,
  setFinishBy,
  setHoursPerWeek,
  setPart,
  setParts,
  setPathChoice,
  setSqlDrillDone,
  setTestedOut,
  setToolChoice,
} from "./progress.ts";

const STORAGE_KEY = "lai:progress:v1";

beforeEach(() => {
  localStorage.clear();
  resetAll();
});

describe("exercise results", () => {
  it("records a pass with a timestamp", () => {
    setExerciseResult("01_core_mechanics.last_n_messages", true);
    const record = getState().exercises["01_core_mechanics.last_n_messages"];
    expect(record?.passed).toBe(true);
    expect(record?.passedAt).toBeTypeOf("string");
  });

  it("keeps a pass sticky when a later run reports failure", () => {
    // Running the suite while editing the *next* exercise must not un-complete work
    // that was already green.
    setExerciseResult("t.a", true);
    setExerciseResult("t.a", false);
    expect(getState().exercises["t.a"]?.passed).toBe(true);
  });

  it("does not overwrite the original pass timestamp", () => {
    setExerciseResult("t.a", true);
    const first = getState().exercises["t.a"]?.passedAt;
    setExerciseResult("t.a", true);
    expect(getState().exercises["t.a"]?.passedAt).toBe(first);
  });
});

describe("drafts", () => {
  it("saves and clears a draft without losing the pass", () => {
    setExerciseResult("t.a", true);
    saveDraft("t.a", "def a(): return 1");
    expect(getState().exercises["t.a"]?.draft).toBe("def a(): return 1");
    expect(getState().exercises["t.a"]?.passed).toBe(true);

    clearDraft("t.a");
    expect(getState().exercises["t.a"]?.draft).toBeUndefined();
    expect(getState().exercises["t.a"]?.passed).toBe(true);
  });
});

describe("lessons, checks, criteria, and SQL drills", () => {
  it("keeps the first readAt on repeat visits", () => {
    markLessonRead("01-core-mechanics");
    const first = getState().lessons["01-core-mechanics"]?.readAt;
    markLessonRead("01-core-mechanics");
    expect(getState().lessons["01-core-mechanics"]?.readAt).toBe(first);
  });

  it("follows what was last worked on, whatever kind of work it was", () => {
    markLessonRead("02-functions");
    expect(getState().lastWorked).toMatchObject({ phase: "01-foundations", topic: "02-functions" });

    setPart("04-rag/resources/abc", true);
    expect(getState().lastWorked).toMatchObject({ phase: "04-rag", section: "resources" });
    expect(getState().lastWorked?.topic).toBeUndefined();

    setCriterion("06-evals-and-observability.2", true);
    expect(getState().lastWorked?.phase).toBe("06-evals-and-observability");

    setExerciseResult("05_files_and_json.read_json_object", false);
    expect(getState().lastWorked?.topic).toMatch(/^05-/);
  });

  it("does not count clearing a tick as working on that phase", () => {
    setPart("04-rag/resources/abc", true);
    setPart("07-production/resources/abc", true);
    setPart("04-rag/resources/abc", false);
    expect(getState().lastWorked?.phase).toBe("07-production");
  });

  it("counts attempts and keeps a correct answer sticky", () => {
    recordCheck("c1", false);
    recordCheck("c1", true);
    recordCheck("c1", false);
    expect(getState().checks.c1).toEqual({ correct: true, attempts: 3 });
  });

  it("deletes rather than stores false for criteria", () => {
    setCriterion("02-llms.1", true);
    expect(getState().criteria["02-llms.1"]).toBe(true);
    setCriterion("02-llms.1", false);
    expect("02-llms.1" in getState().criteria).toBe(false);
  });

  it("tracks SQL drills the same way", () => {
    setSqlDrillDone("11_a_little_sql.11.3", true);
    expect(getState().sqlDrills["11_a_little_sql.11.3"]?.done).toBe(true);
    setSqlDrillDone("11_a_little_sql.11.3", false);
    expect("11_a_little_sql.11.3" in getState().sqlDrills).toBe(false);
  });
});

describe("persistence and recovery", () => {
  it("writes through to localStorage", () => {
    setExerciseResult("t.a", true);
    const raw = localStorage.getItem(STORAGE_KEY);
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw ?? "{}")).toMatchObject({ version: 2 });
  });

  it("round-trips through export and import", () => {
    setExerciseResult("t.a", true);
    setCriterion("02-llms.0", true);
    const exported = exportState();

    resetAll();
    expect(getState().exercises["t.a"]).toBeUndefined();

    expect(importState(exported)).toBe(true);
    expect(getState().exercises["t.a"]?.passed).toBe(true);
    expect(getState().criteria["02-llms.0"]).toBe(true);
  });

  it("rejects a file that is not progress data", () => {
    expect(importState("not json at all")).toBe(false);
    expect(importState('{"unrelated": 1}')).toBe(false);
    expect(importState("null")).toBe(false);
  });

  it("survives a partially-shaped stored value", () => {
    // A hand-edited or half-written value must not crash a component that assumes
    // `state.exercises` is an object.
    expect(importState('{"exercises": null, "criteria": {"a": true}}')).toBe(true);
    expect(getState().exercises).toEqual({});
    expect(getState().criteria.a).toBe(true);
    expect(getState().lessons).toEqual({});
  });
});

describe("emptyState", () => {
  it("is versioned and fully populated", () => {
    const state = emptyState();
    expect(state.version).toBe(2);
    expect(state.edition).toBe("2026");
    expect(state.plan).toEqual({ hoursPerWeek: null, finishBy: null });
    for (const key of [
      "exercises",
      "lessons",
      "checks",
      "criteria",
      "parts",
      "testedOut",
      "sqlDrills",
    ] as const) {
      expect(state[key]).toEqual({});
    }
  });
});

describe("parts, testing out, and the plan", () => {
  it("ticks and unticks one part, deleting rather than storing false", () => {
    setPart("04-rag/resources/abc", true);
    expect(getState().parts["04-rag/resources/abc"]).toBe(true);
    setPart("04-rag/resources/abc", false);
    expect("04-rag/resources/abc" in getState().parts).toBe(false);
  });

  it("marks a whole section in one write", () => {
    let writes = 0;
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, ...args: [string, string]) {
      writes += 1;
      return original.apply(this, args);
    };
    try {
      setParts([{ key: "a" }, { key: "b" }, { key: "c" }], true);
    } finally {
      Storage.prototype.setItem = original;
    }
    expect(writes).toBe(1);
    expect(Object.keys(getState().parts).sort()).toEqual(["a", "b", "c"]);
    setParts([{ key: "a" }, { key: "c" }], false);
    expect(Object.keys(getState().parts)).toEqual(["b"]);
  });

  it("tests out of a topic without touching its drill results", () => {
    setExerciseResult("01_core_mechanics.x", true);
    setTestedOut("01_core_mechanics", true);
    expect(getState().testedOut["01_core_mechanics"]?.at).toBeTypeOf("string");
    setTestedOut("01_core_mechanics", false);
    expect(getState().testedOut).toEqual({});
    expect(getState().exercises["01_core_mechanics.x"]?.passed).toBe(true);
  });

  it("keeps sensible hours a week and drops nonsense", () => {
    setHoursPerWeek(25);
    expect(getState().plan.hoursPerWeek).toBe(25);
    setHoursPerWeek(0);
    expect(getState().plan.hoursPerWeek).toBeNull();
    setHoursPerWeek(500);
    expect(getState().plan.hoursPerWeek).toBeNull();
    setHoursPerWeek(12.6);
    expect(getState().plan.hoursPerWeek).toBe(13);
  });

  it("loads a save from before the 2026 edition with every old tick intact", () => {
    // Exactly the shape the site wrote before parts, testing out, and the plan existed.
    const legacy = JSON.stringify({
      version: 1,
      exercises: { "t.a": { passed: true } },
      lessons: {},
      checks: {},
      criteria: { "02-llms-and-model-apis.0": true },
      sqlDrills: {},
    });
    expect(importState(legacy)).toBe(true);
    const state = getState();
    expect(state.exercises["t.a"]?.passed).toBe(true);
    expect(state.criteria["02-llms-and-model-apis.0"]).toBe(true);
    expect(state).toMatchObject({ edition: "2026", parts: {}, testedOut: {}, plan: { hoursPerWeek: null } });
  });

  it("round-trips the new fields through export and import", () => {
    setPart("01-foundations/resources/x", true);
    setTestedOut("00_python_basics", true);
    setHoursPerWeek(30);
    const exported = exportState();
    resetAll();
    expect(importState(exported)).toBe(true);
    expect(getState().parts["01-foundations/resources/x"]).toBe(true);
    expect(getState().testedOut["00_python_basics"]).toBeDefined();
    expect(getState().plan.hoursPerWeek).toBe(30);
  });

  it("accepts an export that only holds parts", async () => {
    expect(importState('{"parts": {"a": true}}')).toBe(true);
    await finishMigration();
    expect(getState().parts.a).toBe(true);
  });

  it("keeps a finish date, and refuses one that is not a real day", () => {
    setHoursPerWeek(10);
    setFinishBy("2027-03-31");
    expect(getState().plan).toEqual({ hoursPerWeek: 10, finishBy: "2027-03-31" });
    setFinishBy("2027-02-30");
    expect(getState().plan).toEqual({ hoursPerWeek: 10, finishBy: null });
  });

  it("saves path choices and goes back to the recommended ones", () => {
    setPathChoice("cloud", "aws");
    setToolChoice("vector-store", "qdrant");
    expect(getState().path).toEqual({ cloud: "aws", tools: { "vector-store": "qdrant" } });
    expect(importState(exportState())).toBe(true);
    expect(getState().path.tools["vector-store"]).toBe("qdrant");
    resetPath();
    expect(getState().path).toEqual({ tools: {} });
  });
});

describe("saves from v1.0.0-beta.1", () => {
  const oldKeys = Object.keys(beta1Parts);

  /** What beta.1 wrote for a learner who had ticked everything. */
  const beta1Save = (): string =>
    JSON.stringify({
      version: 1,
      edition: "2026",
      exercises: {},
      lessons: {},
      checks: {},
      criteria: { "04-rag.1": true },
      parts: Object.fromEntries(oldKeys.map((key) => [key, true])),
      testedOut: {},
      sqlDrills: {},
      plan: { hoursPerWeek: 20 },
      lastVisited: { lessonSlug: "05-files-and-json", at: "2026-11-20T10:00:00.000Z" },
    });

  it("moves every tick, with its wording, when a backup is imported", async () => {
    expect(importState(beta1Save())).toBe(true);
    await finishMigration();
    const state = getState();
    expect(Object.keys(state.parts)).toHaveLength(oldKeys.length);
    for (const [key, text] of Object.entries(beta1Parts)) {
      const moved = upgradePartKey(key, text);
      expect(state.parts[moved], text).toBe(true);
      expect(state.wording[moved]).toBe(text);
    }
    expect(state.legacyParts).toBeUndefined();
    expect(state).toMatchObject({
      version: 2,
      criteria: { "04-rag.1": true },
      plan: { hoursPerWeek: 20, finishBy: null },
      lastWorked: { phase: "01-foundations", topic: "05-files-and-json" },
    });
  });

  it("moves them once: a later export and import changes nothing", async () => {
    importState(beta1Save());
    await finishMigration();
    const first = exportState();
    importState(first);
    await finishMigration();
    expect(exportState()).toBe(first);
  });

  it("loses nothing if the save is exported before the move finishes", async () => {
    importState(beta1Save());
    const midway = exportState();
    resetAll();
    importState(midway);
    await finishMigration();
    expect(Object.keys(getState().parts)).toHaveLength(oldKeys.length);
  });

  it("keeps a tick made while the move was still loading", async () => {
    importState(beta1Save());
    setPart("04-rag/resources/new", true, "Something new");
    await finishMigration();
    expect(getState().parts["04-rag/resources/new"]).toBe(true);
    expect(Object.keys(getState().parts)).toHaveLength(oldKeys.length + 1);
  });
});

describe("remembered wording", () => {
  it("is stored with a tick and dropped with it", () => {
    setPart("p/s/1", true, "Read the docs");
    setCriterion("p.0", true, "I can explain it");
    expect(getState().wording).toEqual({ "p/s/1": "Read the docs", "p.0": "I can explain it" });
    setPart("p/s/1", false);
    expect(getState().wording).toEqual({ "p.0": "I can explain it" });
  });

  it("is filled in for older ticks but never overwritten", () => {
    setPart("p/s/1", true);
    setPart("p/s/2", true, "Original wording");
    rememberWording({ "p/s/1": "One", "p/s/2": "Newer wording", "p/s/3": "Not ticked" });
    expect(getState().wording).toEqual({ "p/s/1": "One", "p/s/2": "Original wording" });
  });

  it("can be accepted, or forgotten along with the tick", () => {
    setCriterion("p.0", true, "Old");
    acceptWording("p.0", "New");
    expect(getState().wording["p.0"]).toBe("New");
    forgetTicks(["p.0"]);
    expect(getState().criteria).toEqual({});
    expect(getState().wording).toEqual({});
  });
});
