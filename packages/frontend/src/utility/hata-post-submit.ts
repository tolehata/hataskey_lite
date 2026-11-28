/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-19 利用者の指示): 投稿ボタンは「↑」だけにして、投稿のメニュー（▼）はスマホでは長押しで開く。
// その変更を、吹き出しで初めの1回だけ案内する（端末ごと。案内を閉じたら出さない）。

import { ref } from 'vue';
import { miLocalStorage } from '@/local-storage.js';
import { deviceKind } from '@/utility/device-kind.js';
import { isTouchUsing } from '@/utility/touch.js';

const TIP_KEY = 'hataPostLongPressTipSeen';

function readTipSeen(): boolean {
	try {
		return miLocalStorage.getItem(TIP_KEY) === '1';
	} catch {
		return false;
	}
}

/** 長押しの案内を見たか（端末ごと） */
export const postLongPressTipSeen = ref(readTipSeen());

export function markPostLongPressTipSeen(): void {
	postLongPressTipSeen.value = true;
	try {
		miLocalStorage.setItem(TIP_KEY, '1');
	} catch {
		// 保存できない端末（プライベートブラウズなど）では、この表示のあいだだけ閉じておく
	}
}

/** ▼を出さず、長押しで投稿のメニューを開く端末か（スマホ・タッチで使っている端末） */
export function postMenuByLongPress(): boolean {
	return deviceKind === 'smartphone' || isTouchUsing;
}

export const POST_LONG_PRESS_MS = 480;

/**
 * 投稿ボタンの長押し。指を置いて POST_LONG_PRESS_MS 動かさずにいたら onLongPress。
 * 長押しのあとの click（指を離したときに来る）は consumeClick() が true を返すので、投稿しない。
 */
export function usePostLongPress(onLongPress: (target: HTMLElement) => void) {
	let timer: number | undefined;
	let origin: { x: number; y: number } | null = null;
	let fired = false;

	function cancel(): void {
		if (timer !== undefined) window.clearTimeout(timer);
		timer = undefined;
		origin = null;
	}

	function onPointerDown(event: PointerEvent): void {
		fired = false;
		if (event.button !== 0) return;
		const target = event.currentTarget as HTMLElement;
		cancel();
		origin = { x: event.clientX, y: event.clientY };
		timer = window.setTimeout(() => {
			timer = undefined;
			fired = true;
			// 長押しを使えたなら、案内（吹き出し）はもう要らない
			markPostLongPressTipSeen();
			onLongPress(target);
		}, POST_LONG_PRESS_MS);
	}

	function onPointerMove(event: PointerEvent): void {
		if (!origin) return;
		if (Math.abs(event.clientX - origin.x) > 10 || Math.abs(event.clientY - origin.y) > 10) cancel();
	}

	/** click のはじめに呼ぶ。長押しで開いたあとの click なら true（投稿しない） */
	function consumeClick(): boolean {
		cancel();
		if (!fired) return false;
		fired = false;
		return true;
	}

	return { onPointerDown, onPointerMove, onPointerUp: cancel, onPointerCancel: cancel, consumeClick, cancel };
}
