/**
 * Draws `public/share.png`, the picture shown when a page is linked in a chat or a post.
 * Run it by hand after changing the wording: `node scripts/share-image.mjs`
 */

import { chromium } from "playwright";

const phases = ["Foundations", "LLMs", "Prompting", "RAG", "Agents", "Evals", "Production", "Capstone"];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<style>
  * { box-sizing: border-box; margin: 0 }
  body { width: 1200px; height: 630px; padding: 80px; background: #0d0f12; color: #f3f4f6;
         font-family: "Noto Sans", system-ui, sans-serif; display: flex; flex-direction: column }
  .mark { width: 84px; height: 84px; border-radius: 20px; background: #0b6bd3; color: #fff;
          display: grid; place-items: center; font-size: 38px; font-weight: 700 }
  h1 { font-size: 84px; letter-spacing: -2.5px; margin-top: 40px }
  p { font-size: 34px; color: #b3bac5; margin-top: 18px }
  ol { list-style: none; padding: 0; margin-top: auto; display: flex; gap: 10px }
  li { flex: 1; border-top: 5px solid #3b93f0; padding-top: 14px; font-size: 19px; color: #d5dae1 }
</style>
<div class="mark">AI</div><h1>Learn AI Engineering</h1>
<p>A free, interactive, build-first roadmap in eight phases</p>
<ol>${phases.map((name) => `<li>${name}</li>`).join("")}</ol>`);
await page.screenshot({ path: new URL("../public/share.png", import.meta.url).pathname });
await browser.close();
