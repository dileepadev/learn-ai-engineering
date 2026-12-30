import { useCallback, useEffect, useRef, useState } from "react";
import { activeHeading } from "../lib/toc.ts";

export interface TocItem {
  depth: number;
  slug: string;
  text: string;
}

/** The heading the reader is in, from where the headings are right now. */
function findActive(items: readonly TocItem[], pinned: string | undefined): string | undefined {
  const headings = items.flatMap(({ slug }) => {
    // Looked up every time rather than cached: island sections (drills, exit criteria)
    // re-render on hydration and replace the nodes a cache would be holding.
    const element = document.getElementById(slug);
    return element ? [{ slug, top: element.getBoundingClientRect().top }] : [];
  });
  const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
  return activeHeading(headings, { atBottom, pinned });
}

/** Keys that scroll a page. Pressing one means the reader has moved on from what they clicked. */
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);

/**
 * Remembers the section the reader jumped to, until they scroll by themselves.
 *
 * Any link to a section counts (this list, the folded one, the sidebar), as does arriving
 * with a `#section` in the address. The scroll events a jump causes look the same as the
 * reader's own, so the pin is released by what causes scrolling: wheel, touch, keys, or
 * grabbing the scrollbar.
 */
function usePinnedSection(onChange: () => void): { current: string | undefined } {
  const pinned = useRef<string | undefined>(undefined);
  useEffect(() => {
    const pin = (hash: string): void => {
      pinned.current = decodeURIComponent(hash.slice(1)) || undefined;
      onChange();
    };
    const release = (): void => {
      pinned.current = undefined;
    };
    // `hashchange` alone would miss a second click on the same link.
    const onClick = (event: MouseEvent): void => {
      const link = (event.target as Element | null)?.closest?.("a[href*='#']") as HTMLAnchorElement | null;
      if (link && link.pathname === location.pathname && link.hash) pin(link.hash);
    };
    const onHashChange = (): void => pin(location.hash);
    const onKey = (event: KeyboardEvent): void => {
      if (SCROLL_KEYS.has(event.key)) release();
    };
    const onPointerDown = (event: PointerEvent): void => {
      if (event.clientX >= document.documentElement.clientWidth) release();
    };

    if (location.hash) pin(location.hash);
    document.addEventListener("click", onClick);
    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("wheel", release, { passive: true });
    window.addEventListener("touchmove", release, { passive: true });
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("wheel", release);
      window.removeEventListener("touchmove", release);
    };
  }, [onChange]);
  return pinned;
}

/**
 * Calls `onFrame` at most once per animation frame while the page scrolls or resizes.
 * Scroll events can fire far faster than the screen redraws; doing layout reads on each
 * one is wasted work.
 */
function useScrollFrame(onFrame: () => void): void {
  useEffect(() => {
    let frame = 0;
    const schedule = (): void => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        onFrame();
      });
    };
    onFrame();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [onFrame]);
}

/**
 * The "On this page" list beside a long page, with the section being read highlighted.
 *
 * The links are plain anchors and work before hydration. Hydration only adds the
 * highlight. Uses a per-frame position check rather than an IntersectionObserver: an
 * observer only reports headings as they cross its margin, so a jump of several sections
 * (a contents click, the End key) can leave the wrong one lit, while checking ~30 headings
 * per frame is cheap and always right.
 */
export function OnThisPage({ items }: { items: TocItem[] }) {
  const [active, setActive] = useState<string | undefined>(undefined);
  const nav = useRef<HTMLElement>(null);
  // Bumping this asks for a fresh reading; the pin itself lives in a ref.
  const [jumps, setJumps] = useState(0);
  const onJump = useCallback(() => setJumps((count) => count + 1), []);
  const pinned = usePinnedSection(onJump);
  // Memoised so the scroll listeners are not torn down and re-added on every render.
  const update = useCallback(() => setActive(findActive(items, pinned.current)), [items, pinned]);
  useScrollFrame(update);
  useEffect(update, [jumps, update]);

  // A long list scrolls by itself, so follow the lit item. The offset is set directly:
  // `scrollIntoView()` would also move the page the reader is scrolling.
  useEffect(() => {
    const scroller = nav.current?.closest<HTMLElement>("[data-scroll-container]");
    const link = nav.current?.querySelector<HTMLElement>("[aria-current]");
    if (!scroller || !link) return;
    const list = scroller.getBoundingClientRect();
    const item = link.getBoundingClientRect();
    const margin = 48;
    if (item.top < list.top + margin) scroller.scrollTop += item.top - list.top - margin;
    else if (item.bottom > list.bottom - margin) scroller.scrollTop += item.bottom - list.bottom + margin;
  }, [active]);

  if (items.length === 0) return null;

  return (
    <nav ref={nav} aria-labelledby="on-this-page-label" className="text-sm">
      <p id="on-this-page-label" className="pb-3 text-xs font-semibold uppercase tracking-wider text-faint">
        On this page
      </p>
      <ol className="space-y-0.5 border-l border-line">
        {items.map((item) => {
          const current = item.slug === active;
          return (
            <li key={item.slug}>
              <a
                href={`#${item.slug}`}
                aria-current={current ? "location" : undefined}
                className={`-ml-px block border-l py-1 leading-snug transition-colors ${
                  item.depth > 2 ? "pl-6 text-xs" : "pl-3"
                } ${
                  current
                    ? "border-accent font-medium text-accent"
                    : "border-transparent text-muted hover:border-line-strong hover:text-ink"
                }`}
              >
                {item.text}
              </a>
            </li>
          );
        })}
      </ol>
      <a href="#main" className="mt-4 inline-flex items-center gap-1.5 text-xs text-faint transition-colors hover:text-ink">
        <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
          <path d="M6 15l6-6 6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Back to top
      </a>
    </nav>
  );
}

/**
 * A thin bar under the header showing how far down the page you are.
 *
 * Written straight to the element's style each frame instead of through React state: it
 * changes on every scroll frame, and a re-render per frame for one number is waste.
 * `transform: scaleX` is used rather than `width` because transforms skip layout.
 */
export function ReadingProgress() {
  const bar = useRef<HTMLDivElement>(null);
  const update = useCallback(() => {
    if (!bar.current) return;
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const fraction = scrollable > 0 ? Math.min(1, window.scrollY / scrollable) : 0;
    bar.current.style.transform = `scaleX(${fraction})`;
  }, []);
  useScrollFrame(update);

  return (
    <div
      ref={bar}
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-16 z-40 h-0.5 origin-left scale-x-0 bg-accent"
    />
  );
}
