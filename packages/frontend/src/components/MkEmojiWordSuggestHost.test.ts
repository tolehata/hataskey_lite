/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';

const shared = vi.hoisted(() => ({ touch: false, enabledSeen: null as null | { value: boolean } }));

vi.mock('@/utility/touch.js', () => ({ get isTouchUsing() { return shared.touch; } }));
vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	return { prefer: { r: { 'emojiWordSuggest.enabled': ref(true) } } };
});
vi.mock('@/utility/hatasaba-device-prefs.js', async () => {
	const { ref } = await import('vue');
	return { emojiWordSuggestTouchEnabled: ref(true) };
});
vi.mock('@/composables/use-emoji-word-suggest.js', async () => {
	const { ref, computed } = await import('vue');
	return {
		useEmojiWordSuggest: (opts: { enabled: { value: boolean } }) => {
			shared.enabledSeen = opts.enabled;
			const items = ref([{ name: 'nemui', word: 'ねむい', length: 3 }]);
			return { items: computed(() => opts.enabled.value ? items.value : []), focus: ref(0), selecting: ref(false), armed: ref(true), range: ref({ start: 0, end: 3 }), flash: ref(null), pick: vi.fn(), close: vi.fn(), muteCurrentWord: vi.fn() };
		},
	};
});
vi.mock('./MkEmojiWordSuggest.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({
		props: ['items', 'focus', 'selecting', 'armed', 'variant', 'density', 'anchorRect', 'lineRect', 'theme'],
		setup(props) { return () => props.items.length > 0 ? h('div', { 'data-stub': '', 'data-variant': props.variant, 'data-density': props.density, 'data-line-top': props.lineRect?.top }) : null; },
	}) };
});
vi.mock('./MkEmojiWordSuggestUnderline.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: ['textarea', 'range', 'solid', 'flash'], setup(_, { expose }) { expose({ rangeRect: () => new DOMRect(10, 100, 30, 20) }); return () => h('div'); } }) };
});

const { default: Host } = await import('./MkEmojiWordSuggestHost.vue');
const { readEmojiWordSuggestTheme } = await import('@/utility/emoji-word-suggest-theme.js');
const { prefer } = await import('@/preferences.js');
const { emojiWordSuggestTouchEnabled } = await import('@/utility/hatasaba-device-prefs.js');

const cleanup: (() => void)[] = [];
beforeEach(() => { shared.touch = false; prefer.r['emojiWordSuggest.enabled'].value = true; emojiWordSuggestTouchEnabled.value = true; });
afterEach(() => { cleanup.splice(0).forEach(run => run()); });

async function mount(placement: 'bubble' | 'strip', anchorWidth = 600) {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	const ta = window.document.createElement('textarea');
	const anchor = window.document.createElement('div');
	anchor.getBoundingClientRect = () => new DOMRect(0, 400, anchorWidth, 80);
	root.append(anchor, ta);
	const host = window.document.createElement('div');
	root.append(host);
	const text = ref('');
	const app = createApp(defineComponent({ render: () => h(Host, { textarea: ta, placement, stripAnchor: anchor, text: text.value, 'onUpdate:text': (v: string) => { text.value = v; } }) }));
	app.mount(host);
	cleanup.push(() => { app.unmount(); root.remove(); });
	await nextTick();
	await nextTick();
	const stub = () => root.querySelector<HTMLElement>('[data-stub]');
	return { stub };
}

describe('MkEmojiWordSuggestHost', () => {
	test('isTouchUsing なら placement に関係なく touch の帯', async () => {
		shared.touch = true;
		const view = await mount('bubble');
		expect(view.stub()!.dataset.variant).toBe('strip');
		expect(view.stub()!.dataset.density).toBe('touch');
	});

	test('stripAnchor の幅 360px 以下なら compact の帯', async () => {
		const view = await mount('bubble', 300);
		expect(view.stub()!.dataset.variant).toBe('strip');
		expect(view.stub()!.dataset.density).toBe('compact');
	});

	test('帯でも吹き出しでも、入力中の行の矩形（下線の範囲）を渡す', async () => {
		const strip = await mount('strip');
		expect(strip.stub()!.dataset.lineTop).toBe('100');
		const bubble = await mount('bubble');
		expect(bubble.stub()!.dataset.lineTop).toBe('100');
	});

	test('PC で placement=bubble なら吹き出し', async () => {
		const view = await mount('bubble');
		expect(view.stub()!.dataset.variant).toBe('bubble');
		expect(view.stub()!.dataset.density).toBe('normal');
	});

	test('設定がオフなら何も出さない／スマホは端末の設定も見る', async () => {
		prefer.r['emojiWordSuggest.enabled'].value = false;
		const off = await mount('strip');
		expect(off.stub()).toBeNull();
		prefer.r['emojiWordSuggest.enabled'].value = true;
		await nextTick();
		expect(off.stub()).not.toBeNull();
		shared.touch = true;
		emojiWordSuggestTouchEnabled.value = false;
		const touchOff = await mount('strip');
		expect(touchOff.stub()).toBeNull();
	});

	test('readEmojiWordSuggestTheme は UI S の中だけ UI S の色を写し、それ以外は何も写さない（テーマの変数をそのまま使ってライト・ダークに追従する）', () => {
		const hk = window.document.createElement('div');
		hk.style.setProperty('--hk3-bg', '#111111');
		hk.style.setProperty('--MI_THEME-panel', '#222222');
		hk.style.setProperty('--hk3-accent', '#e56b0a');
		window.document.body.append(hk);
		const mk = window.document.createElement('div');
		mk.style.setProperty('--MI_THEME-panel', '#222222');
		mk.style.setProperty('--MI_THEME-fg', '#333333');
		mk.style.setProperty('--MI_THEME-accent', '#3d98c9');
		mk.style.setProperty('--MI_THEME-divider', 'rgba(0, 0, 0, 0.1)');
		window.document.body.append(mk);
		cleanup.push(() => { hk.remove(); mk.remove(); });
		expect(readEmojiWordSuggestTheme(hk)).toMatchObject({ '--sg-bg': '#111111', '--sg-accent': '#e56b0a' });
		expect(readEmojiWordSuggestTheme(mk)).toEqual({});
	});

	test('帯・吹き出しの色はテーマの変数と Hataskey UI の透過率（--htk-glass-card-opacity）から作る', () => {
		const sfc = readFileSync(resolve(process.cwd(), 'src/components/MkEmojiWordSuggest.vue'), 'utf8');
		const style = sfc.match(/<style[^>]*>([\s\S]*)<\/style>/)![1];
		// 既定は Misskey のテーマ変数（開いたときの値を写さない＝ライト・ダークの切り替えにその場で追従）
		expect(style).toMatch(/--sgc-bg:\s*var\(--sg-bg,\s*var\(--MI_THEME-popup/);
		expect(style).toMatch(/--sgc-fg:\s*var\(--sg-fg,\s*var\(--MI_THEME-fg\)\)/);
		expect(style).toMatch(/--sgc-accent:\s*var\(--sg-accent,\s*var\(--MI_THEME-accent\)\)/);
		// すりガラスが有効なら、ナビと同じ式で透過率を反映する
		expect(style).toMatch(/html\.hataGlassUi\)[^{]*\{[^}]*--htk-glass-card-opacity/);
		// 色を直接書いた箇所（#fff の混色など）は残さない
		expect(style).not.toMatch(/#fff\b/);
	});
});
