/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey fork(2026-11-29 利用者の報告): iPhone でキーボードが出ている間、投稿フォームのダイアログの
// スクロールできない所（ボタンの帯・プレビュー欄・絵文字の候補の帯など）をなぞると、Safari が文書ごと
// キーボードの高さ分ずらし、フォームが上下に粗ぶる。
// 2026-11-29 利用者の指示で Android（Chrome）でも同じく止める（ソフトウェアキーボードを使う端末すべて）。
// ダイアログは画面いっぱいの position: fixed で中身が収まっているため、なぞりが文書へ抜ける。
// その抜けだけを止める：なぞった所から上へたどって、その向きにスクロールできる要素が1つも無いときに
// touchmove を preventDefault する。スクロールできる要素（候補の一覧・はみ出した入力欄など）はそのまま動く。
// 入力欄（textarea・input・contenteditable）の上では止めない（文字の選択・カーソル移動の指の動きを壊さない）。
//
// 2026-11-30 レビューを受けて、止める場面を「粗ぶりが起きる場面」だけに絞った（利用者の裁定）：
// - 文字を打つ入力欄にフォーカスがある間だけ（＝キーボードが出ている見込み）。閉じた後・外付けキーボードで
//   指だけ動かすときは止めない。visualViewport の高さでの推定は回転・Fold の開閉・拡大と取り違えるのでしない
// - 拡大している間（visualViewport.scale > 1）は止めない（拡大した画面を1本指で動かせなくなる）
// - 縦のなぞりだけ止める（粗ぶりは縦。横のなぞりは触らない）
// - 渡された範囲（投稿フォームのダイアログ）の中のなぞりだけ見る。上に開いた別のメニュー・モーダルには干渉しない

import { usesSoftKeyboard } from './soft-keyboard-device.js';
import type { SoftKeyboardDevice } from './soft-keyboard-device.js';

const EDITABLE = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
/** フォーカスするとソフトウェアキーボードが出る要素 */
const TYPES_TEXT = 'textarea, [contenteditable]:not([contenteditable="false"]), input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="reset"], [type="range"], [type="color"], [type="file"], [type="image"], [type="hidden"])';
/** 拡大とみなす倍率（丸めの誤差を除く） */
const ZOOMED = 1.01;
/** はみ出しの誤差（px） */
const SLACK = 1;

type Axis = 'x' | 'y';

function canScroll(el: Element, axis: Axis, delta: number): boolean {
	const style = window.getComputedStyle(el);
	const overflow = axis === 'y' ? style.overflowY : style.overflowX;
	if (overflow !== 'auto' && overflow !== 'scroll') return false;
	const size = axis === 'y' ? el.clientHeight : el.clientWidth;
	const full = axis === 'y' ? el.scrollHeight : el.scrollWidth;
	if (full - size <= SLACK) return false;
	const pos = axis === 'y' ? el.scrollTop : el.scrollLeft;
	// 指を下（右）へ動かす＝中身を上（左）へ戻す
	return delta > 0 ? pos > SLACK : pos + size < full - SLACK;
}

/** このなぞりを、どこかの要素がスクロールとして受け止められるか（受け止めないなら文書へ抜ける） */
export function gestureHasScroller(target: EventTarget | null, axis: Axis, delta: number): boolean {
	for (let el = target instanceof Element ? target : null; el != null; el = el.parentElement) {
		if (el.matches(EDITABLE)) return true;
		if (el === window.document.documentElement || el === window.document.body) return false;
		if (canScroll(el, axis, delta)) return true;
	}
	return false;
}

/** 文字を打つ入力欄にフォーカスがある（＝ソフトウェアキーボードが出ている見込み） */
function typingFocused(doc: Document): boolean {
	const active = doc.activeElement;
	return active instanceof Element && active.matches(TYPES_TEXT);
}

function zoomed(): boolean {
	return (window.visualViewport?.scale ?? 1) > ZOOMED;
}

/**
 * 付けている間だけ、iPhone・Android でなぞりが文書へ抜けるのを止める。外すための関数を返す。
 * root はなぞりを見る範囲（その外の要素は触らない）。
 */
export function attachKeyboardPanGuard(root: () => Element | null | undefined, device: SoftKeyboardDevice = navigator): () => void {
	if (!usesSoftKeyboard(device)) return () => {};
	const doc = window.document;
	let last: { x: number; y: number } | null = null;

	function onTouchStart(ev: TouchEvent) {
		// 2本指（拡大）は触らない
		last = ev.touches.length === 1 ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY } : null;
	}

	function onTouchMove(ev: TouchEvent) {
		if (last == null || ev.touches.length !== 1 || !ev.cancelable) return;
		const touch = ev.touches[0];
		const dx = touch.clientX - last.x;
		const dy = touch.clientY - last.y;
		last = { x: touch.clientX, y: touch.clientY };
		// 横のなぞり・動いていないときは触らない
		if (dy === 0 || Math.abs(dx) > Math.abs(dy)) return;
		if (!typingFocused(doc) || zoomed()) return;
		const scope = root();
		if (scope == null || !(ev.target instanceof Node) || !scope.contains(ev.target)) return;
		if (gestureHasScroller(ev.target, 'y', dy)) return;
		ev.preventDefault();
	}

	function onTouchEnd(ev: TouchEvent) {
		if (ev.touches.length === 0) last = null;
	}

	doc.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
	doc.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
	doc.addEventListener('touchend', onTouchEnd, { capture: true, passive: true });
	doc.addEventListener('touchcancel', onTouchEnd, { capture: true, passive: true });
	return () => {
		doc.removeEventListener('touchstart', onTouchStart, { capture: true });
		doc.removeEventListener('touchmove', onTouchMove, { capture: true });
		doc.removeEventListener('touchend', onTouchEnd, { capture: true });
		doc.removeEventListener('touchcancel', onTouchEnd, { capture: true });
	};
}
