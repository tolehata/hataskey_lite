/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム。PC（1440×900）の Hataskey UI（ui/simple.vue）を写して描く。
// 左は畳んだサイドメニュー、まん中にタイムラインとその上のタブ、右にウィジェット。中身は見本。
import { CONCERTO, rgbCss } from '../palette.js';
import { clamp01, fillShape, lerp, roundRect, themeGradient } from '../kit.js';
import { avatar, card, heading, hoverRing, icon, iconButton, label, near } from './ui.js';
import { charCount, composeText, composeTools, drawHighlights, drawNoteFly, drawSuggest, drawTabs, drawTimeline, flowTarget, rise, sendButton, stagger, suggestTarget, tabBarWidth, tabTargets } from './shared.js';
import type { FilmIcon } from '../kit.js';
import type { Rect } from '../layout.js';
import type { FilmState } from '../timeline.js';
import type { Point, SuggestGeometry, TabGeometry, TimelineGeometry } from './shared.js';
import type { Kit } from './ui.js';

const TIMELINE: TimelineGeometry = { col: { x: 226, y: 88, w: 640, h: 812 }, noteH: 132, gap: 12, compact: false };
const TAB_W = tabBarWidth(120, 48);
const TABS: TabGeometry = { bar: { x: TIMELINE.col.x + TIMELINE.col.w / 2 - TAB_W / 2, y: 18, w: TAB_W, h: 54 }, active: 120, slot: 48 };
const WIDGETS_X = 898, WIDGETS_W = 380;
const COMPOSE: Rect = { x: 400, y: 32, w: 640, h: 300 };
const SEND: Point = { x: 962, y: 67 };
const TEXT: Point = { x: 432, y: 156 };
const SUGGEST: SuggestGeometry = { x: 424, bottom: 136, touch: false };
/** 飛び立つときのノートの場所（投稿フォームの本文のあたり） */
const FLY_FROM: Rect = { x: 416, y: 112, w: 420, h: 88 };

const tabs = tabTargets(TABS);

/** カーソルの止まる場所（実物の座標）。番号は filmState の cursorPath。10（ログイン）は login.ts。 */
export const PC_TARGETS: Point[] = [
	{ x: 760, y: 620 }, tabs.highlights, flowTarget(TIMELINE.col, false), tabs.home, { x: 31, y: 734 },
	suggestTarget(SUGGEST), SEND, { x: 31, y: 94 }, { x: 74, y: 868 }, { x: 70, y: 821 },
];

// ─────────────────────────── 枠（畳んだサイドメニュー）

const RAIL_ICONS: FilmIcon[] = ['home', 'search', 'bell', 'messages', 'speakerphone', 'cloud', 'star', 'wand', 'hash', 'userPlus', 'tv', 'dots'];

function brandTile(k: Kit, x: number, y: number): void {
	fillShape(k.ctx, { x, y, w: 40, h: 40 }, 12, themeGradient(k.ctx, x, x + 40, 0, [[0, rgbCss(CONCERTO[2])], [1, k.look.accent]]));
	icon(k, 'layoutGrid', x + 20, y + 20, 20, '#fff');
}

function rail(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	fillShape(ctx, { x: 0, y: 0, w: 64, h: 900 }, 0, look.rail);
	brandTile(k, 12, 15);
	iconButton(k, 31, 94, 13, 'chevronRight', { fill: look.alpha('railInk', 0.1), ink: look.railInk, size: 14 });
	hoverRing(k, { x: 16, y: 79, w: 30, h: 30 }, near(s.cursorPath, 7), 15);
	RAIL_ICONS.forEach((name, i) => {
		const y = 144 + i * 47.5;
		if (i === 0) {
			fillShape(ctx, { x: 15, y: y - 17, w: 34, h: 34 }, 17, look.alpha('accent2', 0.28));
			icon(k, name, 32, y, 19, look.text);
			return;
		}
		icon(k, name, 32, y, 20, look.railInk);
	});
	ctx.beginPath(); ctx.arc(31, 734, 21, 0, Math.PI * 2);
	ctx.fillStyle = themeGradient(ctx, 10, 52, 0, [[0, '#F6B3C2'], [1, '#86B8F2']]); ctx.fill();
	icon(k, 'pencil', 31, 734, 19, '#fff');
	hoverRing(k, { x: 10, y: 713, w: 42, h: 42 }, near(s.cursorPath, 4), 21);
	// ふつうの表示とデッキの切り替え
	fillShape(ctx, { x: 18, y: 768, w: 28, h: 22 }, 8, look.accent);
	icon(k, 'phone', 32, 779, 14, look.onAccent);
	icon(k, 'layoutColumns', 32, 812, 16, look.railInk);
	avatar(ctx, 32, 864, 15, 0, 'あ');
}

