/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
// @vitest-environment node

import { describe, expect, test } from 'vitest';
import type { entities } from 'cherrypick-js';
import { buildHighlightMoments } from './timeline-highlight-moments.js';

const START = Date.parse('2026-11-01T00:00:00Z');
const MINUTE = 60_000;

function note(id: string, minute: number, userId: string, text: string | null = null, patch: Partial<entities.Note> = {}): entities.Note {
	return {
		id, createdAt: new Date(START + minute * MINUTE).toISOString(), userId,
		user: { id: userId, username: userId }, text, cw: null, fileIds: [], files: [], replyId: null, renoteId: null,
		...patch,
	} as entities.Note;
}

const ids = (notes: readonly entities.Note[]) => notes.map(item => item.id);

describe('timeline highlight moments', () => {
	test('groups a Japanese subject without spaces and returns original notes in chronological order', () => {
		const notes = [note('c', 14, 'alice', '紫陽花の下絵です'), note('a', 0, 'alice', '紫陽花を描いた'), note('b', 7, 'bob', '紫陽花の色で迷う')];
		const moments = buildHighlightMoments(notes);
		expect(moments).toHaveLength(1);
		expect(ids(moments[0].notes)).toEqual(['a', 'b', 'c']);
		expect(moments[0].notes[0]).toBe(notes[1]);
		expect(moments[0]).toMatchObject({ id: 'moment:a', start: START, end: START + 14 * MINUTE });
		expect(ids(notes)).toEqual(['c', 'a', 'b']);
		expect(buildHighlightMoments([...notes].reverse())).toEqual(moments);
	});

	test('keeps a reply flow across a four-hour boundary without requiring repeated words', () => {
		const notes = [
			note('root', 235, 'alice', '望遠鏡を組み立てました'),
			note('reply', 242, 'bob', '写真も見たいです', { replyId: 'root' }),
			note('answer', 249, 'alice', 'こちらです', { replyId: 'reply' }),
		];
		expect(ids(buildHighlightMoments(notes)[0].notes)).toEqual(['root', 'reply', 'answer']);
	});

	test('connects comments quoting the same source without adding the embedded source', () => {
		const privateSource = note('not-in-visible-population', -10, 'hidden-author', 'private embedded text');
		const notes = [
			note('a', 1, 'alice', '配色を考えたい', { renoteId: privateSource.id, renote: privateSource }),
			note('b', 6, 'bob', '構図が面白い', { renoteId: privateSource.id, renote: privateSource }),
			note('c', 10, 'carol', '背景も気になる', { renoteId: privateSource.id, renote: privateSource }),
		];
		expect(ids(buildHighlightMoments(notes)[0].notes)).toEqual(['a', 'b', 'c']);
	});

	test('does not turn dense unrelated posts, substrings, or a single highly reacted note into a moment', () => {
		const notes = [
			note('a', 0, 'alice', '猫を描いた', { reactionCount: 100_000 }),
			note('b', 1, 'bob', '猫舌なので冷ました'),
			note('c', 2, 'carol', '望遠鏡を組み立てた'),
		];
		expect(buildHighlightMoments(notes)).toEqual([]);
	});

	test('matches a concrete one-character Japanese word without relying on substrings', () => {
		expect(ids(buildHighlightMoments([note('a', 0, 'alice', '猫がいる'), note('b', 3, 'bob', '猫が寝た'), note('c', 6, 'alice', '猫が起きた')])[0].notes)).toEqual(['a', 'b', 'c']);
	});

	test('does not merge unrelated subjects through generic media words', () => {
		expect(buildHighlightMoments([note('a', 0, 'alice', '弁当の写真'), note('b', 3, 'bob', '時計の写真'), note('c', 6, 'carol', '夕日の写真')])).toEqual([]);
		expect(buildHighlightMoments([note('a', 0, 'alice', '猫を描いた'), note('b', 3, 'bob', '犬を描いた'), note('c', 6, 'carol', '桜を描いた')])).toEqual([]);
	});

	test('ignores greetings even in a reply chain and strips shared URLs, mentions, and emoji names', () => {
		const notes = [
			note('a', 0, 'alice', 'おはようございます https://example.invalid/topic @someone :flower:'),
			note('b', 1, 'bob', 'こんにちは https://example.invalid/topic @someone :flower:', { replyId: 'a' }),
			note('c', 2, 'carol', 'Hello everyone! https://example.invalid/topic @someone :flower:', { replyId: 'b' }),
		];
		expect(buildHighlightMoments(notes)).toEqual([]);
	});

	test('does not use duplicate IDs or pure renotes to reach the note and author minimums', () => {
		const first = note('a', 0, 'alice', '紫陽花を描いた');
		const second = note('b', 2, 'alice', '紫陽花の下絵です');
		const third = note('c', 4, 'alice', '紫陽花の色を直した');
		const renotes = Array.from({ length: 30 }, (_, index) => note(`rn-${index}`, 5, `user-${index}`, null, { renoteId: first.id, renote: first }));
		expect(buildHighlightMoments([first, first, second, third, ...renotes])).toEqual([]);
		expect(buildHighlightMoments([first, first, note('d', 3, 'bob', '紫陽花の色が好き')])).toEqual([]);
		expect(ids(buildHighlightMoments([first, second, third, ...renotes, note('d', 6, 'bob', '紫陽花の色が好き')])[0].notes)).toEqual(['a', 'b', 'c', 'd']);
	});

	test('separates simultaneous subjects and never duplicates a note across moments', () => {
		const notes = [
			note('a', 0, 'alice', '紫陽花'), note('b', 1, 'bob', '望遠鏡'),
			note('c', 2, 'carol', '紫陽花'), note('d', 3, 'dave', '望遠鏡'),
			note('e', 4, 'alice', '紫陽花'), note('f', 5, 'bob', '望遠鏡'),
		];
		const moments = buildHighlightMoments(notes);
		expect(moments.map(moment => ids(moment.notes))).toEqual([['a', 'c', 'e'], ['b', 'd', 'f']]);
		const selected = moments.flatMap(moment => ids(moment.notes));
		expect(new Set(selected).size).toBe(selected.length);
	});

	test('honours the 30-minute edge and 90-minute total span without transitive all-day chains', () => {
		const notes = [0, 1, 2, 30, 60, 90, 120, 121, 122, 150, 180, 210].map((minute, index) => note(`n-${index}`, minute, `author-${index % 2}`, '紫陽花'));
		const moments = buildHighlightMoments(notes);
		expect(moments.map(moment => ids(moment.notes))).toEqual([['n-0', 'n-1', 'n-2', 'n-3', 'n-4', 'n-5'], ['n-6', 'n-7', 'n-8', 'n-9', 'n-10', 'n-11']]);
		expect(moments.every(moment => moment.end - moment.start <= 90 * MINUTE)).toBe(true);
		expect(buildHighlightMoments([note('a', 0, 'alice', '紫陽花'), note('b', 30.001, 'bob', '紫陽花'), note('c', 60.002, 'alice', '紫陽花')])).toEqual([]);
	});

	test('requires a short multi-author burst rather than slow repetition of the same topic', () => {
		expect(buildHighlightMoments([note('a', 0, 'alice', '紫陽花'), note('b', 25, 'bob', '紫陽花'), note('c', 50, 'carol', '紫陽花')])).toEqual([]);
		expect(buildHighlightMoments([note('a', 0, 'alice', '紫陽花'), note('b', 7, 'bob', '紫陽花'), note('c', 15, 'carol', '紫陽花')])).toHaveLength(1);
		expect(buildHighlightMoments([note('a', 0, 'alice', '紫陽花'), note('b', 7, 'bob', '紫陽花'), note('c', 15.001, 'carol', '紫陽花')])).toEqual([]);
	});

	test('uses a substantive media parent for replies while never reading absent nested parents', () => {
		const parent = note('parent', 0, 'alice', null, { fileIds: ['image'] });
		const reply = note('reply', 1, 'bob', 'いいですね', { replyId: parent.id, reply: parent });
		const answer = note('answer', 2, 'alice', 'ありがとうございます', { replyId: reply.id });
		expect(ids(buildHighlightMoments([parent, reply, answer])[0].notes)).toEqual(['parent', 'reply', 'answer']);
		expect(buildHighlightMoments([reply, answer])).toEqual([]);
	});

	test('caps one author’s contribution and prefers a genuinely multi-author flow', () => {
		const flood = Array.from({ length: 80 }, (_, index) => note(`f-${index}`, index / 2, 'alice', '紫陽花'));
		flood.push(note('f-other', 20, 'bob', '紫陽花'));
		const conversation = Array.from({ length: 6 }, (_, index) => note(`c-${index}`, 200 + index * 3, `author-${index}`, '望遠鏡'));
		const [singleDominated, multiAuthor] = buildHighlightMoments([...flood, ...conversation]);
		expect(singleDominated.notes.filter(item => item.userId === 'alice').length).toBeLessThanOrEqual(4);
		expect(singleDominated.notes.some(item => item.userId === 'bob')).toBe(true);
		expect(multiAuthor.score).toBeGreaterThan(singleDominated.score);
	});

	test('scores tighter timing and explicit reply links above the same loosely shared subject', () => {
		const cluster = (gap: number, replies: boolean) => [
			note('a', 0, 'alice', '紫陽花'),
			note('b', gap, 'bob', '紫陽花', { replyId: replies ? 'a' : null }),
			note('c', gap * 2, 'alice', '紫陽花', { replyId: replies ? 'b' : null }),
		];
		const tight = buildHighlightMoments(cluster(2, false))[0];
		const loose = buildHighlightMoments(cluster(7, false))[0];
		const thread = buildHighlightMoments(cluster(2, true))[0];
		expect(tight.score).toBeGreaterThan(loose.score);
		expect(thread.score).toBeGreaterThan(tight.score);
	});

	test('bounds representatives for thousands of notes, preserves endpoints, and ignores reaction counts', () => {
		const notes = Array.from({ length: 3000 }, (_, index) => note(`n-${String(index).padStart(4, '0')}`, index / 100, `author-${index % 30}`, 'telescope observation'));
		const moments = buildHighlightMoments(notes);
		expect(moments).toHaveLength(1);
		expect(moments[0].notes).toHaveLength(10);
		expect(moments[0].notes[0]).toBe(notes[0]);
		expect(moments[0].notes.at(-1)).toBe(notes.at(-1));
		expect(buildHighlightMoments(notes.map(item => ({ ...item, reactionCount: 999_999 })))[0].score).toBe(moments[0].score);
	});

	test('skips invalid timestamps and hidden outer notes without mutating input objects', () => {
		const notes = [note('a', 0, 'alice', '紫陽花'), note('b', 1, 'bob', '紫陽花'), note('c', 2, 'carol', '紫陽花', { isHidden: true }), note('d', 3, 'dave', '紫陽花', { createdAt: 'invalid' })];
		notes.forEach(Object.freeze);
		Object.freeze(notes);
		expect(buildHighlightMoments(notes)).toEqual([]);
	});
});
