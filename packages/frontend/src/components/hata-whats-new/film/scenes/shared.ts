/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム。PC とスマホで共通の部品（ノート・タイムライン・ハイライト・タブ・投稿フォームの中身）。
// 形は本体の部品（ui/simple.vue のタブ、MkTimelineHighlights、MkEmojiWordSuggest、MkPostForm の投稿ボタン）を写した見本。
import { CONCERTO, rgbCss } from '../palette.js';
import { clamp01, fillShape, lerp, measure, roundRect } from '../kit.js';
import { countdownDigit, ease } from '../timeline.js';
import { avatar, card, chip, hoverRing, icon, label, near } from './ui.js';
import type { FilmIcon } from '../kit.js';
import type { Rect } from '../layout.js';
import type { FilmState } from '../timeline.js';
import type { Kit } from './ui.js';

export type Point = { x: number; y: number };
export type Note = { name: string; handle: string; seed: number; body: string; time: string; reactions: [number, number] };

// ─────────────────────────── 見本の中身

export const BASE_NOTES: Note[] = [
	{ name: 'なぎさ', handle: 'nagisa', seed: 4, body: '新しいテーマ、オーロラにしてみた', time: '12分', reactions: [5, 2] },
	{ name: 'みなと', handle: 'minato', seed: 2, body: '夕焼けがきれいで、つい立ち止まった', time: '40分', reactions: [3, 1] },
	{ name: 'こまち', handle: 'komachi', seed: 3, body: '今日のごはんはオムライス', time: '1時間', reactions: [4, 2] },
	{ name: 'ゆずき', handle: 'yuzuki', seed: 5, body: '絵文字の新作、かわいい', time: '2時間', reactions: [2, 1] },
	{ name: 'しのぶ', handle: 'shinobu', seed: 6, body: '週末は星を見に行きたい', time: '3時間', reactions: [6, 3] },
];

/** ホームに届く新しいノート（1件目・2件目） */
export const ARRIVALS: [Note, Note] = [
	{ name: 'こはる', handle: 'koharu', seed: 1, body: '今夜は流れ星が見えるらしい', time: 'たった今', reactions: [2, 1] },
	{ name: 'いつき', handle: 'itsuki', seed: 7, body: '流れ星、ひとつ見えた！', time: 'たった今', reactions: [3, 1] },
];

/** 投稿フォームで打つ文。最後の言葉（「きらきら」）が、提案されたカスタム絵文字に置き換わる */
export const TYPED_LEAD = '流れ星、';
export const TYPED_WORD = 'きらきら';
export const EMOJI_TOKEN = ':kirakira:';
export const MY_NOTE: Note = { name: 'あおい', handle: 'aoi', seed: 0, body: `${TYPED_LEAD}${EMOJI_TOKEN}`, time: 'たった今', reactions: [0, 0] };

/** 絵文字の候補（名前と、描く絵の番号） */
export const SUGGESTIONS: [string, number][] = [['kirakira', 0], ['kirakira_hoshi', 1], ['pikapika', 2]];

/** ハイライトの時刻の帯（時・件数・話題の流れがあるか） */
const BANDS: [string, number, boolean][] = [['18', 6, false], ['19', 9, false], ['20', 11, false], ['21', 22, true], ['22', 8, false]];
const BAND_PREVIEW: [string, number, string][] = [['みなと', 2, '夕焼けがきれいで、つい立ち止まった'], ['こまち', 3, '今日のごはんはオムライス'], ['ゆずき', 5, '絵文字の新作、かわいい'], ['', 0, ''], ['しのぶ', 6, '週末は星を見に行きたい']];
/** 「話題の流れ」に集まったノート */
const FLOW: [string, string, number, string, string][] = [
	['いつき', 'itsuki', 7, '流れ星、ひとつ見えた！', '21:12'],
	['こはる', 'koharu', 1, '東の空に、すーっと光った', '21:15'],
	['なぎさ', 'nagisa', 4, '見逃した…次こそ', '21:21'],
	['みなと', 'minato', 2, '三つ数えたけど、願いごとが間に合わない', '21:33'],
];

// ─────────────────────────── 小さな道具

export function rise(k: Kit, a: number, draw: () => void, distance = 24): void {
	if (a <= 0) return;
	k.ctx.save(); k.ctx.globalAlpha *= a; k.ctx.translate(0, (1 - a) * distance); draw(); k.ctx.restore();
}

export const stagger = (base: number, i: number, step = 0.06) => ease.out(clamp01((base - i * step) / 0.6));

