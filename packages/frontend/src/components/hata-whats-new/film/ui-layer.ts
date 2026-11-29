/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム。その時刻の UI の層を、透明な 2D canvas に描く（空と光は WebGL 側）。
// アプリの画面は空に浮かぶ窓（実物の座標で描く）、ログイン画面は空いっぱいに描く。
import { clamp01, fillShape, lerp, roundRect, themeGradient } from './kit.js';
import { ease } from './timeline.js';
import { enterScreen, loginScreen, toFilm, windowScreen } from './screen.js';
import { lookFor } from './scenes/look.js';
import { drawPcCompose, drawPcFrame, drawPcMenu, PC_FOCUS, PC_TARGETS } from './scenes/pc.js';
import { drawMobileCompose, drawMobileFrame, drawMobileMenu, MOBILE_FOCUS, MOBILE_TARGETS } from './scenes/mobile.js';
import { drawLogin, loginButtonAt } from './scenes/login.js';
import type { FilmIcons } from './kit.js';
import type { FilmLayout } from './layout.js';
import type { Sky } from './palette.js';
import type { FilmState } from './timeline.js';
import type { Screen } from './screen.js';
import type { Kit } from './scenes/ui.js';

type Ctx = CanvasRenderingContext2D;
type Point = { x: number; y: number };

function drawWindow(ctx: Ctx, s: FilmState, L: FilmLayout, win: Screen, sky: Sky, icons: FilmIcons, alpha: number): void {
	if (alpha <= 0) return;
	const look = lookFor(sky.uiDark);
	const r = { x: win.x, y: win.y, w: win.w * win.k, h: win.h * win.k };
	const radius = win.radius * win.k;
	ctx.save();
	ctx.globalAlpha *= alpha;
	ctx.shadowColor = `rgba(6,16,40,${0.28 + 0.2 * sky.night})`; ctx.shadowBlur = 70; ctx.shadowOffsetY = 26;
	fillShape(ctx, r, radius, look.bg);
	ctx.shadowColor = 'transparent';
	ctx.save();
	roundRect(ctx, r, radius); ctx.clip();
	enterScreen(ctx, win);
	const k: Kit = { ctx, look, icons };
	if (L.orientation === 'landscape') {
		drawPcFrame(k, s);
		drawPcCompose(k, s);
		drawPcMenu(k, s);
	} else {
		drawMobileFrame(k, s);
		drawMobileCompose(k, s);
		drawMobileMenu(k, s);
	}
	ctx.restore();
	// 窓のふち（ガラスの光）
	roundRect(ctx, { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 }, radius);
	ctx.lineWidth = 2; ctx.strokeStyle = `rgba(255,255,255,${0.5 - 0.35 * sky.night})`; ctx.stroke();
	ctx.restore();
}

function drawLoginLayer(ctx: Ctx, s: FilmState, L: FilmLayout, sc: Screen, icons: FilmIcons): void {
	ctx.save();
	enterScreen(ctx, sc);
	drawLogin({ ctx, look: lookFor(1), icons }, s, L.orientation);
	ctx.restore();
}

/** 要所でカメラが寄る（話題の流れ・投稿フォーム・アカウントのメニュー）。 */
function camera(ctx: Ctx, s: FilmState, L: FilmLayout, win: Screen): void {
	const W = L.width, H = L.height;
	ctx.translate(W / 2 + s.camX, H / 2 + s.camY);
	ctx.scale(s.camZoom, s.camZoom);
	ctx.translate(-W / 2, -H / 2);
	const pc = L.orientation === 'landscape';
	const focus = pc ? PC_FOCUS : MOBILE_FOCUS;
	const beats: [number, number, Point][] = [
		[s.flowOpen * clamp01(s.view), 0.1, focus.flow],
		[s.composeOpen * (1 - 0.6 * clamp01(s.noteFly * 1.4)), pc ? 0.42 : 0.3, focus.compose],
		[s.menuOpen * (1 - clamp01(s.dissolve * 1.5)), pc ? 0.32 : 0.2, focus.menu],
	];
	let weight = 0, zoom = 0, fx = 0, fy = 0;
	for (const [w, z, p] of beats) {
		if (w <= 0) continue;
		const f = toFilm(win, p);
		weight += w; zoom += w * z; fx += w * f.x; fy += w * f.y;
	}
	if (weight <= 0) return;
	const z = 1 + ease.inOut(clamp01(zoom));
	const cx = fx / weight, cy = fy / weight;
	// 寄る先を少し中央へ引き寄せてから拡大する
	const px = lerp(cx, W / 2, 0.35 * Math.min(1, weight)), py = lerp(cy, H / 2, 0.35 * Math.min(1, weight));
	ctx.translate(px, py); ctx.scale(z, z); ctx.translate(-cx, -cy);
}

