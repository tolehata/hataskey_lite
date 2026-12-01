/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム。時刻 t（0〜30秒）から全部の動きの値を出す。
// ⚠️値はすべて prog の掛け合わせで作る（どこでも連続になる）。継ぎ目の前後はカードが止まり、背景だけが漂う。
// 筋書き：ホームに新しいノートが届く → ハイライトで「話題の流れ」を開く → 投稿フォームで言葉が絵文字に置き換わる
// → 投稿前カウントダウンのあとノートがタイムラインへ → サイドメニューからログアウト → ログイン画面 → ログインしてホームへ。

export const FILM_DURATION = 30;
// 静止画のコマ。ログイン画面が出そろい（heroIn は 25.8 秒で 1）、カーソルが現れる前（26.3 秒から）の時刻にする
export const FILM_POSTER_TIME = 26.2;
export const FILM_CUES = { home: 0, highlights: 5.5, compose: 10.5, send: 15.5, logout: 20.5, login: 24, back: 28 } as const;
export type FilmScene = keyof typeof FILM_CUES;

const sceneOrder = Object.entries(FILM_CUES) as [FilmScene, number][];

export function wrapTime(t: number): number {
	return ((t % FILM_DURATION) + FILM_DURATION) % FILM_DURATION;
}

export function sceneAt(t: number): FilmScene {
	const time = wrapTime(t);
	let scene: FilmScene = 'home';
	for (const [name, start] of sceneOrder) if (time >= start) scene = name;
	return scene;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export const ease = {
	out: (x: number) => 1 - (1 - x) ** 3,
	inOut: (x: number) => x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2,
	pop: (x: number) => { const c = 1.70158; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; },
	linear: (x: number) => x,
};

export function prog(t: number, start: number, end: number, curve: (x: number) => number = ease.out): number {
	const x = clamp01((t - start) / (end - start));
	// 端は曲線に関係なく 0 と 1 ちょうどにする（静止の判定を等号でできるように）。
	return x === 0 ? 0 : x === 1 ? 1 : curve(x);
}

/** 周期30秒（の整数分の1）の波。どの時刻でも 30 秒後と同じ値・同じ速さになる。 */
export function loopWave(t: number, cycles: number, phase = 0): number {
	return Math.sin(2 * Math.PI * cycles * t / FILM_DURATION + phase);
}

export type FilmState = {
	/** 上のタブの位置。0 ホーム・1 ハイライト */
	view: number;
	/** ホームのノートが組み上がる（ログインして戻るとき） */
	homeIn: number;
	/** ホームに新しいノートが届く（1件目・2件目） */
	arrive1: number; arrive2: number;
	/** ハイライト（一日の全景）が組み上がる・時刻の帯の点が伸びる */
	highlightsIn: number; spine: number;
	/** 「話題の流れ」を開く */
	flowOpen: number;
	composeOpen: number; composeType: number;
	/** 打った言葉に合うカスタム絵文字の候補の帯 */
	suggest: number;
	/** 候補を選んで、言葉が絵文字に置き換わる */
	emojiSwap: number;
	/** 投稿ボタン（↑）を押す */
	sendPress: number;
	/** 投稿前カウントダウン。countdownOn はボタンが数字になっている間、countdown は 0→1 で 3・2・1 と数える */
	countdownOn: number; countdown: number;
	/** 送れた（✔） */
	sent: number;
	/** 投稿したノートがタイムラインの一番上へ飛んでいく */
	noteFly: number;
	/** PC：サイドメニューを広げる。スマホ：左から引き出す */
	menuOpen: number;
	/** アカウントのメニュー（プロフィール・アカウントを追加・アカウントを管理・ログアウト） */
	accountMenu: number;
	logoutPress: number; dissolve: number;
	loginIn: number; heroIn: number; heroSweep: number; notesScroll: number; loginPress: number; reveal: number;
	/** 指し示す先の番号（連続値）。0 休み・1 ハイライトのタブ・2 話題の流れ・3 ホームのタブ・4 投稿・5 絵文字の候補・6 「↑」・7 サイドメニュー・8 アカウント・9 ログアウト・10 ログイン */
	cursorPath: number; cursorAlpha: number; tap: number;
	camX: number; camY: number; camZoom: number;
};

export const CURSOR_STOPS = 11;

// UI がすべて光に溶けている間（23.35〜23.45）に、アプリの画面からログイン画面へ中身を差し替える。
const SWAP: [number, number] = [23.35, 23.45];
// ログイン画面がホームの円に覆われ切った直後に、ログイン画面の値を戻す。
const UNSWAP: [number, number] = [29.1, 29.15];

export function filmState(t: number): FilmState {
	const time = wrapTime(t);
	const p = (start: number, end: number, curve?: (x: number) => number) => prog(time, start, end, curve);
	const swap = p(...SWAP), unswap = p(...UNSWAP);
	const login = swap * (1 - unswap);
	// 見えていない間に戻す値（ハイライトを出た後・ログイン画面に覆われている間）。
	const afterHighlights = p(11, 11.4), afterLogin = p(24, 24.4);
	const bump = (rise: number, peak: number, fall: number) => p(rise, peak) - p(peak, fall);
	return {
		view: p(6, 6.6, ease.inOut) - p(10.3, 10.9, ease.inOut),
		homeIn: 1 - swap + p(28.3, 29.2),
		arrive1: p(1.4, 2.1) - afterLogin,
		arrive2: p(3, 3.7) - afterLogin,
		highlightsIn: p(6.2, 7.2) - afterHighlights,
		spine: p(6.5, 7.9, ease.inOut) - afterHighlights,
		flowOpen: p(8.5, 9.1, ease.inOut) - afterHighlights,
		composeOpen: p(12, 12.7) - p(19, 19.6),
		composeType: p(12.8, 13.7, ease.linear) - afterLogin,
		suggest: p(13.55, 13.85) - p(14.6, 14.85),
		emojiSwap: p(14.55, 14.9, ease.inOut) - afterLogin,
		sendPress: bump(15.65, 15.75, 16.05),
		countdownOn: p(15.7, 15.9) - p(18.75, 18.95),
		countdown: p(15.8, 18.8, ease.linear) - afterLogin,
		sent: p(18.8, 19) - afterLogin,
		noteFly: p(19.1, 20.1, ease.inOut) - afterLogin,
		menuOpen: p(20.5, 21) - swap,
		accountMenu: p(21.25, 21.45) - swap,
		logoutPress: bump(21.7, 21.8, 22.1),
		dissolve: p(22.2, 23.2, ease.inOut) - p(23.5, 24.5, ease.inOut),
		loginIn: login,
		heroIn: p(24.6, 25.8) * (1 - unswap),
		heroSweep: p(25.4, 27.4, ease.inOut) * (1 - unswap),
		notesScroll: p(23.4, 29.1, ease.linear) * (1 - unswap),
		loginPress: bump(27.8, 27.9, 28.2),
		reveal: 1 - swap + p(28.1, 29.1, ease.inOut),
		cursorPath: p(4.6, 5.5, ease.inOut) + p(7.4, 8.1, ease.inOut) + p(9.3, 10, ease.inOut) + p(10.9, 11.6, ease.inOut)
			+ p(13.8, 14.3, ease.inOut) + p(14.9, 15.5, ease.inOut) + p(19.5, 20.2, ease.inOut) + p(20.7, 21.1, ease.inOut)
			+ p(21.3, 21.6, ease.inOut) + p(26.6, 27.6, ease.inOut) - (CURSOR_STOPS - 1) * p(29.2, 29.3),
		cursorAlpha: p(4.3, 4.8) - p(22.3, 22.7) + p(26.3, 26.8) - p(28.4, 28.9),
		tap: bump(5.75, 5.85, 6.15) + bump(8.3, 8.4, 8.7) + bump(10.15, 10.25, 10.55) + bump(11.75, 11.85, 12.15) + bump(14.45, 14.55, 14.85)
			+ bump(15.65, 15.75, 16.05) + bump(20.35, 20.45, 20.75) + bump(21.1, 21.2, 21.45) + bump(21.7, 21.8, 22.1) + bump(27.8, 27.9, 28.2),
		camX: 6 * loopWave(time, 1, 0.3),
		camY: 4 * loopWave(time, 2, 1.1),
		// 数えている間だけ少し寄る
		camZoom: 1 + 0.012 * loopWave(time, 1, 2) + 0.05 * (p(15.3, 15.9, ease.inOut) - p(18.9, 19.5, ease.inOut)),
	};
}

/** カウントダウンの数字（3・2・1）と、その数字が出てからの経過（0〜1。数字が大きく入って縮む動きに使う） */
export function countdownDigit(countdown: number, seconds = 3): { digit: number; age: number } {
	const c = clamp01(countdown) * seconds;
	const i = Math.min(seconds - 1, Math.floor(c));
	return { digit: seconds - i, age: c - i };
}