/** カスタム絵文字の見本の絵（0 きらきら・1 星・2 光の輪） */
export function sticker(k: Kit, kind: number, cx: number, cy: number, size: number): void {
	const { ctx } = k;
	const r = size / 2;
	ctx.save();
	const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
	const [a, b] = kind === 0 ? ['#F7E36B', '#B5E853'] : kind === 1 ? ['#FFD45C', '#F2A93B'] : ['#F6B3C2', '#86B8F2'];
	g.addColorStop(0, a); g.addColorStop(1, b);
	ctx.fillStyle = g;
	ctx.beginPath();
	if (kind === 0) {
		// 四つ角のきらめきと、小さなきらめき
		const star4 = (x: number, y: number, R: number) => {
			ctx.moveTo(x, y - R);
			ctx.quadraticCurveTo(x, y, x + R, y); ctx.quadraticCurveTo(x, y, x, y + R);
			ctx.quadraticCurveTo(x, y, x - R, y); ctx.quadraticCurveTo(x, y, x, y - R);
		};
		star4(cx - r * 0.12, cy + r * 0.08, r * 0.86);
		star4(cx + r * 0.6, cy - r * 0.55, r * 0.34);
	} else if (kind === 1) {
		for (let i = 0; i < 10; i++) {
			const ang = -Math.PI / 2 + i * Math.PI / 5, R = i % 2 ? r * 0.42 : r * 0.95;
			const x = cx + Math.cos(ang) * R, y = cy + Math.sin(ang) * R;
			if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
		}
		ctx.closePath();
	} else {
		ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2);
		ctx.fill();
		ctx.beginPath();
		for (let i = 0; i < 8; i++) {
			const ang = i * Math.PI / 4;
			ctx.moveTo(cx + Math.cos(ang) * r * 0.66, cy + Math.sin(ang) * r * 0.66);
			ctx.arc(cx + Math.cos(ang) * r * 0.8, cy + Math.sin(ang) * r * 0.8, r * 0.13, 0, Math.PI * 2);
		}
	}
	ctx.fill();
	ctx.restore();
}

/** 本文（「:kirakira:」の所はカスタム絵文字の絵で描く） */
export function body(k: Kit, s: string, x: number, y: number, size: number, maxWidth?: number, color?: string): void {
	const parts = s.split(EMOJI_TOKEN);
	let cx = x;
	parts.forEach((part, i) => {
		if (part) {
			label(k, part, cx, y, { size, color: color ?? k.look.text, maxWidth: maxWidth != null ? Math.max(10, maxWidth - (cx - x)) : undefined });
			cx += measure(k.ctx, part, { size });
		}
		if (i < parts.length - 1) {
			sticker(k, 0, cx + size * 0.7, y, size * 1.3);
			cx += size * 1.4;
		}
	});
}

// ─────────────────────────── ノート

/** タイムラインのノート（吹き出しの形） */
export function noteCard(k: Kit, r: Rect, n: Note, compact: boolean): void {
	const { ctx, look } = k;
	card(k, r, compact ? 18 : 20);
	const a = compact ? 20 : 22;
	avatar(ctx, r.x + 16 + a, r.y + 16 + a, a, n.seed, n.name[0]);
	const tx = r.x + 16 + a * 2 + 12;
	const ns = compact ? 13 : 14;
	label(k, n.name, tx, r.y + 26, { size: ns });
	label(k, `@${n.handle}`, tx + measure(ctx, n.name, { size: ns }) + 6, r.y + 26, { size: ns - 2, color: look.muted });
	label(k, n.time, r.x + r.w - 16, r.y + 26, { size: ns - 2, color: look.muted, align: 'right' });
	body(k, n.body, tx, r.y + (compact ? 52 : 56), compact ? 13.5 : 14.5, r.w - (tx - r.x) - 16);
	const ry = r.y + (compact ? 82 : 88);
	n.reactions.forEach((count, j) => {
		if (count <= 0) return;
		const x = tx + j * 58;
		fillShape(ctx, { x, y: ry - 12, w: 50, h: 24 }, 12, look.accentSoft);
		ctx.beginPath(); ctx.arc(x + 14, ry, 6.5, 0, Math.PI * 2); ctx.fillStyle = rgbCss(CONCERTO[(n.seed + j * 3) % CONCERTO.length]); ctx.fill();
		label(k, String(count), x + 32, ry + 0.5, { size: 11, font: 'brand', color: look.accent, align: 'center' });
	});
	const actions: FilmIcon[] = compact ? ['reply', 'repeat', 'moodPlus', 'dots'] : ['reply', 'repeat', 'moodPlus', 'quote', 'dots'];
	actions.forEach((ic, j) => icon(k, ic, tx + 8 + j * (compact ? 44 : 48), r.y + r.h - 18, 15, look.muted));
}

export type TimelineGeometry = { col: Rect; noteH: number; gap: number; compact: boolean };

/** 投稿したノートが入る、タイムラインの一番上の場所 */
export function firstSlot(g: TimelineGeometry): Rect {
	return { x: g.col.x, y: g.col.y, w: g.col.w, h: g.noteH };
}

