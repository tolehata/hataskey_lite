/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import WelcomeMenuBody from './WelcomeMenuBody.vue';

// Happy DOM cannot measure or play CSS/WAAPI frames. Give layout measurements
// and animation completion independent controls, including delayed old results.
class ControlledAnimation {
	active = true;
	settleOnCancel = true;
	readonly finished: Promise<void>;
	readonly frame: Record<string, string>;
	private resolveFinished!: () => void;
	private rejectFinished!: (reason: Error) => void;
	readonly cancel = vi.fn(() => {
		this.active = false;
		if (this.settleOnCancel) this.rejectFinished(new Error('Animation cancelled'));
	});

	constructor(readonly element: HTMLElement, readonly frames: Keyframe[], readonly options: KeyframeAnimationOptions) {
		this.frame = Object.fromEntries(Object.entries(frames[0]).map(([key, value]) => [key, String(value)]));
		this.finished = new Promise<void>((resolve, reject) => { this.resolveFinished = resolve; this.rejectFinished = reject; });
	}

	sample(frame: { height?: number; opacity?: number; transform?: string }) {
		if (frame.height !== undefined) this.frame.height = `${frame.height}px`;
		if (frame.opacity !== undefined) this.frame.opacity = String(frame.opacity);
		if (frame.transform !== undefined) this.frame.transform = frame.transform;
	}

	finish() { this.active = false; this.resolveFinished(); }
}

class ControlledResizeObserver implements ResizeObserver {
	readonly observe = vi.fn();
	readonly unobserve = vi.fn();
	readonly disconnect = vi.fn();
	constructor(private readonly callback: ResizeObserverCallback) { observers.push(this); }
	measure() { this.callback([], this); }
}

const animations: ControlledAnimation[] = [];
const observers: ControlledResizeObserver[] = [];
const cleanups: (() => void)[] = [];
let animateDescriptor: PropertyDescriptor | undefined;

function currentAnimation(element: HTMLElement, property: string) {
	return animations.findLast(animation => animation.element === element && animation.active && property in animation.frame);
}

function contentHeight(element: HTMLElement) {
	const content = element.matches('.peek-menu-content') ? element : element.querySelector<HTMLElement>('.peek-menu-content');
	return Number(content?.firstElementChild?.getAttribute('data-height') ?? 0);
}

beforeEach(() => {
	animations.length = 0;
	observers.length = 0;
	animateDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
	Object.defineProperty(HTMLElement.prototype, 'animate', {
		configurable: true,
		value(this: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
			const animation = new ControlledAnimation(this, frames, options);
			animations.push(animation);
			return animation;
		},
	});
	vi.stubGlobal('ResizeObserver', ControlledResizeObserver);
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
		const current = currentAnimation(this, 'height');
		const height = current ? Number.parseFloat(current.frame.height)
			: this.matches('.peek-menu-content') || this.style.height === 'auto' ? contentHeight(this) : Number.parseFloat(this.style.height) || 0;
		return new DOMRect(0, 0, 220, height);
	});
	vi.stubGlobal('getComputedStyle', (element: HTMLElement) => ({
		opacity: currentAnimation(element, 'opacity')?.frame.opacity ?? element.style.opacity ?? '0',
		transform: currentAnimation(element, 'transform')?.frame.transform ?? element.style.transform ?? 'none',
	}));
});

