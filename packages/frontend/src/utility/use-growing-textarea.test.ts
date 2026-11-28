/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref, shallowRef } from 'vue';
import { useGrowingTextarea } from '@/utility/use-growing-textarea.js';

const LINE = 20;
const PADDING = 16;
const MIN = LINE * 2 + PADDING;

const observers: { callback: () => void; targets: Element[]; disconnected: boolean }[] = [];
let cleanup: (() => void) | undefined;
let width = 300;
let visible = true;
let limit = 150;

/** 行数から高さが決まる、はじめ2行の入力欄（jsdom はレイアウトしないので、測る値だけ用意する） */
function layout(el: HTMLTextAreaElement): void {
	const rendered = () => visible ? (/^[\d.]+px$/u.test(el.style.height) ? Number.parseFloat(el.style.height) : MIN) : 0;
	Object.defineProperties(el, {
		offsetHeight: { configurable: true, get: rendered },
		clientHeight: { configurable: true, get: rendered },
		clientWidth: { configurable: true, get: () => visible ? width : 0 },
		scrollHeight: { configurable: true, get: () => Math.max(rendered(), el.value.split('\n').length * LINE + PADDING) },
	});
}

type List = { scrollTop: number; scrollHeight: number; clientHeight: number };

async function mount(list: List | null = null) {
	const text = ref('');
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const scroller = shallowRef<HTMLElement | null>(null);
	if (list) {
		scroller.value = window.document.createElement('div');
		Object.defineProperties(scroller.value, {
			scrollTop: { get: () => list.scrollTop, set: value => { list.scrollTop = Math.min(value, list.scrollHeight - list.clientHeight); } },
			scrollHeight: { get: () => list.scrollHeight },
			clientHeight: { get: () => list.clientHeight },
		});
	}
	const app = createApp(defineComponent({
		setup: () => {
			const textarea = shallowRef<HTMLTextAreaElement | null>(null);
			useGrowingTextarea(textarea, text, { limit: () => limit, scroller });
			return () => h('textarea', {
				rows: 2, value: text.value,
				ref: el => { if (el && el !== textarea.value) { layout(el as HTMLTextAreaElement); textarea.value = el as HTMLTextAreaElement; } },
			});
		},
	}));
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await nextTick();
	const el = target.querySelector('textarea')!;
	const set = async (lines: number) => { text.value = Array.from({ length: lines }, (_, i) => String(i)).join('\n'); await nextTick(); await nextTick(); };
	return { el, set, scroller: scroller.value };
}

beforeEach(() => {
	observers.length = 0; width = 300; visible = true; limit = 150;
	vi.stubGlobal('ResizeObserver', class {
		private entry: (typeof observers)[number];
		constructor(callback: () => void) { this.entry = { callback, targets: [], disconnected: false }; observers.push(this.entry); }
		observe(el: Element) { this.entry.targets.push(el); this.entry.disconnected = false; }
		disconnect() { this.entry.targets = []; this.entry.disconnected = true; }
		unobserve() {}
	});
});
afterEach(() => { cleanup?.(); cleanup = undefined; vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('use-growing-textarea', () => {
	test('書いた行数に合わせて伸び、上限を超えたら中でスクロールし、消すとはじめの高さに戻る', async () => {
		const { el, set } = await mount();
		expect(el.style.height).toBe(`${MIN}px`);
		expect(el.style.overflowY).toBe('hidden');
		await set(2);
		expect(el.style.height).toBe(`${MIN}px`);
		await set(4);
		expect(el.style.height).toBe('96px');
		expect(el.style.overflowY).toBe('hidden');
		await set(12);
		expect(el.style.height).toBe('150px');
		expect(el.style.overflowY).toBe('auto');
		await set(3);
		expect(el.style.height).toBe('76px');
		await set(0);
		expect(el.style.height).toBe(`${MIN}px`);
		expect(el.style.overflowY).toBe('hidden');
		// 測り終わったら、動き（transition）は CSS に任せる
		expect(el.style.transition).toBe('');
	});

	test('変換中のように、値が変わらなくても input で測り直す', async () => {
		const { el } = await mount();
		el.value = 'あ\nい\nう\nえ';
		el.dispatchEvent(new Event('input'));
		expect(el.style.height).toBe('96px');
	});

	test('上限がはじめの高さより小さいときは、はじめの高さのまま', async () => {
		limit = 10;
		const { el, set } = await mount();
		await set(6);
		expect(el.style.height).toBe(`${MIN}px`);
		expect(el.style.overflowY).toBe('auto');
	});

	test('幅が変わったら測り直す。高さだけの変化では測り直さない', async () => {
		const { el, set } = await mount();
		await set(4);
		const observer = observers.find(entry => entry.targets.includes(el))!;
		observer.callback();
		const before = vi.fn();
		Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => { before(); return 136; } });
		observer.callback();
		expect(before).not.toHaveBeenCalled();
		width = 200;
		observer.callback();
		expect(before).toHaveBeenCalled();
		expect(el.style.height).toBe('136px');
	});

	test('隠れているあいだは高さを決めず、見えたら決める', async () => {
		visible = false;
		const { el, set } = await mount();
		await set(4);
		expect(el.style.height).toBe('');
		visible = true;
		observers.find(entry => entry.targets.includes(el))!.callback();
		expect(el.style.height).toBe('96px');
	});

	test('一覧のいちばん下を見ているときは、入力欄が伸びても下を見えたままにする', async () => {
		const list: List = { scrollTop: 600, scrollHeight: 1000, clientHeight: 400 };
		const { set, scroller } = await mount(list);
		await set(4);
		list.clientHeight = 360;
		observers.find(entry => entry.targets.includes(scroller!))!.callback();
		expect(list.scrollTop).toBe(640);
	});

	test('途中を見ているときは動かさない（測るあいだにずれた位置も戻す）。伸びていないときの高さの変化でも動かさない', async () => {
		const list: List = { scrollTop: 300, scrollHeight: 1000, clientHeight: 400 };
		const { el, set, scroller } = await mount(list);
		const observer = observers.find(entry => entry.targets.includes(scroller!))!;
		await set(4);
		list.clientHeight = 360;
		observer.callback();
		expect(list.scrollTop).toBe(300);
		Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => { list.scrollTop = 250; return 116; } });
		await set(5);
		expect(el.style.height).toBe('116px');
		expect(list.scrollTop).toBe(300);
		// 下を見ていても、伸び縮みしていないときは窓の高さの変化に付いていかない
		vi.useFakeTimers({ toFake: ['performance'] });
		vi.advanceTimersByTime(1000);
		list.scrollTop = 600; list.clientHeight = 380;
		observer.callback();
		expect(list.scrollTop).toBe(600);
	});

	test('画面のキーボードが出入りしたら測り直す。外したあとは何もしない', async () => {
		const viewport = new EventTarget();
		vi.stubGlobal('visualViewport', viewport);
		const { el, set } = await mount();
		await set(12);
		expect(el.style.height).toBe('150px');
		limit = 100;
		viewport.dispatchEvent(new Event('resize'));
		expect(el.style.height).toBe('100px');
		cleanup!(); cleanup = undefined;
		limit = 150;
		viewport.dispatchEvent(new Event('resize'));
		el.dispatchEvent(new Event('input'));
		expect(el.style.height).toBe('100px');
		expect(observers.every(entry => entry.disconnected)).toBe(true);
	});
});
