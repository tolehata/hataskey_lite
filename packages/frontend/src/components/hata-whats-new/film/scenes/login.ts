/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム。ログイン画面（pages/welcome-peek の配置を写す）。
// 「Hataskey Lite」と版（FILM_RELEASE）がここの主役。背景は実物と同じく光のにじみだけ（空は WebGL 側）。
import { CONCERTO, rgbCss } from '../palette.js';
import { clamp01, fillShape, FILM_FONTS, measure, roundRect, themeGradient } from '../kit.js';
import { ease } from '../timeline.js';
import { avatar, icon, label, near } from './ui.js';
import type { FilmIcon } from '../kit.js';
import type { Rect } from '../layout.js';
import type { FilmState } from '../timeline.js';
import type { Kit } from './ui.js';

const NOTES: [string, string, number, string, number][] = [
	['あおい', 'aoi', 0, '朝の空、きれいな青だった', 3],
	['なぎさ', 'nagisa', 4, '新しいテーマ、オーロラにしてみた', 5],
	['みなと', 'minato', 2, 'ハイライトで昨日の話題をおさらい', 2],
	['こまち', 'komachi', 3, '今日のごはんはオムライス', 4],
	['ゆずき', 'yuzuki', 5, '「きらきら」と打ったら絵文字が出てきた', 1],
	['しのぶ', 'shinobu', 6, '流れ星、三つも見えた', 6],
	['あおい', 'aoi', 0, 'おやすみなさい、また明日', 2],
];
const SERVERS = ['sora.example', 'umi.example', 'mori.example', 'hoshi.example', 'kaze.example', 'yuki.example', 'hana.example', 'tsuki.example'];
const HERO_STOPS: [number, string][] = [[0, '#B5E853'], [0.36, '#5CF2D0'], [0.7, '#3A86FF'], [1, '#E58BD0']];
/** 大きく出す版の数字（更新案内のモーダルの文字には版を出さない。映像の中だけ） */
export const FILM_RELEASE = '14.0b';
const TAGLINE = '軽やかに、新しく。';

/** 「ログイン」ボタンの中心（実物の座標） */
export function loginButtonAt(orientation: 'landscape' | 'portrait'): { x: number; y: number } {
	return orientation === 'landscape' ? { x: 169, y: 772 } : { x: 105, y: 754 };
}

function glass(k: Kit, r: Rect, radius: number): void {
	fillShape(k.ctx, r, radius, k.look.alpha('panel', 0.62));
	roundRect(k.ctx, { x: r.x + 0.5, y: r.y + 0.5, w: r.w - 1, h: r.h - 1 }, radius);
	k.ctx.lineWidth = 1; k.ctx.strokeStyle = k.look.alpha('line', 0.9); k.ctx.stroke();
}

function hero(k: Kit, s: FilmState, x: number, align: 'left' | 'center', ys: [number, number, number], sizes: [number, number, number], maxWidth: number): void {
	const { ctx } = k;
	const [y1, y2, y3] = ys, [s1, base, s3] = sizes;
	const a1 = ease.out(clamp01(s.heroIn * 1.8));
	if (a1 > 0) { ctx.save(); ctx.globalAlpha *= a1; label(k, 'Hataskey Lite', x, y1 + (1 - a1) * 14, { size: s1, font: 'brand', align, spacing: s1 * -0.01, maxWidth }); ctx.restore(); }
	const chars = [...FILM_RELEASE];
	// 版の文字が長いときは、決めた幅に収まるまで小さくする
	const natural = chars.reduce((a, c) => a + measure(ctx, c, { size: base, font: 'brand' }) - base * 0.02, 0);
	const s2 = natural > maxWidth ? base * maxWidth / natural : base;
	const widths = chars.map(c => measure(ctx, c, { size: s2, font: 'brand' }) - s2 * 0.02);
	const total = widths.reduce((a, b) => a + b, 0);
	const x0 = align === 'center' ? x - total / 2 : x;
	const fill = themeGradient(ctx, x0, x0 + total, 0, HERO_STOPS);
	const band = s.heroSweep > 0 && s.heroSweep < 1 ? (() => {
		const c = x0 - total * 0.3 + total * 1.6 * s.heroSweep, half = total * 0.16;
		const g = ctx.createLinearGradient(c - half, 0, c + half, 0);
		g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
		return g;
	})() : null;
	let cx = x0;
	chars.forEach((c, i) => {
		const a = clamp01((s.heroIn - 0.08 - i * 0.09) / 0.55);
		if (a > 0) {
			ctx.save();
			ctx.globalAlpha *= Math.min(1, a * 1.5);
			const yy = y2 + (1 - ease.pop(a)) * s2 * 0.3;
			ctx.font = `400 ${s2}px "${FILM_FONTS.brand}", "Righteous", sans-serif`;
			ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
			if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
			ctx.fillStyle = fill; ctx.fillText(c, cx, yy);
			if (band) { ctx.fillStyle = band; ctx.fillText(c, cx, yy); }
			ctx.restore();
		}
		cx += widths[i];
	});
	const a3 = ease.out(clamp01((s.heroIn - 0.45) / 0.55));
	if (a3 > 0) { ctx.save(); ctx.globalAlpha *= a3; label(k, TAGLINE, x, y3 + (1 - a3) * 10, { size: s3, font: 'maru', align, spacing: s3 * 0.04 }); ctx.restore(); }
}

