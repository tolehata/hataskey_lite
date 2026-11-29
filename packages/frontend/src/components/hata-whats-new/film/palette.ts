/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム。空は昼 → 夜 → 朝とひと巡りし、黄緑と青が主旋律。
import { ease, FILM_DURATION, prog, wrapTime } from './timeline.js';

export type Rgb = [number, number, number];
export type Sky = { top: Rgb; bottom: Rgb; haze: Rgb; night: number; uiDark: number; aurora: number };

const hex = (value: string): Rgb => [1, 3, 5].map(i => Number.parseInt(value.slice(i, i + 2), 16) / 255) as Rgb;

export const LIME: Rgb = hex('#B5E853');
export const BLUE: Rgb = hex('#3A86FF');
/** 光の粒と差し色の8色（アバターの色にも使う）。 */
export const CONCERTO: readonly Rgb[] = ['#F28C9E', '#E8C25C', '#86D4E8', '#8FD19E', '#E58BD0', '#5CF2D0', '#D9A06B', '#8A4FC4'].map(hex);

export function mixRgb(a: Rgb, b: Rgb, p: number): Rgb {
	return [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p];
}

export function rgbCss(c: Rgb, alpha = 1): string {
	const [r, g, b] = c.map(v => Math.round(Math.min(1, Math.max(0, v)) * 255));
	return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}

type Key = { t: number; top: string; bottom: string; haze: string; night: number; aurora: number };
// ⚠️夜明け（26.2 → 30）は明るさの変化が大きい。1/3秒あたり10%を超えないよう、夜の頂点を早めに置いている。
const KEYS: Key[] = [
	{ t: 0, top: '#CFE6FF', bottom: '#F3FBE9', haze: '#E4F6C2', night: 0, aurora: 0.35 },
	{ t: 15, top: '#BFDDFE', bottom: '#EEF8D8', haze: '#DDF2B8', night: 0.05, aurora: 0.35 },
	{ t: 19, top: '#7FA6E8', bottom: '#FFD9A8', haze: '#FFC48A', night: 0.25, aurora: 0.4 },
	{ t: 21.5, top: '#2B3F86', bottom: '#8A6FC4', haze: '#C77DD8', night: 0.65, aurora: 0.6 },
	{ t: 23.5, top: '#050B1F', bottom: '#0E2252', haze: '#2A5BD7', night: 1, aurora: 0.85 },
	{ t: 26.2, top: '#040A1C', bottom: '#0B2A4A', haze: '#3FBF8A', night: 1, aurora: 1 },
	{ t: 28.3, top: '#5E8ED6', bottom: '#6FB27A', haze: '#F2E7A0', night: 0.45, aurora: 0.6 },
];

// uiDark はアプリの画面のガラスと文字の明暗。中間の値だと文字が沈み、溶ける切れ端も灰色になるので、
// UI が光に溶け切る直前（22.85〜23.25）に 明 → 暗 を渡り、アプリが隠れている間（25〜27）に戻す。
// ログイン画面はいつも夜のガラス（login.ts）。
function uiDarkAt(t: number): number {
	const time = wrapTime(t);
	return prog(time, 22.85, 23.25, ease.inOut) * (1 - prog(time, 25, 27, ease.inOut));
}

type Channels = number[];
const channels = (k: Key): Channels => [...hex(k.top), ...hex(k.bottom), ...hex(k.haze), k.night, k.aurora];
const CH = KEYS.map(channels);
const n = KEYS.length;
const keyTime = (i: number) => KEYS[((i % n) + n) % n].t + Math.floor(i / n) * FILM_DURATION;
const keyValue = (i: number) => CH[((i % n) + n) % n];

/** 閉じた輪の上の Hermite 補間。接線は時間で割った差分なので、キーの間隔が不揃いでも速さが連続する。 */
function sample(t: number): Channels {
	const time = wrapTime(t);
	let i = n - 1;
	for (let k = 0; k < n; k++) if (KEYS[k].t <= time) i = k;
	const t0 = keyTime(i), t1 = keyTime(i + 1), h = t1 - t0;
	const u = (time - t0) / h;
	const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = u ** 3 - 2 * u ** 2 + u, h01 = -2 * u ** 3 + 3 * u ** 2, h11 = u ** 3 - u ** 2;
	const p0 = keyValue(i), p1 = keyValue(i + 1);
	const prev = keyValue(i - 1), next = keyValue(i + 2);
	const tp = keyTime(i - 1), tn = keyTime(i + 2);
	return p0.map((v, c) => {
		const m0 = (p1[c] - prev[c]) / (t1 - tp);
		const m1 = (next[c] - v) / (tn - t0);
		return Math.min(1, Math.max(0, h00 * v + h10 * h * m0 + h01 * p1[c] + h11 * h * m1));
	});
}

export function skyAt(t: number): Sky {
	const c = sample(t);
	return { top: [c[0], c[1], c[2]], bottom: [c[3], c[4], c[5]], haze: [c[6], c[7], c[8]], night: c[9], uiDark: uiDarkAt(t), aurora: c[10] };
}
