/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import { hataNoticeDayKey, waitForQuietPopups } from '@/utility/hata-notice.js';

afterEach(() => { vi.useRealTimers(); });

// 旗鯖fork(2026-11-26): お知らせの窓の共通の小物
describe('お知らせの窓の小物', () => {
	test('ほかの窓が閉じてから決まった時間たったら出す。開き直したら数え直す', async () => {
		vi.useFakeTimers();
		const popups = ref<unknown[]>([{}]);
		let result: boolean | null = null;
		void waitForQuietPopups(popups, 1000, 10_000).then(value => { result = value; });
		await vi.advanceTimersByTimeAsync(3000);
		expect(result).toBeNull();
		popups.value = [];
		await nextTick();
		await vi.advanceTimersByTimeAsync(600);
		popups.value = [{}];
		await nextTick();
		popups.value = [];
		await nextTick();
		await vi.advanceTimersByTimeAsync(999);
		expect(result).toBeNull();
		await vi.advanceTimersByTimeAsync(1);
		expect(result).toBe(true);
	});

	test('静かにならなければあきらめる', async () => {
		vi.useFakeTimers();
		const popups = ref<unknown[]>([{}]);
		let result: boolean | null = null;
		void waitForQuietPopups(popups, 1000, 5000).then(value => { result = value; });
		await vi.advanceTimersByTimeAsync(5000);
		expect(result).toBe(false);
	});

	test('今日の印は端末の日付', () => {
		expect(hataNoticeDayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
	});
});
