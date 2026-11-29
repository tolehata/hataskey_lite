/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム本体。UI の層（2D）と空（WebGL）を束ね、時刻 t の1コマを描く。
// WebGL2 が無いときは 2D だけで描く（静止画に使う）。重い端末では解像度を自動で下げる。
import { FILM_POSTER_TIME, filmState } from './timeline.js';
import { rgbCss, skyAt } from './palette.js';
import { filmLayout } from './layout.js';
import { loadFilmFonts, loadIconFont, resolveIcons } from './kit.js';
import { drawUiLayer } from './ui-layer.js';
import { createGlComposite } from './gl-composite.js';
import type { FilmIcons } from './kit.js';
import type { Orientation } from './layout.js';
import type { GlComposite } from './gl-composite.js';

export type ReleaseFilm = {
	renderFrame(t: number): void;
	renderPoster(): void;
	resize(cssWidth: number, cssHeight: number, dpr: number): void;
	readonly orientation: Orientation;
	readonly mode: 'gl' | '2d' | 'none';
	dispose(): void;
};

export type ReleaseFilmOptions = {
	/** false なら WebGL を試さず 2D で描く（コンテキストを失った後の作り直しに使う） */
	preferGl?: boolean;
	/** WebGL のコンテキストを失ったときに1度だけ呼ぶ */
	onLost?: () => void;
};

export function orientationFor(width: number, height: number): Orientation {
	return height > 0 && width / height < 0.9 ? 'portrait' : 'landscape';
}

const MAX_DPR = 2;
const UI_FADE_MS = 600;

/**
 * 解像度を下げるかどうかの判定。2秒ごとの窓で、CPU の描画時間かフレームの間隔が重い窓が2回続いたら下げる。
 * フレームの間隔は「これまでで一番速かった窓」と比べる（30fps に抑えた端末を重いと誤解しない）。
 * WebGL の重さは GPU 側に出て CPU の計測には現れないので、間隔も見る。
 */
export function createQualityMeter(options: { windowMs?: number; slowCpuMs?: number; slowGapFactor?: number; minSlowGapMs?: number } = {}) {
	const windowMs = options.windowMs ?? 2000, slowCpu = options.slowCpuMs ?? 20;
	const factor = options.slowGapFactor ?? 1.5, minSlowGap = options.minSlowGapMs ?? 24;
	let start = -1, cpu = 0, frames = 0, gaps = 0, gapCount = 0, bestGap = Infinity, slowRun = 0;
	return {
		/** 1コマごとに呼ぶ。下げるべきときだけ true */
		sample(cpuMs: number, intervalMs: number, now: number): boolean {
			if (start < 0) start = now;
			cpu += cpuMs; frames++;
			if (intervalMs > 0 && intervalMs < 1000) { gaps += intervalMs; gapCount++; }
			if (now - start < windowMs) return false;
			const avgCpu = cpu / frames, avgGap = gapCount ? gaps / gapCount : 0;
			start = now; cpu = 0; frames = 0; gaps = 0; gapCount = 0;
			const slow = avgCpu > slowCpu || (avgGap > minSlowGap && avgGap > bestGap * factor);
			if (avgGap > 0) bestGap = Math.min(bestGap, avgGap);
			slowRun = slow ? slowRun + 1 : 0;
			if (slowRun < 2) return false;
			slowRun = 0;
			return true;
		},
	};
}

