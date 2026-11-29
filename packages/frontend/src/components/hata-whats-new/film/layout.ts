/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム。横長は PC、縦長はスマホの画面の骨組み（論理座標）。

export type Orientation = 'landscape' | 'portrait';
export type Rect = { x: number; y: number; w: number; h: number };
export type FilmLayout = {
	orientation: Orientation;
	width: number;
	height: number;
	/** 横長：上の見出し。縦長：文字だけのタイトル */
	shell: Rect;
	/** アプリの中身が入る場所 */
	content: Rect;
	/** 縦長だけ：下のバー（≡・検索・ホーム・通知・鉛筆） */
	nav: Rect | null;
	/** 横長だけ：見出しの中のタイムラインのタブ（ホーム・ローカル・グローバル・ハイライト） */
	tabs: Rect | null;
};

const LANDSCAPE: FilmLayout = {
	orientation: 'landscape', width: 1920, height: 1080,
	shell: { x: 48, y: 32, w: 1824, h: 92 },
	content: { x: 48, y: 152, w: 1824, h: 880 },
	nav: null,
	tabs: { x: 640, y: 48, w: 640, h: 60 },
};

const PORTRAIT: FilmLayout = {
	orientation: 'portrait', width: 1080, height: 1920,
	shell: { x: 56, y: 56, w: 968, h: 150 },
	content: { x: 56, y: 236, w: 968, h: 1424 },
	nav: { x: 40, y: 1708, w: 1000, h: 168 },
	tabs: null,
};

export function filmLayout(orientation: Orientation): FilmLayout {
	return orientation === 'landscape' ? LANDSCAPE : PORTRAIT;
}
