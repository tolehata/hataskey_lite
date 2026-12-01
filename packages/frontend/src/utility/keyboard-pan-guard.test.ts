/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test } from 'vitest';
import { attachKeyboardPanGuard } from './keyboard-pan-guard.js';

const IPHONE = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15', maxTouchPoints: 5 };
const ANDROID = { userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36', maxTouchPoints: 5 };
const PC = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36', maxTouchPoints: 0 };

const cleanup: (() => void)[] = [];
afterEach(() => { cleanup.splice(0).reverse().forEach(run => run()); });

function touch(target: Element, type: string, points: { x: number; y: number }[]): Event {
	const ev = new Event(type, { bubbles: true, cancelable: true });
	Object.defineProperty(ev, 'touches', { value: points.map(p => ({ clientX: p.x, clientY: p.y })) });
	target.dispatchEvent(ev);
	return ev;
}

/** 指を (x0, y0) から (x1, y1) へなぞる。最後の touchmove が止められたかを返す */
function swipe(target: Element, from: { x: number; y: number }, to: { x: number; y: number }, fingers = 1): boolean {
	const at = (p: { x: number; y: number }) => Array.from({ length: fingers }, (_, i) => ({ x: p.x + i * 40, y: p.y }));
	touch(target, 'touchstart', at(from));
	const ev = touch(target, 'touchmove', at(to));
	touch(target, 'touchend', []);
	return ev.defaultPrevented;
}

/** 縦に (100, y0) から (100, y1) へなぞる */
function drag(target: Element, y0: number, y1: number, fingers = 1): boolean {
	return swipe(target, { x: 100, y: y0 }, { x: 100, y: y1 }, fingers);
}

function scroller(opts: { scrollHeight: number; clientHeight: number; scrollTop: number }): HTMLElement {
	const el = window.document.createElement('div');
	el.style.overflowY = 'auto';
	Object.defineProperty(el, 'scrollHeight', { value: opts.scrollHeight, configurable: true });
	Object.defineProperty(el, 'clientHeight', { value: opts.clientHeight, configurable: true });
	el.scrollTop = opts.scrollTop;
	Object.defineProperty(el, 'scrollTop', { value: opts.scrollTop, configurable: true, writable: true });
	return el;
}

function setVisualViewportScale(scale: number) {
	const had = Object.getOwnPropertyDescriptor(window, 'visualViewport');
	Object.defineProperty(window, 'visualViewport', { value: { scale }, configurable: true });
	cleanup.push(() => {
		if (had) Object.defineProperty(window, 'visualViewport', had);
		else delete (window as { visualViewport?: unknown }).visualViewport;
	});
}

/** ダイアログ（root）を作り、その中の入力欄にフォーカスした状態（＝キーボードが出ている）でガードを付ける */
function setup(device = IPHONE, opts: { focus?: boolean } = {}) {
	const root = window.document.createElement('div');
	const input = window.document.createElement('textarea');
	root.append(input);
	window.document.body.append(root);
	if (opts.focus ?? true) input.focus();
	const detach = attachKeyboardPanGuard(() => root, device);
	cleanup.push(() => { detach(); input.blur(); root.remove(); });
	return { root, input, detach };
}

function toolbarIn(root: Element): HTMLElement {
	const toolbar = window.document.createElement('div');
	toolbar.append(window.document.createElement('button'));
	root.append(toolbar);
	return toolbar;
}

describe('attachKeyboardPanGuard', () => {
	test('iPhone：キーボードが出ている間、スクロールできない所（ボタンの帯など）の縦のなぞりは止める', () => {
		const { root } = setup();
		const toolbar = toolbarIn(root);
		expect(drag(toolbar.querySelector('button')!, 300, 340)).toBe(true);
		expect(drag(toolbar, 300, 260)).toBe(true);
	});

	test('スクロールできる一覧の中は止めない。ただし端でさらに引っぱる向きは止める（文書へ抜けない）', () => {
		const { root } = setup();
		const list = scroller({ scrollHeight: 400, clientHeight: 100, scrollTop: 0 });
		const chip = window.document.createElement('button');
		list.append(chip);
		root.append(list);
		// いちばん上で、指を上へ＝中身を下へ送る：スクロールできる
		expect(drag(chip, 300, 260)).toBe(false);
		// いちばん上で、指を下へ＝これ以上戻れない：文書へ抜けるので止める
		expect(drag(chip, 300, 340)).toBe(true);
		list.scrollTop = 50;
		expect(drag(chip, 300, 340)).toBe(false);
	});

	test('中身が収まっていてスクロールしない一覧（overflow: auto でも）は止める', () => {
		const { root } = setup();
		const list = scroller({ scrollHeight: 100, clientHeight: 100, scrollTop: 0 });
		root.append(list);
		expect(drag(list, 300, 260)).toBe(true);
	});

	test('内側が端でも、外側がスクロールできれば止めない', () => {
		const { root } = setup();
		const outer = scroller({ scrollHeight: 900, clientHeight: 500, scrollTop: 100 });
		const inner = scroller({ scrollHeight: 400, clientHeight: 100, scrollTop: 0 });
		outer.append(inner);
		root.append(outer);
		expect(drag(inner, 300, 340)).toBe(false);
	});

	test('入力欄の上は止めない（文字の選択やカーソル移動の指の動きを壊さない）', () => {
		const { input } = setup();
		expect(drag(input, 300, 340)).toBe(false);
	});

	test('2本指（拡大）は止めない', () => {
		const { root } = setup();
		expect(drag(toolbarIn(root), 300, 340, 2)).toBe(false);
	});

	test('外したら止めない', () => {
		const { root, detach } = setup();
		const toolbar = toolbarIn(root);
		detach();
		expect(drag(toolbar, 300, 340)).toBe(false);
	});

	test('Android でも同じく止める（2026-11-29 利用者の指示）', () => {
		const { root } = setup(ANDROID);
		expect(drag(toolbarIn(root), 300, 340)).toBe(true);
	});

	test('PC では何もしない', () => {
		const { root } = setup(PC);
		expect(drag(toolbarIn(root), 300, 340)).toBe(false);
	});

	// 2026-11-30 レビューを受けて絞った場面
	test('入力欄からフォーカスが外れたら（キーボードを閉じた後・外付けキーボードで指だけ動かす）止めない', () => {
		const { root, input } = setup();
		const toolbar = toolbarIn(root);
		expect(drag(toolbar, 300, 340)).toBe(true);
		input.blur();
		expect(drag(toolbar, 300, 340)).toBe(false);
	});

	test('最初からフォーカスが無いなら止めない', () => {
		const { root } = setup(IPHONE, { focus: false });
		expect(drag(toolbarIn(root), 300, 340)).toBe(false);
	});

	test('チェックボックスなど、キーボードの出ない要素へのフォーカスでは止めない', () => {
		const { root } = setup(IPHONE, { focus: false });
		const checkbox = window.document.createElement('input');
		checkbox.type = 'checkbox';
		root.append(checkbox);
		checkbox.focus();
		expect(window.document.activeElement).toBe(checkbox);
		expect(drag(toolbarIn(root), 300, 340)).toBe(false);
	});

	test('拡大している間は止めない（拡大した画面を1本指で動かせるように）', () => {
		const { root } = setup();
		const toolbar = toolbarIn(root);
		setVisualViewportScale(1);
		expect(drag(toolbar, 300, 340)).toBe(true);
		setVisualViewportScale(2);
		expect(drag(toolbar, 300, 340)).toBe(false);
	});

	test('横のなぞりは止めない（縦だけ）', () => {
		const { root } = setup();
		const toolbar = toolbarIn(root);
		expect(swipe(toolbar, { x: 100, y: 300 }, { x: 160, y: 310 })).toBe(false);
		// 斜めでも縦の動きが大きければ止める
		expect(swipe(toolbar, { x: 100, y: 300 }, { x: 110, y: 360 })).toBe(true);
	});

	test('ダイアログの外（上に開いた別のメニュー・モーダル）のなぞりは触らない', () => {
		setup();
		const menu = window.document.createElement('div');
		window.document.body.append(menu);
		cleanup.push(() => menu.remove());
		expect(drag(menu, 300, 340)).toBe(false);
	});
});
