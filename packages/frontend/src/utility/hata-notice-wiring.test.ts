/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

// ⚠️new URL(..., import.meta.url) は Vite が書き換えるので使わない（CLAUDE.md）。process.cwd() 基準
const read = (path: string) => readFileSync(resolve(process.cwd(), 'src', path), 'utf8');

// 旗鯖fork(2026-11-26): お知らせのつなぎ目（画面に組み込まないと確かめられない所）
describe('お知らせのつなぎ目', () => {
	test('PWA のおすすめは、ログインしている人の起動のときだけ始める', () => {
		const boot = read('boot/main-boot.ts');
		const start = boot.indexOf('startHataPwaSuggest();');
		expect(start).toBeGreaterThan(0);
		// 「if ($i) {」の塊の中（寄付の窓・ソースコードの窓の後ろ）
		const block = boot.lastIndexOf('if ($i) {', start);
		expect(block).toBeGreaterThan(0);
		expect(boot.slice(block, start)).toContain('MkSourceCodeAvailablePopup');
	});

	// 旗鯖fork(lite-14.0b): Hataskey Lite には HataLook が無いので、窓の配色は今のテーマ（--MI_THEME-*）から取る
	test('お知らせの窓は今のテーマの色で塗る（HataLook を読まない）', () => {
		const frame = read('components/hata-notice/HataNoticeFrame.vue');
		for (const name of ['panel', 'panel2', 'line', 'line2', 'text', 'sub', 'muted', 'accent', 'on-accent', 'accent-soft']) {
			expect(frame).toContain(`--hl-${name}: var(--MI_THEME-`);
		}
		for (const file of ['components/hata-notice/HataNoticeFrame.vue', 'components/hata-notice/HataPwaSuggest.vue', 'utility/hata-notice.ts', 'utility/hata-pwa-suggest-boot.ts']) {
			expect(read(file)).not.toMatch(/hata-look|i\/registry|'hatagoes'/);
		}
	});
});
