import { describe, expect, it } from "vitest";
import { styleCallouts } from "./callouts.ts";

describe("styleCallouts", () => {
  it("titles a callout and drops the marker", () => {
    const html = styleCallouts("<blockquote>\n<p>[!TIP]\n<strong>Read</strong> this.</p>\n</blockquote>");
    expect(html).toContain('<blockquote class="callout callout-tip">');
    expect(html).toMatch(/<p class="callout-title"><svg.*<\/svg>Tip<\/p><p><strong>Read<\/strong> this\.<\/p>/);
    expect(html).not.toContain("[!TIP]");
  });

  it("leaves no empty paragraph when the marker stands alone", () => {
    const html = styleCallouts("<blockquote>\n<p>[!warning]</p>\n<p>Careful.</p>\n</blockquote>");
    expect(html).toContain("callout-warning");
    expect(html).not.toContain("<p></p>");
    expect(html).toContain("<p>Careful.</p>");
  });

  it("handles several callouts and all five kinds", () => {
    const kinds = ["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"];
    const html = styleCallouts(
      kinds.map((kind) => `<blockquote><p>[!${kind}]\ntext</p></blockquote>`).join("\n"),
    );
    expect(html.match(/callout-title/g)).toHaveLength(5);
  });

  it("does not touch ordinary quotes, unknown markers, or markers in code", () => {
    for (const html of [
      "<blockquote>\n<p>Just a quote.</p>\n</blockquote>",
      "<blockquote><p>[!SOMETHING] else</p></blockquote>",
      "<pre><code>&gt; [!TIP]\n&gt; text</code></pre>",
      "<p>[!TIP] outside a quote</p>",
    ]) {
      expect(styleCallouts(html)).toBe(html);
    }
  });
});