// ─────────────────────────── ウィジェット（季節の木・オンライン・トレンド）

function treeWidget(k: Kit, r: Rect, s: FilmState): void {
	const { ctx } = k;
	ctx.save();
	roundRect(ctx, r, 20); ctx.clip();
	const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
	g.addColorStop(0, '#9CC8F5'); g.addColorStop(0.58, '#D6EDB0'); g.addColorStop(1, '#6FAE52');
	ctx.fillStyle = g; ctx.fillRect(r.x, r.y, r.w, r.h);
	for (const [y, c] of [[0.66, 'rgba(96,170,80,0.75)'], [0.8, 'rgba(70,140,70,0.8)']] as const) {
		ctx.beginPath(); ctx.moveTo(r.x, r.y + r.h);
		for (let i = 0; i <= 8; i++) ctx.lineTo(r.x + r.w * i / 8, r.y + r.h * y + Math.sin(i * 1.4 + y * 7) * 7);
		ctx.lineTo(r.x + r.w, r.y + r.h); ctx.closePath(); ctx.fillStyle = c; ctx.fill();
	}
	const sway = s.camX / 6;
	ctx.beginPath(); ctx.moveTo(r.x + 262, r.y + r.h - 34); ctx.lineTo(r.x + 266, r.y + 92); ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(70,60,50,0.7)'; ctx.stroke();
	for (let i = 0; i < 7; i++) {
		const a = i / 7 * Math.PI * 2;
		ctx.beginPath(); ctx.arc(r.x + 266 + Math.cos(a) * 34 + sway * 2, r.y + 70 + Math.sin(a) * 22, 26, 0, Math.PI * 2);
		ctx.fillStyle = `rgba(${i % 2 ? '143,209,158' : '181,232,83'},0.55)`; ctx.fill();
	}
	const shade = ctx.createLinearGradient(r.x, 0, r.x + r.w, 0);
	shade.addColorStop(0, 'rgba(10,20,40,0.35)'); shade.addColorStop(0.6, 'rgba(10,20,40,0)');
	ctx.fillStyle = shade; ctx.fillRect(r.x, r.y, r.w, r.h);
	ctx.restore();
	label(k, '季節の木', r.x + 20, r.y + r.h - 46, { size: 12, color: '#fff' });
	label(k, '冬 ・ ひる', r.x + 20, r.y + r.h - 24, { size: 16, font: 'maru', color: '#fff' });
}

function onlineWidget(k: Kit, r: Rect): void {
	const { ctx, look } = k;
	card(k, r);
	ctx.beginPath(); ctx.arc(r.x + 36, r.y + r.h / 2, 18, 0, Math.PI * 2); ctx.fillStyle = look.panel2; ctx.fill();
	icon(k, 'users', r.x + 36, r.y + r.h / 2, 17, look.sub);
	ctx.beginPath(); ctx.arc(r.x + 49, r.y + r.h / 2 + 12, 4.5, 0, Math.PI * 2); ctx.fillStyle = look.accent2; ctx.fill();
	label(k, '12', r.x + 66, r.y + r.h / 2 - 9, { size: 19, font: 'brand' });
	label(k, '人がオンライン', r.x + 66, r.y + r.h / 2 + 13, { size: 11, color: look.sub });
	for (let i = 0; i < 5; i++) avatar(ctx, r.x + r.w - 40 - i * 24, r.y + r.h / 2, 14, i + 2, 'あいうえお'[i]);
}

const TRENDS: [string, number[]][] = [['#流れ星', [1, 1, 2, 2, 4, 7, 9]], ['#夕焼け', [2, 3, 5, 4, 3, 2, 2]], ['#オムライス', [1, 2, 2, 3, 3, 2, 3]], ['#絵文字', [2, 2, 3, 2, 4, 3, 4]]];

