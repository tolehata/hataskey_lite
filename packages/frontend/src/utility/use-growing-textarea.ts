/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-25): 書いた量に合わせて縦に伸び縮みする入力欄。
// はじめの高さは rows のまま、上限を超えたら中でスクロールする。変換中（IME）は v-model の値が変わらないので、input イベントでも測り直す。
// 入力欄が伸びて上の一覧が縮むとき、一覧のいちばん下を見ていたら、下を見えたままにする。

import { onBeforeUnmount, watch } from 'vue';
import type { Ref } from 'vue';

type Options = {
	/** 高さの上限（px）。画面や窓の高さで変わるので、測るたびに呼ぶ */
	limit: () => number;
	/** 入力欄の上の、スクロールする一覧 */
	scroller?: Readonly<Ref<HTMLElement | null>>;
};

/** 一覧のいちばん下とみなす誤差（px） */
const BOTTOM_SLACK = 4;
/** 高さの動き（0.18秒）が終わるまで、一覧の下を見えたままにする時間（ms） */
const PIN_MS = 300;

export function useGrowingTextarea(textarea: Readonly<Ref<HTMLTextAreaElement | null>>, text: Readonly<Ref<string>>, options: Options) {
	let element: HTMLTextAreaElement | null = null;
	let width = -1;
	let pinUntil = 0;

	function fit(): void {
		const target = textarea.value;
		if (target == null) return;
		const list = options.scroller?.value ?? null;
		const before = target.offsetHeight;
		const scrollTop = target.scrollTop;
		const listTop = list?.scrollTop ?? 0;
		const atBottom = list != null && list.scrollHeight - list.clientHeight - listTop <= BOTTOM_SLACK;
		target.style.transition = 'none';
		target.style.height = 'auto';
		const min = target.offsetHeight;
		// 隠れているあいだは測れない。見えたときに ResizeObserver から測り直す
		if (min === 0) { target.style.height = ''; target.style.transition = ''; return; }
		const natural = target.scrollHeight + (min - target.clientHeight);
		const max = Math.max(min, options.limit());
		const next = Math.min(Math.max(natural, min), max);
		target.style.overflowY = natural > max ? 'auto' : 'hidden';
		target.style.height = `${before > 0 ? before : next}px`;
		// ここで一度確定させてから変えると、高さの動きが効く。測るあいだに一覧の位置がずれることがあるので戻す
		void target.offsetHeight;
		if (list && list.scrollTop !== listTop) list.scrollTop = listTop;
		target.style.transition = '';
		target.style.height = `${next}px`;
		target.scrollTop = scrollTop;
		if (atBottom && next !== before) pinUntil = performance.now() + PIN_MS;
	}

	const textareaObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
		const current = textarea.value?.clientWidth ?? -1;
		// 高さが変わっただけのときは測り直さない
		if (current === width) return;
		width = current;
		fit();
	});
	const scrollerObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
		const list = options.scroller?.value;
		if (list && performance.now() < pinUntil) list.scrollTop = list.scrollHeight;
	});

	function release(): void {
		element?.removeEventListener('input', fit);
		element = null;
		width = -1;
		textareaObserver?.disconnect();
	}

	watch(textarea, target => {
		release();
		if (target == null) return;
		element = target;
		target.addEventListener('input', fit);
		textareaObserver?.observe(target);
		fit();
	}, { immediate: true, flush: 'post' });

	watch(text, fit, { flush: 'post' });

	if (options.scroller) {
		watch(options.scroller, list => {
			scrollerObserver?.disconnect();
			if (list) scrollerObserver?.observe(list);
		}, { immediate: true, flush: 'post' });
	}

	window.visualViewport?.addEventListener('resize', fit);

	onBeforeUnmount(() => {
		release();
		scrollerObserver?.disconnect();
		window.visualViewport?.removeEventListener('resize', fit);
	});

	return { fit };
}
