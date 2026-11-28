/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 投稿欄1つにつく「言葉から絵文字を提案する」制御（emoji-suggest/DESIGN.md §4）。
// - 変換の確定（compositionend）で判定し、変換中は判定しない
// - Tab を押すたびに選択が次の候補へ移る。入力欄の文字は変えない。入れるのは選んでいる最中の Enter だけ
// - 選んでいないときの Enter は奪わない（改行・変換確定・「Enter で投稿」のまま）
// - 出た直後・候補が入れ替わった直後の 280ms は押しても入らない
// - 入れた直後の Backspace 1回で元の言葉に戻る（入れたことを知らせる札は出さない。置き換えた所を光らせる）

import { computed, nextTick, onScopeDispose, readonly, ref, shallowRef, watch } from 'vue';
import type { Ref } from 'vue';
import { customEmojis } from '@/custom-emojis.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { buildEmojiWordIndex, findEmojiWordMatches } from '@/utility/emoji-word-suggest.js';
import type { EmojiWordMatch } from '@/utility/emoji-word-suggest.js';

export const EMOJI_WORD_ARM_MS = 280;
export const EMOJI_WORD_FLASH_MS = 900;
const RECENT_LIMIT = 32;

export type EmojiWordRange = { start: number; end: number };

// 索引はサーバーの絵文字が変わったときだけ作り直す（投稿欄がいくつあっても1つ）
const sharedIndex = computed(() => buildEmojiWordIndex(customEmojis.value.map(emoji => ({ name: emoji.name, aliases: emoji.aliases ?? [] }))));

