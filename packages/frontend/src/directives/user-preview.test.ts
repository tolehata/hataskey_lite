/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, h, nextTick, ref, withDirectives } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ popup: vi.fn() }));
vi.mock('@/os.js', () => ({ popup: mocks.popup }));
vi.mock('@/utility/touch.js', () => ({ isTouchUsing: false }));

import { userPreviewDirective } from './user-preview.js';

const cleanups: (() => void)[] = [];
beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
	mocks.popup.mockReturnValue({ dispose: vi.fn() });
});
afterEach(() => {
	cleanups.splice(0).forEach(cleanup => cleanup());
	vi.useRealTimers();
});

function mount(initialUser: string | null = '@alice') {
	const user = ref(initialUser);
	const host = window.document.createElement('div');
	window.document.body.appendChild(host);
	const app = createApp({ render: () => withDirectives(h('a'), [[userPreviewDirective, user.value]]) });
	app.mount(host);
	const close = () => { app.unmount(); host.remove(); };
	cleanups.push(close);
	return { user, hover: () => host.querySelector('a')!.dispatchEvent(new MouseEvent('mouseover')), close };
}

describe('user preview directive reuse', () => {
	test('closes the previous user popup and opens the updated user from the same element', async () => {
		const view = mount();
		view.hover();
		await vi.advanceTimersByTimeAsync(500);
		expect(mocks.popup.mock.calls[0][1].q).toBe('@alice');
		const showing = mocks.popup.mock.calls[0][1].showing;
		expect(showing.value).toBe(true);
		view.user.value = '@bob';
		await nextTick();
		expect(showing.value).toBe(false);
		view.hover();
		await vi.advanceTimersByTimeAsync(500);
		expect(mocks.popup.mock.calls[1][1].q).toBe('@bob');
	});

	test('removes a pending preview on null and supports enabling the directive again', async () => {
		const view = mount();
		view.hover();
		expect(vi.getTimerCount()).toBeGreaterThan(0);
		view.user.value = null;
		await nextTick();
		expect(vi.getTimerCount()).toBe(0);
		view.hover();
		await vi.advanceTimersByTimeAsync(500);
		expect(mocks.popup).not.toHaveBeenCalled();
		view.user.value = '@carol';
		await nextTick();
		view.hover();
		await vi.advanceTimersByTimeAsync(500);
		expect(mocks.popup.mock.calls[0][1].q).toBe('@carol');
	});

	test('unmount closes an open popup and disposes its timers', async () => {
		const view = mount();
		view.hover();
		await vi.advanceTimersByTimeAsync(500);
		const showing = mocks.popup.mock.calls[0][1].showing;
		expect(vi.getTimerCount()).toBeGreaterThan(0);
		cleanups.pop()!();
		expect(showing.value).toBe(false);
		expect(vi.getTimerCount()).toBe(0);
	});
});
