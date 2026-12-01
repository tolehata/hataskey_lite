/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム。時刻の土台は継ぎ目なくループし、光らせない。
import { describe, expect, test } from 'vitest';
import { countdownDigit, CURSOR_STOPS, FILM_DURATION, FILM_POSTER_TIME, filmState, sceneAt, wrapTime } from './timeline.js';
import { skyAt } from './palette.js';
import type { FilmState } from './timeline.js';
import type { Rgb, Sky } from './palette.js';

const END = FILM_DURATION - 1e-6;
const keys = Object.keys(filmState(0)) as (keyof FilmState)[];
const flatSky = (sky: Sky) => [...sky.top, ...sky.bottom, ...sky.haze, sky.night, sky.uiDark, sky.aurora];
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

describe('film timeline', () => {
	test('filmState is identical at 0 and 30', () => {
		const start = filmState(0), end = filmState(END);
		for (const key of keys) expect(Math.abs(start[key] - end[key]), key).toBeLessThan(1e-3);
	});

	test('filmState velocity is continuous across the seam', () => {
		const h = 1e-3;
		const after = filmState(h), start = filmState(0), end = filmState(END), before = filmState(END - h);
		for (const key of keys) expect(Math.abs((after[key] - start[key]) - (end[key] - before[key])), key).toBeLessThan(5e-3);
	});

	test('every value stays continuous through the whole loop (no jumps between frames)', () => {
		// 隣り合うコマ（1/240秒）で値が跳ばない。差し替えの瞬間（SWAP/UNSWAP）の 0.05〜0.1 秒の切り替えだけは速い
		const dt = 1 / 240;
		for (let t = 0; t < FILM_DURATION; t += dt) {
			const a = filmState(t), b = filmState(t + dt);
			for (const key of keys) {
				const limit = key === 'cursorPath' ? 10 * dt * 60 : 0.3;
				expect(Math.abs(b[key] - a[key]), `${key}@${t.toFixed(3)}`).toBeLessThan(limit);
			}
		}
	});

	test('cards are at rest around the seam', () => {
		for (const t of [29.3, 29.6, 0, 0.5, 0.9]) {
			const s = filmState(t);
			expect(s.homeIn, `homeIn@${t}`).toBe(1);
			expect(s.arrive1, `arrive1@${t}`).toBe(0);
			expect(s.arrive2, `arrive2@${t}`).toBe(0);
			expect(s.noteFly, `noteFly@${t}`).toBe(0);
			expect(s.composeType, `composeType@${t}`).toBe(0);
			expect(s.emojiSwap, `emojiSwap@${t}`).toBe(0);
			expect(s.countdown, `countdown@${t}`).toBe(0);
			expect(s.dissolve, `dissolve@${t}`).toBe(0);
			expect(s.loginIn, `loginIn@${t}`).toBe(0);
			expect(s.reveal, `reveal@${t}`).toBe(1);
			expect(s.view, `view@${t}`).toBe(0);
			expect(s.flowOpen, `flowOpen@${t}`).toBe(0);
		}
	});

	test('scenes run in the agreed order', () => {
		expect(sceneAt(0)).toBe('home');
		expect(sceneAt(5.6)).toBe('highlights');
		expect(sceneAt(10.6)).toBe('compose');
		expect(sceneAt(15.6)).toBe('send');
		expect(sceneAt(20.6)).toBe('logout');
		expect(sceneAt(24.1)).toBe('login');
		expect(sceneAt(28.1)).toBe('back');
		expect(sceneAt(31)).toBe('home');
		expect(wrapTime(-1)).toBeCloseTo(29);
	});

	test('story beats land in their scenes', () => {
		// ホームに新しいノートが2件届く
		expect(filmState(1).arrive1).toBe(0);
		expect(filmState(4).arrive1).toBe(1);
		expect(filmState(4).arrive2).toBe(1);
		// ハイライトを開き、話題の流れを開き、ホームへ戻る
		expect(filmState(5.9).view).toBe(0);
		expect(filmState(7).view).toBe(1);
		expect(filmState(8.4).flowOpen).toBe(0);
		expect(filmState(9.5).flowOpen).toBe(1);
		expect(filmState(11).view).toBe(0);
		// 言葉を打つと候補が出て、選ぶと絵文字に置き換わる（候補はそのあと消える）
		expect(filmState(13.7).composeType).toBe(1);
		expect(filmState(14.2).suggest).toBe(1);
		expect(filmState(14.2).emojiSwap).toBe(0);
		expect(filmState(15).emojiSwap).toBe(1);
		expect(filmState(15).suggest).toBe(0);
		// 押すと 3・2・1 と数えてから送り、ノートがタイムラインへ飛ぶ
		expect(filmState(15.6).countdownOn).toBe(0);
		expect(countdownDigit(filmState(16.2).countdown).digit).toBe(3);
		expect(countdownDigit(filmState(17.2).countdown).digit).toBe(2);
		expect(countdownDigit(filmState(18.2).countdown).digit).toBe(1);
		expect(filmState(17).countdownOn).toBe(1);
		expect(filmState(18.7).noteFly).toBe(0);
		expect(filmState(19.2).sent).toBe(1);
		expect(filmState(20.2).noteFly).toBe(1);
		expect(filmState(19.7).composeOpen).toBe(0);
		// ログアウトして溶け、ログイン画面が現れる
		expect(filmState(23).dissolve).toBeGreaterThan(0.9);
		expect(filmState(FILM_POSTER_TIME).heroIn).toBe(1);
		expect(filmState(FILM_POSTER_TIME).loginIn).toBe(1);
		// 静止画にカーソルの丸を残さない（現れかけの半透明の丸が統計の欄に重なっていた）
		expect(filmState(FILM_POSTER_TIME).cursorAlpha).toBe(0);
	});

	test('the countdown digits count 3, 2, 1 and end on 1', () => {
		expect(countdownDigit(0)).toEqual({ digit: 3, age: 0 });
		expect(countdownDigit(0.5).digit).toBe(2);
		expect(countdownDigit(1)).toEqual({ digit: 1, age: 1 });
	});

	test('the pointer visits each control just before it is pressed and hides around the seam', () => {
		// 0 休み → 1 ハイライトのタブ → 2 話題の流れ → 3 ホームのタブ → 4 投稿 → 5 絵文字の候補 → 6 「↑」 → 7 サイドメニュー → 8 アカウント → 9 ログアウト → 10 ログイン
		const stops: [number, number][] = [[5.85, 1], [8.4, 2], [10.25, 3], [11.85, 4], [14.55, 5], [15.75, 6], [20.45, 7], [21.2, 8], [21.8, 9], [27.9, 10]];
		expect(stops).toHaveLength(CURSOR_STOPS - 1);
		for (const [t, stop] of stops) {
			expect(filmState(t).cursorPath, `cursorPath@${t}`).toBeCloseTo(stop);
			expect(filmState(t).cursorAlpha, `cursorAlpha@${t}`).toBe(1);
			expect(filmState(t).tap, `tap@${t}`).toBeGreaterThan(0.3);
		}
		for (const t of [29.3, 0, 2, 24.5]) expect(filmState(t).cursorAlpha, `hidden@${t}`).toBe(0);
		expect(filmState(3).tap).toBe(0);
		// 数えている間は押さない（もう一度押すと「今すぐ投稿」になってしまう）
		for (const t of [16.5, 17.5, 18.5]) expect(filmState(t).tap, `tap@${t}`).toBe(0);
	});

	test('each control opens only after it is pressed', () => {
		expect(filmState(5.8).view).toBe(0);
		expect(filmState(8.45).flowOpen).toBe(0);
		expect(filmState(11.8).composeOpen).toBe(0);
		expect(filmState(12.8).composeOpen).toBe(1);
		expect(filmState(14.5).emojiSwap).toBe(0);
		expect(filmState(21.1).accountMenu).toBe(0);
		expect(filmState(21.5).accountMenu).toBe(1);
		expect(filmState(21.5).menuOpen).toBe(1);
	});
});

