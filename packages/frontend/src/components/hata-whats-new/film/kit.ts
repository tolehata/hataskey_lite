/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム。2D canvas に UI を描く道具。
// ⚠️フォントもアイコンも「無くても止まらない」。読めないときは予備のフォント・小さな丸で描く。
import { mixRgb, rgbCss } from './palette.js';
import type { Rgb, Sky } from './palette.js';
import type { Rect } from './layout.js';

export const FILM_FONTS = { brand: 'HfRighteous', gothic: 'HfZenKaku', maru: 'HfZenMaru' } as const;
type FontKey = keyof typeof FILM_FONTS;

const STACKS: Record<FontKey, string> = {
	brand: `"${FILM_FONTS.brand}", "Righteous", sans-serif`,
	gothic: `"${FILM_FONTS.gothic}", "Zen Kaku Gothic New", system-ui, sans-serif`,
	maru: `"${FILM_FONTS.maru}", "Zen Maru Gothic", "${FILM_FONTS.gothic}", system-ui, sans-serif`,
};

const LATIN = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+2190-2193, U+20AC, U+2122, U+2212, U+FEFF, U+FFFD';
// 自前配信のフォントだけを使う（外部のフォント配信は使わない）。
const FACES: [string, string, FontFaceDescriptors][] = [
	[FILM_FONTS.brand, '/client-assets/Righteous-Regular.woff2', { weight: '400' }],
	[FILM_FONTS.gothic, '/client-assets/fonts/zkgn-jp-700.woff2', { weight: '700' }],
	[FILM_FONTS.gothic, '/client-assets/fonts/zkgn-latin-700.woff2', { weight: '700', unicodeRange: LATIN }],
	[FILM_FONTS.maru, '/client-assets/fonts/zmg-jp-700.woff2', { weight: '700' }],
	[FILM_FONTS.maru, '/client-assets/fonts/zmg-latin-700.woff2', { weight: '700', unicodeRange: LATIN }],
];

/** フォントを登録して読み込む。読み込みが終わらなくても timeoutMs で先へ進む（その間は予備のフォントで描く）。 */
// ⚠️型の上では必ずあるが、古い環境やテスト（jsdom）には無いことがある。
const fontSet = (): FontFaceSet | undefined => (window.document as Partial<Pick<Document, 'fonts'>>).fonts;
const fontFaceClass = (): typeof FontFace | undefined => (globalThis as { FontFace?: typeof FontFace }).FontFace;

export function loadFilmFonts(timeoutMs = 2000): Promise<void> {
	const fonts = fontSet(), Face = fontFaceClass();
	if (Face === undefined || fonts === undefined) return Promise.resolve();
	const loads = FACES.map(([family, url, descriptors]) => {
		const face = new Face(family, `url(${url}) format('woff2')`, { style: 'normal', display: 'swap', ...descriptors });
		fonts.add(face);
		return face.load().catch(() => undefined);
	});
	return new Promise<void>(resolve => {
		const timer = window.setTimeout(resolve, timeoutMs);
		void Promise.all(loads).then(() => { window.clearTimeout(timer); resolve(); });
	});
}

