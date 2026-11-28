/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 言葉から絵文字を提案する：候補の帯・吹き出しの色を、置き場所のテーマから写す。
// body へ Teleport するので、投稿欄の要素から色の変数を読んで帯へ inline で載せる。
// UI S（--hk3-*）を優先し、無ければ Misskey のテーマ色（--MI_THEME-*）。

function pick(cs: CSSStyleDeclaration, names: readonly string[], fallback: string): string {
	for (const name of names) {
		const value = cs.getPropertyValue(name).trim();
		if (value !== '') return value;
	}
	return fallback;
}

export function readEmojiWordSuggestTheme(el: Element): Record<string, string> {
	const cs = window.getComputedStyle(el);
	return {
		'--sg-bg': pick(cs, ['--hk3-bg', '--MI_THEME-panel'], '#ffffff'),
		'--sg-fg': pick(cs, ['--hk3-text', '--MI_THEME-fg'], '#222222'),
		'--sg-accent': pick(cs, ['--hk3-accent', '--MI_THEME-accent'], '#3d98c9'),
		'--sg-line': pick(cs, ['--MI_THEME-divider'], 'rgb(0 0 0 / 10%)'),
	};
}
