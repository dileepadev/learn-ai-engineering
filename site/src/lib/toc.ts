/** Which "On this page" item is lit. Pure, so the rules can be tested without a browser. */

export interface HeadingPosition {
  slug: string;
  /** Distance from the top of the viewport, in pixels. */
  top: number;
}

/**
 * How far below the top of the viewport a heading may be and still count as "being read".
 *
 * A clicked heading lands at `scroll-padding-top` (80px, in global.css), so this has to be
 * larger than that. It once was not: the headings also had a `scroll-margin-top`, the two
 * added up to 160px, and every click lit the item above the one clicked.
 */
export const READING_LINE_PX = 112;

/**
 * @param headings - In document order.
 * @param options.atBottom - The page cannot scroll any further.
 * @param options.pinned - The item the reader clicked, until they scroll by themselves.
 */
export function activeHeading(
  headings: readonly HeadingPosition[],
  { atBottom, pinned }: { atBottom: boolean; pinned?: string },
): string | undefined {
  // A clicked item stays lit even where the page is too short to bring it to the top.
  if (pinned && headings.some((heading) => heading.slug === pinned)) return pinned;
  // Short last sections can never reach the reading line, so the end of the page means the
  // last section.
  if (atBottom) return headings.at(-1)?.slug;
  return headings.filter((heading) => heading.top <= READING_LINE_PX).at(-1)?.slug;
}
