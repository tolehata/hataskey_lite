/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム。描画の道具は、フォントやアイコンが無くても止まらない。
import { afterEach, describe, expect, test, vi } from 'vitest';
import { drawIcon, loadFilmFonts, resolveIcons } from './kit.js';
import { filmLayout } from './layout.js';
import type { Rect } from './layout.js';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function mockContext() {
	const calls: string[] = [];
	const record = (name: string) => () => { calls.push(name); };
	return { calls, ctx: { save: record('save'), restore: record('restore'), beginPath: record('beginPath'), arc: record('arc'), fill: record('fill'), fillText: record('fillText'), set fillStyle(_: string) {}, set font(_: string) {}, set textAlign(_: string) {}, set textBaseline(_: string) {} } as unknown as CanvasRenderingContext2D };
}

describe('film kit', () => {
	test('fonts resolve after a timeout even when loading never settles', async () => {
		vi.useFakeTimers();
		const added: unknown[] = [];
		vi.stubGlobal('FontFace', class { load() { return new Promise(() => {}); } });
		Object.defineProperty(window.document, 'fonts', { configurable: true, value: { add: (face: unknown) => added.push(face) } });
		let settled = false;
		const loading = loadFilmFonts(2000).then(() => { settled = true; });
		await vi.advanceTimersByTimeAsync(1999);
		expect(settled).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		await loading;
		expect(settled).toBe(true);
		// Righteous、Zen Kaku（和文・欧文）、Zen Maru（和文・欧文）。和文と欧文は文字の範囲で分ける（新着の release-fonts.scss と同じ自前配信のフォント）。
		expect(added.length).toBe(5);
	});

	test('fonts resolve at once where the font API is missing', async () => {
		vi.stubGlobal('FontFace', undefined);
		await expect(loadFilmFonts(2000)).resolves.toBeUndefined();
	});

	test('icons missing from the page are skipped and still draw a placeholder', () => {
		const icons = resolveIcons();
		expect(icons.size).toBe(0);
		const { ctx, calls } = mockContext();
		expect(() => drawIcon(ctx, icons, 'check', 10, 10, 24, '#000')).not.toThrow();
		expect(calls).toContain('arc');
		expect(calls).not.toContain('fillText');
	});

	test('layouts stay inside their canvas', () => {
		for (const orientation of ['landscape', 'portrait'] as const) {
			const L = filmLayout(orientation);
			expect([L.width, L.height]).toEqual(orientation === 'landscape' ? [1920, 1080] : [1080, 1920]);
			const rects = [L.shell, L.content, L.nav, L.tabs].filter((r): r is Rect => r != null);
			for (const r of rects) {
				expect(r.x).toBeGreaterThanOrEqual(0);
				expect(r.y).toBeGreaterThanOrEqual(0);
				expect(r.x + r.w).toBeLessThanOrEqual(L.width);
				expect(r.y + r.h).toBeLessThanOrEqual(L.height);
			}
			if (orientation === 'landscape') { expect(L.nav).toBeNull(); expect(L.tabs).not.toBeNull(); } else { expect(L.nav).not.toBeNull(); expect(L.tabs).toBeNull(); }
		}
	});
});
