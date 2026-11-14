/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test } from 'vitest';
import { searchEmoji, searchEmojiExact } from './search-emoji.js';
import type { EmojiDef } from './search-emoji.js';

const unicode: EmojiDef = { emoji: '❤', name: 'heart' };
const custom: EmojiDef = { emoji: ':heart:', name: 'heart', isCustomEmoji: true };
const aliases: EmojiDef[] = [
	{ ...unicode, name: 'love', aliasOf: 'heart' },
	{ ...custom, name: 'love', aliasOf: 'heart' },
];

describe.each([searchEmoji, searchEmojiExact])('emoji identity in %s', (search) => {
	test('keeps Unicode and custom emoji with the same name', () => {
		expect(search('heart', [unicode, custom]).map(item => item.emoji)).toEqual(['❤', ':heart:']);
	});
	test('deduplicates aliases by emoji while keeping distinct Unicode and custom results', () => {
		expect(search('love', [unicode, custom, ...aliases, { ...aliases[0] }]).map(item => item.emoji)).toEqual(['❤', ':heart:']);
	});
	test('respects the result limit without collapsing different emoji identities', () => {
		expect(search('heart', [unicode, custom], 1)).toEqual([unicode]);
	});
});
