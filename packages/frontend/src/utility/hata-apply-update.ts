/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey fork(2026-11-30 利用者の指示): 更新したあとの「キャッシュをクリアしますか？」をやめ、新しい版を検知したら
// 「現在新バージョンを適用中です。お待ちください」の案内を出してキャッシュを消し、再読み込みする。
// 更新のお祝い（MkUpdated / MkMigrated）は、再読み込みのあと（キャッシュを消し終わってから）出す。
// その目印を端末に残しておく（hataUpdateCelebrate）。お祝いを閉じたら消す。

import { version } from '@@/js/config.js';
import { miLocalStorage } from '@/local-storage.js';

export const HATA_UPDATE_APPLYING_TEXT = '現在新バージョンを適用中です。お待ちください';

/**
 * 再読み込みが続けて起きないための間隔（ms）。この間に一度キャッシュを消していたら、もう消さずにお祝いだけ出す
 * （再読み込みのあとに古い版が返ってきても、消す→読み込む→消す…を繰り返さない）
 */
export const HATA_UPDATE_REAPPLY_GUARD_MS = 2 * 60 * 1000;

export type HataUpdateKind = 'updated' | 'migrated';

export type HataUpdateCelebrate = { kind: HataUpdateKind; version: string; at: number };

export function readHataUpdateCelebrate(): HataUpdateCelebrate | null {
	const raw = miLocalStorage.getItem('hataUpdateCelebrate');
	if (raw == null) return null;
	try {
		const value = JSON.parse(raw) as Partial<HataUpdateCelebrate>;
		if ((value.kind !== 'updated' && value.kind !== 'migrated') || typeof value.version !== 'string' || typeof value.at !== 'number') return null;
		return { kind: value.kind, version: value.version, at: value.at };
	} catch {
		return null;
	}
}

export function clearHataUpdateCelebrate(): void {
	miLocalStorage.removeItem('hataUpdateCelebrate');
}

/** いまキャッシュを消して再読み込みしてよいか（直前に消したばかりなら false） */
export function shouldApplyHataUpdate(now = Date.now()): boolean {
	const last = readHataUpdateCelebrate();
	return last == null || now - last.at >= HATA_UPDATE_REAPPLY_GUARD_MS || now < last.at;
}

/**
 * 新しい版を適用する。お祝いの目印を残してから、案内つきでキャッシュを消して再読み込みする。
 * 再読み込みが直前に起きていたら消さずに false を返す（呼んだ側はそのままお祝いを出す）。
 */
export async function applyHataUpdate(kind: HataUpdateKind, clear: (options: { waitingText: string }) => Promise<void>, now = Date.now()): Promise<boolean> {
	const reapply = shouldApplyHataUpdate(now);
	miLocalStorage.setItem('hataUpdateCelebrate', JSON.stringify({ kind, version, at: now } satisfies HataUpdateCelebrate));
	// 古い版へ戻ったとき（migrated）は lastVersion を common が書かないので、ここで合わせる（書かないと毎回「戻った」になる）
	if (kind === 'migrated') miLocalStorage.setItem('lastVersion', version);
	if (!reapply) return false;
	await clear({ waitingText: HATA_UPDATE_APPLYING_TEXT });
	return true;
}
