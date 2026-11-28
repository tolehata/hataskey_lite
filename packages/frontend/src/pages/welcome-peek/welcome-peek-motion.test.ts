/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { computeSink, createWelcomePalette, createWelcomeTokens, getWelcomePhase, mountWelcomeWaves } from './welcome-peek-motion.js';
import { renderWelcomeGlow } from './welcome-peek-glow.js';
import type { WelcomeGlowScene } from './welcome-peek-glow.js';
import type { WelcomePhase } from './welcome-peek-motion.js';

describe('welcome time and colors', () => {
	test.each([
		[0, 'midnight'], [4, 'midnight'], [5, 'morning'], [9, 'morning'],
		[10, 'day'], [15, 'day'], [16, 'evening'], [18, 'evening'], [19, 'night'], [23, 'night'],
	])('uses the supplied time boundary at %s:00', (hour, phase) => {
		expect(getWelcomePhase(hour as number)).toBe(phase);
	});

	test('uses the approved light and dark bases without sharing palette arrays', () => {
		const day = createWelcomePalette('day', '#000');
		expect(day.base).toEqual([250, 251, 253]);
		expect(createWelcomePalette('morning', '#000').base).toEqual(day.base);
		expect(createWelcomePalette('evening', '#000').base).toEqual(day.base);
		expect(createWelcomePalette('night', '#000').base).toEqual([12, 17, 30]);
		expect(createWelcomePalette('midnight', '#000').base).toEqual([12, 17, 30]);
		day.base[0] = 1;
		expect(createWelcomePalette('day', '#000').base[0]).toBe(250);
		expect(createWelcomePalette('day', '#abc')).toEqual(createWelcomePalette('day', '#aabbcc'));
		expect(createWelcomePalette('day', 'invalid')).toEqual(createWelcomePalette('day', '#6ba5e3'));
		for (const phase of ['morning', 'day', 'evening', 'night', 'midnight'] as const) {
			expect(createWelcomePalette(phase, '#f00').lights).not.toEqual(createWelcomePalette(phase, '#00f').lights);
		}
	});

	test('keeps the light and dark glass colors, including shorthand accents', () => {
		const day = createWelcomeTokens('day', '#abc');
		const night = createWelcomeTokens('night', '#abc');
		expect(day['--hk-accent']).toBe('rgb(170,187,204)');
		expect(day['--hk-glass']).toBe('rgba(255,255,255,.62)');
		expect(day['--hk-onAccent']).toBe('#ffffff');
		expect(night['--hk-glass']).toBe('rgba(16,18,28,.58)');
		expect(night['--hk-onAccent']).toBe('#10131f');
		expect(createWelcomeTokens('day', 'red; background: url(invalid)')).toEqual(createWelcomeTokens('day', '#6ba5e3'));
	});
});

describe('welcome soft light', () => {
	test.each(['day', 'night'] as const)('keeps %s color movement continuous and a paused frame deterministic', phase => {
		const width = 96, height = 60, palette = createWelcomePalette(phase, '#6ba5e3');
		const render = (seconds: number) => {
			const pixels = new Float64Array(width * height * 4);
			renderWelcomeGlow(pixels, width, height, seconds, palette);
			return pixels;
		};
		let maximumChange = 0;
		for (const seconds of [0, 30, 90, 300]) {
			const current = render(seconds), next = render(seconds + 1 / 30);
			for (let index = 0; index < current.length; index++) {
				expect(Number.isFinite(current[index])).toBe(true);
				maximumChange = Math.max(maximumChange, Math.abs(next[index] - current[index]));
			}
		}
		expect(maximumChange).toBeLessThan(0.08);
		const still = render(30);
		expect(render(30)).toEqual(still);
		expect(render(0).some((value, index) => Math.abs(value - still[index]) > 1)).toBe(true);
	});
});

describe('welcome note sink', () => {
	test('leaves a card above the sink intact and removes a card fully below it', () => {
		expect(computeSink(600, 800, 120)).toEqual({ opacity: 1, translate: 0, scale: 1 });
		expect(computeSink(900, 800, 120)).toEqual({ opacity: 0, translate: 36, scale: 0.84 });
	});

	test('moves and fades the same card farther when the expanded sheet raises the edge', () => {
		const collapsed = computeSink(760, 800, 120);
		const expanded = computeSink(760, 720, 120);
		expect(expanded.opacity).toBeLessThan(collapsed.opacity);
		expect(expanded.translate).toBeGreaterThan(collapsed.translate);
		expect(expanded.scale).toBeLessThan(collapsed.scale);
		expect(computeSink(818, 800, 120)).toEqual({ opacity: 0.75, translate: 9, scale: 0.92 });
	});
});

