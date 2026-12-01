/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { usesSoftKeyboard } from './soft-keyboard-device.js';

describe('usesSoftKeyboard', () => {
	test('iPhone・iPad（デスクトップ表示も）・Android はソフトウェアキーボードの端末', () => {
		expect(usesSoftKeyboard({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15', maxTouchPoints: 5 })).toBe(true);
		expect(usesSoftKeyboard({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', maxTouchPoints: 5 })).toBe(true);
		expect(usesSoftKeyboard({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36', maxTouchPoints: 5 })).toBe(true);
	});

	test('PC（Windows・Mac）は違う', () => {
		expect(usesSoftKeyboard({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36', maxTouchPoints: 0 })).toBe(false);
		expect(usesSoftKeyboard({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', maxTouchPoints: 0 })).toBe(false);
	});
});
