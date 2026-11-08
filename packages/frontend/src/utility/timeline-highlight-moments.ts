/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'cherrypick-js';

export type HighlightMoment = { id: string; start: number; end: number; notes: entities.Note[]; score: number };

const MINUTE = 60_000;
const NEARBY = 30 * MINUTE;
const MAX_SPAN = 90 * MINUTE;
const BURST_SPAN = 15 * MINUTE;
const MAX_WORDS = 24;
const MAX_WORD_CANDIDATES = 12;
const MAX_REPRESENTATIVES = 10;
const MAX_AUTHOR_REPRESENTATIVES = 4;
const segmenter = new Intl.Segmenter('ja', { granularity: 'word' });
const singleCharacterSubjects = new Set(['猫', '犬', '鳥', '花', '桜', '梅', '雪', '星', '海', '山', '本', '絵', '歌', '曲', '茶', '米', '旅', '服', '靴']);
// These words describe everyday posting rather than a shared subject.
const stopWords = new Set([
	'今日', '明日', '昨日', '今朝', '今夜', '今回', '最近', '自分', '皆さん', 'みんな', '私たち', '時間', '感じ', '気分', '本当', '大丈夫', '最高', '楽しみ', '好き', '思い', '思う', '思っ', '良い', 'いい', '出来', 'でき', '見た', '見て', '見える', '今度', '一緒', '普通', '投稿', 'ノート', 'リノート', 'ハッシュタグ', 'お疲れ様', '有難う', '感謝',
	'オハヨウ', 'コンニチハ', 'コンバンハ', 'オヤスミ', 'アリガトウ', 'サンキュー', 'ハロー',
	'写真', '画像', '動画', '作品', '話題', '内容', 'photo', 'photos', 'picture', 'pictures', 'image', 'images', 'video', 'videos',
	'hello', 'hi', 'hey', 'good', 'morning', 'afternoon', 'evening', 'night', 'thanks', 'thank', 'everyone', 'everybody', 'today', 'tomorrow', 'yesterday', 'really', 'very', 'just', 'this', 'that', 'these', 'those', 'with', 'from', 'have', 'has', 'had', 'for', 'and', 'the', 'are', 'was', 'were', 'will', 'would', 'could', 'should', 'about', 'your', 'you', 'our', 'not', 'but', 'all', 'can', 'new', 'like', 'love', 'nice', 'great',
]);

type Entry = { note: entities.Note; time: number; words: string[]; substantive: boolean };
type Link = { index: number; strength: number; words: number };

function wordsOf(note: entities.Note): string[] {
	// Never inspect embedded reply/renote objects: only the caller's visible population is eligible.
	const text = `${note.cw ?? ''} ${note.text ?? ''}`.slice(0, 4000).normalize('NFKC').toLowerCase()
		.replace(/https?:\/\/\S+|@[\p{L}\p{N}_.-]+(?:@[\p{L}\p{N}_.-]+)?|:[a-z0-9_]+:/gu, ' ');
	const words = new Set<string>();
	for (const part of segmenter.segment(text)) {
		if (!part.isWordLike || stopWords.has(part.segment)) continue;
		const word = part.segment;
		// Hiragana-only fragments are usually grammar or greetings. Match whole words, never substrings.
		if (!/\p{L}/u.test(word) || /^\p{Script=Hiragana}+$/u.test(word)) continue;
		if (!singleCharacterSubjects.has(word) && word.length < (/\p{Script=Han}/u.test(word) ? 2 : 3)) continue;
		words.add(word);
		if (words.size === MAX_WORDS) break;
	}
	return [...words];
}

function pureRenote(note: entities.Note): boolean {
	return note.renoteId != null && note.replyId == null && !(note.text?.trim()) && !(note.cw?.trim()) &&
		(note.fileIds?.length ?? 0) === 0 && (note.files?.length ?? 0) === 0 && note.poll == null && note.event == null;
}

function containsBurst(group: number[], entries: Entry[]): boolean {
	const authors = new Map<string, number>();
	let left = 0;
	for (let right = 0; right < group.length; right++) {
		const current = entries[group[right]];
		authors.set(current.note.userId, (authors.get(current.note.userId) ?? 0) + 1);
		while (current.time - entries[group[left]].time > BURST_SPAN) {
			const author = entries[group[left++]].note.userId;
			const count = authors.get(author)! - 1;
			if (count === 0) authors.delete(author); else authors.set(author, count);
		}
		if (right - left + 1 >= 3 && authors.size >= 2) return true;
	}
	return false;
}

function representatives(group: number[], entries: Entry[], strengths: number[], crossStrengths: number[]): entities.Note[] {
	const chosen = new Set<number>();
	const authorCounts = new Map<string, number>();

	function add(index: number) {
		const author = entries[index].note.userId;
		const count = authorCounts.get(author) ?? 0;
		if (chosen.size >= MAX_REPRESENTATIVES || chosen.has(index) || count >= MAX_AUTHOR_REPRESENTATIVES) return;
		chosen.add(index);
		authorCounts.set(author, count + 1);
	}

	add(group[0]);
	add(group[group.length - 1]);
	// Keep multiple voices before filling remaining places with strongly connected notes.
	for (const index of group) if (!authorCounts.has(entries[index].note.userId)) add(index);
	for (const index of [...group].sort((a, b) => crossStrengths[b] - crossStrengths[a] || strengths[b] - strengths[a] || a - b)) add(index);
	return [...chosen].sort((a, b) => a - b).map(index => entries[index].note);
}

/**
 * Extract conversations from already visibility-filtered notes; the caller owns the date range.
 * Sorting is O(n log n). Each note checks at most 24 × 12 lexical, 2 × 12 sibling and 2 parent candidates.
 * Reaction counts, hidden embedded text, and repeated pure renotes cannot manufacture a moment.
 */
