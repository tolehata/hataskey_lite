/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム。映像の中の画面の配色（黄緑と青）。
// 形はテーマのトークン（背景・パネル・文字・アクセント）に合わせてある。
import { mixRgb, rgbCss } from '../palette.js';
import type { Rgb } from '../palette.js';

const hex = (v: string): Rgb => [1, 3, 5].map(i => Number.parseInt(v.slice(i, i + 2), 16) / 255) as Rgb;

type Tokens = {
	bg: Rgb; panel: Rgb; panel2: Rgb; inner: Rgb; line: Rgb;
	text: Rgb; sub: Rgb; muted: Rgb;
	accent: Rgb; onAccent: Rgb; accent2: Rgb; danger: Rgb; rail: Rgb; railInk: Rgb;
};

/** 昼：白い面に、青のアクセントと黄緑の差し色 */
export const FILM_LOOK_DAY: Tokens = {
	bg: hex('#EEF4F2'), panel: hex('#FFFFFF'), panel2: hex('#F1F7EC'), inner: hex('#E8F0F3'), line: hex('#DCE6DE'),
	text: hex('#15212B'), sub: hex('#3A4954'), muted: hex('#66767F'),
	accent: hex('#2F7BEA'), onAccent: hex('#FFFFFF'), accent2: hex('#8CCF2E'), danger: hex('#D9455F'),
	rail: hex('#F4F7FB'), railInk: hex('#4A5A6A'),
};

/** 夜：濃紺の面に、黄緑のアクセントと青の差し色 */
export const FILM_LOOK_NIGHT: Tokens = {
	bg: hex('#091322'), panel: hex('#111C2F'), panel2: hex('#17253C'), inner: hex('#0C1626'), line: hex('#22324B'),
	text: hex('#EEF4FF'), sub: hex('#C6D3E8'), muted: hex('#8FA1BE'),
	accent: hex('#B5E853'), onAccent: hex('#102006'), accent2: hex('#5CA0FF'), danger: hex('#F28C9E'),
	rail: hex('#152238'), railInk: hex('#B7C6DC'),
};

export type Look = { [K in keyof Tokens]: string } & {
	accentSoft: string; accent2Soft: string; dangerSoft: string; dark: number;
	rgb: Tokens;
	alpha: (key: keyof Tokens, a: number) => string;
};

/** dark（0〜1）で昼と夜の配色を混ぜる。 */
export function lookFor(dark: number): Look {
	const rgb = Object.fromEntries((Object.keys(FILM_LOOK_DAY) as (keyof Tokens)[]).map(k => [k, mixRgb(FILM_LOOK_DAY[k], FILM_LOOK_NIGHT[k], dark)])) as Tokens;
	const css = Object.fromEntries((Object.keys(rgb) as (keyof Tokens)[]).map(k => [k, rgbCss(rgb[k])])) as { [K in keyof Tokens]: string };
	return {
		...css,
		accentSoft: rgbCss(rgb.accent, 0.14), accent2Soft: rgbCss(rgb.accent2, 0.2), dangerSoft: rgbCss(rgb.danger, 0.14),
		dark, rgb,
		alpha: (key, a) => rgbCss(rgb[key], a),
	};
}