// ⚠️クラス名は文字列リテラルのまま書く（本番のアイコンの間引きが、ソースの中の ti-… を拾って残すため）。
const ICON_CLASSES = {
	check: 'ti ti-check', plus: 'ti ti-plus', arrowUp: 'ti ti-arrow-up', send: 'ti ti-send', logout: 'ti ti-logout',
	search: 'ti ti-search', settings: 'ti ti-settings', bell: 'ti ti-bell', home: 'ti ti-home', calendar: 'ti ti-calendar',
	book: 'ti ti-book', movie: 'ti ti-movie', gamepad: 'ti ti-device-gamepad-2', briefcase: 'ti ti-briefcase',
	thumbUp: 'ti ti-thumb-up', mood: 'ti ti-mood-smile', menu: 'ti ti-menu-2', apps: 'ti ti-apps', world: 'ti ti-world', sparkles: 'ti ti-sparkles',
	x: 'ti ti-x', chevronRight: 'ti ti-chevron-right', chevronLeft: 'ti ti-chevron-left', chevronDown: 'ti ti-chevron-down',
	dots: 'ti ti-dots', refresh: 'ti ti-refresh', trophy: 'ti ti-trophy', users: 'ti ti-users', rss: 'ti ti-rss', droplet: 'ti ti-droplet',
	heart: 'ti ti-heart', messages: 'ti ti-messages', speakerphone: 'ti ti-speakerphone', cloud: 'ti ti-cloud', star: 'ti ti-star',
	activity: 'ti ti-activity', wand: 'ti ti-wand', hash: 'ti ti-hash', userPlus: 'ti ti-user-plus', tv: 'ti ti-device-tv',
	pencil: 'ti ti-pencil', squareCheck: 'ti ti-square-check', bowl: 'ti ti-bowl', flower: 'ti ti-flower', eye: 'ti ti-eye',
	eyeOff: 'ti ti-eye-off', shield: 'ti ti-shield', map: 'ti ti-map', flask: 'ti ti-flask', listDetails: 'ti ti-list-details',
	user: 'ti ti-user', books: 'ti ti-books', run: 'ti ti-run', chef: 'ti ti-tools-kitchen-2', photo: 'ti ti-photo',
	paperclip: 'ti ti-paperclip', rocket: 'ti ti-rocket', reply: 'ti ti-arrow-back-up', repeat: 'ti ti-repeat', moodPlus: 'ti ti-mood-plus',
	quote: 'ti ti-quote', adjustments: 'ti ti-adjustments', flag: 'ti ti-flag', circleCheck: 'ti ti-circle-check', clock: 'ti ti-clock',
	layoutGrid: 'ti ti-layout-grid', phone: 'ti ti-device-mobile', sidebar: 'ti ti-layout-sidebar', message: 'ti ti-message',
	dog: 'ti ti-dog', discord: 'ti ti-brand-discord', handHeart: 'ti ti-heart-handshake', target: 'ti ti-target',
	chart: 'ti ti-chart-bar', list: 'ti ti-list', category: 'ti ti-category', inbox: 'ti ti-inbox', progress: 'ti ti-progress-check',
	notes: 'ti ti-notes', checks: 'ti ti-checks', copy: 'ti ti-copy', maximize: 'ti ti-maximize', userCheck: 'ti ti-user-check',
	planet: 'ti ti-planet', flame: 'ti ti-flame', antenna: 'ti ti-antenna', mail: 'ti ti-mail', login: 'ti ti-login',
	login2: 'ti ti-login-2', whirl: 'ti ti-whirl', minus: 'ti ti-minus', timeBack: 'ti ti-history', layoutColumns: 'ti ti-layout-columns', bolt: 'ti ti-bolt',
} as const;
export type FilmIcon = keyof typeof ICON_CLASSES;
export type FilmIcons = Map<FilmIcon, { family: string; glyph: string }>;

