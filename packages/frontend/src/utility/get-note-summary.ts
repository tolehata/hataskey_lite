/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'cherrypick-js';
import { i18n } from '@/i18n.js';

type SummaryNote = entities.Note | entities.NoteDraft;
type SummaryOptions = {
	/**
	 * ファイルの数を表示するかどうか
	 */
	showFiles?: boolean;
	/**
	 * 投票の有無を表示するかどうか
	 */
	showPoll?: boolean;
	/**
	 * 返信の有無を表示するかどうか
	 */
	showReply?: boolean;
	/**
	 * Renoteの有無を表示するかどうか
	 */
	showRenote?: boolean;
	/** Keep referenced text and images behind a CW in notification and status bar previews. */
	hideReferencesUnderCw?: boolean;
};

type SummaryPart = { note: SummaryNote; text: string };

export function getNoteSummaryParts(note?: SummaryNote | null, opts?: SummaryOptions): SummaryPart[] {
	if (note == null) return [];
	if ('deletedAt' in note && note.deletedAt) return [{ note, text: `(${i18n.ts.deletedNote})` }];
	if ('isHidden' in note && note.isHidden) return [{ note, text: `(${i18n.ts.invisibleNote})` }];

	const { showFiles, showPoll, showReply, showRenote } = { showFiles: true, showPoll: true, showReply: true, showRenote: true, ...opts };

	// 本文
	let summary = note.cw ?? note.text ?? '';

	// ファイルが添付されているとき
	if (showFiles && note.files?.length) {
		summary += ` (${i18n.tsx.withNFiles({ n: note.files.length })})`;
	}

	// 投票が添付されているとき
	if (showPoll && note.poll) {
		summary += ` (${i18n.ts.poll})`;
	}

	const parts = [{ note, text: summary }];

	function appendReference(prefix: string, target: entities.Note | null | undefined) {
		parts[parts.length - 1].text += prefix;
		if (target) parts.push(...getNoteSummaryParts(target, { hideReferencesUnderCw: opts?.hideReferencesUnderCw }));
		else parts[parts.length - 1].text += '...';
	}

	// These previews have no CW expander. Keep referenced text and its images
	// behind the warning, including when the warning itself is empty.
	if (!opts?.hideReferencesUnderCw || note.cw == null) {
		if (showReply && note.replyId) appendReference('\n\nRE: ', note.reply);
		if (showRenote && note.renoteId) appendReference('\n\nRN: ', note.renote);
	}

	parts[0].text = parts[0].text.trimStart();
	const lastPart = parts[parts.length - 1];
	lastPart.text = lastPart.text.trimEnd();
	return parts.filter(part => part.text !== '');
}

/** 投稿を表す文字列を取得します。 */
export function getNoteSummary(note?: SummaryNote | null, opts?: SummaryOptions): string {
	return getNoteSummaryParts(note, opts).map(part => part.text).join('');
}
