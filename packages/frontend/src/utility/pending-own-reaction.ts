/* SPDX-License-Identifier: AGPL-3.0-only */

/** Keep confirmed own changes visible while the muted-actor lookup is pending. */
export function pendingOwnReactionCounts(
	stable: Readonly<Record<string, number>>,
	source: Readonly<Record<string, number>>,
	previous: string | null | undefined,
	current: string | null | undefined,
): Record<string, number> {
	const result: Record<string, number> = {};
	for (const [reaction, count] of Object.entries(stable)) {
		const remaining = count - (previous === reaction && previous !== current ? 1 : 0);
		const capped = Math.min(remaining, source[reaction] ?? 0);
		if (capped > 0) result[reaction] = capped;
	}
	// Only our confirmed contribution is known; never expose unfiltered other actors.
	if (current) result[current] = Math.max(1, result[current] ?? 0);
	return result;
}
