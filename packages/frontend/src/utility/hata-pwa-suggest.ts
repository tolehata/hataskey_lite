/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-26 キャンバス PwaSuggestPC / PwaSuggestMobile・版 190): PWA で使うことをすすめるお知らせ。
// 出す相手：ログインしていて、PWA（ホーム画面・デスクトップのアプリ）で開いていない人だけ。
// 「あとで」は14日後にもう一度だけ、「今後この案内を表示しない」「既にPWAをご利用中ですか？」はもう出さない（端末ごと）。

import { shallowRef } from 'vue';

export type HataPwaPlatform = 'desktop' | 'ios' | 'android';
export type HataPwaChoice = 'install' | 'later' | 'never' | 'already';
export type HataPwaState = {
	hidden?: 'never' | 'already' | 'installed';
	snoozeUntil?: number;
	laters?: number;
};
export type HataPwaInstallPrompt = Event & {
	prompt: () => Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export const HATA_PWA_STORAGE_KEY = 'hata:pwaSuggest';
export const HATA_PWA_LATER_DAYS = 14;
const DAY_MS = 86_400_000;

export function detectHataPwaPlatform(userAgent: string, maxTouchPoints: number): HataPwaPlatform {
	// iPadOS の Safari は Mac と名乗るので、タッチの点の数で見分ける
	if (/iPad|iPhone|iPod/u.test(userAgent) || (/Macintosh/u.test(userAgent) && maxTouchPoints > 1)) return 'ios';
	if (/Android/u.test(userAgent)) return 'android';
	return 'desktop';
}

/** インストールしたアプリとして開いているか（この表示の形は、インストールしたときにしか当たらない）。 */
export function isHataPwaStandalone(win: { matchMedia?: Window['matchMedia']; navigator: Navigator }): boolean {
	if ((win.navigator as Navigator & { standalone?: boolean }).standalone === true) return true;
	return ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'].some(mode => win.matchMedia?.(`(display-mode: ${mode})`).matches === true);
}

export function normalizeHataPwaState(value: unknown): HataPwaState {
	if (value == null || typeof value !== 'object' || Array.isArray(value)) return {};
	const raw = value as Record<string, unknown>;
	const state: HataPwaState = {};
	if (raw.hidden === 'never' || raw.hidden === 'already' || raw.hidden === 'installed') state.hidden = raw.hidden;
	if (typeof raw.snoozeUntil === 'number' && Number.isFinite(raw.snoozeUntil)) state.snoozeUntil = raw.snoozeUntil;
	if (typeof raw.laters === 'number' && Number.isInteger(raw.laters) && raw.laters >= 0) state.laters = raw.laters;
	return state;
}

export function readHataPwaState(storage: StorageLike): HataPwaState {
	try {
		const text = storage.getItem(HATA_PWA_STORAGE_KEY);
		return text == null ? {} : normalizeHataPwaState(JSON.parse(text));
	} catch {
		return {};
	}
}

export function writeHataPwaState(storage: StorageLike, state: HataPwaState): void {
	try { storage.setItem(HATA_PWA_STORAGE_KEY, JSON.stringify(state)); } catch { /* 覚えられない端末では、次の起動でまた出るだけ */ }
}

export function shouldSuggestHataPwa(state: HataPwaState, now: number): boolean {
	if (state.hidden != null) return false;
	return state.snoozeUntil == null || now >= state.snoozeUntil;
}

/** 選んだボタンのあとの記録。「あとで」は2回目でやめる（14日後に「もう一度だけ」）。 */
export function nextHataPwaState(state: HataPwaState, choice: HataPwaChoice, now: number, outcome?: 'accepted' | 'dismissed'): HataPwaState {
	if (choice === 'never') return { hidden: 'never' };
	if (choice === 'already') return { hidden: 'already' };
	if (choice === 'install' && outcome === 'accepted') return { hidden: 'installed' };
	const laters = (state.laters ?? 0) + 1;
	if (laters >= 2) return { hidden: 'never', laters };
	return { snoozeUntil: now + HATA_PWA_LATER_DAYS * DAY_MS, laters };
}

/**
 * どの形で出すか。iPhone・iPad は手順だけ（インストールのボタンが無い）。
 * PC は、ブラウザがインストールを出せるときは「インストールする」、出せないときは手順だけ。
 * Android は、ブラウザがインストールを出せるときだけ出す（出せないブラウザの手順はモックに無い）。
 */
export function hataPwaOffer(platform: HataPwaPlatform, hasPrompt: boolean): { canInstall: boolean } | null {
	if (platform === 'ios') return { canInstall: false };
	if (platform === 'android') return hasPrompt ? { canInstall: true } : null;
	return { canInstall: hasPrompt };
}

/** ブラウザのインストールの合図。起動のすぐあとに来るので、早めに受け取っておく。 */
export const hataPwaInstallPrompt = shallowRef<HataPwaInstallPrompt | null>(null);

/**
 * インストールの合図を受け取る。出さない人（「今後表示しない」など）のときは、ブラウザ自身の案内を止めない。
 */
export function captureHataPwaInstallPrompt(win: Window, storage: StorageLike, now: () => number = Date.now): void {
	win.addEventListener('beforeinstallprompt', event => {
		if (!shouldSuggestHataPwa(readHataPwaState(storage), now())) return;
		event.preventDefault();
		hataPwaInstallPrompt.value = event as HataPwaInstallPrompt;
	});
	win.addEventListener('appinstalled', () => {
		hataPwaInstallPrompt.value = null;
		writeHataPwaState(storage, { hidden: 'installed' });
	});
}
