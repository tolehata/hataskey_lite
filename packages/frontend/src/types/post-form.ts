/*
 * SPDX-FileCopyrightText: base: syuilo and misskey-project modifier: tolehata
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as Misskey from 'cherrypick-js';
import type { PollEditorModelValue } from '@/components/MkPollEditor.vue';
import type { AutoRenoteOptions } from '@/utility/auto-renote-schedule.js';

export interface PostFormProps {
	reply?: Misskey.entities.Note | null;
	renote?: Misskey.entities.Note | null;
	channel?: {
		id: string;
		name: string;
		color: string;
		isSensitive: boolean;
		allowRenoteToExternal: boolean;
		userId: string | null;
	} | null;
	mention?: Misskey.entities.User;
	specified?: Misskey.entities.UserLite;
	initialText?: string;
	initialAutoRenote?: AutoRenoteOptions | null;
	initialCw?: string;
	initialVisibility?: (typeof Misskey.noteVisibilities)[number];
	initialFiles?: Misskey.entities.DriveFile[];
	initialPoll?: PollEditorModelValue | null;
	initialEvent?: Misskey.entities.Note['event'];
	initialReactionAcceptance?: Misskey.entities.Note['reactionAcceptance'];
	/** false prevents an unrelated saved draft from replacing explicit inputs. */
	restoreDraft?: boolean;
	initialLocalOnly?: boolean;
	initialVisibleUsers?: Misskey.entities.UserLite[];
	initialNote?: Misskey.entities.Note;
	instant?: boolean;
	updateMode?: boolean;
	// 外部サーバーへの投稿用
	// 旗鯖fork(2026-11-26): ノートメニューの「公開範囲のコピー」から来た要求の印（utility/note-visibility-copy.ts）
	visibilityCopy?: boolean;
}
