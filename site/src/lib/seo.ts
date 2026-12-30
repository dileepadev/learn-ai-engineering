/** What search engines and link previews are told about each page. */

import { EDITION } from "./edition.ts";

export const SITE_NAME = "Learn AI Engineering";
export const DEFAULT_DESCRIPTION =
  "A free, interactive, build-first roadmap for modern AI engineering: LLMs, RAG, agents, evals, and production.";

/** Search results cut descriptions off at about this many characters. */
const DESCRIPTION_LIMIT = 160;

/** Shorten to whole words, so a preview never stops in the middle of one. */
export function summarise(text: string, limit = DESCRIPTION_LIMIT): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s,;:(]+$/, "")}…`;
}

/**
 * The one address of a page. The host serves `/x/` and redirects `/x` to it, so the version
 * with the slash is the one to name.
 */
export function canonicalUrl(pathname: string, site: URL | string): string {
  const path = pathname.replace(/index\.html$/, "").replace(/\/*$/, "/");
  return new URL(path, site).href;
}

interface PageInfo {
  title: string;
  description: string;
  url: string;
  homeUrl: string;
}

/** schema.org data: the home page is the course, every other page is a part of it. */
export function structuredData({ title, description, url, homeUrl }: PageInfo): object {
  const course = {
    "@type": "Course",
    "@id": `${homeUrl}#course`,
    name: SITE_NAME,
    description: DEFAULT_DESCRIPTION,
    url: homeUrl,
    inLanguage: "en",
    isAccessibleForFree: true,
    version: EDITION,
    provider: { "@type": "Person", name: "dileepadev", url: "https://github.com/dileepadev" },
  };
  if (url === homeUrl) return { "@context": "https://schema.org", ...course };
  return {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: title,
    description,
    url,
    inLanguage: "en",
    isAccessibleForFree: true,
    isPartOf: { "@type": "Course", "@id": course["@id"], name: SITE_NAME, url: homeUrl },
  };
}

/** JSON for a `<script>`: a `<` in the text must not be able to close the element. */
export const jsonForScript = (data: object): string =>
  JSON.stringify(data).replaceAll("<", "\\u003c");
