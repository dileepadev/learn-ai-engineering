/**
 * Moves ticks saved by v1.0.0-beta.1 onto today's part keys.
 *
 * Beta.1 hashed an item's punctuation into its key, and beta.2 changed punctuation across
 * the docs, so none of the old hashes can be recomputed from the docs as they are now.
 * `data/beta1-parts.json` is the answer: every key beta.1 shipped, with the wording it was
 * made from, read out of that release's built pages. It is frozen. Never regenerate it.
 *
 * This is its own module so the 54KB table is only downloaded by someone who has an old
 * save. `progress.ts` imports it dynamically, once, and never again after the save is moved.
 */

import beta1Parts from "../data/beta1-parts.json" with { type: "json" };
import { upgradePartKey } from "./parts.ts";

const WORDING_BY_OLD_KEY = beta1Parts as Record<string, string>;

export interface UpgradedTicks {
  parts: Record<string, boolean>;
  wording: Record<string, string>;
}

/**
 * Translate a set of beta.1 part ticks.
 *
 * @param legacy - The `parts` record of a schema-1 save.
 * @returns The same ticks under current keys, with the wording each was made against. A key
 *   the table does not know (a save from an unreleased build) is kept as it is: it will be
 *   listed as a retired tick, which beats silently dropping it.
 */
export function upgradeTicks(legacy: Record<string, boolean>): UpgradedTicks {
  const parts: Record<string, boolean> = {};
  const wording: Record<string, string> = {};
  for (const [oldKey, ticked] of Object.entries(legacy)) {
    if (!ticked) continue;
    const text = WORDING_BY_OLD_KEY[oldKey];
    if (text === undefined) {
      parts[oldKey] = true;
      continue;
    }
    const key = upgradePartKey(oldKey, text);
    parts[key] = true;
    wording[key] = text;
  }
  return { parts, wording };
}
