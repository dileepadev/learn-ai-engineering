/**
 * GitHub callouts (`> [!TIP]`) for the site.
 *
 * GitHub turns these into coloured boxes; the markdown renderer here has no support for them
 * and prints the marker as text inside a plain quote. Rewriting the rendered HTML, rather
 * than the markdown, keeps the docs exactly as GitHub needs them and leaves the renderer to
 * handle everything inside the box.
 */

/** GitHub's five kinds, with the title and the icon each shows. */
const KINDS = {
  note: { title: "Note", icon: "M12 11v5M12 8h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" },
  tip: {
    title: "Tip",
    icon: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.5.4.8 1 .9 1.6h5.4c.1-.6.4-1.2.9-1.6A6 6 0 0 0 12 3Z",
  },
  important: { title: "Important", icon: "M4 5h16v11h-6l-4 4v-4H4zM12 8v3M12 13.5h.01" },
  warning: { title: "Warning", icon: "M12 4 2.8 20h18.4zM12 10v4M12 17h.01" },
  caution: { title: "Caution", icon: "M8 3h8l5 5v8l-5 5H8l-5-5V8zM12 8v5M12 16h.01" },
} as const;

type Kind = keyof typeof KINDS;

/**
 * A quote whose first paragraph opens with the marker. The marker may sit alone in its
 * paragraph (a blank quoted line follows) or be followed by the text on the next line.
 */
const CALLOUT =
  /<blockquote>\s*<p>\[!(note|tip|important|warning|caution)\]\s*(?:<br\s*\/?>\s*)?(<\/p>)?/gi;

/**
 * Turn callout quotes into styled boxes; ordinary quotes are left alone.
 *
 * @param html - Rendered markdown.
 * @returns The same HTML with a class and a titled first line on every callout.
 */
export function styleCallouts(html: string): string {
  return html.replace(CALLOUT, (_match, marker: string, markerOnly: string | undefined) => {
    const kind = marker.toLowerCase() as Kind;
    const { title, icon } = KINDS[kind];
    const svg =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icon}"/></svg>`;
    return (
      `<blockquote class="callout callout-${kind}">` +
      `<p class="callout-title">${svg}${title}</p>${markerOnly ? "" : "<p>"}`
    );
  });
}
