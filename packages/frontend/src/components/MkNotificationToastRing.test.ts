/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref, shallowRef } from 'vue';
import MkNotificationToastRing from './MkNotificationToastRing.vue';
import type { App } from 'vue';

let app: App | undefined;
let notifyResize: () => void;
const observe = vi.fn();
const disconnect = vi.fn();

beforeEach(() => {
	vi.clearAllMocks();
	vi.stubGlobal('ResizeObserver', class {
		constructor(callback: () => void) { notifyResize = callback; }
		observe = observe;
		disconnect = disconnect;
	});
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	window.document.body.innerHTML = '';
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

function target(width = 360, height = 120) {
	const element = window.document.createElement('div');
	element.style.borderTopLeftRadius = '24px';
	window.document.body.append(element);
	const bounds = vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, width, height));
	// 旗鯖fork(2026-11-27): 輪はレイアウトの大きさ（offsetWidth/offsetHeight）で測る。拡大縮小していないときは見た目の大きさと同じ
	Object.defineProperty(element, 'offsetWidth', { configurable: true, get: () => element.getBoundingClientRect().width });
	Object.defineProperty(element, 'offsetHeight', { configurable: true, get: () => element.getBoundingClientRect().height });
	return { element, bounds };
}

async function mount(element: HTMLElement | null, integrated = true, motion = true) {
	const targetRef = shallowRef(element);
	const elapsed = ref(0);
	const root = window.document.createElement('div');
	window.document.body.append(root);
	app = createApp({ render: () => h(MkNotificationToastRing, { target: targetRef.value, elapsed: elapsed.value, integrated, motion }) });
	app.mount(root);
	await nextTick();
	return { targetRef, elapsed };
}

describe('notification outline visibility and measurement', () => {
	it('starts empty in the navbar and draws as elapsed time advances', async () => {
		const { element } = target();
		const { elapsed } = await mount(element);
		expect(element.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 360 120');
		const paths = [...element.querySelectorAll('path')];
		expect(paths).toHaveLength(2);
		for (const path of paths) {
			expect(path.getAttribute('pathLength')).toBe('1');
			expect(path.getAttribute('stroke-dashoffset')).toBe('1');
		}
		elapsed.value = 2000;
		await nextTick();
		for (const path of paths) expect(path.getAttribute('stroke-dashoffset')).toBe('0.6');
	});

	it('waits for the first full second when motion is disabled', async () => {
		const { element } = target();
		const { elapsed } = await mount(element, true, false);
		elapsed.value = 999;
		await nextTick();
		expect(element.querySelector('path')?.getAttribute('stroke-dashoffset')).toBe('1');
		elapsed.value = 1000;
		await nextTick();
		expect(element.querySelector('path')?.getAttribute('stroke-dashoffset')).toBe('0.8');
	});

	it('recovers zero geometry when a hidden navbar becomes visible', async () => {
		const { element, bounds } = target(0, 0);
		await mount(element);
		expect(element.querySelector('svg')).toBeNull();
		bounds.mockReturnValue(new DOMRect(0, 0, 360, 120));
		notifyResize();
		await nextTick();
		expect(element.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 360 120');
		expect(element.querySelector('svg')?.style.width).toBe('360px');
		expect(element.querySelector('svg')?.style.height).toBe('120px');
		expect(element.querySelector('path')?.getAttribute('d')).toContain('359 24');
	});

	it('tracks the changing outline without stretching an old viewBox', async () => {
		const { element, bounds } = target(300, 60);
		await mount(element);
		bounds.mockReturnValue(new DOMRect(0, 0, 300, 124));
		notifyResize();
		await nextTick();
		const svg = element.querySelector('svg');
		expect(svg?.getAttribute('viewBox')).toBe('0 0 300 124');
		expect(svg?.style.height).toBe('124px');
	});

	it('attaches to a late navbar ref and moves to its replacement without resetting progress', async () => {
		const first = target();
		const second = target(280, 90);
		const { targetRef, elapsed } = await mount(null);
		expect(window.document.querySelector('svg')).toBeNull();
		elapsed.value = 2500;
		targetRef.value = first.element;
		await nextTick();
		expect(first.element.querySelector('path')?.getAttribute('stroke-dashoffset')).toBe('0.5');
		targetRef.value = second.element;
		await nextTick();
		expect(first.element.querySelector('svg')).toBeNull();
		expect(second.element.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 280 90');
		expect(second.element.querySelector('path')?.getAttribute('stroke-dashoffset')).toBe('0.5');
		expect(observe).toHaveBeenLastCalledWith(second.element);
		app?.unmount();
		app = undefined;
		expect(second.element.querySelector('svg')).toBeNull();
		expect(disconnect).toHaveBeenCalled();
	});

	it('starts the floating outline full rather than empty', async () => {
		const { element } = target(300, 80);
		await mount(element, false);
		expect(element.querySelectorAll('path')).toHaveLength(1);
		expect(element.querySelector('path')?.getAttribute('stroke-dashoffset')).toBe('0');
	});

	// 旗鯖fork(2026-11-27 利用者の指摘「モーダルが出ているときに通知が来ると、枠だけ出る・別の場所に出る・枠に沿わない」)
	it('uses the layout size, not a rectangle shrunk by an opening scale animation', async () => {
		const { element } = target(324, 108);
		Object.defineProperty(element, 'offsetWidth', { configurable: true, get: () => 360 });
		Object.defineProperty(element, 'offsetHeight', { configurable: true, get: () => 120 });
		await mount(element);
		expect(element.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 360 120');
	});

	it('positions a static host while the outline is drawn on it, and restores the host afterwards', async () => {
		const { element } = target();
		const other = target(280, 90).element;
		other.style.position = 'absolute';
		const { targetRef } = await mount(element);
		// 位置の指定が無い置き場（HyDialog の .notice）では、輪が別の祖先を基準に画面の左上などへ出ていた
		expect(element.style.position).toBe('relative');
		targetRef.value = other;
		await nextTick();
		await nextTick();
		expect(element.style.position).toBe('');
		// もともと位置の指定がある置き場は変えない
		expect(other.style.position).toBe('absolute');
		// 明示的に static の置き場も同じ（終わったら static に戻す）
		const explicit = target(200, 50).element;
		explicit.style.position = 'static';
		targetRef.value = explicit;
		await nextTick();
		await nextTick();
		expect(explicit.style.position).toBe('relative');
		targetRef.value = element;
		await nextTick();
		await nextTick();
		expect(explicit.style.position).toBe('static');
		expect(element.style.position).toBe('relative');
		app?.unmount();
		app = undefined;
		expect(element.style.position).toBe('');
	});
});
