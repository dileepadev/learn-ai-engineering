/**
 * Reads and checks `content/choices.json`.
 *
 * Build-time only: `.astro` files and tests import it, islands get the parsed data as props,
 * so zod never reaches the browser. A typo in the JSON fails the build here with the path of
 * the bad field, instead of showing up as a blank row on the page.
 */

import { z } from "astro/zod";
import raw from "../content/choices.json" with { type: "json" };

const id = z.string().regex(/^[a-z0-9-]+$/);
const url = z.url({ protocol: /^https$/ });
const phases = z.array(z.number().int().min(1).max(8)).min(1);
const language = z.enum(["python", "typescript"]);
const link = z.strictObject({ name: z.string().min(1), url, was: z.string().optional() });
const oneRecommended = (options: { recommended?: boolean }[]): boolean =>
  options.filter((option) => option.recommended).length === 1;

const cloud = z.strictObject({
  id: z.enum(["azure", "aws", "gcp"]),
  name: z.string(),
  recommended: z.boolean().optional(),
  summary: z.string(),
  free: z.string(),
});

const toolOption = z.strictObject({
  id,
  name: z.string(),
  url,
  recommended: z.boolean().optional(),
  summary: z.string(),
  /** Languages it works in. Left out means both. */
  languages: z.array(language).optional(),
  /** The TypeScript package, when it has its own name or docs. */
  typescript: link.optional(),
  /** Stands for whatever the chosen cloud calls this service (an id in `cloudServices`). */
  cloudService: id.optional(),
});

export const choicesSchema = z.strictObject({
  /** When every name, link and free offer here was last checked against the vendor's site. */
  checked: z.iso.date(),
  clouds: z.array(cloud).refine(oneRecommended, "exactly one cloud must be recommended"),
  cloudServices: z.array(
    z.strictObject({
      id,
      need: z.string(),
      replaces: z.string(),
      phases,
      azure: link,
      aws: link,
      gcp: link,
    }),
  ),
  languages: z
    .array(
      z.strictObject({
        id: language,
        name: z.string(),
        recommended: z.boolean().optional(),
        summary: z.string(),
      }),
    )
    .refine(oneRecommended, "exactly one language must be recommended"),
  languageStack: z.array(
    z.strictObject({ area: z.string(), phases, python: link, typescript: link }),
  ),
  tools: z.array(
    z.strictObject({
      id,
      name: z.string(),
      phases,
      options: z
        .array(toolOption)
        .refine(oneRecommended, "exactly one option must be recommended")
        // Falling back to the recommended option must always be possible.
        .refine(
          (options) => options.every((option) => !option.recommended || !option.languages),
          "the recommended option must work in every language",
        ),
    }),
  ),
});

export type Choices = z.infer<typeof choicesSchema>;

export function loadChoices(): Choices {
  return choicesSchema.parse(raw);
}
