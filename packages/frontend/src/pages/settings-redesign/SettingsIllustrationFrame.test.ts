/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, h, nextTick } from 'vue';
import { expect, test, vi } from 'vitest';
import SettingsIllustrationFrame from './SettingsIllustrationFrame.vue';

test('shrinks the whole scene inside its frame and restores it after resizing', async () => {
	let resize: ResizeObserverCallback | undefined;
	const disconnect = vi.fn();
	vi.stubGlobal('ResizeObserver', class {
		constructor(callback: ResizeObserverCallback) { resize = callback; }
		observe() {}
		disconnect = disconnect;
	});
	const container = window.document.createElement('div');
	const app = createApp({ render: () => h(SettingsIllustrationFrame, { width: 120, height: 68 }, () => h('span', 'scene')) });
	window.document.body.append(container);
	try {
		app.mount(container);
		for (const width of [60, 120, 0, 96]) {
			resize?.([{ contentRect: { width } } as ResizeObserverEntry], {} as ResizeObserver);
			await nextTick();
			const canvas = container.firstElementChild?.firstElementChild as HTMLElement;
			expect(canvas.style.transform).toBe(`scale(${width / 120})`);
			expect(canvas.style.width).toBe('120px');
			expect(canvas.style.height).toBe('68px');
		}
	} finally {
		app.unmount();
		container.remove();
		vi.unstubAllGlobals();
	}
	expect(disconnect).toHaveBeenCalledTimes(1);
});
