import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { activeHeading, READING_LINE_PX } from "./toc.ts";

const headings = [
  { slug: "why", top: -400 },
  { slug: "skills", top: 80 },
  { slug: "project", top: 600 },
];

describe("activeHeading", () => {
  it("lights the last heading past the reading line, and nothing above the first", () => {
    expect(activeHeading(headings, { atBottom: false })).toBe("skills");
    expect(activeHeading([{ slug: "why", top: 500 }], { atBottom: false })).toBeUndefined();
  });

  it("lights the last section at the end of the page", () => {
    expect(activeHeading(headings, { atBottom: true })).toBe("project");
  });

  it("keeps a clicked item lit, even at the end of the page", () => {
    expect(activeHeading(headings, { atBottom: true, pinned: "skills" })).toBe("skills");
    expect(activeHeading(headings, { atBottom: false, pinned: "not-listed" })).toBe("skills");
  });

  it("reads below the line a clicked heading lands on", () => {
    const css = readFileSync(resolve(import.meta.dirname, "../styles/global.css"), "utf-8");
    const landing = Number(/scroll-padding-top:\s*([\d.]+)rem/.exec(css)?.[1]) * 16;
    expect(landing).toBeLessThan(READING_LINE_PX);
    // A second offset would add to the first and bring the bug back.
    expect(css).not.toMatch(/^\s*scroll-margin-top/m);
  });
});
