/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(2026-11-28 利用者の報告): 投稿ボタンの長押しの案内（吹き出し）。
// スマホの投稿ダイアログ（モーダル）の中の投稿フォームでも、吹き出しがモーダルの上に出て「わかった」を押せること。

import { createApp, h, nextTick } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import MkHataPostLongPressTip from './MkHataPostLongPressTip.vue';

const cleanups: (() => void)[] = [];
const dismissed: number[] = [];

function makeAnchor(parent: HTMLElement): HTMLButtonElement {
	const anchor = window.document.createElement('button');
	// 見えている投稿ボタン（jsdom は配置を計算しないので、位置だけ与える）
	anchor.getBoundingClientRect = () => ({ left: 300, right: 340, top: 20, bottom: 52, width: 40, height: 32, x: 300, y: 20, toJSON() {} }) as DOMRect;
	parent.append(anchor);
	return anchor;
}

/** MkModal と同じ形の層（外側と中身に同じ z-index） */
function makeModal(zIndex: number): HTMLElement {
	const root = window.document.createElement('div');
	root.style.position = 'fixed';
	root.style.zIndex = String(zIndex);
	const content = window.document.createElement('div');
	content.style.position = 'fixed';
	content.style.zIndex = String(zIndex);
	root.append(content);
	window.document.body.append(root);
	cleanups.push(() => root.remove());
	return content;
}

async function mount(anchor: HTMLElement) {
	const el = window.document.createElement('div');
	window.document.body.append(el);
	const app = createApp({ render: () => h(MkHataPostLongPressTip, { anchor, onDismiss: () => dismissed.push(1) }) });
	app.mount(el);
	cleanups.push(() => { app.unmount(); el.remove(); });
	await nextTick();
	return window.document.body.querySelector<HTMLElement>('[data-post-long-press-tip]');
}

beforeEach(() => {
	dismissed.length = 0;
	// 置き直し（resize・scroll・250ms ごと）をその場で走らせる
	vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callback(0); return 1; });
});

afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	vi.restoreAllMocks();
});

test('モーダルの外の投稿欄では、今までの z-index のまま', async () => {
	const host = window.document.createElement('div');
	window.document.body.append(host);
	cleanups.push(() => host.remove());
	const tip = await mount(makeAnchor(host));
	expect(tip).not.toBeNull();
	expect(tip!.style.zIndex).toBe('30000');
	expect(tip!.style.top).toBe('62px');
});

test('モーダルの中の投稿フォームでは、そのモーダルのすぐ上に出る（下に潜らない）', async () => {
	const tip = await mount(makeAnchor(makeModal(1000100)));
	expect(tip).not.toBeNull();
	expect(tip!.parentElement).toBe(window.document.body);
	// モーダル（1000100）より上。あとから開く層（100 刻みで 1000200 以上）よりは下
	expect(Number(tip!.style.zIndex)).toBe(1000101);
});

test('モーダルの上に出た吹き出しの「わかった」を押すと閉じる合図が出る', async () => {
	const tip = await mount(makeAnchor(makeModal(1000100)));
	const button = [...tip!.querySelectorAll('button')].find(item => item.textContent === 'わかった')!;
	button.click();
	expect(dismissed).toEqual([1]);
});

test('フォーカストラップに inert にされても、ボタンが押せる状態なら置き直しで外す', async () => {
	const tip = await mount(makeAnchor(makeModal(1000100)));
	tip!.inert = true;
	window.dispatchEvent(new Event('resize'));
	await nextTick();
	expect(tip!.inert).toBe(false);
});

test('ボタンが inert の中にあるあいだ（上にメニューが開いている）は出さない', async () => {
	const content = makeModal(1000100);
	const anchor = makeAnchor(content);
	const tip = await mount(anchor);
	expect(tip).not.toBeNull();
	content.setAttribute('inert', '');
	window.dispatchEvent(new Event('resize'));
	await nextTick();
	expect(window.document.body.querySelector('[data-post-long-press-tip]')).toBeNull();
});
