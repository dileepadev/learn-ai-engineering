import { describe, expect, it } from "vitest";
import { releaseFrom } from "./release.ts";
import { canonicalUrl, DEFAULT_DESCRIPTION, jsonForScript, structuredData, summarise } from "./seo.ts";

describe("summarise", () => {
  it("leaves short text alone and cuts long text between words", () => {
    expect(summarise("Short  text.")).toBe("Short text.");
    const cut = summarise(`${"word, ".repeat(60)}`);
    expect(cut.length).toBeLessThanOrEqual(160);
    expect(cut).toMatch(/word…$/);
    expect(DEFAULT_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });
});

describe("canonicalUrl", () => {
  it("gives one address however the page was reached", () => {
    const expected = "https://example.test/base/path/";
    for (const path of ["/base/path", "/base/path/", "/base/path/index.html"]) {
      expect(canonicalUrl(path, "https://example.test")).toBe(expected);
    }
  });
});

describe("structuredData", () => {
  it("makes the home page the course and other pages part of it", () => {
    const homeUrl = "https://example.test/";
    const page = { title: "RAG", description: "d", homeUrl };
    expect(structuredData({ ...page, url: homeUrl })).toMatchObject({ "@type": "Course" });
    expect(structuredData({ ...page, url: `${homeUrl}rag/` })).toMatchObject({
      "@type": "LearningResource",
      isPartOf: { url: homeUrl },
    });
  });

  it("cannot close the script element it is written into", () => {
    expect(jsonForScript({ name: "</script>" })).not.toContain("</script>");
  });
});

describe("releaseFrom", () => {
  it("prefers the tag and falls back to package.json", () => {
    expect(releaseFrom("v1.0.0-beta.2\n", "0.0.1")).toBe("v1.0.0-beta.2");
    expect(releaseFrom(undefined, "1.2.3")).toBe("v1.2.3");
    expect(releaseFrom("vnext", "1.2.3")).toBe("v1.2.3");
  });
});
