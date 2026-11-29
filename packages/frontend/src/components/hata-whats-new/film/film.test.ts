/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム。WebGL2 が無い・文脈が無い・大きさ 0 でも落ちない。
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createQualityMeter, createReleaseFilm, orientationFor } from './film.js';
import { FILM_DURATION } from './timeline.js';
import { FILM_RELEASE } from './scenes/login.js';

type Recorder = { calls: string[]; ctx: CanvasRenderingContext2D };

/**
 * どのメソッドを呼んでも記録だけする 2D の文脈（jsdom には canvas が無い）。globalAlpha への代入も記録する。
 * 本物の canvas が例外を投げる引数（負の半径・範囲外の色の位置）と、NaN・Infinity は invalid: として記録する。
 */
function recorder(): Recorder {
	const calls: string[] = [];
	const store: Record<string | symbol, unknown> = {};
	const gradient = { addColorStop(offset: number) { if (!(offset >= 0 && offset <= 1)) calls.push(`invalid:addColorStop(${offset})`); } };
	const negative = (v: unknown) => typeof v === 'number' ? v < 0 : Array.isArray(v) && v.some(x => typeof x === 'number' && x < 0);
	const ctx = new Proxy(store, {
		get(target, prop) {
			if (prop in target) return target[prop];
			return (...args: unknown[]) => {
				calls.push(String(prop));
				if (prop === 'fillText') calls.push(`text:${String(args[0])}`);
				if (args.some(a => typeof a === 'number' && !Number.isFinite(a))) calls.push(`invalid:${String(prop)}(${args.join(',')})`);
				if ((prop === 'arc' && negative(args[2])) || (prop === 'roundRect' && negative(args[4])) || (prop === 'ellipse' && (negative(args[2]) || negative(args[3])))) calls.push(`invalid:${String(prop)}(${args.join(',')})`);
				return prop === 'measureText' ? { width: 10 * String(args[0] ?? '').length } : gradient;
			};
		},
		set(target, prop, value) { if (prop === 'globalAlpha') calls.push(`globalAlpha=${String(value)}`); target[prop] = value; return true; },
	}) as unknown as CanvasRenderingContext2D;
	return { calls, ctx };
}

/** canvas ごとに別の記録係を返す（[0] が映像の canvas、[1] が UI の層） */
function stubPerCanvas(): Recorder[] {
	const recs: Recorder[] = [];
	const owned = new WeakMap<HTMLCanvasElement, Recorder>();
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, type: string) {
		if (type !== '2d') return null;
		let rec = owned.get(this);
		if (!rec) { rec = recorder(); owned.set(this, rec); recs.push(rec); }
		return rec.ctx;
	} as typeof HTMLCanvasElement.prototype.getContext);
	return recs;
}

function stubContexts(kinds: { twoD: Recorder | null }) {
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, type: string) {
		if (type === '2d') return kinds.twoD?.ctx ?? null;
		return null;
	} as typeof HTMLCanvasElement.prototype.getContext);
}