function trendsWidget(k: Kit, r: Rect): void {
	const { ctx, look } = k;
	card(k, r);
	heading(k, r, 'Trends', { lead: 'hash' });
	TRENDS.forEach(([tag, values], i) => {
		const y = r.y + 72 + i * 44;
		label(k, tag, r.x + 20, y - 7, { size: 13 });
		label(k, `${values.reduce((a, b) => a + b, 0) * 3}人が投稿`, r.x + 20, y + 11, { size: 10, color: look.muted });
		const max = Math.max(...values);
		ctx.beginPath();
		values.forEach((v, j) => { const x = r.x + r.w - 130 + j * 18, yy = y + 12 - v / max * 24; if (j === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy); });
		ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.strokeStyle = i === 0 ? look.accent2 : look.alpha('accent', 0.6); ctx.stroke();
		if (i < TRENDS.length - 1) fillShape(ctx, { x: r.x + 16, y: y + 26, w: r.w - 32, h: 1 }, 0, look.alpha('muted', 0.18));
	});
}

// ─────────────────────────── 中身（タイムライン ⇄ ハイライト）

function content(k: Kit, s: FilmState): void {
	const v = clamp01(s.view);
	if (v < 1) { k.ctx.save(); k.ctx.globalAlpha *= 1 - v; k.ctx.translate(-60 * v, 0); drawTimeline(k, s, TIMELINE); k.ctx.restore(); }
	if (v > 0) { k.ctx.save(); k.ctx.globalAlpha *= v; k.ctx.translate(60 * (1 - v), 0); drawHighlights(k, s, TIMELINE.col, false); k.ctx.restore(); }
	const w = (i: number) => stagger(s.homeIn, i, 0.08);
	rise(k, w(0), () => treeWidget(k, { x: WIDGETS_X, y: 88, w: WIDGETS_W, h: 200 }, s));
	rise(k, w(1), () => onlineWidget(k, { x: WIDGETS_X, y: 300, w: WIDGETS_W, h: 76 }));
	rise(k, w(2), () => trendsWidget(k, { x: WIDGETS_X, y: 388, w: WIDGETS_W, h: 246 }));
}

// ─────────────────────────── ノートの投稿フォーム（絵文字の提案と、投稿前カウントダウン）

export function drawPcCompose(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	const shown = s.composeOpen;
	if (shown > 0) {
		ctx.save();
		ctx.fillStyle = `rgba(6,12,24,${0.42 * shown})`;
		ctx.fillRect(0, 0, 1440, 900);
		ctx.globalAlpha *= Math.min(1, shown * 1.3);
		ctx.translate(0, (1 - shown) * -24);
		const r = COMPOSE;
		card(k, r, 18);
		icon(k, 'x', r.x + 40, r.y + 35, 18, look.sub);
		avatar(ctx, r.x + 78, r.y + 35, 14, 0, 'あ');
		icon(k, 'world', r.x + 382, r.y + 35, 14, look.sub);
		label(k, 'パブリック', r.x + 396, r.y + 35, { size: 11.5, color: look.sub });
		icon(k, 'rocket', r.x + 472, r.y + 35, 15, look.sub);
		icon(k, 'dots', r.x + 506, r.y + 35, 15, look.sub);
		composeText(k, s, TEXT, 17, 'いまどうしてる？');
		composeTools(k, r.x + 38, r.y + r.h - 34, 46, 16);
		charCount(k, s, r.x + r.w - 62, r.y + r.h - 34);
		sendButton(k, s, SEND, 32);
		hoverRing(k, { x: SEND.x - 26, y: SEND.y - 16, w: 52, h: 32 }, near(s.cursorPath, 6) * (1 - s.countdownOn), 16);
		drawSuggest(k, s, SUGGEST);
		ctx.restore();
	}
	drawNoteFly(k, s, FLY_FROM, TIMELINE);
}

// ─────────────────────────── サイドメニューを広げて、アカウントのメニューからログアウト

