/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { version } from '@@/js/config.js';
import { applyHataUpdate, clearHataUpdateCelebrate, HATA_UPDATE_APPLYING_TEXT, HATA_UPDATE_REAPPLY_GUARD_MS, readHataUpdateCelebrate } from './hata-apply-update.js';
import { miLocalStorage } from '@/local-storage.js';

afterEach(() => {
	clearHataUpdateCelebrate();
	miLocalStorage.removeItem('lastVersion');
});

describe('applyHataUpdate', () => {
	test('「適用中です」の案内つきでキャッシュを消し、再読み込みのあとに出すお祝いの目印を残す', async () => {
		const clear = vi.fn(async () => {});
		expect(await applyHataUpdate('updated', clear, 1_000_000)).toBe(true);
		expect(clear).toHaveBeenCalledWith({ waitingText: HATA_UPDATE_APPLYING_TEXT });
		expect(HATA_UPDATE_APPLYING_TEXT).toBe('現在新バージョンを適用中です。お待ちください');
		expect(readHataUpdateCelebrate()).toEqual({ kind: 'updated', version, at: 1_000_000 });
	});

	test('目印はキャッシュを消す前に残す（消している途中で再読み込みされてもお祝いが出る）', async () => {
		let seen: unknown = null;
		await applyHataUpdate('updated', async () => { seen = readHataUpdateCelebrate(); }, 5);
		expect(seen).toEqual({ kind: 'updated', version, at: 5 });
	});

	test('直前に消したばかりなら、もう消さない（消す→読み込む→消す…を繰り返さない）', async () => {
		const clear = vi.fn(async () => {});
		await applyHataUpdate('updated', clear, 1_000_000);
		expect(await applyHataUpdate('migrated', clear, 1_000_000 + HATA_UPDATE_REAPPLY_GUARD_MS - 1)).toBe(false);
		expect(clear).toHaveBeenCalledTimes(1);
		// 間が空けば、また消す
		expect(await applyHataUpdate('updated', clear, 1_000_000 + HATA_UPDATE_REAPPLY_GUARD_MS * 3)).toBe(true);
		expect(clear).toHaveBeenCalledTimes(2);
	});

	test('古い版へ戻ったとき（migrated）は lastVersion をいまの版に合わせる（合わせないと毎回「戻った」になる）', async () => {
		miLocalStorage.setItem('lastVersion', '999.0.0');
		await applyHataUpdate('migrated', async () => {}, 1);
		expect(miLocalStorage.getItem('lastVersion')).toBe(version);
		expect(readHataUpdateCelebrate()?.kind).toBe('migrated');
	});

	test('壊れた目印は無いものとして扱う', () => {
		miLocalStorage.setItem('hataUpdateCelebrate', '{not json');
		expect(readHataUpdateCelebrate()).toBeNull();
		miLocalStorage.setItem('hataUpdateCelebrate', JSON.stringify({ kind: 'other', version: '1', at: 1 }));
		expect(readHataUpdateCelebrate()).toBeNull();
	});
});