const observers: TestResizeObserver[] = [];
class TestResizeObserver implements ResizeObserver {
	observe = vi.fn();
	unobserve = vi.fn();
	disconnect = vi.fn();
	constructor(private readonly callback: ResizeObserverCallback) { observers.push(this); }
	measure() { this.callback([], this); }
}

const controllers = new Set<{ destroy: () => void }>();
let pending: Map<number, FrameRequestCallback>;
let nextFrame: number;
let timestamp: number;
let hidden: boolean;

function advance(milliseconds = 16) {
	timestamp += milliseconds;
	const callbacks = [...pending.values()];
	pending.clear();
	callbacks.forEach(callback => callback(timestamp));
}

type CanvasFailure = 'context-null' | 'context-throws' | 'initial-draw' | 'initial-resize';

function fixture(toneElement?: HTMLElement, failure?: CanvasFailure) {
	const canvas = window.document.createElement('canvas');
	let width = 1280, height = 800;
	Object.defineProperties(canvas, {
		clientWidth: { get: () => width },
		clientHeight: { get: () => height },
	});
	vi.spyOn(canvas, 'getBoundingClientRect').mockImplementation(() => new DOMRect(100, 50, width, height));
	const context = {
		createImageData: vi.fn((w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })),
		putImageData: vi.fn((_bitmap: ImageData) => {}),
		getImageData: vi.fn(() => ({ data: new Uint8ClampedArray([255, 255, 255, 255]) })),
	};
	const getContext = vi.spyOn(canvas, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
	if (failure === 'context-null') getContext.mockReturnValue(null);
	if (failure === 'context-throws') getContext.mockImplementation(() => { throw new Error('Canvas access unavailable'); });
	if (failure === 'initial-draw') context.putImageData.mockImplementation(() => { throw new Error('Canvas drawing unavailable'); });
	if (failure === 'initial-resize') context.createImageData.mockImplementation(() => { throw new Error('Canvas transform unavailable'); });
	let moving = true, reduced = false;
	let phase: WelcomePhase = 'day';
	let scene: WelcomeGlowScene = 'login';
	const onFrame = vi.fn(), onTone = vi.fn();
	const waves = mountWelcomeWaves(canvas, { phase: () => phase, accent: () => '#6ba5e3', scene: () => scene, motion: () => moving, reducedMotion: () => reduced, onFrame, onTone, toneElement: () => toneElement ?? null });
	controllers.add(waves);
	return {
		canvas, context, getContext, waves, onFrame, onTone,
		pixels() { return context.putImageData.mock.calls.at(-1)![0].data.slice(); },
		scene(value: WelcomeGlowScene) { scene = value; waves.refresh(); },
		pause() { moving = false; waves.refresh(); },
		resume() { moving = true; waves.refresh(); },
		reduce() { reduced = true; waves.refresh(); },
		resize(w: number, h: number) { width = w; height = h; observers.at(-1)!.measure(); },
		phase(value: WelcomePhase) { phase = value; waves.refresh(); },
	};
}

beforeEach(() => {
	pending = new Map(); nextFrame = 0; timestamp = 0; hidden = false;
	observers.length = 0;
	vi.stubGlobal('ResizeObserver', TestResizeObserver);
	vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { pending.set(++nextFrame, callback); return nextFrame; });
	vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { pending.delete(id); });
	vi.spyOn(window.document, 'hidden', 'get').mockImplementation(() => hidden);
	vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(3);
});

