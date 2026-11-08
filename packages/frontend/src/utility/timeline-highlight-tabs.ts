/* SPDX-License-Identifier: AGPL-3.0-only */

import type { HighlightSource } from './timeline-highlights.js';

const sources = { following: 'home', local: 'local', social: 'social', mixed: 'global' } as const satisfies Record<string, HighlightSource>;
export type HighlightTimelineTab = keyof typeof sources;

function isHighlightTab(tab: string | null): tab is HighlightTimelineTab {
	return tab != null && Object.hasOwn(sources, tab);
}

export function resolveHighlightSource(tab: string | null): HighlightSource | null {
	return isHighlightTab(tab) ? sources[tab] : null;
}

/** Only the visible, permitted native timelines can supply notes or accept a jump. */
export function resolveHighlightTab(current: string, previous: string | null, visibleTabs: readonly string[]): HighlightTimelineTab | null {
	if (isHighlightTab(current) && visibleTabs.includes(current)) return current;
	if (isHighlightTab(previous) && visibleTabs.includes(previous)) return previous;
	return visibleTabs.find(isHighlightTab) ?? null;
}
