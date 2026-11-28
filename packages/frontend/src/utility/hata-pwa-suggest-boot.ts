/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-26): PWA のおすすめを、ログインして画面が落ち着いたあとに1回だけ出す（起動のたびに判定）。
// ほかの窓（更新の案内など）が開いている間は待ち、起動直後の案内の待ち行列の後ろに並ぶ。

import { defineAsyncComponent } from 'vue';
import { host } from '@@/js/config.js';
import { popup, popups } from '@/os.js';
import { instance } from '@/instance.js';
import { enqueueHataDialog } from '@/utility/hata-dialog-queue.js';
import { waitForQuietPopups } from '@/utility/hata-notice.js';
import {
	captureHataPwaInstallPrompt,
	detectHataPwaPlatform,
	hataPwaInstallPrompt,
	hataPwaOffer,
	isHataPwaStandalone,
	nextHataPwaState,
	readHataPwaState,
	shouldSuggestHataPwa,
	writeHataPwaState,
} from '@/utility/hata-pwa-suggest.js';
import type { HataPwaChoice } from '@/utility/hata-pwa-suggest.js';

/** 起動から待つ時間（画面が落ち着くまで）・ほかの窓が閉じてから待つ時間・待つのをあきらめる時間 */
export const HATA_PWA_TIMING = { settleMs: 6000, quietMs: 2500, giveUpMs: 90_000 } as const;
/** 認可・共有・埋め込みなど、途中の画面では出さない */
const SKIP_PATH = /^\/(?:miauth|auth|oauth|share|embed|install-extentions|signup-complete)(?:\/|$)/u;

function deviceStorage(): Storage | null {
	try { return window.localStorage; } catch { return null; }
}

export function startHataPwaSuggest(): void {
	const storage = deviceStorage();
	if (storage == null || isHataPwaStandalone(window)) return;
	captureHataPwaInstallPrompt(window, storage);
	if (!shouldSuggestHataPwa(readHataPwaState(storage), Date.now())) return;
	window.setTimeout(() => { void offerHataPwa(storage); }, HATA_PWA_TIMING.settleMs);
}

async function offerHataPwa(storage: Storage): Promise<void> {
	if (SKIP_PATH.test(window.location.pathname)) return;
	if (!await waitForQuietPopups(popups, HATA_PWA_TIMING.quietMs, HATA_PWA_TIMING.giveUpMs)) return;
	if (!shouldSuggestHataPwa(readHataPwaState(storage), Date.now())) return;
	const platform = detectHataPwaPlatform(window.navigator.userAgent, window.navigator.maxTouchPoints ?? 0);
	const offer = hataPwaOffer(platform, hataPwaInstallPrompt.value != null);
	if (offer == null) return;
	enqueueHataDialog(() => new Promise<void>(resolve => {
		const { dispose } = popup(defineAsyncComponent(() => import('@/components/hata-notice/HataPwaSuggest.vue')), {
			platform,
			canInstall: offer.canInstall,
			serverName: instance.name || host,
			serverIconUrl: instance.iconUrl || '/favicon.ico',
		}, {
			choose: (choice: HataPwaChoice) => { applyHataPwaChoice(storage, choice); },
			closed: () => { dispose(); resolve(); },
		});
	}));
}

/**
 * 選んだボタンを端末に覚える。「インストールする」はブラウザのインストールの窓を出す
 * （押した操作の中で呼ぶ必要があるので、ここは同期のまま prompt() まで進める）。
 */
export function applyHataPwaChoice(storage: Pick<Storage, 'getItem' | 'setItem'>, choice: HataPwaChoice): void {
	const prompt = hataPwaInstallPrompt.value;
	if (choice === 'install' && prompt != null) {
		// 合図は1回しか使えない
		hataPwaInstallPrompt.value = null;
		void prompt.prompt()
			.then(() => prompt.userChoice)
			.then(result => { writeHataPwaState(storage, nextHataPwaState(readHataPwaState(storage), 'install', Date.now(), result.outcome)); })
			.catch(() => { writeHataPwaState(storage, nextHataPwaState(readHataPwaState(storage), 'later', Date.now())); });
		return;
	}
	// インストールを出せないときの「わかった」は「あとで」と同じ（結果の無い 'install' は nextHataPwaState が「あとで」として数える）
	writeHataPwaState(storage, nextHataPwaState(readHataPwaState(storage), choice, Date.now()));
}