afterEach(() => {
	for (const controller of controllers) controller.destroy();
	controllers.clear();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('welcome canvas lifecycle', () => {
	test('blends a selected panel palette and reverses from the displayed frame', () => {
		const result = fixture();
		result.pause();
		for (let i = 0; i < 200 && pending.size; i++) advance();
		const login = result.pixels();
		const distance = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.reduce((sum, value, index) => sum + Math.abs(value - b[index]), 0);
		result.scene('apps');
		expect(result.pixels()).toEqual(login);
		for (let i = 0; i < 10; i++) advance();
		const midway = result.pixels();
		expect(distance(midway, login)).toBeGreaterThan(0);
		result.scene('login');
		expect(result.pixels()).toEqual(midway);
		for (let i = 0; i < 8; i++) advance();
		expect(distance(result.pixels(), login)).toBeLessThan(distance(midway, login));
		for (let i = 0; i < 200 && pending.size; i++) advance();
		expect(pending.size).toBe(0);
		result.reduce();
		result.scene('apps');
		const apps = result.pixels();
		expect(distance(apps, login)).toBeGreaterThan(distance(midway, login));
		advance();
		expect(pending.size).toBe(0);
		result.scene('login');
		expect(result.pixels()).toEqual(login);
	});

	test('bounds the gradient bitmap independently of device pixel ratio and reuses its buffer', () => {
		const result = fixture();
		expect(result.context.putImageData).toHaveBeenCalledOnce();
		expect(result.canvas.width).toBe(220);
		expect(result.canvas.height).toBe(138);
		expect(result.context.createImageData).toHaveBeenCalledOnce();
		advance(); advance(); advance(40);
		expect(result.context.createImageData).toHaveBeenCalledOnce();
		expect(result.context.putImageData.mock.calls.length).toBeGreaterThan(1);
		result.resize(390, 844);
		expect(result.canvas.width).toBe(104);
		expect(result.canvas.height).toBe(225);
		result.resize(320, 2400);
		expect(result.canvas.height).toBe(440);
		expect(result.onTone).toHaveBeenCalledWith('#141414');
	});

	test.each([
		[1920, 800, new DOMRect(136, 795, 110, 35), [4, 85, 13, 5]],
		[390, 844, new DOMRect(112, 872, 100, 14), [3, 219, 27, 4]],
	] as const)('samples beneath the left credit at %ipx', (width, height, bounds, expected) => {
		const credit = window.document.createElement('div');
		vi.spyOn(credit, 'getBoundingClientRect').mockReturnValue(bounds);
		const result = fixture(credit);
		result.resize(width, height);
		expect(result.context.getImageData).toHaveBeenLastCalledWith(...expected);
	});

	test('pauses smoothly, stops scheduling frames and resumes from the same clock', () => {
		const result = fixture();
		advance(); advance();
		const beforePause = result.onFrame.mock.calls.at(-1)![0];
		result.pause();
		advance();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBeGreaterThan(beforePause);
		for (let index = 0; index < 200 && pending.size; index++) advance();
		expect(pending.size).toBe(0);
		const stopped = result.onFrame.mock.calls.at(-1)![0];
		advance(60_000);
		result.resume(); advance();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBe(stopped);
		advance();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBeGreaterThan(stopped);
		expect(result.onFrame.mock.calls.at(-1)![0] - stopped).toBeLessThan(16);
	});

	test('reduced motion stops immediately but continues to repaint a new time palette', () => {
		const result = fixture();
		advance(); advance();
		const stopped = result.onFrame.mock.calls.at(-1)![0];
		result.reduce(); advance();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBe(stopped);
		expect(pending.size).toBe(0);
		const before = result.context.putImageData.mock.calls.length;
		result.phase('midnight'); advance();
		expect(result.context.putImageData.mock.calls.length).toBeGreaterThan(before);
		expect(result.onFrame.mock.calls.at(-1)![0]).toBe(stopped);
		expect(pending.size).toBe(0);
	});

	test('suspends a hidden page without advancing by the time spent in the background', () => {
		const result = fixture();
		advance(); advance();
		const before = result.onFrame.mock.calls.at(-1)![0];
		hidden = true;
		window.document.dispatchEvent(new Event('visibilitychange'));
		expect(pending.size).toBe(0);
		advance(60_000);
		hidden = false;
		window.document.dispatchEvent(new Event('visibilitychange'));
		advance();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBe(before);
		advance();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBe(before + 16);
	});

	test('destroy disconnects observers, cancels frames and makes refresh inert', () => {
		const result = fixture();
		expect(pending.size).toBe(1);
		result.waves.destroy();
		expect(observers.at(-1)!.disconnect).toHaveBeenCalledOnce();
		expect(pending.size).toBe(0);
		const painted = result.context.putImageData.mock.calls.length;
		result.waves.refresh();
		window.dispatchEvent(new Event('resize'));
		window.document.dispatchEvent(new Event('visibilitychange'));
		advance();
		expect(result.context.putImageData.mock.calls.length).toBe(painted);
	});
});

describe('welcome canvas failure isolation', () => {
	test.each(['context-null', 'context-throws'] as const)('%s retains the DOM clock, pause, resume, visibility, refresh and destroy', failure => {
		const result = fixture(undefined, failure);
		expect(result.getContext).toHaveBeenCalledOnce();
		expect(result.onFrame).toHaveBeenLastCalledWith(40_000);
		expect(result.onTone).toHaveBeenLastCalledWith('#141414');
		expect(result.context.putImageData).not.toHaveBeenCalled();
		expect(result.canvas.style.visibility).toBe('hidden');
		advance(); advance();
		expect(result.onFrame).toHaveBeenLastCalledWith(40_016);

		result.pause();
		for (let index = 0; index < 200 && pending.size; index++) advance();
		expect(pending.size).toBe(0);
		const stopped = result.onFrame.mock.calls.at(-1)![0];
		advance(60_000); result.resume(); advance();
		expect(result.onFrame).toHaveBeenLastCalledWith(stopped);
		advance();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBeGreaterThan(stopped);

		const beforeHidden = result.onFrame.mock.calls.at(-1)![0];
		hidden = true; window.document.dispatchEvent(new Event('visibilitychange'));
		expect(pending.size).toBe(0);
		const hiddenCalls = result.onFrame.mock.calls.length;
		advance(60_000); result.waves.refresh();
		expect(result.onFrame).toHaveBeenCalledTimes(hiddenCalls);
		hidden = false; window.document.dispatchEvent(new Event('visibilitychange')); advance();
		expect(result.onFrame).toHaveBeenLastCalledWith(beforeHidden);
		advance();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBeGreaterThan(beforeHidden);

		const beforeReduce = result.onFrame.mock.calls.at(-1)![0];
		result.reduce(); advance();
		expect(pending.size).toBe(0);
		expect(result.onFrame).toHaveBeenLastCalledWith(beforeReduce);
		result.phase('midnight'); result.resize(390, 844); advance();
		expect(result.onTone).toHaveBeenLastCalledWith('#ffffff');
		expect(result.onFrame).toHaveBeenLastCalledWith(beforeReduce);
		expect(pending.size).toBe(0);
		expect(result.getContext).toHaveBeenCalledOnce();
		expect(result.context.putImageData).not.toHaveBeenCalled();

		result.waves.destroy();
		expect(observers.at(-1)!.disconnect).toHaveBeenCalledOnce();
		expect(result.canvas.style.visibility).toBe('');
		const destroyedCalls = result.onFrame.mock.calls.length;
		result.waves.refresh(); window.dispatchEvent(new Event('resize')); window.document.dispatchEvent(new Event('visibilitychange')); advance();
		expect(result.onFrame).toHaveBeenCalledTimes(destroyedCalls);
		expect(pending.size).toBe(0);
	});

	test.each(['initial-draw', 'initial-resize'] as const)('%s cannot abort mount and is not retried on frames or refresh', failure => {
		const result = fixture(undefined, failure);
		expect(result.onFrame).toHaveBeenLastCalledWith(40_000);
		const failed = failure === 'initial-draw' ? result.context.putImageData : result.context.createImageData;
		expect(failed).toHaveBeenCalledOnce();
		expect(result.canvas.style.visibility).toBe('hidden');
		advance(); advance();
		result.waves.refresh(); result.resize(390, 844); advance();
		expect(failed).toHaveBeenCalledOnce();
		expect(result.getContext).toHaveBeenCalledOnce();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBeGreaterThan(40_000);
		expect(pending.size).toBe(1);
		result.waves.destroy();
		const calls = result.onFrame.mock.calls.length;
		advance();
		expect(pending.size).toBe(0);
		expect(result.onFrame).toHaveBeenCalledTimes(calls);
	});

	test('a renderer exception during a frame disables drawing without losing the DOM clock', () => {
		const result = fixture();
		advance(); advance();
		const before = result.onFrame.mock.calls.at(-1)![0];
		const draws = result.context.putImageData.mock.calls.length;
		result.context.putImageData.mockImplementation(() => { throw new Error('Drawing became unavailable'); });
		expect(() => advance(40)).not.toThrow();
		expect(result.context.putImageData).toHaveBeenCalledTimes(draws + 1);
		expect(result.canvas.style.visibility).toBe('hidden');
		expect(result.onFrame).toHaveBeenLastCalledWith(before + 40);
		advance(); result.waves.refresh(); result.resize(390, 844); advance();
		expect(result.context.putImageData).toHaveBeenCalledTimes(draws + 1);
		expect(result.getContext).toHaveBeenCalledOnce();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBeGreaterThan(before + 40);
		expect(pending.size).toBe(1);
	});

	test('a denied pixel read is attempted once while drawing and phase contrast continue', () => {
		const result = fixture();
		const reads = result.context.getImageData.mock.calls.length;
		result.context.getImageData.mockImplementation(() => { throw new Error('Pixel reads unavailable'); });
		result.waves.refresh();
		expect(result.context.getImageData).toHaveBeenCalledTimes(reads + 1);
		const draws = result.context.putImageData.mock.calls.length;
		for (let index = 0; index < 30; index++) advance();
		result.phase('midnight'); result.resize(390, 844); advance();
		expect(result.context.getImageData).toHaveBeenCalledTimes(reads + 1);
		expect(result.context.putImageData.mock.calls.length).toBeGreaterThan(draws);
		expect(result.canvas.style.visibility).toBe('');
		expect(result.onFrame.mock.calls.at(-1)![0]).toBeGreaterThan(40_000);
		expect(result.onTone).toHaveBeenLastCalledWith('#ffffff');
	});
});