function note(k: Kit, r: Rect, i: number, compact: boolean): void {
	const { ctx, look } = k;
	const [name, handle, seed, body, react] = NOTES[i];
	glass(k, r, 20);
	const a = compact ? 18 : 22;
	avatar(ctx, r.x + 16 + a, r.y + 16 + a, a, seed, name[0]);
	const tx = r.x + 16 + a * 2 + 12;
	label(k, name, tx, r.y + 26, { size: compact ? 12.5 : 14 });
	label(k, `@${handle}`, tx + measure(ctx, name, { size: compact ? 12.5 : 14 }) + 6, r.y + 26, { size: compact ? 10.5 : 12, color: look.muted });
	label(k, `${2 + i * 3}分`, r.x + r.w - 16, r.y + 26, { size: compact ? 10.5 : 12, color: look.muted, align: 'right' });
	label(k, body, tx, r.y + (compact ? 50 : 54), { size: compact ? 13 : 14.5, color: look.text, maxWidth: r.w - (tx - r.x) - 16 });
	const ry = r.y + (compact ? 80 : 88);
	for (let j = 0; j < 2; j++) {
		const x = tx + j * 58;
		fillShape(ctx, { x, y: ry - 12, w: 50, h: 24 }, 12, look.accentSoft);
		ctx.beginPath(); ctx.arc(x + 14, ry, 6.5, 0, Math.PI * 2); ctx.fillStyle = rgbCss(CONCERTO[(seed + j * 3) % CONCERTO.length]); ctx.fill();
		label(k, String(react + j * 2), x + 32, ry + 0.5, { size: 11, font: 'brand', color: look.accent, align: 'center' });
	}
	(['reply', 'repeat', 'moodPlus', 'dots'] as FilmIcon[]).forEach((ic, j) => icon(k, ic, tx + 8 + j * 46, r.y + r.h - 20, 15, look.muted));
}

function feed(k: Kit, s: FilmState, col: Rect, cardH: number, gap: number, travel: number, compact: boolean): void {
	const offset = s.notesScroll * travel;
	NOTES.forEach((_, i) => {
		const y = col.y + i * (cardH + gap) - offset;
		const fade = clamp01((y - col.y + 60) / 120) * clamp01((col.y + col.h - (y + cardH) + 40) / 100);
		if (fade <= 0) return;
		k.ctx.save(); k.ctx.globalAlpha *= fade;
		note(k, { x: col.x, y, w: col.w, h: cardH }, i, compact);
		k.ctx.restore();
	});
}

function stats(k: Kit, x: number, y: number, w: number, compact: boolean): void {
	const half = (w - 16) / 2;
	// 文言は実物（pages/welcome-peek の active / members）に合わせる
	const ls = compact ? 10.5 : 12;
	([[x, 'activity', 'アクティブ人数(7日平均)', '128'], [x + half + 16, 'users', 'サーバー人数', '2,048']] as [number, FilmIcon, string, string][]).forEach(([sx, ic, name, n]) => {
		const cx = sx + half / 2;
		const lw = measure(k.ctx, name, { size: ls }) + 20;
		icon(k, ic, cx - lw / 2 + 7, y, ls + 3, k.look.muted);
		label(k, name, cx - lw / 2 + 20, y, { size: ls, color: k.look.muted });
		const nw = measure(k.ctx, n, { size: compact ? 20 : 24 });
		label(k, n, cx - 6, y + (compact ? 26 : 32), { size: compact ? 20 : 24, align: 'center' });
		label(k, '人', cx - 4 + nw / 2, y + (compact ? 29 : 35), { size: 11, color: k.look.sub });
	});
}

function buttons(k: Kit, s: FilmState, r: Rect): void {
	const { ctx, look } = k;
	const half = (r.w - 6) / 2;
	const login = { x: r.x, y: r.y, w: half, h: r.h }, reg = { x: r.x + half + 6, y: r.y, w: half, h: r.h };
	const hover = near(s.cursorPath, 10);
	const cx = login.x + login.w / 2, cy = login.y + login.h / 2, sc = 1 - 0.06 * s.loginPress;
	ctx.save();
	ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
	if (hover > 0) { ctx.save(); ctx.globalAlpha *= hover; roundRect(ctx, { x: login.x - 4, y: login.y - 4, w: login.w + 8, h: login.h + 8 }, login.h / 2 + 4); ctx.lineWidth = 2.5; ctx.strokeStyle = look.accent2; ctx.stroke(); ctx.restore(); }
	fillShape(ctx, login, login.h / 2, look.accent);
	icon(k, 'login2', cx - 30, cy, 16, look.onAccent);
	label(k, 'ログイン', cx - 16, cy + 0.5, { size: 14, color: look.onAccent });
	ctx.restore();
	fillShape(ctx, reg, reg.h / 2, look.alpha('accent', 0.16));
	icon(k, 'userPlus', reg.x + reg.w / 2 - 36, cy, 16, look.text);
	label(k, '参加する', reg.x + reg.w / 2 - 22, cy + 0.5, { size: 14 });
}

