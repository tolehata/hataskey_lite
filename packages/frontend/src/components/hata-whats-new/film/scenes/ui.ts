/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム。実物の画面を写すための部品（座標は実物の CSS px）。
import { CONCERTO, rgbCss } from '../palette.js';
import { drawIcon, fillShape, measure, roundRect, text } from '../kit.js';
import type { FilmIcon, FilmIcons, Radius, TextOptions } from '../kit.js';
import type { Rect } from '../layout.js';
import type { Look } from './look.js';

type Ctx = CanvasRenderingContext2D;
export type Kit = { ctx: Ctx; look: Look; icons: FilmIcons };

export function card(k: Kit, r: Rect, radius: Radius = 20, fill?: string): void {
	fillShape(k.ctx, r, radius, fill ?? k.look.panel);
	roundRect(k.ctx, { x: r.x + 0.5, y: r.y + 0.5, w: r.w - 1, h: r.h - 1 }, radius);
	k.ctx.lineWidth = 1;
	k.ctx.strokeStyle = k.look.alpha('line', 0.9 - 0.5 * k.look.dark);
	k.ctx.stroke();
}

export function inner(k: Kit, r: Rect, radius: Radius = 14): void {
	fillShape(k.ctx, r, radius, k.look.panel2);
}

export function label(k: Kit, s: string, x: number, y: number, o: Partial<TextOptions> & { size: number }): void {
	text(k.ctx, s, x, y, { color: k.look.text, ...o });
}

export function icon(k: Kit, name: FilmIcon, x: number, y: number, size: number, color?: string): void {
	drawIcon(k.ctx, k.icons, name, x, y, size, color ?? k.look.text);
}

/** カードの見出し（Righteous）＋数の丸＋右端の「ALL」や「＋」 */
export function heading(k: Kit, r: Rect, title: string, o: { count?: number; all?: boolean; plus?: boolean; lead?: FilmIcon; size?: number } = {}): void {
	const size = o.size ?? 15;
	let x = r.x + 16;
	const y = r.y + 24;
	if (o.lead) {
		fillShape(k.ctx, { x, y: y - 13, w: 26, h: 26 }, 9, k.look.accentSoft);
		icon(k, o.lead, x + 13, y, 15, k.look.accent);
		x += 36;
	}
	label(k, title, x, y, { size, font: 'brand' });
	x += measure(k.ctx, title, { size, font: 'brand' }) + 8;
	if (o.count != null) {
		k.ctx.beginPath(); k.ctx.arc(x + 9, y, 9, 0, Math.PI * 2);
		k.ctx.lineWidth = 1.5; k.ctx.strokeStyle = k.look.muted; k.ctx.stroke();
		label(k, String(o.count), x + 9, y + 0.5, { size: 10, font: 'brand', align: 'center' });
	}
	let right = r.x + r.w - 16;
	if (o.plus) { icon(k, 'plus', right - 6, y, 16, k.look.sub); right -= 26; }
	if (o.all) label(k, 'ALL', right, y, { size: 11, font: 'brand', color: k.look.accent, align: 'right' });
}

export function pill(k: Kit, r: Rect, s: string, o: { fill?: string | CanvasGradient; ink?: string; lead?: FilmIcon; size?: number; outline?: boolean } = {}): void {
	const size = o.size ?? 12;
	if (o.outline) {
		roundRect(k.ctx, r, r.h / 2);
		k.ctx.lineWidth = 1.5; k.ctx.strokeStyle = k.look.alpha('muted', 0.6); k.ctx.stroke();
	} else {
		fillShape(k.ctx, r, r.h / 2, o.fill ?? k.look.accent);
	}
	const ink = o.ink ?? (o.outline ? k.look.text : k.look.onAccent);
	const w = measure(k.ctx, s, { size }) + (o.lead ? size + 4 : 0);
	let x = r.x + (r.w - w) / 2;
	if (o.lead) { icon(k, o.lead, x + size / 2, r.y + r.h / 2, size + 1, ink); x += size + 4; }
	label(k, s, x, r.y + r.h / 2 + 0.5, { size, color: ink });
}

export function iconButton(k: Kit, cx: number, cy: number, r: number, name: FilmIcon, o: { fill?: string; ink?: string; size?: number } = {}): void {
	if (o.fill) { k.ctx.beginPath(); k.ctx.arc(cx, cy, r, 0, Math.PI * 2); k.ctx.fillStyle = o.fill; k.ctx.fill(); }
	icon(k, name, cx, cy, o.size ?? r * 1.05, o.ink ?? k.look.sub);
}

export function badge(k: Kit, cx: number, cy: number, n: string, fill?: string): void {
	const w = Math.max(16, measure(k.ctx, n, { size: 10, font: 'brand' }) + 8);
	fillShape(k.ctx, { x: cx - w / 2, y: cy - 8, w, h: 16 }, 8, fill ?? k.look.accent);
	label(k, n, cx, cy + 0.5, { size: 10, font: 'brand', color: k.look.onAccent, align: 'center' });
}

export function bar(k: Kit, x: number, y: number, w: number, h: number, p: number, color?: string): void {
	fillShape(k.ctx, { x, y, w, h }, h / 2, k.look.alpha('muted', 0.22));
	if (p > 0) fillShape(k.ctx, { x, y, w: Math.max(h, w * Math.min(1, p)), h }, h / 2, color ?? k.look.accent);
}

export function chip(k: Kit, x: number, cy: number, s: string, o: { fill?: string; ink?: string; size?: number; lead?: FilmIcon } = {}): number {
	const size = o.size ?? 10;
	const w = measure(k.ctx, s, { size }) + size * 1.4 + (o.lead ? size + 2 : 0);
	fillShape(k.ctx, { x, y: cy - size * 0.85, w, h: size * 1.7 }, size * 0.85, o.fill ?? k.look.accentSoft);
	let tx = x + size * 0.7;
	if (o.lead) { icon(k, o.lead, tx + size / 2, cy, size, o.ink ?? k.look.accent); tx += size + 2; }
	label(k, s, tx, cy + 0.5, { size, color: o.ink ?? k.look.accent });
	return w;
}

export function avatar(ctx: Ctx, cx: number, cy: number, r: number, seed: number, initial: string): void {
	const a = CONCERTO[seed % CONCERTO.length], b = CONCERTO[(seed + 3) % CONCERTO.length];
	const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
	g.addColorStop(0, rgbCss(a)); g.addColorStop(1, rgbCss(b));
	ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
	text(ctx, initial, cx, cy + r * 0.05, { size: r * 0.95, color: '#fff', align: 'center' });
}

/** 押せる場所を、カーソルが近づいたときに淡く光らせる */
export function hoverRing(k: Kit, r: Rect, amount: number, radius: Radius): void {
	if (amount <= 0) return;
	k.ctx.save();
	k.ctx.globalAlpha *= amount;
	roundRect(k.ctx, { x: r.x - 3, y: r.y - 3, w: r.w + 6, h: r.h + 6 }, radius);
	k.ctx.lineWidth = 2.5; k.ctx.strokeStyle = k.look.accent2; k.ctx.stroke();
	k.ctx.restore();
}

export const near = (cursor: number, stop: number) => Math.max(0, 1 - Math.abs(cursor - stop) * 2.2);