/**
 * ホームのタイムライン。新しいノートは一番上に入り、ほかのノートは下へずれる。
 * 投稿したノートの場所は noteFly とともに空き、飛んできたノートが着いた（noteFly=1）ところで、ここに描く。
 */
export function drawTimeline(k: Kit, s: FilmState, g: TimelineGeometry): void {
	const { ctx, look } = k;
	const { col, noteH, gap, compact } = g;
	const items: [Note, number, boolean][] = [[MY_NOTE, s.noteFly, true], [ARRIVALS[1], s.arrive2, true], [ARRIVALS[0], s.arrive1, true], ...BASE_NOTES.map(n => [n, 1, false] as [Note, number, boolean])];
	ctx.save();
	ctx.beginPath(); ctx.rect(col.x - 40, col.y - 8, col.w + 80, col.h + 8); ctx.clip();
	let y = col.y, row = 0;
	for (const [n, a, inserted] of items) {
		if (a <= 0) continue;
		if (y > col.y + col.h) break;
		const isMine = n === MY_NOTE;
		const top = y;
		y += (noteH + gap) * a;
		if (isMine && a < 1) { row++; continue; }
		const r = { x: col.x, y: top, w: col.w, h: noteH };
		rise(k, stagger(s.homeIn, row++), () => {
			if (inserted && !isMine) {
				ctx.save();
				ctx.globalAlpha *= clamp01(a * 1.4);
				ctx.translate(0, (1 - a) * -20);
				noteCard(k, r, n, compact);
				// 届いた直後だけ、ふちが淡く光る
				const ring = Math.sin(Math.PI * a);
				if (ring > 0) { ctx.globalAlpha *= 0.7 * ring; roundRect(ctx, { x: r.x - 3, y: r.y - 3, w: r.w + 6, h: r.h + 6 }, compact ? 21 : 23); ctx.lineWidth = 2.5; ctx.strokeStyle = look.accent2; ctx.stroke(); }
				ctx.restore();
			} else {
				noteCard(k, r, n, compact);
			}
		});
	}
	ctx.restore();
}

/** 投稿したノートが、投稿フォームの本文の場所からタイムラインの一番上へ弧を描いて飛ぶ */
export function drawNoteFly(k: Kit, s: FilmState, from: Rect, g: TimelineGeometry): void {
	const f = s.noteFly;
	if (f <= 0 || f >= 1) return;
	const { ctx, look } = k;
	const to = firstSlot(g);
	const sc = lerp(from.w / to.w, 1, f);
	const cx = lerp(from.x + from.w / 2, to.x + to.w / 2, f), cy = lerp(from.y + from.h / 2, to.y + to.h / 2, f) - Math.sin(Math.PI * f) * 60;
	const trail = ctx.createLinearGradient(from.x + from.w / 2, from.y + from.h / 2, cx, cy);
	trail.addColorStop(0, look.alpha('accent2', 0)); trail.addColorStop(1, look.alpha('accent', 0.5 * (1 - f)));
	ctx.save();
	ctx.beginPath(); ctx.moveTo(from.x + from.w / 2, from.y + from.h / 2); ctx.quadraticCurveTo(lerp(from.x + from.w / 2, cx, 0.5) + 40, lerp(from.y + from.h / 2, cy, 0.5) - 50, cx, cy);
	ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.strokeStyle = trail; ctx.stroke(); ctx.lineCap = 'butt';
	ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-(to.x + to.w / 2), -(to.y + to.h / 2));
	ctx.shadowColor = 'rgba(6,16,40,0.25)'; ctx.shadowBlur = 30 * (1 - f); ctx.shadowOffsetY = 12 * (1 - f);
	noteCard(k, to, MY_NOTE, g.compact);
	ctx.restore();
}

// ─────────────────────────── 上のタブ（ホーム・ローカル・グローバル・ハイライト）

const TABS: [FilmIcon, string][] = [['home', 'ホーム'], ['planet', 'ローカル'], ['whirl', 'グローバル'], ['sparkles', 'ハイライト']];
export type TabGeometry = { bar: Rect; active: number; slot: number };

function tabRects(g: TabGeometry, activeIndex: number): Rect[] {
	let x = g.bar.x + 6;
	return TABS.map((_, i) => {
		const w = i === activeIndex ? g.active : g.slot;
		const r = { x, y: g.bar.y + 5, w, h: g.bar.h - 10 };
		x += w;
		return r;
	});
}

/** カーソルの止まる場所：ホームを開いているときのハイライト、ハイライトを開いているときのホーム */
export function tabTargets(g: TabGeometry): { highlights: Point; home: Point } {
	const a = tabRects(g, 0)[3], b = tabRects(g, 3)[0];
	return { highlights: { x: a.x + a.w / 2, y: a.y + a.h / 2 }, home: { x: b.x + b.w / 2, y: b.y + b.h / 2 } };
}