export function useEmojiWordSuggest(opts: {
	textarea: Readonly<Ref<HTMLTextAreaElement | null>>;
	text: Ref<string>;
	enabled: Readonly<Ref<boolean>>;
}) {
	const items = shallowRef<EmojiWordMatch[]>([]);
	const focus = ref(0);
	const selecting = ref(false);
	const armed = ref(false);
	const flash = ref<EmojiWordRange | null>(null);
	/** 候補を出したときのカーソル位置（置き換える範囲の終わり） */
	const anchorEnd = ref(0);
	const range = computed<EmojiWordRange | null>(() => {
		const item = items.value[focus.value];
		return item == null ? null : { start: anchorEnd.value - item.length, end: anchorEnd.value };
	});

	let composing = false;
	let selfEditing = false;
	let lastInsert: { start: number; end: number; word: string } | null = null;
	/** 戻した直後、同じ位置で同じ候補をすぐまた出さない */
	let suppress: { pos: number; value: string } | null = null;
	let armTimer: ReturnType<typeof setTimeout> | null = null;
	let flashTimer: ReturnType<typeof setTimeout> | null = null;
	let evaluateTimer: ReturnType<typeof setTimeout> | null = null;

	function close() {
		items.value = [];
		focus.value = 0;
		selecting.value = false;
	}

	function arm() {
		armed.value = false;
		if (armTimer != null) clearTimeout(armTimer);
		armTimer = setTimeout(() => { armed.value = true; armTimer = null; }, EMOJI_WORD_ARM_MS);
	}

	function evaluate() {
		const ta = opts.textarea.value;
		if (ta == null || composing) return;
		if (!opts.enabled.value || ta.selectionStart !== ta.selectionEnd) { close(); return; }
		const caret = ta.selectionStart;
		if (suppress != null) {
			if (suppress.pos === caret && suppress.value === ta.value) { close(); return; }
			suppress = null;
		}
		const matches = findEmojiWordMatches(ta.value.slice(0, caret), sharedIndex.value, {
			muted: prefer.r['emojiWordSuggest.mutedWords'].value,
			recent: store.s.recentlyUsedEmojis,
		});
		if (matches.length === 0) { close(); return; }
		const same = anchorEnd.value === caret && items.value.length === matches.length
			&& items.value.every((item, i) => item.name === matches[i].name && item.length === matches[i].length);
		anchorEnd.value = caret;
		if (same) return;
		items.value = matches;
		focus.value = 0;
		selecting.value = false;
		arm();
	}

	/** 範囲を置き換える。ブラウザの元に戻す（Ctrl+Z）が効くよう insertText を先に試す */
	function replaceRange(start: number, end: number, insert: string) {
		const ta = opts.textarea.value!;
		ta.focus();
		ta.setSelectionRange(start, end);
		selfEditing = true;
		let ok = false;
		try {
			ok = typeof window.document.execCommand === 'function' && window.document.execCommand('insertText', false, insert);
		} catch {
			ok = false;
		}
		if (!ok || ta.value.slice(start, start + insert.length) !== insert) {
			const value = ta.value.slice(0, start) + insert + ta.value.slice(end);
			ta.value = value;
			opts.text.value = value;
		}
		const caret = start + insert.length;
		ta.setSelectionRange(caret, caret);
		void nextTick(() => { selfEditing = false; });
	}

	function pick(index: number, via: 'key' | 'pointer') {
		if (via === 'pointer' && !armed.value) return;
		const ta = opts.textarea.value;
		const item = items.value[index];
		if (ta == null || item == null) return;
		const start = anchorEnd.value - item.length;
		const end = anchorEnd.value;
		// 候補を出したあとで文字が変わっていたら、違う所を置き換えないよう何もしない
		if (ta.value.slice(start, end) !== item.word) { close(); return; }
		const code = `:${item.name}:`;
		replaceRange(start, end, code);
		lastInsert = { start, end: start + code.length, word: item.word };
		flash.value = { start, end: start + code.length };
		if (flashTimer != null) clearTimeout(flashTimer);
		flashTimer = setTimeout(() => { flash.value = null; flashTimer = null; }, EMOJI_WORD_FLASH_MS);
		close();
		const recents = store.s.recentlyUsedEmojis.filter(emoji => emoji !== code);
		recents.unshift(code);
		store.set('recentlyUsedEmojis', recents.slice(0, RECENT_LIMIT));
	}

	function revert() {
		const ta = opts.textarea.value;
		const insert = lastInsert;
		if (ta == null || insert == null) return;
		lastInsert = null;
		replaceRange(insert.start, insert.end, insert.word);
		flash.value = null;
		close();
		suppress = { pos: insert.start + insert.word.length, value: ta.value };
	}

	function muteCurrentWord() {
		const word = items.value[focus.value]?.word;
		if (word == null) return;
		const muted = prefer.r['emojiWordSuggest.mutedWords'].value;
		if (!muted.includes(word)) prefer.commit('emojiWordSuggest.mutedWords', [...muted, word]);
		close();
	}

	function move(delta: number) {
		const n = items.value.length;
		focus.value = (focus.value + delta + n) % n;
	}

	function swallow(ev: KeyboardEvent) {
		ev.preventDefault();
		ev.stopImmediatePropagation();
	}

	// window の捕捉段階で受け、投稿欄自身の keydown（「Enter で投稿」など）より先に処理する
	function onKeydown(ev: KeyboardEvent) {
		const ta = opts.textarea.value;
		if (ta == null || ev.target !== ta || ev.isComposing || ev.keyCode === 229) return;
		if (lastInsert != null && !['Shift', 'Control', 'Alt', 'Meta', 'Backspace'].includes(ev.key)) lastInsert = null;
		if (items.value.length === 0) return;
		if (ev.key === 'Tab' && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
			swallow(ev);
			if (!selecting.value) {
				selecting.value = true;
				focus.value = ev.shiftKey ? items.value.length - 1 : 0;
			} else {
				move(ev.shiftKey ? -1 : 1);
			}
		} else if (ev.key === 'Enter' && selecting.value && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && !ev.altKey) {
			swallow(ev);
			pick(focus.value, 'key');
		} else if (ev.key === 'Escape') {
			swallow(ev);
			if (selecting.value) { selecting.value = false; focus.value = 0; } else close();
		} else if (selecting.value && (ev.key.length === 1 || ev.key.startsWith('Arrow') || ev.key === 'Backspace')) {
			selecting.value = false;
			focus.value = 0;
		}
	}

	function onBeforeInput(ev: InputEvent) {
		const ta = opts.textarea.value;
		if (ta == null || lastInsert == null || ev.inputType !== 'deleteContentBackward') return;
		if (ta.selectionStart !== lastInsert.end || ta.selectionEnd !== lastInsert.end) { lastInsert = null; return; }
		ev.preventDefault();
		revert();
	}

	function onInput(ev: Event) {
		if (selfEditing) return;
		lastInsert = null;
		if ((ev as InputEvent).isComposing || composing) return;
		evaluate();
	}

	function onCompositionStart() {
		composing = true;
		close();
	}

	function onCompositionEnd() {
		composing = false;
		// 確定した文字が value に入るのを待ってから判定する
		if (evaluateTimer != null) clearTimeout(evaluateTimer);
		evaluateTimer = setTimeout(() => { evaluateTimer = null; evaluate(); }, 0);
	}

	function onCaretMove() {
		lastInsert = null;
		const ta = opts.textarea.value;
		if (ta == null || items.value.length === 0) return;
		if (ta.selectionStart !== anchorEnd.value || ta.selectionEnd !== anchorEnd.value) close();
	}

	function onBlur() {
		close();
	}

	let bound: HTMLTextAreaElement | null = null;
	function bind(ta: HTMLTextAreaElement | null) {
		if (bound === ta) return;
		if (bound != null) {
			bound.removeEventListener('beforeinput', onBeforeInput);
			bound.removeEventListener('input', onInput);
			bound.removeEventListener('compositionstart', onCompositionStart);
			bound.removeEventListener('compositionend', onCompositionEnd);
			bound.removeEventListener('click', onCaretMove);
			bound.removeEventListener('blur', onBlur);
		}
		bound = ta;
		close();
		if (ta == null) return;
		ta.addEventListener('beforeinput', onBeforeInput);
		ta.addEventListener('input', onInput);
		ta.addEventListener('compositionstart', onCompositionStart);
		ta.addEventListener('compositionend', onCompositionEnd);
		ta.addEventListener('click', onCaretMove);
		ta.addEventListener('blur', onBlur);
	}

	// 参照が付いた瞬間に張る（pre だとマウント直後の入力を取りこぼす）
	watch(opts.textarea, ta => bind(ta), { immediate: true, flush: 'sync' });
	window.addEventListener('keydown', onKeydown, true);
	watch(opts.enabled, enabled => { if (!enabled) close(); });
	// 投稿・下書きの復元などで外から文字が変わったら、古い範囲に差し込まないよう閉じる
	watch(opts.text, value => {
		if (selfEditing) return;
		if (opts.textarea.value != null && value !== opts.textarea.value.value) {
			close();
			lastInsert = null;
		}
	});

	onScopeDispose(() => {
		bind(null);
		window.removeEventListener('keydown', onKeydown, true);
		for (const timer of [armTimer, flashTimer, evaluateTimer]) if (timer != null) clearTimeout(timer);
	});

	return {
		items: readonly(items) as Readonly<Ref<EmojiWordMatch[]>>,
		focus: readonly(focus),
		selecting: readonly(selecting),
		armed: readonly(armed),
		range,
		flash: readonly(flash),
		pick,
		close,
		muteCurrentWord,
	};
}
