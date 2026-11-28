/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { POST_LONG_PRESS_MS, postLongPressTipSeen, usePostLongPress } from '@/utility/hata-post-submit.js';

function pointer(target: HTMLElement, x = 10, y = 10): PointerEvent {
	return { button: 0, clientX: x, clientY: y, currentTarget: target } as unknown as PointerEvent;
}

describe('usePostLongPress', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		postLongPressTipSeen.value = false;
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	test('holding still opens the menu, marks the tip seen, and swallows the following click', () => {
		const button = window.document.createElement('button');
		const opened: HTMLElement[] = [];
		const press = usePostLongPress(target => opened.push(target));

		press.onPointerDown(pointer(button));
		vi.advanceTimersByTime(POST_LONG_PRESS_MS - 1);
		expect(opened).toHaveLength(0);
		vi.advanceTimersByTime(1);
		expect(opened).toEqual([button]);
		expect(postLongPressTipSeen.value).toBe(true);

		press.onPointerUp();
		expect(press.consumeClick()).toBe(true);
		// 次のふつうのタップは投稿に進む
		expect(press.consumeClick()).toBe(false);
	});

	test('a short tap posts and leaves the tip alone', () => {
		const button = window.document.createElement('button');
		const opened: HTMLElement[] = [];
		const press = usePostLongPress(target => opened.push(target));

		press.onPointerDown(pointer(button));
		vi.advanceTimersByTime(120);
		press.onPointerUp();
		vi.advanceTimersByTime(POST_LONG_PRESS_MS);
		expect(opened).toHaveLength(0);
		expect(press.consumeClick()).toBe(false);
		expect(postLongPressTipSeen.value).toBe(false);
	});

	test('moving the finger more than 10px cancels the long press', () => {
		const button = window.document.createElement('button');
		const opened: HTMLElement[] = [];
		const press = usePostLongPress(target => opened.push(target));

		press.onPointerDown(pointer(button, 10, 10));
		press.onPointerMove(pointer(button, 10, 21));
		vi.advanceTimersByTime(POST_LONG_PRESS_MS * 2);
		expect(opened).toHaveLength(0);
		expect(press.consumeClick()).toBe(false);
	});
});