export function tabBarWidth(active: number, slot: number): number {
	return 6 + active + slot * 3 + 10 + slot + 6;
}

export function drawTabs(k: Kit, s: FilmState, g: TabGeometry): void {
	const { ctx, look } = k;
	const v = clamp01(s.view);
	fillShape(ctx, g.bar, g.bar.h / 2, look.alpha('panel', 0.94));
	roundRect(ctx, g.bar, g.bar.h / 2); ctx.lineWidth = 1; ctx.strokeStyle = look.line; ctx.stroke();
	const A = tabRects(g, 0), B = tabRects(g, 3);
	const at = (i: number): Rect => ({ x: lerp(A[i].x, B[i].x, v), y: A[i].y, w: lerp(A[i].w, B[i].w, v), h: A[i].h });
	// 選んでいるタブの丸（ホーム → ハイライトへ滑る）
	const pill = { x: lerp(A[0].x, B[3].x, v), y: A[0].y, w: lerp(A[0].w, B[3].w, v), h: A[0].h };
	fillShape(ctx, pill, pill.h / 2, look.accent);
	const size = g.bar.h * 0.3;
	TABS.forEach(([ic, name], i) => {
		const r = at(i);
		const on = i === 0 ? 1 - v : i === 3 ? v : 0;
		const lw = measure(ctx, name, { size: size * 0.86 });
		const cx = r.x + r.w / 2;
		const iconX = on > 0 ? lerp(cx, cx - (lw + 6) / 2, clamp01(on * 1.4)) : cx;
		if (on < 1) icon(k, ic, iconX, r.y + r.h / 2, size, look.sub);
		if (on > 0) {
			ctx.save(); ctx.globalAlpha *= on;
			icon(k, ic, iconX, r.y + r.h / 2, size, look.onAccent);
			label(k, name, iconX + size * 0.6 + 6, r.y + r.h / 2 + 0.5, { size: size * 0.86, color: look.onAccent });
			ctx.restore();
		}
	});
	const last = B[3];
	fillShape(ctx, { x: last.x + last.w + 4, y: g.bar.y + g.bar.h * 0.3, w: 1.5, h: g.bar.h * 0.4 }, 1, look.alpha('muted', 0.4));
	icon(k, 'list', last.x + last.w + 10 + g.slot / 2, g.bar.y + g.bar.h / 2, size, look.sub);
	const targets = tabTargets(g);
	hoverRing(k, { x: targets.highlights.x - g.slot / 2, y: A[0].y, w: g.slot, h: A[0].h }, near(s.cursorPath, 1) * (1 - v), A[0].h / 2);
	hoverRing(k, { x: targets.home.x - g.slot / 2, y: A[0].y, w: g.slot, h: A[0].h }, near(s.cursorPath, 3) * v, A[0].h / 2);
}

// ─────────────────────────── ハイライト（一日の全景と「話題の流れ」）

export type HighlightsLayout = { toolbar: Rect; statusY: number; railX: number; railW: number; bodyX: number; bodyW: number; bands: Rect[]; flow: Rect };

export function highlightsLayout(area: Rect, compact: boolean): HighlightsLayout {
	const tb = compact ? 48 : 56;
	const toolbar = { x: area.x, y: area.y, w: area.w, h: tb };
	const statusY = area.y + tb + (compact ? 20 : 22);
	const railW = compact ? 40 : 58;
	const bodyX = area.x + railW + (compact ? 6 : 8), bodyW = area.w - railW - (compact ? 6 : 8);
	const normal = compact ? 70 : 82, featured = compact ? 232 : 290, gap = compact ? 8 : 10;
	let y = statusY + (compact ? 18 : 20);
	const bands = BANDS.map(([, , feat]) => { const r = { x: bodyX, y, w: bodyW, h: feat ? featured : normal }; y += r.h + gap; return r; });
	const fb = bands[BANDS.findIndex(b => b[2])];
	const flow = { x: fb.x + (compact ? 12 : 14), y: fb.y + (compact ? 44 : 48), w: compact ? 220 : 300, h: compact ? 32 : 36 };
	return { toolbar, statusY, railX: area.x, railW, bodyX, bodyW, bands, flow };
}

export function flowTarget(area: Rect, compact: boolean): Point {
	const f = highlightsLayout(area, compact).flow;
	return { x: f.x + f.w / 2, y: f.y + f.h / 2 };
}