/** ページに読み込まれている Tabler のアイコンフォントから、字形と書体名を読む。読めないアイコンは入れない。 */
export function resolveIcons(): FilmIcons {
	const icons: FilmIcons = new Map();
	const doc = window.document;
	if ((doc.body as HTMLElement | null) === null) return icons;
	const box = doc.createElement('div');
	box.setAttribute('aria-hidden', 'true');
	box.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;pointer-events:none';
	doc.body.appendChild(box);
	try {
		for (const [name, className] of Object.entries(ICON_CLASSES) as [FilmIcon, string][]) {
			const el = doc.createElement('i');
			el.className = className;
			box.appendChild(el);
			const before = window.getComputedStyle(el, '::before');
			const raw = before.content;
			const glyph = raw.replace(/^["']|["']$/g, '');
			if (glyph === '' || raw === 'none' || raw === 'normal') continue;
			const family = before.fontFamily || window.getComputedStyle(el).fontFamily;
			if (!family) continue;
			icons.set(name, { family, glyph });
		}
	} finally {
		box.remove();
	}
	return icons;
}

/** アイコンの書体を読み込む（時間切れでも進む）。 */
export function loadIconFont(icons: FilmIcons, timeoutMs = 1500): Promise<void> {
	const fonts = fontSet();
	const first = icons.values().next().value;
	if (fonts === undefined || first === undefined) return Promise.resolve();
	const glyphs = [...icons.values()].map(icon => icon.glyph).join('');
	return new Promise<void>(resolve => {
		const timer = window.setTimeout(resolve, timeoutMs);
		fonts.load(`32px ${first.family}`, glyphs).then(() => { window.clearTimeout(timer); resolve(); }, () => { window.clearTimeout(timer); resolve(); });
	});
}

export function drawIcon(ctx: CanvasRenderingContext2D, icons: FilmIcons, name: FilmIcon, x: number, y: number, size: number, color: string): void {
	const icon = icons.get(name);
	ctx.save();
	ctx.fillStyle = color;
	if (icon) {
		ctx.font = `${size}px ${icon.family}`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText(icon.glyph, x, y);
	} else {
		ctx.beginPath();
		ctx.arc(x, y, size * 0.18, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.restore();
}

export type TextOptions = { size: number; font?: FontKey; color: string; align?: CanvasTextAlign; weight?: number; maxWidth?: number; spacing?: number };

export function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, o: TextOptions): void {
	ctx.font = `${o.weight ?? (o.font === 'brand' ? 400 : 700)} ${o.size}px ${STACKS[o.font ?? 'gothic']}`;
	ctx.fillStyle = o.color;
	ctx.textAlign = o.align ?? 'left';
	ctx.textBaseline = 'middle';
	if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${o.spacing ?? 0}px`;
	ctx.fillText(s, x, y, o.maxWidth);
}

export function measure(ctx: CanvasRenderingContext2D, s: string, o: Pick<TextOptions, 'size' | 'font' | 'weight'>): number {
	ctx.font = `${o.weight ?? (o.font === 'brand' ? 400 : 700)} ${o.size}px ${STACKS[o.font ?? 'gothic']}`;
	return ctx.measureText(s).width;
}

export type Radius = number | number[];

export function roundRect(ctx: CanvasRenderingContext2D, r: Rect, radius: Radius): void {
	ctx.beginPath();
	ctx.roundRect(r.x, r.y, r.w, r.h, radius);
}

/** 角丸の形を、色かグラデーションで塗る。 */
export function fillShape(ctx: CanvasRenderingContext2D, r: Rect, radius: Radius, fill: string | CanvasGradient): void {
	roundRect(ctx, r, radius);
	ctx.fillStyle = fill;
	ctx.fill();
}

/** 黄緑 → 青 の主旋律のグラデーション（左から右）。 */
export function themeGradient(ctx: CanvasRenderingContext2D, x0: number, x1: number, y = 0, stops: [number, string][] = [[0, '#B5E853'], [1, '#3A86FF']]): CanvasGradient {
	const g = ctx.createLinearGradient(x0, y, x1, y);
	for (const [o, c] of stops) g.addColorStop(o, c);
	return g;
}

const LIGHT_GLASS: Rgb = [1, 1, 1];
const DARK_GLASS: Rgb = [0.07, 0.1, 0.2];

export type GlassOptions = { tint?: Rgb; alpha?: number; lift?: number; /** 面の不透明度（既定はすりガラスの 0.74 前後） */ opacity?: number };

/** すりガラスのカード。昼は白く、sky.uiDark に応じて濃紺のガラスへ移る。 */
export function glassCard(ctx: CanvasRenderingContext2D, r: Rect, radius: Radius, sky: Sky, o: GlassOptions = {}): void {
	const alpha = o.alpha ?? 1;
	if (alpha <= 0 || r.w <= 0 || r.h <= 0) return;
	const dark = sky.uiDark;
	const base = o.tint ? mixRgb(mixRgb(LIGHT_GLASS, DARK_GLASS, dark), o.tint, 0.16) : mixRgb(LIGHT_GLASS, DARK_GLASS, dark);
	const lift = o.lift ?? 1;
	ctx.save();
	ctx.globalAlpha *= alpha;
	ctx.shadowColor = `rgba(${dark > 0.5 ? '0,0,0' : '24,40,90'},${0.16 + 0.2 * dark})`;
	ctx.shadowBlur = 48 * lift;
	ctx.shadowOffsetY = 20 * lift;
	roundRect(ctx, r, radius);
	ctx.fillStyle = rgbCss(base, o.opacity ?? 0.74 - 0.12 * dark);
	ctx.fill();
	ctx.shadowColor = 'transparent';
	const sheen = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
	sheen.addColorStop(0, `rgba(255,255,255,${0.42 - 0.34 * dark})`);
	sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
	ctx.fillStyle = sheen;
	ctx.fill();
	ctx.lineWidth = 2;
	ctx.strokeStyle = dark > 0.5 ? `rgba(170,200,255,${0.1 + 0.12 * dark})` : `rgba(255,255,255,${0.75 - 0.4 * dark})`;
	ctx.stroke();
	ctx.restore();
}

export type Ink = { strong: string; sub: string; muted: string; line: string; soft: string };

/** 文字の色。昼は濃い墨、夜は白に近い色。 */
export function uiInk(sky: Sky): Ink {
	const d = sky.uiDark;
	return {
		strong: rgbCss(mixRgb([0.11, 0.12, 0.16], [0.95, 0.96, 1], d)),
		sub: rgbCss(mixRgb([0.25, 0.27, 0.33], [0.8, 0.84, 0.92], d)),
		muted: rgbCss(mixRgb([0.42, 0.45, 0.52], [0.6, 0.66, 0.78], d)),
		line: rgbCss(mixRgb([0.11, 0.12, 0.2], [0.75, 0.82, 1], d), 0.1 + 0.04 * d),
		soft: rgbCss(mixRgb([0.11, 0.2, 0.45], [0.6, 0.75, 1], d), 0.06 + 0.04 * d),
	};
}

export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
