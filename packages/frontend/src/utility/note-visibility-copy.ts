/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-26): ノートの「…」メニューの「公開範囲のコピー」。
// 投稿要求の組み立てと、埋め込み投稿欄で「1回投稿したら写す前へ戻す」判定をまとめる。
// MkPostForm の抽出テストからも読み込むので、@/os.js には依存させない。

import type { Ref } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { PostFormProps } from '@/types/post-form.js';

type Visibility = (typeof Misskey.noteVisibilities)[number];

export type VisibilityCopyRequest = PostFormProps & {
	visibilityCopy: true;
	initialVisibility: Visibility;
	initialLocalOnly: boolean;
};

/** ダイレクトでも宛先は写さない（宛先は利用者が自分で選ぶ）。 */
export function buildVisibilityCopyRequest(note: Misskey.entities.Note): VisibilityCopyRequest {
	return {
		initialVisibility: note.visibility,
		initialLocalOnly: note.localOnly ?? false,
		visibilityCopy: true,
	};
}

export function isVisibilityCopyRequest(request: PostFormProps): request is VisibilityCopyRequest {
	return request.visibilityCopy === true && request.initialVisibility != null;
}

/** v-show で隠れた投稿欄（外部タブ・ハイライト・CTL など）は受け取らない。 */
export function isPostFormShown(el: Element | null | undefined): boolean {
	return el != null && el.isConnected && el.getClientRects().length > 0;
}

type VisibilityState = { visibility: Visibility; localOnly: boolean };

export type VisibilityCopySession = {
	apply(request: VisibilityCopyRequest): void;
	isUntouched(): boolean;
	restoreAfterPost(): boolean;
	forget(): void;
};

export function createVisibilityCopySession(target: { visibility: Ref<Visibility>; localOnly: Ref<boolean> }): VisibilityCopySession {
	let before: VisibilityState | null = null;
	let copied: VisibilityState | null = null;

	function current(): VisibilityState {
		return { visibility: target.visibility.value, localOnly: target.localOnly.value };
	}

	function isUntouched(): boolean {
		if (before == null || copied == null) return false;
		const now = current();
		return now.visibility === copied.visibility && now.localOnly === copied.localOnly;
	}

	function forget(): void {
		before = null;
		copied = null;
	}

	return {
		apply(request) {
			// 2回写したときは、1回目より前の状態へ戻す
			before ??= current();
			copied = { visibility: request.initialVisibility, localOnly: request.initialLocalOnly };
			target.visibility.value = copied.visibility;
			target.localOnly.value = copied.localOnly;
		},
		isUntouched,
		restoreAfterPost() {
			const restore = isUntouched() ? before : null;
			forget();
			if (restore == null) return false;
			target.visibility.value = restore.visibility;
			target.localOnly.value = restore.localOnly;
			return true;
		},
		forget,
	};
}