function miniNote(k: Kit, r: Rect, name: string, seed: number, text: string, compact: boolean): void {
	fillShape(k.ctx, r, 12, k.look.panel2);
	const a = compact ? 11 : 13;
	avatar(k.ctx, r.x + 10 + a, r.y + r.h / 2, a, seed, name[0]);
	const tx = r.x + 18 + a * 2;
	label(k, name, tx, r.y + r.h / 2 - (compact ? 8 : 9), { size: compact ? 10.5 : 11.5 });
	label(k, text, tx, r.y + r.h / 2 + (compact ? 8 : 10), { size: compact ? 11 : 12, color: k.look.sub, maxWidth: r.w - (tx - r.x) - 10 });
}

function highlightsOverview(k: Kit, s: FilmState, L: HighlightsLayout, compact: boolean): void {
	const { ctx, look } = k;
	// 時刻のレールと、密度の点（spine で伸びる）
	const first = L.bands[0], lastBand = L.bands[L.bands.length - 1];
	const lineX = L.railX + L.railW - (compact ? 8 : 12);
	fillShape(ctx, { x: lineX - 1, y: first.y + 20, w: 2, h: (lastBand.y + 20 - first.y - 20) * s.spine }, 1, look.alpha('muted', 0.35));
	BANDS.forEach(([hour, count, feat], i) => {
		const b = L.bands[i];
		const a = stagger(s.highlightsIn, i, 0.08);
		label(k, hour, L.railX + (compact ? 12 : 18), b.y + 20, { size: compact ? 12 : 14, font: 'brand', color: feat ? look.accent : look.sub, align: 'center' });
		const dot = clamp01((s.spine - i * 0.12) / 0.5) * (3 + count / 22 * (compact ? 5 : 7));
		if (dot > 0) { ctx.beginPath(); ctx.arc(lineX, b.y + 20, dot, 0, Math.PI * 2); ctx.fillStyle = feat ? look.accent2 : look.alpha('accent', 0.6); ctx.fill(); }
		rise(k, a, () => {
			card(k, b, compact ? 16 : 18);
			const hs = compact ? 12.5 : 14;
			label(k, `${hour}:00`, b.x + (compact ? 12 : 16), b.y + 20, { size: hs, font: 'brand' });
			label(k, `${count}件`, b.x + (compact ? 60 : 74), b.y + 20.5, { size: hs - 2, color: look.muted });
			icon(k, 'chevronRight', b.x + b.w - (compact ? 16 : 20), b.y + 20, compact ? 13 : 14, look.muted);
			if (!feat) {
				const [name, seed, text] = BAND_PREVIEW[i];
				miniNote(k, { x: b.x + (compact ? 8 : 10), y: b.y + (compact ? 34 : 38), w: b.w - (compact ? 16 : 20), h: compact ? 30 : 36 }, name, seed, text, compact);
				return;
			}
			// 話題の流れ（押すと開く）
			const f = L.flow;
			fillShape(ctx, f, f.h / 2, look.accentSoft);
			roundRect(ctx, f, f.h / 2); ctx.lineWidth = 1.5; ctx.strokeStyle = look.alpha('accent', 0.55); ctx.stroke();
			icon(k, 'sparkles', f.x + 18, f.y + f.h / 2, compact ? 13 : 15, look.accent);
			label(k, '話題の流れ', f.x + 32, f.y + f.h / 2 + 0.5, { size: compact ? 11.5 : 13, color: look.accent });
			label(k, '21:10–21:40', f.x + f.w - (compact ? 28 : 32), f.y + f.h / 2 + 0.5, { size: compact ? 10.5 : 12, font: 'brand', color: look.sub, align: 'right' });
			icon(k, 'chevronRight', f.x + f.w - 14, f.y + f.h / 2, compact ? 12 : 13, look.accent);
			hoverRing(k, f, near(s.cursorPath, 2), f.h / 2);
			const n = compact ? 3 : 4;
			for (let j = 0; j < n; j++) {
				const [name, , seed, text] = FLOW[j];
				miniNote(k, { x: b.x + (compact ? 8 : 10), y: f.y + f.h + (compact ? 10 : 12) + j * (compact ? 44 : 50), w: b.w - (compact ? 16 : 20), h: compact ? 38 : 42 }, name, seed, text, compact);
			}
		}, 16);
	});
}

