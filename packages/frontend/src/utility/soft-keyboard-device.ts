/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey fork(2026-11-29 利用者の指示): ソフトウェアキーボードで入力する端末（iPhone・iPad・Android）か。
// 入力欄をキーボードの上へ出す直し（focus-editable.ts）と、なぞりが文書へ抜けるのを止める直し（keyboard-pan-guard.ts）で使う。
// deviceKind は使わない（選んだ画面の型であって、利用者が上書きできるため）。

import { isIOSDevice } from './viewport-inset.js';

export type SoftKeyboardDevice = Pick<Navigator, 'userAgent' | 'maxTouchPoints'>;

export function usesSoftKeyboard(device: SoftKeyboardDevice = navigator): boolean {
	return isIOSDevice(device) || /Android/i.test(device.userAgent);
}
