/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';

const shared = vi.hoisted(() => ({
	recent: [] as string[],
	muted: null as null | { value: string[] },
	commit: null as null | ((key: string, value: unknown) => void),
}));

vi.mock('@/custom-emojis.js', async () => {
	const { shallowRef } = await import('vue');
	return { customEmojis: shallowRef([
		{ name: 'nemui', aliases: ['ねむい', '眠い', 'ねむ'], category: null, url: '' },
		{ name: 'nemui_neko', aliases: ['ねむいねこ', 'ねむい'], category: null, url: '' },
		{ name: 'suyaa', aliases: ['すやぁ', 'ねむい'], category: null, url: '' },
		{ name: 'neko', aliases: ['ねこ'], category: null, url: '' },
	]) };
});
vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	const muted = ref<string[]>([]);
	shared.muted = muted;
	shared.commit = (key: string, value: unknown) => { if (key === 'emojiWordSuggest.mutedWords') muted.value = value as string[]; };
	return { prefer: { r: { 'emojiWordSuggest.mutedWords': muted }, commit: (key: string, value: unknown) => shared.commit!(key, value) } };
});
vi.mock('@/store.js', () => ({
	store: {
		s: { get recentlyUsedEmojis() { return shared.recent; } },
		set: (key: string, value: string[]) => { if (key === 'recentlyUsedEmojis') shared.recent = value; },
	},
}));

const { useEmojiWordSuggest, EMOJI_WORD_ARM_MS } = await import('./use-emoji-word-suggest.js');

type View = ReturnType<typeof mount>;
const cleanup: (() => void)[] = [];

beforeEach(() => { vi.useFakeTimers(); shared.recent = []; if (shared.muted) shared.muted.value = []; });
afterEach(() => { cleanup.splice(0).forEach(run => run()); vi.useRealTimers(); });

function mount() {
	const outerKeydown = vi.fn();
	const text = ref('');
	const enabled = ref(true);
	let api!: ReturnType<typeof useEmojiWordSuggest>;
	const taRef = ref<HTMLTextAreaElement | null>(null);
	const app = createApp(defineComponent({
		setup() {
			api = useEmojiWordSuggest({ textarea: taRef, text, enabled });
			return () => h('textarea', {
				ref: taRef,
				value: text.value,
				onInput: (ev: Event) => { text.value = (ev.target as HTMLTextAreaElement).value; },
				onKeydown: outerKeydown,
			});
		},
	}));
	const root = window.document.createElement('div');
	window.document.body.append(root);
	app.mount(root);
	cleanup.push(() => { app.unmount(); root.remove(); });
	const ta = root.querySelector('textarea')!;
	ta.focus();
	return { ta, text, enabled, outerKeydown, get api() { return api; } };
}

/** 変換を確定したのと同じ順：compositionstart → 変換中の input → 値が入る → compositionend */
async function confirm(view: View, value: string, caret = value.length) {
	view.ta.dispatchEvent(new CompositionEvent('compositionstart'));
	view.ta.value = value;
	view.ta.setSelectionRange(caret, caret);
	view.ta.dispatchEvent(new InputEvent('input', { isComposing: true }));
	view.ta.dispatchEvent(new CompositionEvent('compositionend'));
	await vi.advanceTimersByTimeAsync(1);
}

function key(view: View, k: string, init: KeyboardEventInit = {}) {
	const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
	view.ta.dispatchEvent(ev);
	return ev;
}

const names = (view: View) => view.api.items.value.map(item => item.name);

