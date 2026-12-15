import type { ConceptId } from './concepts';
import { INSIGHT_DATA } from './insightData';
import { GAME_INSIGHT_DATA } from './insightDataGames';

/**
 * "From the channel" notes: specific points Daniel makes in his videos, each
 * tied to the moment he makes it.
 *
 * How these were made: every upload on @dnegspoker with English captions was
 * downloaded and scanned (scripts/mine-transcripts.ts) for the minutes where a
 * concept is actually being taught. Those passages were read and each point
 * was rewritten in this app's own words. Nothing here quotes him at length or
 * speaks as him; the link is how the player hears it from the source.
 */
export type InsightTag = 'preflop' | 'flop' | 'turn' | 'river' | 'cash' | 'tournament' | 'live' | 'online';

export interface Insight {
  concept: ConceptId;
  /** The point, for adults and teens. */
  text: string;
  /** The same point for a 9 to 12 year old. Falls back to text. */
  kid?: string;
  videoId: string;
  /** Seconds into the video where the point is made. */
  start: number;
  tags?: InsightTag[];
}

export const INSIGHTS: Insight[] = [...INSIGHT_DATA, ...GAME_INSIGHT_DATA];

export function insightsFor(concept: ConceptId): Insight[] {
  return INSIGHTS.filter((i) => i.concept === concept);
}

/**
 * The single most fitting note for a coached decision: the first concept that
 * has notes wins, and among its notes one tagged with the decision's street or
 * game mode is preferred. `seed` rotates through ties so the same tip does not
 * show after every hand.
 */
export function pickInsight(concepts: ConceptId[], ctx: { street?: string; mode?: 'cash' | 'tournament' } = {}, seed = 0): Insight | undefined {
  for (const c of concepts) {
    const list = insightsFor(c);
    if (!list.length) continue;
    const fit = (i: Insight) => (i.tags ?? []).filter((t) => t === ctx.street || t === ctx.mode).length;
    const best = Math.max(...list.map(fit));
    const pool = list.filter((i) => fit(i) === best);
    return pool[Math.abs(seed) % pool.length];
  }
  return undefined;
}