export function buildHighlightMoments(visibleNotes: readonly entities.Note[]): HighlightMoment[] {
	const seen = new Set<string>();
	const entries: Entry[] = [];
	for (const note of visibleNotes) {
		const time = Date.parse(note.createdAt);
		if (seen.has(note.id) || note.isHidden || !Number.isFinite(time) || pureRenote(note)) continue;
		seen.add(note.id);
		const words = wordsOf(note);
		entries.push({ note, time, words, substantive: words.length > 0 || (note.files?.length ?? 0) > 0 || (note.fileIds?.length ?? 0) > 0 || note.poll != null || note.event != null });
	}
	entries.sort((a, b) => a.time - b.time || a.note.id.localeCompare(b.note.id));
	const parents = entries.map((_, index) => index);
	const sizes = entries.map(() => 1);
	const starts = entries.map(entry => entry.time);
	const ends = [...starts];
	const strengths = entries.map(() => 0);
	const crossStrengths = entries.map(() => 0);
	const byId = new Map<string, number>();
	const byWord = new Map<string, number[]>();
	const byReference = new Map<string, number[]>();

	function root(index: number): number {
		while (parents[index] !== index) {
			parents[index] = parents[parents[index]];
			index = parents[index];
		}
		return index;
	}

	function join(a: number, b: number): boolean {
		let first = root(a);
		let second = root(b);
		if (first === second) return true;
		const start = Math.min(starts[first], starts[second]);
		const end = Math.max(ends[first], ends[second]);
		if (end - start > MAX_SPAN) return false;
		if (sizes[first] < sizes[second]) [first, second] = [second, first];
		parents[second] = first;
		sizes[first] += sizes[second];
		starts[first] = start;
		ends[first] = end;
		return true;
	}

	function remember(index: number, key: string, lookup: Map<string, number[]>) {
		const recent = (lookup.get(key) ?? []).filter(previous => entries[index].time - entries[previous].time <= NEARBY);
		recent.push(index);
		lookup.set(key, recent.slice(-MAX_WORD_CANDIDATES));
	}

	for (const [index, entry] of entries.entries()) {
		const links = new Map<number, Link>();

		function connect(previous: number, strength: number, word = false) {
			if (entry.time - entries[previous].time > NEARBY) return;
			const link = links.get(previous) ?? { index: previous, strength: 0, words: 0 };
			link.strength = Math.max(link.strength, strength);
			if (word) link.words++;
			links.set(previous, link);
		}

		for (const word of entry.words) {
			// Mixed kanji/hiragana often includes verb stems; these and short Latin words need a second match.
			const strength = /^\p{Script=Han}+$/u.test(word) || /^[\p{Script=Katakana}ー]+$/u.test(word) || /^[a-z][a-z0-9_-]{4,}$/u.test(word) ? 1 : 0;
			for (const previous of byWord.get(word) ?? []) connect(previous, strength, true);
		}
		const references = [...new Set([entry.note.replyId, entry.note.renoteId].filter((id): id is string => id != null))];
		for (const reference of references) {
			const parent = byId.get(reference);
			if (parent != null) connect(parent, 4);
			for (const previous of byReference.get(reference) ?? []) connect(previous, 3);
		}
		const ordered = [...links.values()].map(link => ({ ...link, strength: Math.max(link.strength, link.words >= 2 ? 2 : 0) }))
			.filter(link => link.strength > 0).sort((a, b) => b.strength - a.strength || b.index - a.index);
		for (const link of ordered) {
			if (!join(index, link.index)) continue;
			strengths[index] = Math.max(strengths[index], link.strength);
			strengths[link.index] = Math.max(strengths[link.index], link.strength);
			if (entry.note.userId !== entries[link.index].note.userId) {
				crossStrengths[index] = Math.max(crossStrengths[index], link.strength);
				crossStrengths[link.index] = Math.max(crossStrengths[link.index], link.strength);
			}
		}
		byId.set(entry.note.id, index);
		for (const word of entry.words) remember(index, word, byWord);
		for (const reference of references) remember(index, reference, byReference);
	}
	const groups = new Map<number, number[]>();
	for (let index = 0; index < entries.length; index++) {
		const key = root(index);
		const group = groups.get(key) ?? [];
		group.push(index);
		groups.set(key, group);
	}
	const moments: HighlightMoment[] = [];
	for (const group of groups.values()) {
		if (group.length < 3 || !group.some(index => entries[index].substantive) || !containsBurst(group, entries)) continue;
		const authors = new Map<string, number[]>();
		for (const index of group) {
			const author = entries[index].note.userId;
			const contribution = authors.get(author) ?? [];
			contribution.push(crossStrengths[index]);
			authors.set(author, contribution);
		}
		if (authors.size < 2) continue;
		const start = entries[group[0]].time;
		const end = entries[group[group.length - 1]].time;
		// At most three notes per author contribute to density and relatedness, regardless of posting rate.
		const contributions = [...authors.values()].flatMap(values => values.sort((a, b) => b - a).slice(0, 3));
		const effectiveCount = Math.min(18, contributions.length);
		const density = Math.min(2, effectiveCount * 5 / Math.max(5, (end - start) / MINUTE));
		const relatedness = contributions.reduce((sum, value) => sum + value, 0) / contributions.length;
		const score = Math.round((Math.min(6, authors.size) * 2 + Math.log2(1 + effectiveCount) + density + relatedness) * 100) / 100;
		moments.push({ id: `moment:${entries[group[0]].note.id}`, start, end, notes: representatives(group, entries, strengths, crossStrengths), score });
	}
	return moments.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
}