describe('useEmojiWordSuggest', () => {
	test('変換中は出さず、compositionend で出す', async () => {
		const view = mount();
		view.ta.dispatchEvent(new CompositionEvent('compositionstart'));
		view.ta.value = '今日はねむい';
		view.ta.dispatchEvent(new InputEvent('input', { isComposing: true }));
		expect(names(view)).toEqual([]);
		view.ta.dispatchEvent(new CompositionEvent('compositionend'));
		await vi.advanceTimersByTimeAsync(1);
		expect(names(view)).toEqual(['nemui', 'nemui_neko', 'suyaa']);
	});

	test('compositionend の直後の Enter は奪わない', async () => {
		const view = mount();
		await confirm(view, '今日はねむい');
		const ev = key(view, 'Enter');
		expect(ev.defaultPrevented).toBe(false);
		expect(view.outerKeydown).toHaveBeenCalledOnce();
	});

	test('Tab で選択が次へ移り、入力欄の文字は変わらない', async () => {
		const view = mount();
		await confirm(view, '今日はねむい');
		const focuses: number[] = [];
		for (let i = 0; i < 4; i++) { key(view, 'Tab'); focuses.push(view.api.focus.value); }
		expect(focuses).toEqual([0, 1, 2, 0]);
		expect(view.api.selecting.value).toBe(true);
		expect(view.ta.value).toBe('今日はねむい');
		expect(view.api.range.value).toEqual({ start: 3, end: 6 });
	});

	test('Shift+Tab で前へ（選んでいないときは最後から）', async () => {
		const view = mount();
		await confirm(view, '今日はねむい');
		key(view, 'Tab', { shiftKey: true });
		expect(view.api.focus.value).toBe(2);
		key(view, 'Tab', { shiftKey: true });
		expect(view.api.focus.value).toBe(1);
	});

	test('選んでいる最中の Enter で置き換え、ほかのハンドラに渡さない', async () => {
		const view = mount();
		await confirm(view, '今日はねむい');
		key(view, 'Tab'); key(view, 'Tab'); key(view, 'Tab');
		const ev = key(view, 'Enter');
		await nextTick();
		expect(ev.defaultPrevented).toBe(true);
		expect(view.outerKeydown).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'Enter' }));
		expect(view.text.value).toBe('今日は:suyaa:');
		expect(view.ta.value).toBe('今日は:suyaa:');
		expect(view.api.items.value).toEqual([]);
		expect(view.api.flash.value).toEqual({ start: 3, end: 10 });
	});

	test('選んでいないときの Enter は奪わない', async () => {
		const view = mount();
		await confirm(view, '今日はねむい');
		const ev = key(view, 'Enter');
		expect(ev.defaultPrevented).toBe(false);
		expect(view.text.value).toBe('今日はねむい');
	});

	test('Esc で選ぶのをやめ、もう一度で閉じる', async () => {
		const view = mount();
		await confirm(view, '今日はねむい');
		key(view, 'Tab');
		expect(key(view, 'Escape').defaultPrevented).toBe(true);
		expect(view.api.selecting.value).toBe(false);
		expect(names(view)).toHaveLength(3);
		key(view, 'Escape');
		expect(names(view)).toEqual([]);
	});

	test('文字・矢印・Backspace で選ぶのをやめる', async () => {
		const view = mount();
		await confirm(view, '今日はねむい');
		for (const k of ['a', 'ArrowLeft', 'Backspace']) {
			key(view, 'Tab');
			expect(view.api.selecting.value).toBe(true);
			expect(key(view, k).defaultPrevented, k).toBe(false);
			expect(view.api.selecting.value, k).toBe(false);
		}
	});

	test('出た直後 280ms の押下は入らない', async () => {
		const view = mount();
		await confirm(view, '今日はねむい');
		expect(EMOJI_WORD_ARM_MS).toBe(280);
		await vi.advanceTimersByTimeAsync(EMOJI_WORD_ARM_MS - 2);
		view.api.pick(0, 'pointer');
		expect(view.text.value).toBe('今日はねむい');
		await vi.advanceTimersByTimeAsync(3);
		expect(view.api.armed.value).toBe(true);
		view.api.pick(0, 'pointer');
		await nextTick();
		expect(view.text.value).toBe('今日は:nemui:');
	});

	test('Backspace 1回で元の言葉に戻る', async () => {
		const view = mount();
		await confirm(view, '今日はねむい');
		key(view, 'Tab'); key(view, 'Enter');
		await nextTick();
		const ev = new InputEvent('beforeinput', { inputType: 'deleteContentBackward', cancelable: true });
		view.ta.dispatchEvent(ev);
		await nextTick();
		expect(ev.defaultPrevented).toBe(true);
		expect(view.text.value).toBe('今日はねむい');
		expect(view.ta.selectionStart).toBe(6);
		expect(view.api.items.value).toEqual([]);
	});

	test('ほかの操作をしたら戻せなくなる', async () => {
		const view = mount();
		await confirm(view, '今日はねむい');
		key(view, 'Tab'); key(view, 'Enter');
		await nextTick();
		key(view, 'a');
		const ev = new InputEvent('beforeinput', { inputType: 'deleteContentBackward', cancelable: true });
		view.ta.dispatchEvent(ev);
		expect(ev.defaultPrevented).toBe(false);
	});

	test('文の途中でも後ろの文字は残る', async () => {
		const view = mount();
		await confirm(view, 'ねむいです', 3);
		key(view, 'Tab'); key(view, 'Enter');
		await nextTick();
		expect(view.text.value).toBe(':nemui:です');
		expect(view.ta.selectionStart).toBe(7);
	});

	test('外から text が変わったら閉じる', async () => {
		const view = mount();
		await confirm(view, '今日はねむい');
		view.text.value = '';
		await nextTick();
		expect(view.api.items.value).toEqual([]);
	});

	test('入れた絵文字を最近使った絵文字の先頭に足す（32件まで・重複なし）', async () => {
		shared.recent = [':neko:', ':nemui:', ...Array.from({ length: 31 }, (_, i) => `:x${i}:`)];
		const view = mount();
		await confirm(view, '今日はねむい');
		key(view, 'Tab'); key(view, 'Enter');
		await nextTick();
		expect(shared.recent[0]).toBe(':nemui:');
		expect(shared.recent[1]).toBe(':neko:');
		expect(shared.recent.filter(e => e === ':nemui:')).toHaveLength(1);
		expect(shared.recent).toHaveLength(32);
	});

	test('enabled が false なら出さない', async () => {
		const view = mount();
		view.enabled.value = false;
		await confirm(view, '今日はねむい');
		expect(view.api.items.value).toEqual([]);
	});

	test('提案しない言葉に足すと閉じ、以後その言葉では出ない', async () => {
		const view = mount();
		await confirm(view, '今日はねむい');
		view.api.muteCurrentWord();
		expect(shared.muted!.value).toEqual(['ねむい']);
		expect(view.api.items.value).toEqual([]);
		await confirm(view, '明日もねむい');
		expect(view.api.items.value).toEqual([]);
	});
});
