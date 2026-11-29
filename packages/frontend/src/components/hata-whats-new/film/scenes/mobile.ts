/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム。スマホ（375×812）の Hataskey UI（ui/simple.vue）を写して描く。
// 上にタイムラインのタブ、下に ≡・まん中のまとまり・鉛筆のバー。投稿フォームは上のカード、サイドメニューは左から引き出す。中身は見本。
import { CONCERTO, rgbCss } from '../palette.js';
import { clamp01, fillShape, lerp, themeGradient } from '../kit.js';
import { ease } from '../timeline.js';
import { avatar, badge, card, hoverRing, icon, label, near } from './ui.js';
import { charCount, composeText, composeTools, drawHighlights, drawNoteFly, drawSuggest, drawTabs, drawTimeline, flowTarget, sendButton, suggestTarget, tabBarWidth, tabTargets } from './shared.js';
import type { FilmIcon } from '../kit.js';
import type { Rect } from '../layout.js';
import type { FilmState } from '../timeline.js';
import type { Point, SuggestGeometry, TabGeometry, TimelineGeometry } from './shared.js';
import type { Kit } from './ui.js';

const TIMELINE: TimelineGeometry = { col: { x: 8, y: 76, w: 359, h: 668 }, noteH: 128, gap: 12, compact: true };
const TAB_W = tabBarWidth(110, 46);
const TABS: TabGeometry = { bar: { x: (375 - TAB_W) / 2, y: 12, w: TAB_W, h: 50 }, active: 110, slot: 46 };
const COMPOSE: Rect = { x: 16, y: 16, w: 343, h: 280 };
const SEND: Point = { x: 290, y: 45 };
const TEXT: Point = { x: 32, y: 132 };
const SUGGEST: SuggestGeometry = { x: 12, bottom: 112, touch: true };
const FLY_FROM: Rect = { x: 24, y: 96, w: 260, h: 92 };

const tabs = tabTargets(TABS);

/** タップする場所（実物の座標）。番号は filmState の cursorPath。10（ログイン）は login.ts。 */
export const MOBILE_TARGETS: Point[] = [
	{ x: 240, y: 600 }, tabs.highlights, flowTarget(TIMELINE.col, true), tabs.home, { x: 321, y: 776 },
	suggestTarget(SUGGEST), SEND, { x: 53, y: 776 }, { x: 80, y: 778 }, { x: 70, y: 730 },
];

/** カメラが寄る先（実物の座標） */
export const MOBILE_FOCUS = { flow: flowTarget(TIMELINE.col, true), compose: { x: 187, y: 150 }, menu: { x: 120, y: 690 } } as const;

function brandTile(k: Kit, x: number, y: number): void {
	fillShape(k.ctx, { x, y, w: 40, h: 40 }, 12, themeGradient(k.ctx, x, x + 40, 0, [[0, rgbCss(CONCERTO[2])], [1, k.look.accent]]));
	icon(k, 'layoutGrid', x + 20, y + 20, 20, '#fff');
}

/** 下のバー（≡・検索・ホーム・通知・鉛筆） */
function bottomBar(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	const glassBtn = (cx: number, ic: FilmIcon) => { ctx.beginPath(); ctx.arc(cx, 776, 23, 0, Math.PI * 2); ctx.fillStyle = look.alpha('panel', 0.94); ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = look.line; ctx.stroke(); icon(k, ic, cx, 776, 19, look.text); };
	glassBtn(53, 'menu');
	hoverRing(k, { x: 30, y: 753, w: 46, h: 46 }, near(s.cursorPath, 7), 23);
	fillShape(ctx, { x: 88, y: 752, w: 200, h: 48 }, 24, look.alpha('panel', 0.94));
	icon(k, 'search', 125, 776, 18, look.sub);
	ctx.beginPath(); ctx.arc(188, 776, 19, 0, Math.PI * 2); ctx.fillStyle = look.accentSoft; ctx.fill();
	icon(k, 'home', 188, 776, 18, look.accent);
	icon(k, 'bell', 251, 776, 18, look.sub); badge(k, 262, 764, '3');
	glassBtn(321, 'pencil');
	hoverRing(k, { x: 298, y: 753, w: 46, h: 46 }, near(s.cursorPath, 4), 23);
}

/** 画面（タイムラインまたはハイライト・上のタブ・下のバー） */
export function drawMobileFrame(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	fillShape(ctx, { x: 0, y: 0, w: 375, h: 812 }, 0, look.bg);
	const v = clamp01(s.view);
	if (v < 1) { ctx.save(); ctx.globalAlpha *= 1 - v; ctx.translate(-30 * v, 0); drawTimeline(k, s, TIMELINE); ctx.restore(); }
	if (v > 0) { ctx.save(); ctx.globalAlpha *= v; ctx.translate(30 * (1 - v), 0); drawHighlights(k, s, TIMELINE.col, true); ctx.restore(); }
	drawTabs(k, s, TABS);
	bottomBar(k, s);
}

// ─────────────────────────── ノートの投稿フォーム（上のカード。絵文字の提案と、投稿前カウントダウン）

