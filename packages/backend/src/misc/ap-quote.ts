/* SPDX-License-Identifier: AGPL-3.0-only */

import type { MiNote } from '@/models/Note.js';

/** Compare only complete HTTP(S) URLs; a relative or malformed fallback must remain visible. */
export function normalizeQuoteUrl(value: string): string | null {
	try {
		const url = new URL(value);
		return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
	} catch {
		return null;
	}
}

/** Aliases whose relationship to the retained quote is already known locally. */
export function getQuoteUrls(note: Pick<MiNote, 'id' | 'uri' | 'url'>, localUrl: string): string[] {
	return [note.uri ?? `${localUrl}/notes/${note.id}`, note.url]
		.filter((url): url is string => url != null)
		.map(normalizeQuoteUrl)
		.filter((url): url is string => url != null);
}
