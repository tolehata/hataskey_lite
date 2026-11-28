/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';

vi.mock('@/custom-emojis.js', async () => {
	const { shallowRef } = await import('vue');
	return { customEmojis: shallowRef([{ name: 'nemui', aliases: ['ねむい'], category: null, url: '' }]) };
});
vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	return { prefer: { r: { 'emojiWordSuggest.mutedWords': ref([]) }, commit: () => {} } };
});
vi.mock('@/store.js', () => ({ store: { s: { recentlyUsedEmojis: [] }, set: () => {} } }));

const { useEmojiWordSuggest } = await import('@/composables/use-emoji-word-suggest.js');

function template(file: string) {
	return readFileSync(resolve(process.cwd(), `src/components/${file}`), 'utf8').match(/<template>([\s\S]*)<\/template>/)![1];
}

function script(file: string) {
	return readFileSync(resolve(process.cwd(), `src/components/${file}`), 'utf8').match(/<script[^>]*>([\s\S]*?)<\/script>/)![1];
}

const cleanup: (() => void)[] = [];
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup.splice(0).forEach(run => run()); vi.useRealTimers(); });

/** MkPostForm.vue の onKeydown と同じ「Enter で投稿」を持つ投稿欄に、提案を付けたもの */
function mountEnterToSend() {
	const post = vi.fn();
	const text = ref('');
	const taRef = ref<HTMLTextAreaElement | null>(null);
	const useEnterToSend = true;
	const app = createApp(defineComponent({
		setup() {
			useEmojiWordSuggest({ textarea: taRef, text, enabled: ref(true) });
			return () => h('textarea', {
				ref: taRef,
				value: text.value,
				onInput: (ev: Event) => { text.value = (ev.target as HTMLTextAreaElement).value; },
				onKeydown: (ev: KeyboardEvent) => { if (useEnterToSend && !ev.shiftKey && ev.key === 'Enter') post(); },
			});
		},
	}));
	const root = window.document.createElement('div');
	window.document.body.append(root);
	app.mount(root);
	cleanup.push(() => { app.unmount(); root.remove(); });
	return { ta: root.querySelector('textarea')!, text, post };
}

async function confirm(ta: HTMLTextAreaElement, value: string) {
	ta.dispatchEvent(new CompositionEvent('compositionstart'));
	ta.value = value;
	ta.setSelectionRange(value.length, value.length);
	ta.dispatchEvent(new InputEvent('input', { isComposing: true }));
	ta.dispatchEvent(new CompositionEvent('compositionend'));
	await vi.advanceTimersByTimeAsync(1);
}

const key = (ta: HTMLTextAreaElement, k: string) => ta.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

describe('投稿フォームで言葉から絵文字を提案する', () => {
	test('本文の textarea で「ねむい」を確定すると候補が出る（CW・ハッシュタグ欄では出ない）', () => {
		for (const file of ['MkPostForm.vue', 'MkPostFormSimple.vue']) {
			const t = template(file);
			const hosts = t.match(/<MkEmojiWordSuggestHost\b[^>]*\/>/g) ?? [];
			expect(hosts, file).toHaveLength(1);
			expect(hosts[0], file).toContain('v-model:text="text"');
			expect(hosts[0], file).toContain(':textarea="textareaEl"');
			expect(hosts[0], file).toContain('placement="bubble"');
			// 本文の textarea の直後に置く（下線は同じ親の中で textarea に重ねる）
			expect(t.indexOf('<MkEmojiWordSuggestHost'), file).toBeGreaterThan(t.indexOf('ref="textareaEl"'));
			expect(t.indexOf('<MkEmojiWordSuggestHost'), file).toBeLessThan(t.indexOf('ref="hashtagsInputEl"'));
			expect(t.indexOf('<MkEmojiWordSuggestHost'), file).toBeGreaterThan(t.indexOf('ref="cwInputEl"'));
			expect(script(file), file).toContain("import MkEmojiWordSuggestHost from '@/components/MkEmojiWordSuggestHost.vue';");
		}
	});

	test('帯の基準は本文の入力欄（フォーム全体だとスマホで帯が画面の上へ出る）', () => {
		for (const file of ['MkPostForm.vue', 'MkPostFormSimple.vue']) {
			const host = template(file).match(/<MkEmojiWordSuggestHost\b[^>]*\/>/)![0];
			expect(host, file).toContain(':stripAnchor="null"');
		}
	});

	test('useEnterToSend でも選択中の Enter は投稿しない', async () => {
		// 手本にした onKeydown が投稿フォームにまだあることを確かめる
		expect(script('MkPostForm.vue')).toMatch(/prefer\.s\.useEnterToSend && !ev\.shiftKey\) \{\s*if \(ev\.key === 'Enter' && canPost\.value\) post\(\);/);
		const view = mountEnterToSend();
		await confirm(view.ta, '今日はねむい');
		key(view.ta, 'Tab');
		key(view.ta, 'Enter');
		await nextTick();
		expect(view.post).not.toHaveBeenCalled();
		expect(view.text.value).toBe('今日は:nemui:');
	});

	test('useEnterToSend で選んでいないときの Enter は投稿する', async () => {
		const view = mountEnterToSend();
		await confirm(view.ta, '今日はねむい');
		key(view.ta, 'Enter');
		expect(view.post).toHaveBeenCalledOnce();
		expect(view.text.value).toBe('今日はねむい');
	});
});
