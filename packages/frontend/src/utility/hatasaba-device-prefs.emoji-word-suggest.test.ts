/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';

afterEach(() => {
	window.localStorage.clear();
	vi.resetModules();
});

describe('絵文字の提案：スマホでも出す（端末ごと）', () => {
	test('未設定なら true', async () => {
		const prefs = await import('@/utility/hatasaba-device-prefs.js');
		expect(prefs.emojiWordSuggestTouchEnabled.value).toBe(true);
	});

	test('false にすると ref と端末の保存の両方に残る', async () => {
		const prefs = await import('@/utility/hatasaba-device-prefs.js');
		const { miLocalStorage } = await import('@/local-storage.js');
		prefs.setEmojiWordSuggestTouchEnabled(false);
		expect(prefs.emojiWordSuggestTouchEnabled.value).toBe(false);
		expect(miLocalStorage.getItem('hataEmojiWordSuggestTouch')).toBe('false');
	});
});