afterEach(async () => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	for (const animation of animations) animation.finish();
	await flush();
	if (animateDescriptor) Object.defineProperty(HTMLElement.prototype, 'animate', animateDescriptor);
	else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

async function flush() {
	for (let index = 0; index < 5; index++) { await Promise.resolve(); await nextTick(); }
}

async function mount(initial: { open?: boolean; motion?: boolean; height?: number } = {}) {
	const state = reactive({ open: false, panel: 'menu', motion: true, height: 240, ...initial });
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp(defineComponent({ setup: () => () => h(WelcomeMenuBody, {
		open: state.open, panel: state.panel, motion: state.motion,
	}, { default: () => h('div', { 'data-height': state.height }, [h('button', state.panel === 'menu' ? 'ツール' : '戻る')]) }) }));
	app.mount(container);
	let disposed = false;
	const unmount = () => { if (!disposed) { disposed = true; app.unmount(); container.remove(); } };
	cleanups.push(unmount);
	await flush();
	const viewport = container.querySelector<HTMLElement>('.peek-menu-body')!;
	const content = container.querySelector<HTMLElement>('.peek-menu-content')!;
	const observer = observers.at(-1)!;
	return { state, viewport, content, observer, unmount };
}

function pair(viewport: HTMLElement, content: HTMLElement) {
	const height = animations.findLast(animation => animation.element === viewport)!;
	const body = animations.findLast(animation => animation.element === content)!;
	expect(height).toBeDefined();
	expect(body).toBeDefined();
	return { height, body };
}

async function finishPair(viewport: HTMLElement, content: HTMLElement) {
	const { height, body } = pair(viewport, content);
	height.finish(); body.finish();
	await flush();
}

describe('Welcome menu body transitions', () => {
	test('opens, changes submenu height and closes while retaining content behind the inert boundary', async () => {
		const { state, viewport, content } = await mount();
		expect(viewport.style.height).toBe('0px');
		expect(viewport.inert).toBe(true);
		expect(viewport.getAttribute('aria-hidden')).toBe('true');
		expect(content.textContent).toBe('ツール');
		state.open = true;
		await flush();
		expect(viewport.inert).toBe(false);
		expect(viewport.getAttribute('aria-hidden')).toBe('false');
		expect(pair(viewport, content).height.frames).toEqual([{ height: '0px' }, { height: '240px' }]);
		expect(pair(viewport, content).height.options.duration).toBe(220);
		await finishPair(viewport, content);
		expect(viewport.getBoundingClientRect().height).toBe(240);
		expect(content.style.opacity).toBe('1');
		state.panel = 'tools'; state.height = 120;
		await flush();
		expect(pair(viewport, content).height.frames).toEqual([{ height: '240px' }, { height: '120px' }]);
		expect(content.textContent).toBe('戻る');
		await finishPair(viewport, content);
		state.open = false;
		await flush();
		expect(viewport.inert).toBe(true);
		expect(viewport.getAttribute('aria-hidden')).toBe('true');
		expect(content.textContent).toBe('戻る');
		expect(pair(viewport, content).height.frames).toEqual([{ height: '120px' }, { height: '0px' }]);
		expect(pair(viewport, content).height.options.duration).toBe(180);
		await finishPair(viewport, content);
		expect(viewport.style.height).toBe('0px');
		expect(content.style.opacity).toBe('0');
	});

	test('rapid reversal starts from the displayed height and opacity rather than either endpoint', async () => {
		const { state, viewport, content } = await mount();
		state.open = true; await flush();
		const opening = pair(viewport, content);
		opening.height.sample({ height: 96 });
		opening.body.sample({ opacity: .4, transform: 'matrix(1, 0, 0, 1, 0, -2)' });
		state.open = false; await flush();
		const closing = pair(viewport, content);
		expect(opening.height.cancel).toHaveBeenCalledOnce();
		expect(closing.height.frames[0]).toEqual({ height: '96px' });
		expect(closing.body.frames[0]).toMatchObject({ opacity: '0.4', transform: 'matrix(1, 0, 0, 1, 0, -2)' });
		closing.height.sample({ height: 55 }); closing.body.sample({ opacity: .25 });
		state.open = true; await flush();
		const reopened = pair(viewport, content);
		expect(closing.height.cancel).toHaveBeenCalledOnce();
		expect(reopened.height.frames).toEqual([{ height: '55px' }, { height: '240px' }]);
		expect(reopened.body.frames[0].opacity).toBe('0.25');
		expect(viewport.style.height).toBe('240px');
		await finishPair(viewport, content);
		expect(viewport.getBoundingClientRect().height).toBe(240);
	});

	test('late finished promises from a cancelled transition cannot settle or cancel a newer one', async () => {
		const { state, viewport, content } = await mount();
		state.open = true; await flush();
		const original = pair(viewport, content);
		original.height.settleOnCancel = false; original.body.settleOnCancel = false;
		original.height.sample({ height: 80 });
		state.open = false; await flush();
		pair(viewport, content).height.sample({ height: 35 });
		state.open = true; await flush();
		const latest = pair(viewport, content);
		original.height.finish(); original.body.finish();
		await flush();
		expect(latest.height.cancel).not.toHaveBeenCalled();
		expect(latest.body.cancel).not.toHaveBeenCalled();
		expect(viewport.style.height).toBe('240px');
		expect(viewport.inert).toBe(false);
		await finishPair(viewport, content);
		expect(viewport.getBoundingClientRect().height).toBe(240);
	});

	test('content resize updates the target, ignores repeated measurements and supports hidden resize', async () => {
		const { state, viewport, content, observer } = await mount({ open: true });
		expect(observer.observe).toHaveBeenCalledWith(content);
		state.height = 310; await flush();
		observer.measure(); await flush();
		expect(pair(viewport, content).height.frames).toEqual([{ height: '240px' }, { height: '310px' }]);
		const count = animations.length;
		observer.measure(); await flush();
		expect(animations).toHaveLength(count);
		pair(viewport, content).height.sample({ height: 270 });
		state.height = 360; await flush();
		observer.measure(); await flush();
		expect(pair(viewport, content).height.frames).toEqual([{ height: '270px' }, { height: '360px' }]);
		await finishPair(viewport, content);
		expect(viewport.getBoundingClientRect().height).toBe(360);
		state.open = false; await flush(); await finishPair(viewport, content);
		const closedCount = animations.length;
		state.height = 180; await flush();
		observer.measure(); await flush();
		expect(animations).toHaveLength(closedCount);
		expect(viewport.style.height).toBe('0px');
		state.open = true; await flush();
		expect(pair(viewport, content).height.frames.at(-1)).toEqual({ height: '180px' });
	});

	test('the motion gate settles immediately both initially and when disabled mid-transition', async () => {
		const { state, viewport, content } = await mount({ motion: false });
		state.open = true; await flush();
		expect(animations).toHaveLength(0);
		expect(viewport.getBoundingClientRect().height).toBe(240);
		expect(content.style.opacity).toBe('1');
		state.panel = 'documents'; state.height = 150; await flush();
		expect(animations).toHaveLength(0);
		state.open = false; await flush();
		expect(viewport.style.height).toBe('0px');
		state.motion = true; state.open = true; await flush();
		const running = pair(viewport, content);
		running.height.sample({ height: 60 });
		state.motion = false; await flush();
		expect(running.height.cancel).toHaveBeenCalledOnce();
		expect(running.body.cancel).toHaveBeenCalledOnce();
		expect(viewport.getBoundingClientRect().height).toBe(150);
		expect(content.style.opacity).toBe('1');
	});

	test('missing Web Animations support still leaves the menu visible and closable', async () => {
		Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: undefined });
		const { state, viewport, content } = await mount();
		state.open = true; await flush();
		expect(viewport.getBoundingClientRect().height).toBe(240);
		expect(viewport.inert).toBe(false);
		expect(content.style.opacity).toBe('1');
		state.open = false; await flush();
		expect(viewport.style.height).toBe('0px');
		expect(viewport.inert).toBe(true);
		expect(animations).toHaveLength(0);
	});

	test('unmount disconnects observation and cancels effects without reviving on late completion', async () => {
		const { state, viewport, content, observer, unmount } = await mount();
		state.open = true; await flush();
		const running = pair(viewport, content);
		running.height.settleOnCancel = false; running.body.settleOnCancel = false;
		unmount();
		expect(observer.disconnect).toHaveBeenCalledOnce();
		expect(running.height.cancel).toHaveBeenCalledOnce();
		expect(running.body.cancel).toHaveBeenCalledOnce();
		const lastHeight = viewport.style.height;
		const lastOpacity = content.style.opacity;
		const count = animations.length;
		running.height.finish(); running.body.finish();
		observer.measure(); await flush();
		expect(animations).toHaveLength(count);
		expect(viewport.style.height).toBe(lastHeight);
		expect(content.style.opacity).toBe(lastOpacity);
	});
});
