/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { buildEmojiWordIndex, EMOJI_WORD_SUGGEST_LIMIT, findEmojiWordMatches } from './emoji-word-suggest.js';
import type { EmojiWordIndex } from './emoji-word-suggest.js';

const SAMPLE = buildEmojiWordIndex([
	{ name: 'nemui', aliases: ['ねむい', '眠い', 'ねむ'] },
	{ name: 'nemui_neko', aliases: ['ねむいねこ', 'ねむい'] },
	{ name: 'suyaa', aliases: ['すやぁ', 'ねむい'] },
	{ name: 'neko', aliases: ['ねこ', '猫'] },
	{ name: 'neko_nobi', aliases: ['ねこ', 'のび'] },
	{ name: 'kusa', aliases: ['草', 'くさ'] },
	{ name: 'otsukare', aliases: ['おつかれ'] },
]);

function find(before: string, opts: { muted?: string[]; recent?: string[]; index?: EmojiWordIndex } = {}) {
	return findEmojiWordMatches(before, opts.index ?? SAMPLE, { muted: opts.muted ?? [], recent: opts.recent ?? [] });
}

const names = (before: string) => find(before).map(m => m.name);

function manyCats(n: number): EmojiWordIndex {
	return buildEmojiWordIndex(Array.from({ length: n }, (_, i) => ({ name: `cat${String(i).padStart(2, '0')}`, aliases: ['ねこ'] })));
}

describe('findEmojiWordMatches', () => {
	test('末尾一致で引く', () => expect(names('今日はねむい')).toEqual(['nemui', 'nemui_neko', 'suyaa']));
	test('長く一致した順 → 最近使った順 → 名前順', () => {
		expect(find('ねむいねこ', { recent: [':neko_nobi:'] }).map(m => [m.name, m.word])).toEqual([['nemui_neko', 'ねむいねこ'], ['neko_nobi', 'ねこ'], ['neko', 'ねこ']]);
	});
	test('置き換える長さは UTF-16 の長さ', () => expect(find('今日はねむい')[0]).toEqual({ name: 'nemui', word: 'ねむい', length: 3 }));
	test('閉じた絵文字の直後は出す', () => expect(names(':neko:ねむい')).toEqual(['nemui', 'nemui_neko', 'suyaa']));
	test('「:」補完の途中は出さない', () => {
		expect(names(':nemu')).toEqual([]);
		expect(names(':neko')).toEqual([]);
	});
	test('時刻の「:」では黙らない', () => expect(names('10:30ねむい')).toHaveLength(3));
	test('英単語の途中は出さない', () => {
		expect(names('banana')).toEqual([]);
		expect(names('go neko')).toEqual(['neko']);
	});
	test('URL・メンション・ハッシュタグ・MFM・タグの途中は出さない', () => {
		for (const t of ['https://x.jp/ねこ', '@ねこ', '#ねこ', '$[ねこ', '<ねこ']) expect(names(t), t).toEqual([]);
	});
	test('MFM の中身（空白の後ろ）は普通の文として出す', () => expect(names('$[tada ねこ')).toEqual(['neko', 'neko_nobi']));
	test('1文字の別名は索引に入れない', () => expect(names('草')).toEqual([]));
	test('提案しない言葉は出さない', () => expect(find('ねこ', { muted: ['ねこ'] })).toEqual([]));
	test('最大12件', () => {
		expect(EMOJI_WORD_SUGGEST_LIMIT).toBe(12);
		expect(find('ねこ', { index: manyCats(20) })).toHaveLength(12);
	});
	test('前の行は見ない', () => expect(names('ねむい\n')).toEqual([]));
	test('空の索引では何も返さない', () => expect(findEmojiWordMatches('ねむい', buildEmojiWordIndex([]), { muted: [], recent: [] })).toEqual([]));
});

describe('buildEmojiWordIndex', () => {
	test('索引に入れる長さは16文字まで', () => {
		const index = buildEmojiWordIndex([{ name: 'long', aliases: ['あ'.repeat(17), 'い'.repeat(16)] }]);
		expect(index.map.has('あ'.repeat(17))).toBe(false);
		expect(index.map.get('い'.repeat(16))).toEqual(['long']);
		expect(index.maxLength).toBe(16);
	});
});