export function drawPcMenu(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	const shown = s.menuOpen;
	if (shown <= 0) return;
	const w = lerp(64, 220, shown);
	ctx.save();
	ctx.fillStyle = `rgba(6,12,24,${0.25 * shown})`;
	ctx.fillRect(w, 0, 1440 - w, 900);
	ctx.shadowColor = 'rgba(6,12,24,0.25)'; ctx.shadowBlur = 30;
	fillShape(ctx, { x: 0, y: 0, w, h: 900 }, 0, look.rail);
	ctx.shadowColor = 'transparent';
	roundRect(ctx, { x: 0, y: 0, w, h: 900 }, 0); ctx.clip();
	const a = clamp01((shown - 0.4) / 0.6);
	ctx.globalAlpha *= a;
	brandTile(k, 12, 15);
	label(k, 'ここは', 62, 27, { size: 8.5, color: look.railInk });
	label(k, 'Hataskey Lite', 62, 44, { size: 14, font: 'brand', maxWidth: 112 });
	icon(k, 'chevronLeft', 198, 38, 16, look.railInk);
	const section = (y: number, title: string, items: [string, FilmIcon, boolean?][]) => {
		label(k, title, 20, y, { size: 9.5, color: look.railInk });
		items.forEach(([name, ic, on], i) => {
			const x = 20 + (i % 2) * 98, yy = y + 16 + Math.floor(i / 2) * 60;
			if (on) fillShape(ctx, { x, y: yy, w: 92, h: 56 }, 10, look.alpha('accent2', 0.25));
			icon(k, ic, x + 46, yy + 20, 18, look.railInk);
			label(k, name, x + 46, yy + 42, { size: 9.5, color: look.railInk, align: 'center' });
		});
	};
	section(92, '基本機能', [['タイムライン', 'home', true], ['検索', 'search'], ['通知', 'bell'], ['メッセージ', 'messages'], ['お知らせ', 'speakerphone'], ['ドライブ', 'cloud'], ['お気に入り', 'star']]);
	section(360, '発見・交流', [['UI切り替え', 'wand'], ['みつける', 'hash'], ['フォロー申請', 'userPlus'], ['チャンネル', 'tv']]);
	section(510, 'その他', [['もっと', 'dots'], ['リロード', 'refresh']]);
	fillShape(ctx, { x: 12, y: 714, w: 196, h: 40 }, 20, themeGradient(ctx, 12, 208, 0, [[0, '#F6B3C2'], [1, '#86B8F2']]));
	icon(k, 'pencil', 92, 734, 16, '#fff'); label(k, 'ノート', 106, 734, { size: 12, color: '#fff' });
	const accountHover = near(s.cursorPath, 8);
	fillShape(ctx, { x: 10, y: 846, w: 200, h: 44 }, 12, look.alpha('railInk', 0.06 + 0.1 * accountHover));
	avatar(ctx, 34, 868, 14, 0, 'あ');
	label(k, '@aoi', 56, 868, { size: 11.5, color: look.railInk });
	ctx.restore();
	// アカウントのメニュー
	const m = s.accountMenu;
	if (m <= 0) return;
	ctx.save();
	ctx.globalAlpha *= m;
	ctx.translate(0, (1 - m) * 10);
	const pr = { x: 8, y: 693, w: 198, h: 150 };
	ctx.shadowColor = 'rgba(6,12,24,0.3)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
	fillShape(ctx, pr, 14, look.panel);
	ctx.shadowColor = 'transparent';
	const rows: [string, FilmIcon | null, boolean][] = [['プロフィール', null, false], ['アカウントを追加', 'plus', false], ['アカウントを管理', 'users', false], ['ログアウト', 'logout', true]];
	rows.forEach(([name, ic, danger], i) => {
		const y = pr.y + 20 + i * 36;
		if (danger) {
			const hover = near(s.cursorPath, 9);
			fillShape(ctx, { x: pr.x + 6, y: y - 15, w: pr.w - 12, h: 30 }, 9, look.alpha('danger', 0.1 * hover + 0.22 * s.logoutPress));
		}
		if (ic) icon(k, ic, pr.x + 22, y, 14, danger ? look.danger : look.sub);
		else avatar(ctx, pr.x + 22, y, 8, 0, 'あ');
		label(k, name, pr.x + 40, y, { size: 11.5, color: danger ? look.danger : look.text });
		if (i === 1) icon(k, 'chevronRight', pr.x + pr.w - 18, y, 12, look.muted);
	});
	ctx.restore();
}

/** 画面の枠（サイドメニューのレールと上のタブ）と、タイムラインまたはハイライト */
export function drawPcFrame(k: Kit, s: FilmState): void {
	fillShape(k.ctx, { x: 0, y: 0, w: 1440, h: 900 }, 0, k.look.bg);
	content(k, s);
	drawTabs(k, s, TABS);
	rail(k, s);
}

/** カメラが寄る先（実物の座標） */
export const PC_FOCUS = { flow: flowTarget(TIMELINE.col, false), compose: { x: 720, y: 170 }, menu: { x: 110, y: 790 } } as const;
