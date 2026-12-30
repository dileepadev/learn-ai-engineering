/**
 * The eight phases as every page sees them, loaded once per build.
 *
 * Server-only: it imports `astro:content`, so only `.astro` files and endpoints may import
 * it. React islands get the data as props, or through `phaseCounts.ts` for the counts.
 */

import { getCollection } from "astro:content";
import type { PhaseMeta } from "../components/Dashboard.tsx";
import type { PhaseDetail } from "../components/ProgressManager.tsx";
import type { PhaseCounts, PhaseSection } from "./curriculum.ts";
import { plainText } from "./parts.ts";

/** Every phase in curriculum order, with what an island needs to show it. */
export async function loadPhases(): Promise<PhaseMeta[]> {
  const entries = await getCollection("phases");
  return entries
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((entry) => ({
      slug: entry.id,
      number: entry.data.number,
      title: entry.data.title,
      goal: entry.data.goal,
      youBuild: entry.data.youBuild,
      effort: entry.data.effort,
      counts: {
        criteria: entry.data.exitCriteria.length,
        // Part *keys*, not a count: a retired key left in storage must not count (see curriculum.ts).
        parts: entry.data.parts.map((part) => part.key),
        title: entry.data.title,
        sections: sectionsOf(entry.data.parts),
      },
    }));
}

/** Every phase with the wording of its items, for the progress page. */
export async function loadPhaseDetails(): Promise<PhaseDetail[]> {
  const phases = await loadPhases();
  const entries = await getCollection("phases");
  return phases.map((phase) => {
    const { data } = entries.find((entry) => entry.id === phase.slug)!;
    return {
      ...phase,
      partText: Object.fromEntries(data.parts.map((part) => [part.key, part.text])),
      criteriaText: data.exitCriteria.map((criterion) => plainText(criterion.text)),
      criteriaHeading: data.exitCriteriaHeading,
    };
  });
}

/** The distinct sections a phase's parts belong to, in document order. */
function sectionsOf(
  parts: readonly { section: string; sectionTitle: string; anchor: string }[],
): PhaseSection[] {
  const sections = new Map<string, PhaseSection>();
  for (const { section, sectionTitle, anchor } of parts) {
    if (!sections.has(section)) sections.set(section, { id: section, title: sectionTitle, anchor });
  }
  return [...sections.values()];
}

/** `{ slug: counts }`, the shape `overallProgress` and `nextUp` take. */
export function countsBySlug(phases: readonly PhaseMeta[]): Record<string, PhaseCounts> {
  return Object.fromEntries(phases.map((phase) => [phase.slug, phase.counts]));
}
