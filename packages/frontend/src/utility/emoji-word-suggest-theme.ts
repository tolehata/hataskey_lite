/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 言葉から絵文字を提案する：候補の帯・吹き出しの色。
// 既定はテーマの変数（--MI_THEME-*）を CSS 側でそのまま使う。開いた瞬間の値を写さないので、
// ライト・ダークやテーマの切り替えにその場で追従し、Hataskey UI のすりガラスの透過率も効く（MkEmojiWordSuggest.vue）。
// UI S の中だけは UI S 自身の色（--hk3-*。UI S の部分木にしか無い）を、body へ Teleport する帯へ写して引き継ぐ。

export function readEmojiWordSuggestTheme(el: Element): Record<string, string> {
	const cs = window.getComputedStyle(el);
	const bg = cs.getPropertyValue('--hk3-bg').trim();
	if (bg === '') return {};
	const fg = cs.getPropertyValue('--hk3-text').trim() || cs.getPropertyValue('--MI_THEME-fg').trim();
	const accent = cs.getPropertyValue('--hk3-accent').trim() || cs.getPropertyValue('--MI_THEME-accent').trim();
	const theme: Record<string, string> = { '--sg-bg': bg };
	if (fg !== '') {
		theme['--sg-fg'] = fg;
		theme['--sg-line'] = `color-mix(in srgb, ${fg} 12%, transparent)`;
	}
	if (accent !== '') theme['--sg-accent'] = accent;
	return theme;
}