function highlightsFlow(k: Kit, L: HighlightsLayout, compact: boolean): void {
	const { ctx, look } = k;
	const x = L.bodyX, w = L.bodyW;
	const y0 = L.bands[0].y;
	card(k, { x, y: y0, w, h: compact ? 44 : 50 }, compact ? 16 : 18);
	icon(k, 'chevronLeft', x + (compact ? 20 : 24), y0 + (compact ? 22 : 25), compact ? 14 : 16, look.sub);
	icon(k, 'sparkles', x + (compact ? 42 : 50), y0 + (compact ? 22 : 25), compact ? 13 : 15, look.accent);
	label(k, '話題の流れ', x + (compact ? 56 : 66), y0 + (compact ? 22 : 25), { size: compact ? 13 : 15 });
	label(k, '8件', x + w - (compact ? 14 : 18), y0 + (compact ? 22.5 : 25.5), { size: compact ? 11 : 12, color: look.muted, align: 'right' });
	const h = compact ? 92 : 104, gap = compact ? 8 : 10;
	FLOW.forEach(([name, handle, seed, text, time], i) => {
		const r = { x, y: y0 + (compact ? 54 : 62) + i * (h + gap), w, h };
		card(k, r, compact ? 16 : 18);
		const a = compact ? 16 : 18;
		avatar(ctx, r.x + 14 + a, r.y + 14 + a, a, seed, name[0]);
		const tx = r.x + 14 + a * 2 + 10;
		label(k, name, tx, r.y + 24, { size: compact ? 12 : 13 });
		label(k, `@${handle}`, tx + measure(ctx, name, { size: compact ? 12 : 13 }) + 6, r.y + 24, { size: compact ? 10 : 11, color: look.muted });
		label(k, text, tx, r.y + (compact ? 48 : 52), { size: compact ? 12.5 : 14, maxWidth: r.w - (tx - r.x) - 14 });
		label(k, time, tx, r.y + r.h - (compact ? 16 : 20), { size: compact ? 10.5 : 11.5, font: 'brand', color: look.muted });
		const lx = tx + (compact ? 44 : 52);
		icon(k, 'timeBack', lx, r.y + r.h - (compact ? 16 : 20), compact ? 12 : 13, look.accent);
		label(k, 'この時刻へ', lx + 10, r.y + r.h - (compact ? 16 : 20), { size: compact ? 10.5 : 11.5, color: look.accent });
	});
}

/** ハイライト。日付の切り替え・件数・時刻のレール・時刻の帯。「話題の流れ」を開くと、その流れのノートが並ぶ */
export function drawHighlights(k: Kit, s: FilmState, area: Rect, compact: boolean): void {
	const { ctx, look } = k;
	const L = highlightsLayout(area, compact);
	rise(k, stagger(s.highlightsIn, 0, 0.08), () => {
		card(k, L.toolbar, compact ? 16 : 18);
		const cy = L.toolbar.y + L.toolbar.h / 2;
		icon(k, 'chevronLeft', L.toolbar.x + 22, cy, compact ? 14 : 16, look.sub);
		const now = new Date();
		const date = `${now.getMonth() + 1}月${now.getDate()}日`;
		const dw = measure(ctx, date, { size: compact ? 12.5 : 14 }) + 28;
		fillShape(ctx, { x: L.toolbar.x + 40, y: cy - (compact ? 14 : 16), w: dw, h: compact ? 28 : 32 }, compact ? 14 : 16, look.panel2);
		label(k, date, L.toolbar.x + 40 + dw / 2, cy + 0.5, { size: compact ? 12.5 : 14, align: 'center' });
		icon(k, 'chevronRight', L.toolbar.x + 58 + dw, cy, compact ? 14 : 16, look.muted);
		for (const [dx, ic] of [[compact ? 60 : 70, 'minus'], [compact ? 24 : 30, 'plus']] as [number, FilmIcon][]) {
			ctx.beginPath(); ctx.arc(L.toolbar.x + L.toolbar.w - dx, cy, compact ? 13 : 15, 0, Math.PI * 2); ctx.fillStyle = look.panel2; ctx.fill();
			icon(k, ic, L.toolbar.x + L.toolbar.w - dx, cy, compact ? 13 : 15, look.sub);
		}
		label(k, '56件', L.bodyX, L.statusY, { size: compact ? 11 : 12, color: look.sub });
		icon(k, 'refresh', L.bodyX + (compact ? 38 : 44), L.statusY, compact ? 12 : 13, look.muted);
	});
	const f = clamp01(s.flowOpen);
	if (f < 1) { ctx.save(); ctx.globalAlpha *= 1 - f; ctx.translate(-30 * f, 0); highlightsOverview(k, s, L, compact); ctx.restore(); }
	if (f > 0) { ctx.save(); ctx.globalAlpha *= f; ctx.translate(30 * (1 - f), 0); highlightsFlow(k, L, compact); ctx.restore(); }
}

// ─────────────────────────── 投稿フォームの中身

