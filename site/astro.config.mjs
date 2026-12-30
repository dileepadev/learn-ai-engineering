// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";

// GitHub Pages serves this repo as a *project page*, i.e. at
// https://dileepadev.github.io/learn-ai-engineering/ — not at the domain root.
// `base` is what makes every generated link and asset URL carry that prefix.
// Get it wrong and the site 404s on Pages while working perfectly in `astro dev`.
const SITE = "https://dileepadev.github.io";
const BASE = "/learn-ai-engineering";

export default defineConfig({
  site: SITE,
  base: BASE,
  output: "static",
  trailingSlash: "ignore",
  // Astro 7 changed the default to "jsx", which drops whitespace containing a line
  // break between text and an element, so "generated from\n<code>phases/</code>" rendered as
  // "generated fromphases/". `true` is the Astro 6 behaviour: collapse runs of whitespace
  // but keep one space. Templates in this repo wrap prose across lines and rely on it.
  compressHTML: true,
  integrations: [react()],
  markdown: {
    // The lessons are dense with fenced Python. Shiki's dual-theme output lets one
    // build serve both colour schemes via CSS variables, so highlighting follows the
    // site's dark mode without shipping a second copy of every token. The plain GitHub themes
    // draw comments below the 4.5:1 contrast that small text needs, and the lessons teach
    // through comments.
    shikiConfig: {
      themes: { light: "github-light-high-contrast", dark: "github-dark-high-contrast" },
      wrap: false,
    },
  },
  vite: {
    // Tailwind runs as a Vite plugin. Under Astro 6 it went through PostCSS instead,
    // because Astro nested its own Vite 7 copy while vitest hoisted Vite 8, and the plugin
    // bound to the wrong one. Astro 7 is on Vite 8, so the tree has a single Vite again
    // (check with `npm ls vite`). The PostCSS route also stopped working: Vite 8 resolves
    // CSS `@import`s itself before PostCSS plugins run, and it could not resolve
    // `@import "tailwindcss"`. If `npm ls vite` ever shows two copies, expect this to break.
    plugins: [tailwindcss()],
    worker: {
      // The Pyodide worker is an ES module; the default `iife` worker format cannot
      // carry the dynamic import it uses to pull the runtime.
      format: "es",
    },
  },
});