function cursorPoint(s: FilmState, L: FilmLayout, win: Screen, login: Screen): Point {
	const local = L.orientation === 'landscape' ? PC_TARGETS : MOBILE_TARGETS;
	const stops = [...local.map(p => toFilm(win, p)), toFilm(login, loginButtonAt(L.orientation))];
	const p = Math.min(stops.length - 1, Math.max(0, s.cursorPath));
	const i = Math.min(stops.length - 2, Math.floor(p)), g = p - i;
	const from = stops[i], to = stops[i + 1];
	return { x: lerp(from.x, to.x, g), y: lerp(from.y, to.y, g) - Math.sin(Math.PI * g) * 50 };
}

function drawCursor(ctx: Ctx, s: FilmState, L: FilmLayout, win: Screen, login: Screen): void {
	if (s.cursorAlpha <= 0) return;
	const { x, y } = cursorPoint(s, L, win, login);
	const pc = L.orientation === 'landscape';
	const tap = s.tap;
	ctx.save();
	ctx.globalAlpha *= s.cursorAlpha;
	if (tap > 0) {
		ctx.save(); ctx.globalAlpha *= 0.6 * tap;
		ctx.beginPath(); ctx.arc(x, y, (pc ? 12 : 40) + 30 * tap, 0, Math.PI * 2);
		ctx.lineWidth = 3.5; ctx.strokeStyle = themeGradient(ctx, x - 60, x + 60); ctx.stroke();
		ctx.restore();
	}
	if (pc) {
		ctx.translate(x, y); ctx.scale(0.82, 0.82);
		ctx.beginPath();
		ctx.moveTo(0, 0); ctx.lineTo(0, 44); ctx.lineTo(11, 34); ctx.lineTo(19, 52); ctx.lineTo(27, 48); ctx.lineTo(19, 31); ctx.lineTo(33, 31); ctx.closePath();
		ctx.shadowColor = 'rgba(10,20,50,0.35)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
		ctx.fillStyle = '#fff'; ctx.fill();
		ctx.shadowColor = 'transparent';
		ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.strokeStyle = '#1C1F26'; ctx.stroke();
	} else {
		ctx.beginPath(); ctx.arc(x, y, 38 * (1 - 0.12 * s.tap), 0, Math.PI * 2);
		ctx.fillStyle = 'rgba(255,255,255,0.32)'; ctx.fill();
		ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
	}
	ctx.restore();
}

export function drawUiLayer(ctx: Ctx, s: FilmState, sky: Sky, L: FilmLayout, icons: FilmIcons): void {
	const W = L.width, H = L.height;
	const win = windowScreen(L), login = loginScreen(L);
	ctx.save();
	camera(ctx, s, L, win);
	const loginShown = s.loginIn > 0 && s.reveal < 1;
	if (!loginShown) {
		drawWindow(ctx, s, L, win, sky, icons, 1);
	} else {
		drawWindow(ctx, s, L, win, sky, icons, 1 - s.loginIn);
		drawLoginLayer(ctx, s, L, login, icons);
		if (s.reveal > 0) {
			// 「ログイン」を中心に円が広がり、その中に朝のホームが組み上がる
			const c = toFilm(login, loginButtonAt(L.orientation));
			const R = s.reveal * Math.hypot(Math.max(c.x, W - c.x) + 120, Math.max(c.y, H - c.y) + 120);
			ctx.save();
			ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, Math.PI * 2);
			ctx.globalCompositeOperation = 'destination-out';
			ctx.fillStyle = '#000'; ctx.fill();
			ctx.globalCompositeOperation = 'source-over';
			ctx.clip();
			drawWindow(ctx, s, L, win, sky, icons, 1);
			ctx.restore();
			const ring = 1 - clamp01(s.reveal) ** 3;
			if (ring > 0) {
				ctx.save(); ctx.globalAlpha *= 0.85 * ring;
				ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, Math.PI * 2);
				ctx.lineWidth = 8; ctx.strokeStyle = themeGradient(ctx, c.x - R, c.x + R); ctx.stroke();
				ctx.restore();
			}
		}
	}
	drawCursor(ctx, s, L, win, login);
	ctx.restore();
}
