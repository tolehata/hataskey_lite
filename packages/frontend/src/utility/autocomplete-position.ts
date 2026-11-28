/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: MkAutocomplete の一覧の置き場所と、名前の一致部分の切り出し（emoji-suggest/DESIGN.md §4-6）。
// 絵文字の一覧だけはカーソルの上に出す（下は OS の予測変換・IME の変換候補窓に被る）。上に場所が無いときだけ下。
// ユーザー名・ハッシュタグなどの一覧はこれまでどおり下（下にはみ出すときだけ上）。

const ABOVE_GAP = 8;

export function autocompletePosition(opts: {
	type: string;
	/** カーソルの左端・行の上端（画面座標） */
	x: number;
	y: number;
	width: number;
	height: number;
	innerWidth: number;
	innerHeight: number;
}): { left: number; top: number; below: boolean } {
	const left = opts.x + opts.width > opts.innerWidth ? opts.innerWidth - opts.width : opts.x;
	if (opts.type === 'emoji' || opts.type === 'emojiComplete') {
		const top = opts.y - opts.height - ABOVE_GAP;
		if (top >= 0) return { left, top, below: false };
		return { left, top: opts.y, below: true };
	}
	if (opts.y + opts.height > opts.innerHeight) return { left, top: opts.y - opts.height, below: false };
	return { left, top: opts.y, below: true };
}

export function splitAutocompleteHighlight(text: string, q: unknown): { before: string; match: string; after: string } {
	if (typeof q !== 'string' || q === '') return { before: text, match: '', after: '' };
	const i = text.indexOf(q);
	if (i === -1) return { before: text, match: '', after: '' };
	return { before: text.slice(0, i), match: q, after: text.slice(i + q.length) };
}