const settle = () => new Promise(resolve => window.setTimeout(resolve, 0));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('release film', () => {
	test('falls back to the 2D poster when WebGL2 is unavailable', () => {
		const rec = recorder();
		stubContexts({ twoD: rec });
		const film = createReleaseFilm(window.document.createElement('canvas'));
		expect(film.mode).toBe('2d');
		film.resize(400, 225, 1);
		film.renderPoster();
		expect(rec.calls).toContain('fillRect');
		expect(rec.calls).toContain('drawImage');
		film.dispose();
	});

	test('the poster shows the UI at full strength once fonts are ready', async () => {
		vi.stubGlobal('FontFace', undefined);
		const recs = stubPerCanvas();
		const film = createReleaseFilm(window.document.createElement('canvas'));
		film.resize(400, 225, 1);
		film.renderPoster();
		await settle();
		const ui = recs[1];
		const alphas = ui.calls.filter(c => c.startsWith('globalAlpha=')).map(c => Number(c.split('=')[1]));
		expect(alphas.length).toBeGreaterThan(0);
		expect(alphas[0]).toBe(1);
		film.dispose();
	});

	test('the poster spells the name Hataskey Lite with capitals and shows the release', async () => {
		vi.stubGlobal('FontFace', undefined);
		const recs = stubPerCanvas();
		const film = createReleaseFilm(window.document.createElement('canvas'));
		film.resize(400, 225, 1);
		film.renderPoster();
		await settle();
		const texts = recs[1].calls.filter(c => c.startsWith('text:')).map(c => c.slice(5));
		expect(texts).toContain('Hataskey Lite');
		// 版の数字は1文字ずつ描く（光の帯が通る間は同じ文字を2度重ねる）
		const doubled = (c: string) => `${c === '.' ? '\\.' : c}{1,2}`;
		expect(texts.join('')).toMatch(new RegExp([...FILM_RELEASE].map(doubled).join('')));
		expect(texts.filter(s => /hataskey|\blite\b/u.test(s))).toEqual([]);
		film.dispose();
	});

	// 映像は目で確かめられないので、どのコマでも描画が例外を投げず、本物の canvas が拒む引数を渡さないことを、全部のコマで確かめる
	test.each([['landscape', 400, 225], ['portrait', 225, 400]] as const)('every frame of the %s film draws without errors or invalid canvas arguments', async (_, w, h) => {
		vi.stubGlobal('FontFace', undefined);
		const recs = stubPerCanvas();
		const film = createReleaseFilm(window.document.createElement('canvas'));
		film.resize(w, h, 1);
		await settle();
		for (let t = 0; t < FILM_DURATION; t += 0.05) expect(() => film.renderFrame(t), `t=${t.toFixed(2)}`).not.toThrow();
		const invalid = recs.flatMap(r => r.calls.filter(c => c.startsWith('invalid:')));
		expect(invalid.slice(0, 5)).toEqual([]);
		film.dispose();
	});

	test.each([['landscape', 400, 225], ['portrait', 225, 400]] as const)('the %s film shows each story beat at its time', async (_, w, h) => {
		vi.stubGlobal('FontFace', undefined);
		const recs = stubPerCanvas();
		const film = createReleaseFilm(window.document.createElement('canvas'));
		film.resize(w, h, 1);
		await settle();
		const textsAt = (t: number) => {
			const ui = recs[1];
			const from = ui.calls.length;
			film.renderFrame(t);
			return ui.calls.slice(from).filter(c => c.startsWith('text:')).map(c => c.slice(5));
		};
		expect(textsAt(4)).toContain('流れ星、ひとつ見えた！');
		expect(textsAt(7.5)).toContain('話題の流れ');
		expect(textsAt(9.6)).toContain('この時刻へ');
		const suggest = textsAt(14.2);
		expect(suggest).toContain('kirakira');
		expect(suggest).toContain('pikapika');
		expect(textsAt(16.4)).toContain('3');
		expect(textsAt(18.4)).toContain('1');
		expect(textsAt(21.5)).toContain('ログアウト');
		expect(textsAt(27)).toContain('ログイン');
		// どのコマにも、Lite に無い機能の名前は出ない
		const all: string[] = [];
		for (let t = 0; t < FILM_DURATION; t += 0.5) all.push(...textsAt(t));
		expect(all.filter(s => /Hatask(?!ey)|Feed|Hatady|Focus|ToDo|地震/u.test(s))).toEqual([]);
		film.dispose();
	});

	test('asks for WebGL2 without software rendering', () => {
		const asked: unknown[] = [];
		vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, type: string, options?: unknown) {
			if (type === 'webgl2') asked.push(options);
			return null;
		} as typeof HTMLCanvasElement.prototype.getContext);
		createReleaseFilm(window.document.createElement('canvas')).dispose();
		expect(asked).toHaveLength(1);
		expect(asked[0]).toMatchObject({ failIfMajorPerformanceCaveat: true });
	});

	test('draws nothing when no context is available', () => {
		stubContexts({ twoD: null });
		const film = createReleaseFilm(window.document.createElement('canvas'));
		expect(film.mode).toBe('none');
		film.resize(400, 225, 1);
		expect(() => film.renderFrame(3)).not.toThrow();
		film.dispose();
	});

	test('ignores zero-size resizes', () => {
		const rec = recorder();
		stubContexts({ twoD: rec });
		const film = createReleaseFilm(window.document.createElement('canvas'));
		film.resize(0, 0, 2);
		expect(() => film.renderFrame(1)).not.toThrow();
		expect(rec.calls).not.toContain('drawImage');
		film.dispose();
	});

	test('orientation follows the aspect ratio', () => {
		expect(orientationFor(900, 506)).toBe('landscape');
		expect(orientationFor(338, 600)).toBe('portrait');
		expect(orientationFor(90, 100)).toBe('landscape');
		expect(orientationFor(0, 0)).toBe('landscape');
	});

	test('caps the backing store at device pixel ratio 2', () => {
		stubContexts({ twoD: recorder() });
		const canvas = window.document.createElement('canvas');
		const film = createReleaseFilm(canvas);
		film.resize(400, 225, 3);
		expect(canvas.width).toBe(800);
		expect(canvas.height).toBe(450);
		expect(film.orientation).toBe('landscape');
		film.resize(338, 600, 1);
		expect(film.orientation).toBe('portrait');
		film.dispose();
	});

	test('a quality step redraws at once instead of presenting a cleared canvas', async () => {
		vi.stubGlobal('FontFace', undefined);
		const recs = stubPerCanvas();
		const canvas = window.document.createElement('canvas');
		const film = createReleaseFilm(canvas);
		film.resize(400, 225, 1);
		await settle();
		let ms = 0;
		vi.spyOn(performance, 'now').mockImplementation(() => (ms += 20));
		let checked = false;
		for (let i = 0; i < 400 && !checked; i++) {
			const width = canvas.width, before = recs[0].calls.filter(c => c === 'drawImage').length;
			film.renderFrame(i / 30);
			if (canvas.width !== width) {
				expect(recs[0].calls.filter(c => c === 'drawImage').length - before).toBe(2);
				checked = true;
			}
		}
		expect(checked).toBe(true);
		film.dispose();
	});
});

describe('quality meter', () => {
	const run = (meter: ReturnType<typeof createQualityMeter>, seconds: number, cpu: number, interval: number, from = 0) => {
		let drop = false, now = from;
		for (let t = 0; t < seconds * 1000; t += interval) { now += interval; drop = meter.sample(cpu, interval, now) || drop; }
		return { drop, now };
	};

	test('a display capped at 30 fps with light frames never lowers the resolution', () => {
		expect(run(createQualityMeter(), 8, 2, 33.3).drop).toBe(false);
	});

	test('frames that fall from 60 fps to 30 fps for two windows in a row lower it', () => {
		const meter = createQualityMeter();
		const first = run(meter, 2.5, 2, 16.7);
		expect(first.drop).toBe(false);
		expect(run(meter, 4.5, 2, 33.3, first.now).drop).toBe(true);
	});

	test('one slow window alone does not lower it', () => {
		const meter = createQualityMeter();
		const a = run(meter, 2.5, 2, 16.7);
		const b = run(meter, 2.1, 2, 40, a.now);
		expect(run(meter, 4, 2, 16.7, b.now).drop).toBe(false);
	});

	test('heavy CPU frames for two windows lower it', () => {
		expect(run(createQualityMeter(), 4.5, 25, 33.3).drop).toBe(true);
	});
});