/** 本文の行。「きらきら」まで打つと候補が出て、選ぶと言葉が絵文字に置き換わる */
export function composeText(k: Kit, s: FilmState, at: Point, size: number, placeholder: string): void {
	const { ctx, look } = k;
	const full = TYPED_LEAD + TYPED_WORD;
	const typed = [...full].slice(0, Math.round([...full].length * s.composeType)).join('');
	if (!typed) { label(k, placeholder, at.x, at.y, { size: size - 1, color: look.muted }); return; }
	const lead = typed.slice(0, TYPED_LEAD.length), word = typed.slice(TYPED_LEAD.length);
	label(k, lead, at.x, at.y, { size });
	let x = at.x + measure(ctx, lead, { size });
	const swap = s.emojiSwap;
	if (word && swap < 1) {
		ctx.save(); ctx.globalAlpha *= 1 - swap;
		label(k, word, x, at.y, { size });
		// 候補が出ている間、言葉の下に淡い線
		if (s.suggest > 0) fillShape(ctx, { x, y: at.y + size * 0.62, w: measure(ctx, word, { size }) * s.suggest, h: 2 }, 1, look.alpha('accent', 0.5));
		ctx.restore();
	}
	if (swap > 0) {
		ctx.save(); ctx.globalAlpha *= swap;
		const sc = 0.6 + 0.4 * ease.pop(swap);
		ctx.translate(x + size * 0.7, at.y); ctx.scale(sc, sc);
		sticker(k, 0, 0, 0, size * 1.3);
		ctx.restore();
	}
	x += lerp(word ? measure(ctx, word, { size }) : 0, size * 1.4, swap);
	// カーソル（送ると消える）
	if (s.countdownOn < 1) fillShape(ctx, { x: x + 3, y: at.y - size * 0.65, w: 2, h: size * 1.3 }, 1, look.alpha('accent', 1 - s.countdownOn));
}

export type SuggestGeometry = { x: number; bottom: number; touch: boolean };
const CHIP_W = { normal: [118, 146, 118], touch: [92, 108, 92] };
const WORD_W = 86;

function chipRects(g: SuggestGeometry): Rect[] {
	const h = g.touch ? 40 : 36, pad = g.touch ? 6 : 5;
	let x = g.x + (g.touch ? 8 : 10 + WORD_W + 8);
	return (g.touch ? CHIP_W.touch : CHIP_W.normal).map(w => { const r = { x, y: g.bottom - h + pad, w, h: h - pad * 2 }; x += w + 6; return r; });
}