export function createReleaseFilm(canvas: HTMLCanvasElement, options: ReleaseFilmOptions = {}): ReleaseFilm {
	const doc = canvas.ownerDocument;
	let gl: GlComposite | null = options.preferGl === false ? null : createGlComposite(canvas);
	const ctx2d = gl ? null : canvas.getContext('2d');
	const ui = doc.createElement('canvas');
	const uctx = ui.getContext('2d');
	let mode: ReleaseFilm['mode'] = uctx == null ? 'none' : gl ? 'gl' : ctx2d ? '2d' : 'none';
	let cssW = 0, cssH = 0, dpr = 1, quality = 1;
	let orientation: Orientation = 'landscape';
	let icons: FilmIcons = new Map();
	let readyAt: number | null = null;
	let lastT: number | null = null;
	let posterShown = false;
	let disposed = false, lostReported = false;
	let meter: ReturnType<typeof createQualityMeter> | null = null;
	let lastCall = 0;

	/** 大きさが変わったら true（canvas は消えているので、呼んだ側で描き直す） */
	function applySize(): boolean {
		const bw = Math.round(cssW * dpr * quality), bh = Math.round(cssH * dpr * quality);
		if (bw <= 0 || bh <= 0) return false;
		let changed = false;
		if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; changed = true; }
		if (ui.width !== bw || ui.height !== bh) { ui.width = bw; ui.height = bh; }
		gl?.resize(bw, bh);
		return changed;
	}

	function draw2d(ctx: CanvasRenderingContext2D, t: number): void {
		const sky = skyAt(t), s = filmState(t);
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
		g.addColorStop(0, rgbCss(sky.top)); g.addColorStop(1, rgbCss(sky.bottom));
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		// オーロラの代わりの、黄緑と青のにじみ
		for (const [x, y, color] of [[0.28, 0.32, '181,232,83'], [0.72, 0.22, '58,134,255']] as const) {
			const r = ctx.createRadialGradient(canvas.width * x, canvas.height * y, 0, canvas.width * x, canvas.height * y, canvas.width * 0.5);
			r.addColorStop(0, `rgba(${color},${0.18 + 0.22 * sky.aurora * sky.night})`); r.addColorStop(1, `rgba(${color},0)`);
			ctx.fillStyle = r;
			ctx.fillRect(0, 0, canvas.width, canvas.height);
		}
		ctx.globalAlpha = 1 - s.dissolve;
		ctx.drawImage(ui, 0, 0);
		ctx.globalAlpha = 1;
	}

	function draw(t: number): void {
		if (disposed || mode === 'none' || uctx == null || canvas.width === 0 || canvas.height === 0) return;
		const L = filmLayout(orientation);
		const s = filmState(t), sky = skyAt(t);
		uctx.setTransform(1, 0, 0, 1, 0, 0);
		uctx.clearRect(0, 0, ui.width, ui.height);
		if (readyAt != null) {
			uctx.globalAlpha = Math.max(0, Math.min(1, (performance.now() - readyAt) / UI_FADE_MS));
			uctx.setTransform(ui.width / L.width, 0, 0, ui.height / L.height, 0, 0);
			drawUiLayer(uctx, s, sky, L, icons);
			uctx.globalAlpha = 1;
		}
		if (gl) {
			if (gl.lost) {
				mode = 'none';
				gl = null;
				if (!lostReported) { lostReported = true; options.onLost?.(); }
				return;
			}
			gl.render(ui, sky, s, t);
		} else if (ctx2d) {
			draw2d(ctx2d, t);
		}
	}

	void loadFilmFonts()
		.then(() => { icons = resolveIcons(); return loadIconFont(icons); })
		.then(() => {
			if (disposed) return;
			// 静止画のときはもう描き直されないので、フェードせず最初から濃く出す
			readyAt = performance.now() - (posterShown ? UI_FADE_MS : 0);
			// 読み込み中の重いコマで解像度を下げないよう、測るのはここから
			meter = createQualityMeter();
			if (lastT != null) draw(lastT);
		});

	return {
		get orientation() { return orientation; },
		get mode() { return mode; },
		resize(width, height, ratio) {
			cssW = Math.max(0, width); cssH = Math.max(0, height);
			dpr = Math.min(MAX_DPR, ratio > 0 ? ratio : 1);
			orientation = orientationFor(cssW, cssH);
			applySize();
		},
		renderFrame(t) {
			lastT = t;
			posterShown = false;
			if (cssW <= 0 || cssH <= 0) return;
			const start = performance.now();
			const interval = lastCall ? start - lastCall : 0;
			lastCall = start;
			draw(t);
			if (meter?.sample(performance.now() - start, interval, start) && quality > 0.5) {
				quality = quality > 0.75 ? 0.75 : 0.5;
				// 大きさを変えると canvas が消えるので、同じコマのうちに描き直す（黒いコマを出さない）
				if (applySize()) draw(t);
			}
		},
		renderPoster() {
			lastT = FILM_POSTER_TIME;
			posterShown = true;
			lastCall = 0;
			if (cssW <= 0 || cssH <= 0) return;
			draw(FILM_POSTER_TIME);
		},
		dispose() {
			disposed = true;
			gl?.dispose();
			gl = null;
			ui.width = 0; ui.height = 0;
		},
	};
}
