/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルムの時計。輪のように戻り、止まっている間・裏にある間は時刻を進めない。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFilmClock } from './clock.js';

let frames: Map<number, FrameRequestCallback>, nextId: number;

function step(ms: number, stamp: { now: number }) {
	stamp.now += ms;
	const pending = [...frames.entries()];
	frames.clear();
	for (const [, cb] of pending) cb(stamp.now);
}

beforeEach(() => {
	frames = new Map(); nextId = 1;
	vi.stubGlobal('requestAnimationFrame', vi.fn((cb: FrameRequestCallback) => { const id = nextId++; frames.set(id, cb); return id; }));
	vi.stubGlobal('cancelAnimationFrame', vi.fn((id: number) => { frames.delete(id); }));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('film clock', () => {
	test('advances with frames and wraps at the duration', () => {
		const seen: number[] = [];
		const clock = createFilmClock({ duration: 30, onFrame: t => seen.push(t) });
		const stamp = { now: 1000 };
		clock.play();
		step(0, stamp);
		expect(clock.time).toBe(0);
		for (let i = 0; i < 31; i++) step(1000, stamp);
		expect(clock.time).toBeCloseTo(1);
		expect(Math.max(...seen)).toBeLessThan(30);
		clock.destroy();
	});

	test('does not count the time it was paused or hidden', () => {
		const clock = createFilmClock({ duration: 30, onFrame: () => {} });
		const stamp = { now: 0 };
		clock.play(); step(0, stamp); step(500, stamp);
		expect(clock.time).toBeCloseTo(0.5);
		clock.pause();
		expect(frames.size).toBe(0);
		stamp.now += 10_000;
		clock.play(); step(0, stamp); step(500, stamp);
		expect(clock.time).toBeCloseTo(1);
		clock.setVisible(false);
		expect(frames.size).toBe(0);
		stamp.now += 10_000;
		clock.setVisible(true); step(0, stamp); step(250, stamp);
		expect(clock.time).toBeCloseTo(1.25);
		clock.destroy();
		expect(frames.size).toBe(0);
		expect(clock.playing).toBe(false);
	});

	test('seek wraps into the loop and draws that frame', () => {
		const onFrame = vi.fn();
		const clock = createFilmClock({ duration: 30, onFrame });
		clock.seek(31);
		expect(clock.time).toBeCloseTo(1);
		clock.seek(-1);
		expect(clock.time).toBeCloseTo(29);
		expect(onFrame).toHaveBeenCalledTimes(2);
	});
});
