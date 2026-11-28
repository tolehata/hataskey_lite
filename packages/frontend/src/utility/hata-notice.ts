/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-26): お知らせの窓（PWA のおすすめ）の共通の小物。正本はキャンバスの PwaSuggest*（版 191）。
// 旗鯖fork(lite-14.0b): Hataskey Lite には HataLook（registry の client/hatagoes）が無いので、配色は HataNoticeFrame が今のテーマ（--MI_THEME-*）から取る。

import { watch } from 'vue';
import type { Ref } from 'vue';

/** モックの動き（秒・イージング）。窓が出る・消える・お礼の表示。 */
export const HATA_NOTICE_MOTION = {
	popMs: 500,
	sheetMs: 550,
	leaveDialogMs: 420,
	leaveSheetMs: 460,
	thanksHoldMs: 1900,
} as const;

export function hataNoticeReducedMotion(): boolean {
	return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/**
 * ほかの窓が開いていない状態が quietMs 続くのを待つ（「ほかの案内と重ならないとき」）。
 * timeoutMs までに静かにならなければ false（その回は出さない）。
 */
export function waitForQuietPopups(popups: Ref<readonly unknown[]>, quietMs: number, timeoutMs: number): Promise<boolean> {
	return new Promise(resolve => {
		let quietTimer: number | null = null;
		let done = false;
		const finish = (value: boolean) => {
			if (done) return;
			done = true;
			if (quietTimer != null) window.clearTimeout(quietTimer);
			window.clearTimeout(timeoutTimer);
			stop();
			resolve(value);
		};
		const arm = (count: number) => {
			if (quietTimer != null) { window.clearTimeout(quietTimer); quietTimer = null; }
			if (count === 0) quietTimer = window.setTimeout(() => finish(true), quietMs);
		};
		const timeoutTimer = window.setTimeout(() => finish(false), timeoutMs);
		const stop = watch(() => popups.value.length, arm);
		arm(popups.value.length);
	});
}

/** 端末の今日（YYYY-MM-DD）。「1日に1回まで」の印に使う。 */
export function hataNoticeDayKey(now: Date): string {
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