function federation(k: Kit, s: FilmState, r: Rect): void {
	const { ctx, look } = k;
	glass(k, r, r.h / 2);
	ctx.beginPath(); ctx.arc(r.x + 6 + 18, r.y + r.h / 2, 18, 0, Math.PI * 2); ctx.fillStyle = look.accentSoft; ctx.fill();
	icon(k, 'world', r.x + 24, r.y + r.h / 2, 18, look.accent);
	ctx.save();
	roundRect(ctx, { x: r.x + 50, y: r.y, w: r.w - 58, h: r.h }, r.h / 2); ctx.clip();
	let x = r.x + 56 - s.notesScroll * 260;
	for (const name of SERVERS) {
		const w = measure(ctx, name, { size: 12 }) + 34;
		fillShape(ctx, { x, y: r.y + 8, w, h: 32 }, 16, look.alpha('panel', 0.9));
		ctx.beginPath(); ctx.arc(x + 14, r.y + 24, 6, 0, Math.PI * 2); ctx.fillStyle = look.alpha('accent2', 0.7); ctx.fill();
		label(k, name, x + 24, r.y + 24.5, { size: 12, color: look.sub });
		x += w + 8;
	}
	ctx.restore();
}

export function drawLogin(k: Kit, s: FilmState, orientation: 'landscape' | 'portrait'): void {
	if (s.loginIn <= 0) return;
	const { ctx, look } = k;
	ctx.save();
	ctx.globalAlpha *= s.loginIn;
	if (orientation === 'landscape') {
		hero(k, s, 58, 'left', [228, 362, 486], [60, 196, 28], 500);
		const card = { x: 58, y: 530, w: 403, h: 290 };
		glass(k, card, 22);
		label(k, 'ノートも、絵文字も、話題の流れも。', card.x + card.w / 2, card.y + 40, { size: 14, align: 'center' });
		label(k, 'ひとつのサーバーで、ゆっくり。', card.x + card.w / 2, card.y + 64, { size: 14, align: 'center', color: look.sub });
		stats(k, card.x + 24, card.y + 110, card.w - 48, false);
		buttons(k, s, { x: card.x + 24, y: card.y + card.h - 72, w: card.w - 48, h: 48 });
		feed(k, s, { x: 575, y: 40, w: 807, h: 780 }, 136, 12, 560, false);
		federation(k, s, { x: 575, y: 832, w: 807, h: 48 });
		label(k, 'BASED ON', 58, 850, { size: 10.5, color: look.muted, spacing: 1.6 });
		label(k, 'Hataskey Lite', 58, 872, { size: 22, font: 'brand', color: look.sub });
	} else {
		glass(k, { x: 12, y: 12, w: 351, h: 60 }, 30);
		fillShape(ctx, { x: 20, y: 20, w: 44, h: 44 }, 22, themeGradient(ctx, 20, 64, 0, [[0, rgbCss(CONCERTO[2])], [1, look.accent]]));
		icon(k, 'layoutGrid', 42, 42, 20, '#fff');
		label(k, 'Hataskey Lite', 74, 43, { size: 17, font: 'brand', maxWidth: 196 });
		for (const [x, ic] of [[300, 'world'], [338, 'sparkles']] as [number, FilmIcon][]) { ctx.beginPath(); ctx.arc(x, 42, 17, 0, Math.PI * 2); ctx.fillStyle = look.alpha('panel2', 0.9); ctx.fill(); icon(k, ic, x, 42, 16, look.sub); }
		hero(k, s, 187.5, 'center', [128, 214, 292], [40, 124, 20], 330);
		feed(k, s, { x: 12, y: 330, w: 351, h: 296 }, 122, 10, 380, true);
		const rail = { x: 12, y: 620, w: 351, h: 170 };
		glass(k, rail, 32);
		stats(k, rail.x + 14, rail.y + 28, rail.w - 28, true);
		buttons(k, s, { x: rail.x + 14, y: rail.y + rail.h - 58, w: rail.w - 28, h: 44 });
		label(k, 'BASED ON  Hataskey Lite', 187.5, 802, { size: 9, color: look.muted, align: 'center' });
	}
	ctx.restore();
}
