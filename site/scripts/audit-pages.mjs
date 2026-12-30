/**
 * Sweeps every page type for runtime errors and accessibility problems.
 *
 * `verify:browser` drives one deep flow on one page. This does the opposite: it visits
 * every kind of page, hydrates every island, and reports anything the browser complains
 * about — uncaught errors, failed requests, non-2xx responses — plus the accessibility
 * issues Astro's dev-toolbar audit surfaces.
 *
 * Needs a server running (`npm run dev` or `npm run preview`):
 *
 *   node scripts/audit-pages.mjs [baseURL]
 *
 * Uses Firefox; set BROWSER=chromium to use Chromium instead.
 */

import playwright from "playwright";

const BASE = process.argv[2] ?? "http://localhost:4321/learn-ai-engineering";

const PAGES = [
  ["dashboard", "/"],
  ["phase 1 (has lessons)", "/phases/01-foundations"],
  ["phase 8 (capstone)", "/phases/08-capstone"],
  ["lesson 01", "/learn/01-core-mechanics"],
  ["lesson 07 (classes)", "/learn/07-oop-just-enough"],
  ["lesson 11 (sql, ungraded)", "/learn/11-a-little-sql"],
  ["phase 7 (stack panel)", "/phases/07-production"],
  ["choose your path", "/path"],
  ["the role", "/role"],
  ["about", "/about"],
  ["progress", "/progress"],
  ["404", "/does-not-exist"],
];

/**
 * Browser noise that is not ours to fix.
 *
 * Firefox warns about `scroll-behavior: smooth` with a sticky header, and about a
 * deprecated WASM opcode emitted by Pyodide's own build. Neither is actionable here, and
 * leaving them in drowns out real findings.
 */
const IGNORED = [
  /scroll-linked positioning effect/i,
  /WebAssembly exception handling 'try' instruction is deprecated/i,
  /downloadable font/i,
];

/** Runs in the page: visible text whose colour is too close to what is behind it. */
function lowContrast() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  // Painting the colours resolves oklch() and transparency the way the browser does.
  const paint = (colours) => {
    context.clearRect(0, 0, 1, 1);
    for (const colour of colours) {
      context.fillStyle = colour;
      context.fillRect(0, 0, 1, 1);
    }
    return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const luminance = (rgb) => {
    const [r, g, b] = rgb.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const found = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode.textContent.trim();
    const element = walker.currentNode.parentElement;
    if (!text || !element?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    if (element.closest("[aria-hidden=true], :disabled, script, style, .sr-only")) continue;
    if (element.closest("label")?.querySelector(":disabled")) continue;
    const layers = [];
    for (let node = element; node; node = node.parentElement) layers.unshift(getComputedStyle(node).backgroundColor);
    const style = getComputedStyle(element);
    const back = luminance(paint(layers));
    const front = luminance(paint([...layers, style.color]));
    const ratio = (Math.max(front, back) + 0.05) / (Math.min(front, back) + 0.05);
    const size = Number.parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) found.add(`contrast ${ratio.toFixed(2)}: "${text.slice(0, 40)}" (${style.color})`);
  }
  return [...found].slice(0, 12);
}

const browser = await playwright[process.env.BROWSER ?? "firefox"].launch();
let total = 0;

for (const [label, path] of PAGES) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const problems = [];

  const note = (message) => {
    if (!IGNORED.some((pattern) => pattern.test(message))) problems.push(message);
  };

  page.on("console", (message) => {
    // The 404 page is expected to be served with a 404 status, which browsers log.
    if (path.includes("does-not-exist") && message.text().includes("404")) return;
    if (message.type() === "error" || message.type() === "warning") {
      note(`[console.${message.type()}] ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => note(`[uncaught] ${error.message}`));
  page.on("requestfailed", (request) =>
    note(`[request failed] ${request.url()} — ${request.failure()?.errorText}`),
  );
  page.on("response", (response) => {
    // The 404 page is expected to be served with a 404 status.
    if (response.status() >= 400 && !path.includes("does-not-exist")) {
      note(`[HTTP ${response.status()}] ${response.url()}`);
    }
  });

  await page
    .goto(`${BASE}${path}`, { waitUntil: "networkidle" })
    .catch((error) => note(`[navigation] ${error.message}`));

  // Scroll to the bottom so every `client:visible` island hydrates.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(2000);

  const a11y = await page.evaluate(() => {
    const found = [];
    const describe = (el) =>
      `<${el.tagName.toLowerCase()}${
        typeof el.className === "string" && el.className ? ` class="${el.className.slice(0, 40)}…"` : ""
      }>`;

    // `??` would stop at an empty string, so fall through on any blank candidate.
    const accessibleName = (el) => {
      const labelledBy = el.getAttribute("aria-labelledby");
      const candidates = [
        el.getAttribute("aria-label"),
        labelledBy ? document.getElementById(labelledBy)?.textContent : null,
        el.textContent,
        el.getAttribute("title"),
        el.querySelector("img[alt]")?.getAttribute("alt"),
      ];
      return candidates.find((value) => value && value.trim() !== "")?.trim() ?? "";
    };

    for (const el of document.querySelectorAll("button")) {
      if (!accessibleName(el)) found.push(`button with no accessible name: ${describe(el)}`);
    }
    for (const el of document.querySelectorAll("a[href]")) {
      if (!accessibleName(el)) found.push(`link with no accessible name: ${describe(el)}`);
    }
    for (const el of document.querySelectorAll("img")) {
      if (!el.hasAttribute("alt")) found.push(`img with no alt: ${el.getAttribute("src")}`);
    }
    for (const el of document.querySelectorAll("input, select, textarea")) {
      const labelled =
        el.getAttribute("aria-label") ||
        el.getAttribute("aria-labelledby") ||
        el.closest("label") ||
        (el.id && document.querySelector(`label[for="${el.id}"]`));
      if (!labelled) {
        found.push(`form control with no label: <${el.tagName.toLowerCase()} type="${el.getAttribute("type")}">`);
      }
    }

    let previous = 0;
    for (const el of document.querySelectorAll("h1,h2,h3,h4,h5,h6")) {
      const level = Number(el.tagName[1]);
      if (previous && level > previous + 1) {
        found.push(`heading jumps h${previous} → h${level}: "${el.textContent.trim().slice(0, 40)}"`);
      }
      previous = level;
    }
    const h1s = document.querySelectorAll("h1").length;
    if (h1s !== 1) found.push(`expected exactly one h1, found ${h1s}`);

    return found;
  });

  problems.push(...a11y);

  // Contrast in both themes (WCAG AA), then every width we support, from 320px up.
  for (const dark of [false, true]) {
    await page.evaluate((on) => document.documentElement.classList.toggle("dark", on), dark);
    await page.waitForTimeout(300);
    for (const found of await page.evaluate(lowContrast)) note(`[${dark ? "dark" : "light"}] ${found}`);
  }
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(150);
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (extra > 0) note(`scrolls sideways by ${extra}px at ${width}px`);
  }

  const unique = [...new Set(problems)];
  console.log(`\n### ${label}  (${path})`);
  if (unique.length === 0) {
    console.log("  clean");
  } else {
    total += unique.length;
    for (const problem of unique) console.log(`  ${problem}`);
  }

  await context.close();
}

await browser.close();
console.log(`\n${total === 0 ? "All pages clean." : `${total} problem(s) found.`}`);
process.exit(total === 0 ? 0 : 1);
