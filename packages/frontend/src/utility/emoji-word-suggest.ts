/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 投稿欄で打った言葉に合うカスタム絵文字を引く照合（言葉から絵文字を提案する）。
// カーソルの直前が絵文字の名前か別名で終わっているかを末尾一致で調べるので、日本語の分かち書きは要らない。

/** 1回に出す候補の上限 */
export const EMOJI_WORD_SUGGEST_LIMIT = 12;
/** 索引に入れる言葉の長さ（コードポイント数）の下限。1文字の別名（「草」など）は「:」で探したときだけ */
const MIN_WORD_LENGTH = 2;
/** 索引に入れる言葉の長さ（UTF-16）の上限。1回の判定で引く回数もこれで決まる */
const MAX_WORD_LENGTH = 16;

export type EmojiWordIndex = {
	/** 言葉 → 絵文字名の並び（登録順） */
	map: Map<string, string[]>;
	/** 索引にある言葉のいちばん長いもの（UTF-16） */
	maxLength: number;
};

export type EmojiWordMatch = {
	name: string;
	/** 置き換わる言葉（カーソルの直前） */
	word: string;
	/** 置き換わる長さ（UTF-16。slice に使う） */
	length: number;
};

export function buildEmojiWordIndex(emojis: readonly { name: string; aliases: readonly string[] }[]): EmojiWordIndex {
	const map = new Map<string, string[]>();
	let maxLength = 0;
	for (const emoji of emojis) {
		for (const word of [emoji.name, ...emoji.aliases]) {
			if (typeof word !== 'string') continue;
			if ([...word].length < MIN_WORD_LENGTH || word.length > MAX_WORD_LENGTH) continue;
			const list = map.get(word);
			if (list == null) map.set(word, [emoji.name]);
			else if (!list.includes(emoji.name)) list.push(emoji.name);
			maxLength = Math.max(maxLength, word.length);
		}
	}
	return { map, maxLength };
}

/** 既存の補完（@ # $[ < :）の途中か、URL の途中なら黙る */
function insideOtherCompletion(line: string): boolean {
	const lastToken = line.split(/\s/).pop() ?? '';
	if (/^(https?:|@|#|\$\[|<)/.test(lastToken)) return true;
	// 閉じていない最後の「:」の後ろが英数字だけなら「:」補完の途中（:neko:ねむい は閉じているので出す）
	const afterClosed = line.split(/:[a-z0-9_+\-]+:/i).pop() ?? '';
	const colon = afterClosed.lastIndexOf(':');
	return colon !== -1 && /^[a-z0-9_+\-]*$/i.test(afterClosed.slice(colon + 1));
}

export function findEmojiWordMatches(
	before: string,
	index: EmojiWordIndex,
	opts: { muted: readonly string[]; recent: readonly string[]; limit?: number },
): EmojiWordMatch[] {
	const line = before.slice(before.lastIndexOf('\n') + 1);
	if (line === '' || index.maxLength === 0 || insideOtherCompletion(line)) return [];

	const found = new Map<string, EmojiWordMatch>();
	for (let length = Math.min(index.maxLength, line.length); length >= 1; length--) {
		const word = line.slice(-length);
		if (opts.muted.includes(word)) continue;
		const names = index.map.get(word);
		if (names == null) continue;
		// 英数字の言葉は、前が英数字なら単語の途中（banana の中の nana）
		const prev = line.charAt(line.length - length - 1);
		if (/^[a-z0-9_]/i.test(word) && /[a-z0-9_]/i.test(prev)) continue;
		for (const name of names) if (!found.has(name)) found.set(name, { name, word, length });
	}

	const recentRank = (name: string) => {
		const i = opts.recent.indexOf(`:${name}:`);
		return i === -1 ? Number.MAX_SAFE_INTEGER : i;
	};
	return [...found.values()]
		.sort((a, b) => b.length - a.length || recentRank(a.name) - recentRank(b.name) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
		.slice(0, opts.limit ?? EMOJI_WORD_SUGGEST_LIMIT);
}
