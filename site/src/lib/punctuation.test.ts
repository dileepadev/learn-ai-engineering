import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const REPO = resolve(import.meta.dirname, "../../..");
const EM_DASH = "\u2014";

function filesUnder(dir: string, extensions: string[]): string[] {
  return readdirSync(join(REPO, dir), { recursive: true, encoding: "utf-8" })
    .filter((name) => extensions.some((extension) => name.endsWith(extension)))
    .filter((name) => !/(^|\/)(node_modules|generated|\.venv|__pycache__)\//.test(name))
    .map((name) => join(REPO, dir, name));
}

/** Comments in the site's own source are for developers, not readers. */
const withoutComments = (source: string): string =>
  source
    .replace(/<!--[\s\S]*?-->/g, (match) => match.replace(/[^\n]/g, ""))
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ""))
    .replace(/(^|\s)\/\/.*$/gm, "$1");

function dashes(files: string[], clean: (source: string) => string = (source) => source): string[] {
  return files.flatMap((file) =>
    clean(readFileSync(file, "utf-8"))
      .split("\n")
      .flatMap((line, index) =>
        line.includes(EM_DASH) ? [`${relative(REPO, file)}:${index + 1}: ${line.trim()}`] : [],
      ),
  );
}

/** The house style has no em-dashes. Use a comma, colon, semicolon, brackets, or a new sentence. */
describe("reader-facing text has no em-dashes", () => {
  it("in the curriculum, the quizzes, and the repo's front pages", () => {
    const files = [
      ...filesUnder("phases", [".md", ".py", ".sql"]),
      ...filesUnder("site/src/content", [".json"]),
      ...["README.md", "STACK.md", "site/README.md"].map((name) => join(REPO, name)),
    ];
    expect(files.length).toBeGreaterThan(50);
    expect(dashes(files)).toEqual([]);
  });

  it("in the site's own copy", () => {
    const files = filesUnder("site/src", [".astro", ".tsx"]);
    // `Dashboard.tsx` matches ranges typed with any dash; that is a pattern, not copy.
    const found = dashes(files, withoutComments).filter((line) => !line.includes("hours?/i"));
    expect(found).toEqual([]);
  });
});
