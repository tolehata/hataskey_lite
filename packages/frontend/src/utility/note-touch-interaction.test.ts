/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import fs from 'node:fs';
import path from 'node:path';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { App } from 'vue';
import { useTooltip } from '@/composables/use-tooltip.js';

function source(relativePath: string): string {
	return fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8');
}

describe('iPhoneのノート操作をタッチ補助UIが奪わない', () => {
	let app: App<Element> | undefined;
	let container: HTMLDivElement | undefined;

	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		app?.unmount();
		container?.remove();
		app = undefined;
		container = undefined;
		vi.useRealTimers();
	});

	test('通常ツールチップはタッチ開始からポップアップを開かない', () => {
		const directive = source('src/directives/tooltip.ts');

		expect(directive).toContain('el.addEventListener(\'mouseenter\'');
		expect(directive).toContain('if (isTouchUsing) return;');
		expect(directive).not.toMatch(/addEventListener\(['"]touchstart['"][\s\S]{0,500}state\.show/);
	});

	test('利用者一覧ツールチップはタッチ時に閉じ、touchcancelも後始末する', () => {
		const composable = source('src/composables/use-tooltip.ts');

		expect(composable).toContain('const cancelTouchTooltip = () => {');
		expect(composable).toContain('el.addEventListener(\'touchstart\', cancelTouchTooltip');
		expect(composable).toContain('el.addEventListener(\'touchcancel\', cancelTouchTooltip');
		expect(composable).not.toMatch(/const onTouchstart[\s\S]{0,300}window\.setTimeout\(open/);
	});

	test('実際のタッチ後に合成mouseoverが来てもツールチップを開かない', async () => {
		const onShow = vi.fn();
		const target = ref<HTMLElement | null>(null);
		app = createApp(defineComponent({
			setup() {
				useTooltip(target, onShow, 10);
				return () => h('button', { ref: target });
			},
		}));
		container = window.document.createElement('div');
		window.document.body.appendChild(container);
		app.mount(container);
		await nextTick();

		const button = container.querySelector('button');
		if (button == null) throw new Error('テスト用ボタンを生成できませんでした');
		button.dispatchEvent(new Event('touchstart', { bubbles: true }));
		button.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
		await vi.advanceTimersByTimeAsync(30);
		expect(onShow).not.toHaveBeenCalled();

		button.dispatchEvent(new Event('touchend', { bubbles: true }));
		await vi.advanceTimersByTimeAsync(1200);
		button.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
		await vi.advanceTimersByTimeAsync(10);
		expect(onShow).toHaveBeenCalledOnce();
	});

	test('公開されたDOM参照が変わると古いツールチップとリスナーを外す', async () => {
		const onShow = vi.fn();
		const showFallback = ref(false);
		const target = ref<HTMLElement | { $el: HTMLElement } | null>(null);
		const Child = defineComponent({
			setup(_props, { expose }) {
				// MkA/MkEmoji/MkCustomEmoji publish this DOM-ref contract.
				const el = ref<HTMLElement>();
				expose({ $el: el });
				return () => showFallback.value ? h('span', { ref: el }) : h('img', { ref: el });
			},
		});
		app = createApp(defineComponent({
			setup() {
				useTooltip(target, onShow, 10);
				return () => h(Child, { ref: target });
			},
		}));
		container = window.document.createElement('div');
		window.document.body.appendChild(container);
		app.mount(container);
		await nextTick();
		const oldRoot = container.querySelector('img')!;
		oldRoot.dispatchEvent(new MouseEvent('mouseover'));
		await vi.advanceTimersByTimeAsync(10);
		expect(onShow).toHaveBeenCalledOnce();
		const oldShowing = onShow.mock.calls[0][0];
		expect(oldShowing.value).toBe(true);

		showFallback.value = true;
		await nextTick();
		expect(oldShowing.value).toBe(false);
		oldRoot.dispatchEvent(new MouseEvent('mouseover'));
		await vi.advanceTimersByTimeAsync(10);
		expect(onShow).toHaveBeenCalledOnce();
		container.querySelector('span')!.dispatchEvent(new MouseEvent('mouseover'));
		await vi.advanceTimersByTimeAsync(10);
		expect(onShow).toHaveBeenCalledTimes(2);
		app.unmount();
		app = undefined;
		expect(onShow.mock.calls[1][0].value).toBe(false);
		expect(vi.getTimerCount()).toBe(0);
	});

	test('表示待ちのまま破棄してもタイマーを残さない', async () => {
		const onShow = vi.fn();
		const target = ref<HTMLElement | null>(null);
		app = createApp(defineComponent({
			setup() {
				useTooltip(target, onShow, 10);
				return () => h('button', { ref: target });
			},
		}));
		container = window.document.createElement('div');
		window.document.body.appendChild(container);
		app.mount(container);
		await nextTick();
		container.querySelector('button')!.dispatchEvent(new MouseEvent('mouseover'));
		expect(vi.getTimerCount()).toBeGreaterThan(0);
		app.unmount();
		app = undefined;
		expect(vi.getTimerCount()).toBe(0);
		await vi.advanceTimersByTimeAsync(20);
		expect(onShow).not.toHaveBeenCalled();
	});

	test('通常・詳細・サブノートの操作ボタンはiOSのタップ操作を優先する', () => {
		for (const component of ['MkNote.vue', 'MkNoteDetailed.vue', 'MkSubNoteContent.vue']) {
			const componentSource = source(`src/components/${component}`);
			expect(componentSource).toMatch(/\.(?:noteFooterButton|footerButton)\s*\{[\s\S]{0,180}touch-action:\s*manipulation;/);
		}
	});

	test('既存リアクションは短いタップと段階的な長押しを別経路で扱う', () => {
		const reaction = source('src/components/MkReactionsViewer.reaction.vue');

		expect(reaction).toContain('@click.stop="onReactionClick"');
		expect(reaction).toContain('@touchcancel.stop="onReactionTouchCancel"');
		expect(reaction).toContain('new ReactionTouchGesture({');
		expect(reaction).not.toContain('openEmojiMenu');
		expect(reaction).not.toMatch(/window\.setTimeout\([\s\S]{0,120}stealReaction/);
	});
});