export function drawMobileCompose(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	const shown = s.composeOpen;
	if (shown > 0) {
		ctx.save();
		ctx.fillStyle = `rgba(6,12,24,${0.38 * shown})`; ctx.fillRect(0, 0, 375, 812);
		ctx.globalAlpha *= Math.min(1, shown * 1.4);
		ctx.translate(0, (1 - shown) * -30);
		card(k, COMPOSE, 20);
		icon(k, 'x', 49, 45, 18, look.sub);
		avatar(ctx, 86, 45, 14, 0, 'あ');
		icon(k, 'world', 186, 45, 16, look.sub); icon(k, 'rocket', 218, 45, 16, look.sub); icon(k, 'dots', 246, 45, 16, look.sub);
		composeText(k, s, TEXT, 15, 'いまどうしてる？');
		composeTools(k, 42, 224, 44, 17);
		charCount(k, s, 290, 268);
		sendButton(k, s, SEND, 34);
		drawSuggest(k, s, SUGGEST);
		ctx.restore();
	}
	drawNoteFly(k, s, FLY_FROM, TIMELINE);
}

// ─────────────────────────── 左から引き出すサイドメニューと、アカウントのメニュー

export function drawMobileMenu(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	const shown = s.menuOpen;
	if (shown <= 0) return;
	const x0 = lerp(-260, 0, ease.out(shown));
	ctx.save();
	ctx.fillStyle = `rgba(6,12,24,${0.35 * shown})`; ctx.fillRect(0, 0, 375, 812);
	ctx.translate(x0, 0);
	ctx.shadowColor = 'rgba(6,12,24,0.3)'; ctx.shadowBlur = 24;
	fillShape(ctx, { x: 0, y: 0, w: 250, h: 812 }, 0, look.rail);
	ctx.shadowColor = 'transparent';
	brandTile(k, 14, 18);
	label(k, 'ここは', 64, 30, { size: 8.5, color: look.railInk });
	label(k, 'Hataskey Lite', 64, 47, { size: 14, font: 'brand', maxWidth: 150 });
	const section = (y: number, title: string, items: [string, FilmIcon, boolean?][]) => {
		label(k, title, 30, y, { size: 9.5, color: look.railInk });
		items.forEach(([name, ic, on], i) => {
			const x = 30 + (i % 2) * 98, yy = y + 14 + Math.floor(i / 2) * 63;
			if (on) fillShape(ctx, { x, y: yy, w: 92, h: 58 }, 10, look.alpha('accent2', 0.25));
			icon(k, ic, x + 46, yy + 21, 18, look.railInk);
			label(k, name, x + 46, yy + 44, { size: 9.5, color: look.railInk, align: 'center' });
		});
	};
	section(102, '基本機能', [['タイムライン', 'home', true], ['検索', 'search'], ['通知', 'bell'], ['メッセージ', 'messages'], ['お知らせ', 'speakerphone'], ['ドライブ', 'cloud'], ['お気に入り', 'star']]);
	section(393, '発見・交流', [['UI切り替え', 'wand'], ['みつける', 'hash'], ['フォロー申請', 'userPlus'], ['チャンネル', 'tv']]);
	section(556, 'その他', [['もっと', 'dots'], ['リロード', 'refresh']]);
	fillShape(ctx, { x: 12, y: 706, w: 226, h: 40 }, 20, themeGradient(ctx, 12, 238, 0, [[0, '#F6B3C2'], [1, '#86B8F2']]));
	icon(k, 'pencil', 108, 726, 15, '#fff'); label(k, 'ノート', 122, 726, { size: 12, color: '#fff' });
	fillShape(ctx, { x: 12, y: 756, w: 226, h: 44 }, 12, look.alpha('railInk', 0.06 + 0.1 * near(s.cursorPath, 8)));
	avatar(ctx, 36, 778, 14, 0, 'あ');
	label(k, '@aoi', 58, 778, { size: 11.5, color: look.railInk });
	ctx.restore();
	const m = s.accountMenu;
	if (m <= 0) return;
	ctx.save();
	ctx.globalAlpha *= m;
	ctx.translate(0, (1 - m) * 10);
	const pr = { x: 10, y: 602, w: 214, h: 150 };
	ctx.shadowColor = 'rgba(6,12,24,0.3)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8;
	fillShape(ctx, pr, 14, look.panel);
	ctx.shadowColor = 'transparent';
	([['プロフィール', null, false], ['アカウントを追加', 'plus', false], ['アカウントを管理', 'users', false], ['ログアウト', 'logout', true]] as [string, FilmIcon | null, boolean][]).forEach(([name, ic, danger], i) => {
		const y = pr.y + 20 + i * 36;
		if (danger) fillShape(ctx, { x: pr.x + 6, y: y - 15, w: pr.w - 12, h: 30 }, 9, look.alpha('danger', 0.1 * near(s.cursorPath, 9) + 0.22 * s.logoutPress));
		if (ic) icon(k, ic, pr.x + 22, y, 14, danger ? look.danger : look.sub);
		else avatar(ctx, pr.x + 22, y, 8, 0, 'あ');
		label(k, name, pr.x + 40, y, { size: 12, color: danger ? look.danger : look.text });
	});
	ctx.restore();
}