describe('film sky', () => {
	test('sky is a closed loop', () => {
		const h = 1e-3;
		const start = flatSky(skyAt(0)), end = flatSky(skyAt(END));
		const after = flatSky(skyAt(h)), before = flatSky(skyAt(END - h));
		start.forEach((value, i) => {
			expect(Math.abs(value - end[i]), `value ${i}`).toBeLessThan(1e-3);
			expect(Math.abs((after[i] - value) - (end[i] - before[i])), `velocity ${i}`).toBeLessThan(5e-3);
		});
	});

	test('day to night to dawn', () => {
		expect(skyAt(2).night).toBeLessThan(0.1);
		expect(skyAt(24.5).night).toBeGreaterThan(0.9);
		expect(skyAt(26.5).aurora).toBeGreaterThan(0.9);
		expect(skyAt(29).night).toBeLessThan(0.4);
	});

	test('no flash: the sky never brightens or darkens by more than 10% within a third of a second', () => {
		let worst = 0;
		for (let t = 0; t < FILM_DURATION; t += 1 / 60) {
			const a = skyAt(t), b = skyAt(t + 1 / 3);
			worst = Math.max(worst, Math.abs(luma(a.top) - luma(b.top)), Math.abs(luma(a.bottom) - luma(b.bottom)));
		}
		expect(worst).toBeLessThanOrEqual(0.10);
	});
});