export function suggestTarget(g: SuggestGeometry): Point {
	const r = chipRects(g)[0];
	return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

/** 言葉から絵文字の提案。入力中の行より上に出る帯（PC は言葉と Tab の案内つき、スマホは候補と ×） */
export function drawSuggest(k: Kit, s: FilmState, g: SuggestGeometry): void {
	const a = s.suggest;
	if (a <= 0) return;
	const { ctx, look } = k;
	const chips = chipRects(g);
	const h = g.touch ? 40 : 36;
	const last = chips[chips.length - 1];
	const right = g.touch ? last.x + last.w + 6 + 30 : last.x + last.w + 10 + 108;
	const r = { x: g.x, y: g.bottom - h, w: right - g.x, h };
	ctx.save();
	ctx.globalAlpha *= a;
	ctx.translate(0, (1 - a) * 6);
	ctx.shadowColor = 'rgba(6,16,40,0.22)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
	fillShape(ctx, r, 12, look.panel);
	ctx.shadowColor = 'transparent';
	roundRect(ctx, r, 12); ctx.lineWidth = 1; ctx.strokeStyle = look.line; ctx.stroke();
	if (!g.touch) {
		const wr = { x: r.x + 6, y: r.y + 5, w: WORD_W, h: h - 10 };
		fillShape(ctx, wr, 8, look.accentSoft);
		label(k, TYPED_WORD, wr.x + wr.w / 2, wr.y + wr.h / 2 + 0.5, { size: 12.5, color: look.accent, align: 'center' });
	}
	const focus = near(s.cursorPath, 5);
	SUGGESTIONS.forEach(([name, kind], i) => {
		const c = chips[i];
		const on = i === 0 ? Math.max(focus, s.emojiSwap) : 0;
		fillShape(ctx, c, 8, on > 0 ? look.alpha('accent', 0.08 + 0.14 * on) : look.alpha('panel2', 0.9));
		if (on > 0) { roundRect(ctx, c, 8); ctx.lineWidth = 1.5; ctx.strokeStyle = look.alpha('accent', 0.7 * on); ctx.stroke(); }
		sticker(k, kind, c.x + 15, c.y + c.h / 2, c.h * 0.62);
		label(k, name, c.x + 28, c.y + c.h / 2 + 0.5, { size: g.touch ? 11 : 11.5, color: look.sub, maxWidth: c.w - 34 });
	});
	if (g.touch) {
		icon(k, 'x', last.x + last.w + 6 + 15, r.y + h / 2, 14, look.muted);
	} else {
		let x = last.x + last.w + 12;
		const kbd = (t: string) => { const w = measure(ctx, t, { size: 9.5 }) + 10; roundRect(ctx, { x, y: r.y + h / 2 - 9, w, h: 18 }, 4); ctx.lineWidth = 1; ctx.strokeStyle = look.alpha('muted', 0.6); ctx.stroke(); label(k, t, x + w / 2, r.y + h / 2 + 0.5, { size: 9.5, color: look.sub, align: 'center' }); x += w + 4; };
		kbd('Tab'); label(k, 'えらぶ', x, r.y + h / 2 + 0.5, { size: 10.5, color: look.muted }); x += measure(ctx, 'えらぶ', { size: 10.5 }) + 6;
		kbd('Esc');
	}
	ctx.restore();
}

/**
 * 投稿ボタン（「↑」だけ）。押すと 3・2・1 と数え（数えている間だけ右に取り消しの ×）、送れると ✔ になる。
 * at はボタンの中心。× はボタンの右に出る（ボタンは動かない）。
 */
export function sendButton(k: Kit, s: FilmState, at: Point, h: number): void {
	const { ctx, look } = k;
	const w = h * 1.62;
	const r = { x: at.x - w / 2, y: at.y - h / 2, w, h };
	ctx.save();
	const squash = 1 - 0.1 * s.sendPress;
	ctx.translate(at.x, at.y); ctx.scale(squash, squash); ctx.translate(-at.x, -at.y);
	fillShape(ctx, r, h / 2, look.accent);
	const on = s.countdownOn, sent = s.sent;
	const idle = (1 - on) * (1 - sent);
	if (idle > 0) { ctx.save(); ctx.globalAlpha *= idle; icon(k, 'arrowUp', at.x, at.y, h * 0.6, look.onAccent); ctx.restore(); }
	if (on > 0) {
		const { digit, age } = countdownDigit(s.countdown);
		const font = { size: h * 0.56, font: 'brand' as const, color: look.onAccent, align: 'center' as const };
		// 新しい数字は大きく入って縮み、前の数字は小さくなって消える（本体の投稿ボタンと同じ動き）
		const enter = ease.out(clamp01(age / 0.32));
		ctx.save(); ctx.globalAlpha *= on * (1 - sent) * clamp01(age / 0.18 + (digit === 3 ? 1 : 0));
		ctx.translate(at.x, at.y); ctx.scale(lerp(1.9, 1, enter), lerp(1.9, 1, enter));
		label(k, String(digit), 0, 1, font);
		ctx.restore();
		const leave = clamp01(age / 0.2);
		if (digit < 3 && leave < 1) {
			ctx.save(); ctx.globalAlpha *= on * (1 - leave);
			ctx.translate(at.x, at.y); ctx.scale(lerp(1, 0.4, leave), lerp(1, 0.4, leave));
			label(k, String(digit + 1), 0, 1, font);
			ctx.restore();
		}
	}
	if (sent > 0) { ctx.save(); ctx.globalAlpha *= sent; icon(k, 'check', at.x, at.y, h * 0.6, look.onAccent); ctx.restore(); }
	ctx.restore();
	if (on > 0) {
		const cx = at.x + w / 2 + 6 + h * 0.45;
		ctx.save(); ctx.globalAlpha *= on;
		const sc = 0.6 + 0.4 * on;
		ctx.translate(cx, at.y); ctx.scale(sc, sc);
		ctx.beginPath(); ctx.arc(0, 0, h * 0.45, 0, Math.PI * 2); ctx.fillStyle = look.alpha('muted', 0.18); ctx.fill();
		icon(k, 'x', 0, 0, h * 0.42, look.sub);
		ctx.restore();
	}
	const q = clamp01(sent * 1.2);
	if (q > 0 && q < 1) {
		ctx.save(); ctx.globalAlpha *= 0.5 * (1 - q);
		ctx.beginPath(); ctx.arc(at.x, at.y, h / 2 + 40 * q, 0, Math.PI * 2);
		ctx.lineWidth = 2.5; ctx.strokeStyle = look.accent; ctx.stroke();
		ctx.restore();
	}
}

/** 投稿フォームの下の段のアイコン */
export function composeTools(k: Kit, x: number, y: number, step: number, size: number): void {
	(['photo', 'paperclip', 'chart', 'eyeOff', 'hash', 'users', 'mood'] as FilmIcon[]).forEach((ic, i) => icon(k, ic, x + i * step, y, size, k.look.muted));
}

/** 本文の残りの文字数（絵文字に置き換わると「:kirakira:」の長さになる） */
export function charCount(k: Kit, s: FilmState, x: number, y: number): void {
	const n = Math.round((TYPED_LEAD.length + lerp(TYPED_WORD.length, EMOJI_TOKEN.length, s.emojiSwap)) * s.composeType);
	chip(k, x, y, String(3000 - n), { fill: 'transparent', ink: k.look.muted, size: 10.5 });
}
