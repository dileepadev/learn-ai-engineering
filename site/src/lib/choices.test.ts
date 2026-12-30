import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import raw from "../content/choices.json" with { type: "json" };
import { forPhase, resolvePath, stackFor, stackTables, toolLink } from "./choices.ts";
import { choicesSchema, loadChoices } from "./choicesSchema.ts";

const choices = loadChoices();
const defaults = resolvePath(choices, { tools: {} });

describe("choices.json", () => {
  it("has no repeated ids, and every cloud service it points at exists", () => {
    const unique = (ids: string[]) => expect(new Set(ids).size).toBe(ids.length);
    unique(choices.cloudServices.map((service) => service.id));
    unique(choices.tools.map((category) => category.id));
    for (const category of choices.tools) unique(category.options.map((option) => option.id));

    const services = new Set(choices.cloudServices.map((service) => service.id));
    for (const { cloudService } of choices.tools.flatMap((category) => category.options)) {
      if (cloudService) expect(services).toContain(cloudService);
    }
  });

  it("is refused when a category has no recommended option", () => {
    const broken = structuredClone(raw) as { tools: { options: { recommended?: boolean }[] }[] };
    delete broken.tools[0]!.options[0]!.recommended;
    expect(choicesSchema.safeParse(broken).success).toBe(false);
  });

  it("matches the tables in STACK.md", () => {
    const stack = readFileSync(resolve(import.meta.dirname, "../../../STACK.md"), "utf-8");
    const block = /<!-- choices:start[^>]*-->\n([\s\S]*?)\n<!-- choices:end -->/.exec(stack)?.[1];
    expect(block?.trim()).toBe(stackTables(choices));
  });
});

describe("resolvePath", () => {
  it("recommends Azure, Python and one tool per category", () => {
    expect(defaults).toEqual({
      cloud: "azure",
      language: "python",
      tools: {
        "model-provider": "anthropic",
        "agent-framework": "langgraph",
        "vector-store": "pgvector",
        evals: "promptfoo",
        observability: "langfuse",
        "deploy-target": "cloud-containers",
      },
    });
  });

  it("keeps the learner's own picks", () => {
    const path = resolvePath(choices, {
      cloud: "gcp",
      language: "typescript",
      tools: { "vector-store": "qdrant" },
    });
    expect(path).toMatchObject({ cloud: "gcp", language: "typescript" });
    expect(path.tools["vector-store"]).toBe("qdrant");
  });

  it("falls back when a pick is gone, or does not work in the chosen language", () => {
    const tools = { "vector-store": "removed-db", "agent-framework": "pydantic-ai" };
    expect(resolvePath(choices, { cloud: "nimbus", tools }).cloud).toBe("azure");
    expect(resolvePath(choices, { tools }).tools).toMatchObject({
      "vector-store": "pgvector",
      "agent-framework": "pydantic-ai",
    });
    expect(
      resolvePath(choices, { language: "typescript", tools }).tools["agent-framework"],
    ).toBe("langgraph");
  });
});

describe("stackFor", () => {
  const names = (rows: { name: string }[]) => rows.map((row) => row.name);

  it("shows only what a phase uses", () => {
    const phase4 = stackFor(forPhase(choices, 4), defaults);
    expect(names(phase4.tools)).toEqual(["Anthropic API", "pgvector"]);
    expect(phase4.cloud).toEqual([]);
    expect(names(phase4.language)).toEqual(["FastAPI", "sentence-transformers"]);
  });

  it("swaps the whole stack for TypeScript", () => {
    const path = resolvePath(choices, { language: "typescript", tools: {} });
    expect(names(stackFor(forPhase(choices, 5), path).tools)).toContain("LangGraph.js");
    expect(names(stackFor(forPhase(choices, 1), path).language)).toEqual(
      expect.arrayContaining(["Zod", "Vitest", "Hono"]),
    );
  });

  it("names the chosen cloud's service, and lists the deploy target once", () => {
    const aws = stackFor(forPhase(choices, 7), resolvePath(choices, { cloud: "aws", tools: {} }));
    expect(aws.tools.find((row) => row.area === "Deploy target")?.name).toBe("Amazon ECS Express Mode");
    expect(names(aws.cloud)).not.toContain("Amazon ECS Express Mode");
    expect(names(aws.cloud)).toContain("Bedrock AgentCore");

    const fly = resolvePath(choices, { tools: { "deploy-target": "fly" } });
    expect(names(stackFor(forPhase(choices, 7), fly).cloud)).toContain("Azure Container Apps");
  });

  it("covers every phase with every combination of picks", () => {
    for (const cloud of choices.clouds) {
      for (const language of choices.languages) {
        const path = resolvePath(choices, { cloud: cloud.id, language: language.id, tools: {} });
        for (let phase = 1; phase <= 8; phase += 1) {
          const stack = stackFor(forPhase(choices, phase), path);
          const rows = [...stack.tools, ...stack.language, ...stack.cloud];
          expect(rows.length).toBeGreaterThan(0);
          expect(rows.every((row) => row.name && row.url)).toBe(true);
        }
      }
    }
  });

  it("uses an option's own link when nothing overrides it", () => {
    const option = choices.tools[2]!.options[1]!;
    expect(toolLink(choices, option, defaults)).toEqual({ name: option.name, url: option.url });
  });
});
