/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { unisonReload } from '@/utility/unison-reload.js';
import { misskeyApiGet } from '@/utility/misskey-api.js';
import * as os from '@/os.js';
import { miLocalStorage } from '@/local-storage.js';
import { fetchCustomEmojis } from '@/custom-emojis.js';
import { fetchInstance } from '@/instance.js';
import { clearAppliedThemeCache } from '@/theme.js';

// Hataskey fork(2026-11-30): 新しい版の適用（utility/hata-apply-update.ts）では「適用中です」の案内を出す
export async function clearCache(options: { waitingText?: string } = {}) {
	os.waiting(options.waitingText != null ? { text: options.waitingText } : {});
	miLocalStorage.removeItem('instance');
	miLocalStorage.removeItem('instanceCachedAt');
	miLocalStorage.removeItem('emojis');
	miLocalStorage.removeItem('lastEmojisFetchedAt');
	clearAppliedThemeCache();
	await misskeyApiGet('clear-browser-cache', {}).catch(() => {
		// ignore
	});
	// Hataskey fork(2026-11-30): 起動時に自動で消すようになったので、取り直しに失敗しても「適用中」のまま止まらず必ず再読み込みする
	try {
		await fetchInstance(true);
		await fetchCustomEmojis(true);
	} catch (err) {
		console.error('[clear-cache] failed to refetch instance or emojis; reloading anyway', err);
	}
	unisonReload();
}
