/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルムの枠。時計・表示の条件・後片付けを確かめる。
import { createApp, h, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import ReleaseFilm from './ReleaseFilm.vue';
import type { App } from 'vue';

const film = vi.hoisted(() => ({ renderFrame: vi.fn(), renderPoster: vi.fn(), resize: vi.fn(), dispose: vi.fn(), orientation: 'landscape', mode: 'gl' as 'gl' | '2d' | 'none' }));
const useRealFilm = vi.hoisted(() => ({ value: false }));
vi.mock('./film/film.js', async importOriginal => {
	const real = await importOriginal<typeof import('./film/film.js')>();
	return {
		...real,
		createReleaseFilm: (...args: Parameters<typeof real.createReleaseFilm>) => useRealFilm.value ? real.createReleaseFilm(...args) : film,
	};
});

let app: App | undefined, host: HTMLDivElement;
let frames: Map<number, FrameRequestCallback>, nextId: number;
let observers: ResizeObserverCallback[];
let size: { w: number; h: number };
const errors: string[] = [];

async function flush() { for (let i = 0; i < 6; i++) await nextTick(); }

function mount(props: { active: boolean; motion: boolean }) {
	const state = reactive({ ...props });
	app = createApp({ render: () => h(ReleaseFilm, state) });
	app.config.errorHandler = error => errors.push(String(error));
	app.config.warnHandler = warning => errors.push(warning);
	app.mount(host);
	return state;
}

beforeEach(() => {
	frames = new Map(); nextId = 1; observers = []; size = { w: 900, h: 506 }; errors.length = 0;
	useRealFilm.value = false;
	film.mode = 'gl';
	Object.values(film).forEach(v => typeof v === 'function' && (v as ReturnType<typeof vi.fn>).mockClear());
	vi.stubGlobal('requestAnimationFrame', vi.fn((cb: FrameRequestCallback) => { const id = nextId++; frames.set(id, cb); return id; }));
	vi.stubGlobal('cancelAnimationFrame', vi.fn((id: number) => { frames.delete(id); }));
	vi.stubGlobal('ResizeObserver', class { constructor(cb: ResizeObserverCallback) { observers.push(cb); } observe() {} disconnect() {} });
	vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => size.w);
	vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => size.h);
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
	host = window.document.createElement('div'); window.document.body.append(host);
});

afterEach(async () => {
	app?.unmount(); app = undefined; await flush(); host.remove();
	vi.restoreAllMocks(); vi.unstubAllGlobals();
	expect(errors).toEqual([]);
});

describe('release film frame', () => {
	test('mounts without canvas support', async () => {
		useRealFilm.value = true;
		mount({ active: true, motion: true });
		await flush();
		expect(host.querySelector('[data-release-film] canvas')).not.toBeNull();
	});

	test('stays still when motion is off', async () => {
		mount({ active: true, motion: false });
		await flush();
		expect(requestAnimationFrame).not.toHaveBeenCalled();
		expect(film.renderPoster).toHaveBeenCalled();
	});

	test('without WebGL the film stays still instead of animating in 2D', async () => {
		film.mode = '2d';
		mount({ active: true, motion: true });
		await flush();
		expect(requestAnimationFrame).not.toHaveBeenCalled();
		expect(film.renderPoster).toHaveBeenCalled();
	});

	test('pausing keeps the current frame instead of jumping to the poster', async () => {
		const state = mount({ active: true, motion: true });
		await flush();
		film.renderPoster.mockClear(); film.renderFrame.mockClear();
		state.active = false;
		await flush();
		expect(film.renderPoster).not.toHaveBeenCalled();
		expect(film.renderFrame).toHaveBeenCalledTimes(1);
		state.motion = false;
		await flush();
		expect(film.renderPoster).toHaveBeenCalled();
	});

	test('a resize while playing redraws at once', async () => {
		mount({ active: true, motion: true });
		await flush();
		film.renderFrame.mockClear();
		size = { w: 700, h: 394 };
		observers.forEach(cb => cb([], {} as ResizeObserver));
		await flush();
		expect(film.renderFrame).toHaveBeenCalled();
		expect(film.renderPoster).not.toHaveBeenCalled();
	});

	test('stops the clock and disposes the film when the page changes or the modal closes', async () => {
		const state = mount({ active: true, motion: true });
		await flush();
		expect(frames.size).toBe(1);
		state.active = false;
		await flush();
		expect(frames.size).toBe(0);
		state.active = true;
		await flush();
		expect(frames.size).toBe(1);
		app?.unmount(); app = undefined; await flush();
		expect(frames.size).toBe(0);
		expect(film.dispose).toHaveBeenCalledTimes(1);
	});

	test('orientation follows the stage aspect ratio', async () => {
		mount({ active: false, motion: true });
		await flush();
		const root = host.querySelector('[data-release-film]');
		expect(root?.getAttribute('data-orientation')).toBe('landscape');
		size = { w: 338, h: 600 };
		observers.forEach(cb => cb([], {} as ResizeObserver));
		await flush();
		expect(root?.getAttribute('data-orientation')).toBe('portrait');
		expect(film.resize).toHaveBeenLastCalledWith(338, 600, expect.any(Number));
	});
});
