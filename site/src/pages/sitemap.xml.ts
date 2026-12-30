/** Every page worth finding in a search, for `robots.txt` and Search Console. */

import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { href } from "../lib/href.ts";
import { canonicalUrl } from "../lib/seo.ts";

export const GET: APIRoute = async ({ site }) => {
  const phases = (await getCollection("phases")).map((phase) => `/phases/${phase.id}`);
  const lessons = (await getCollection("lessons")).map((lesson) => `/learn/${lesson.id}`);
  const urls = ["/", "/path", "/role", "/about", ...phases, ...lessons].map(
    (route) => `  <url><loc>${canonicalUrl(href(route), site!)}</loc></url>`,
  );
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`,
    { headers: { "Content-Type": "application/xml" } },
  );
};
