/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム。実物の画面の座標（PC 1440×900・スマホ 375×812）を、映像の座標へ。
// アプリの画面は空に浮かぶ窓として、ログイン画面は空いっぱいに描く（実物のログイン画面も背景は光のにじみだけ）。
import type { FilmLayout } from './layout.js';

export type Screen = { w: number; h: number; x: number; y: number; k: number; radius: number };

export const PC_SCREEN = { w: 1440, h: 900 } as const;
export const MOBILE_SCREEN = { w: 375, h: 812 } as const;

/** アプリの画面の窓 */
export function windowScreen(L: FilmLayout): Screen {
	if (L.orientation === 'landscape') {
		const k = 1.12, w = PC_SCREEN.w, h = PC_SCREEN.h;
		return { w, h, k, x: (L.width - w * k) / 2, y: (L.height - h * k) / 2, radius: 24 };
	}
	const k = 2.2, w = MOBILE_SCREEN.w, h = MOBILE_SCREEN.h;
	return { w, h, k, x: (L.width - w * k) / 2, y: (L.height - h * k) / 2, radius: 26 };
}

/** ログイン画面（空いっぱい） */
export function loginScreen(L: FilmLayout): Screen {
	const base = L.orientation === 'landscape' ? PC_SCREEN : MOBILE_SCREEN;
	const k = Math.min(L.width / base.w, L.height / base.h);
	return { w: base.w, h: base.h, k, x: (L.width - base.w * k) / 2, y: (L.height - base.h * k) / 2, radius: 0 };
}

export function toFilm(sc: Screen, p: { x: number; y: number }): { x: number; y: number } {
	return { x: sc.x + p.x * sc.k, y: sc.y + p.y * sc.k };
}

export function enterScreen(ctx: CanvasRenderingContext2D, sc: Screen): void {
	ctx.translate(sc.x, sc.y);
	ctx.scale(sc.k, sc.k);
}
