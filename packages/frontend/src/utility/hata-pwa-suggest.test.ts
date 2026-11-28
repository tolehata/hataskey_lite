/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import {
	HATA_PWA_STORAGE_KEY,
	captureHataPwaInstallPrompt,
	detectHataPwaPlatform,
	hataPwaInstallPrompt,
	hataPwaOffer,
	isHataPwaStandalone,
	nextHataPwaState,
	normalizeHataPwaState,
	readHataPwaState,
	shouldSuggestHataPwa,
	writeHataPwaState,
} from '@/utility/hata-pwa-suggest.js';

vi.mock('@/os.js', () => ({ popup: vi.fn(), popups: { value: [] } }));
vi.mock('@/instance.js', () => ({ instance: { name: '旗鯖', iconUrl: null } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));

const DAY = 86_400_000;

function memoryStorage(initial: Record<string, string> = {}) {
	const data = new Map(Object.entries(initial));
	return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); }, data };
}

afterEach(() => { hataPwaInstallPrompt.value = null; });

// 旗鯖fork(2026-11-26 キャンバス PwaSuggest*): PWA のおすすめ
describe('PWA のおすすめの判定', () => {
	test('端末の見分け：iPhone・iPad（Mac と名乗る iPad も）・Android・それ以外は PC', () => {
		expect(detectHataPwaPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe('ios');
		expect(detectHataPwaPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('ios');
		expect(detectHataPwaPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('desktop');
		expect(detectHataPwaPlatform('Mozilla/5.0 (Linux; Android 15; Pixel 9)', 5)).toBe('android');
		expect(detectHataPwaPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0)).toBe('desktop');
	});

	test('アプリとして開いているときは出さない（表示の形・iOS の standalone）', () => {
		const media = (match: string) => ((query: string) => ({ matches: query === match })) as unknown as Window['matchMedia'];
		expect(isHataPwaStandalone({ matchMedia: media('(display-mode: standalone)'), navigator: {} as Navigator })).toBe(true);
		expect(isHataPwaStandalone({ matchMedia: media('(display-mode: window-controls-overlay)'), navigator: {} as Navigator })).toBe(true);
		expect(isHataPwaStandalone({ matchMedia: media('(display-mode: browser)'), navigator: { standalone: true } as unknown as Navigator })).toBe(true);
		expect(isHataPwaStandalone({ matchMedia: media('(display-mode: browser)'), navigator: {} as Navigator })).toBe(false);
	});

	test('「あとで」は14日後にもう一度だけ。2回目の「あとで」でやめる', () => {
		const now = Date.UTC(2026, 10, 26);
		const first = nextHataPwaState({}, 'later', now);
		expect(first).toEqual({ snoozeUntil: now + 14 * DAY, laters: 1 });
		expect(shouldSuggestHataPwa(first, now + 14 * DAY - 1)).toBe(false);
		expect(shouldSuggestHataPwa(first, now + 14 * DAY)).toBe(true);
		const second = nextHataPwaState(first, 'later', now + 14 * DAY);
		expect(second.hidden).toBe('never');
		expect(shouldSuggestHataPwa(second, now + 400 * DAY)).toBe(false);
	});

	test('「今後表示しない」「既にPWA」「インストールした」はもう出さない。インストールを断ったら「あとで」と同じ', () => {
		const now = 1_000;
		expect(nextHataPwaState({}, 'never', now)).toEqual({ hidden: 'never' });
		expect(nextHataPwaState({}, 'already', now)).toEqual({ hidden: 'already' });
		expect(nextHataPwaState({}, 'install', now, 'accepted')).toEqual({ hidden: 'installed' });
		expect(nextHataPwaState({}, 'install', now, 'dismissed')).toEqual({ snoozeUntil: now + 14 * DAY, laters: 1 });
		for (const hidden of ['never', 'already', 'installed'] as const) expect(shouldSuggestHataPwa({ hidden }, now)).toBe(false);
	});

	test('出す形：iPhone は手順だけ・PC はインストールを出せるかで切り替え・Android は出せるときだけ', () => {
		expect(hataPwaOffer('ios', false)).toEqual({ canInstall: false });
		expect(hataPwaOffer('desktop', true)).toEqual({ canInstall: true });
		expect(hataPwaOffer('desktop', false)).toEqual({ canInstall: false });
		expect(hataPwaOffer('android', true)).toEqual({ canInstall: true });
		expect(hataPwaOffer('android', false)).toBeNull();
	});

	test('端末の記録：壊れた値は空として読み、知らない値は捨てる', () => {
		expect(readHataPwaState(memoryStorage({ [HATA_PWA_STORAGE_KEY]: '{oops' }))).toEqual({});
		expect(normalizeHataPwaState({ hidden: 'maybe', snoozeUntil: 'soon', laters: -1 })).toEqual({});
		const storage = memoryStorage();
		writeHataPwaState(storage, { snoozeUntil: 5, laters: 1 });
		expect(readHataPwaState(storage)).toEqual({ snoozeUntil: 5, laters: 1 });
		const throwing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
		expect(readHataPwaState(throwing)).toEqual({});
		expect(() => writeHataPwaState(throwing, { hidden: 'never' })).not.toThrow();
	});

	test('インストールの合図は、出す人のときだけ受け取ってブラウザの案内を止める', () => {
		const target = new EventTarget() as unknown as Window;
		const storage = memoryStorage();
		captureHataPwaInstallPrompt(target, storage, () => 0);
		const offered = new Event('beforeinstallprompt', { cancelable: true });
		target.dispatchEvent(offered);
		expect(offered.defaultPrevented).toBe(true);
		expect(hataPwaInstallPrompt.value).toBe(offered);

		hataPwaInstallPrompt.value = null;
		writeHataPwaState(storage, { hidden: 'never' });
		const declined = new Event('beforeinstallprompt', { cancelable: true });
		target.dispatchEvent(declined);
		expect(declined.defaultPrevented).toBe(false);
		expect(hataPwaInstallPrompt.value).toBeNull();

		target.dispatchEvent(new Event('appinstalled'));
		expect(readHataPwaState(storage)).toEqual({ hidden: 'installed' });
	});
});

describe('PWA のおすすめのボタン', () => {
	test('「インストールする」はブラウザの窓をその場で出し、結果を覚える', async () => {
		const { applyHataPwaChoice } = await import('@/utility/hata-pwa-suggest-boot.js');
		const storage = memoryStorage();
		const prompt = vi.fn(async () => undefined);
		hataPwaInstallPrompt.value = Object.assign(new Event('beforeinstallprompt'), { prompt, userChoice: Promise.resolve({ outcome: 'accepted' as const }) });
		applyHataPwaChoice(storage, 'install');
		// 押した操作の中で（同期で）呼ぶ
		expect(prompt).toHaveBeenCalledTimes(1);
		expect(hataPwaInstallPrompt.value).toBeNull();
		await vi.waitFor(() => expect(readHataPwaState(storage)).toEqual({ hidden: 'installed' }));
	});

	test('インストールを出せないときの「わかった」は「あとで」、「既にPWA」はもう出さない', async () => {
		const { applyHataPwaChoice } = await import('@/utility/hata-pwa-suggest-boot.js');
		const storage = memoryStorage();
		applyHataPwaChoice(storage, 'install');
		expect(readHataPwaState(storage).laters).toBe(1);
		applyHataPwaChoice(storage, 'already');
		expect(readHataPwaState(storage)).toEqual({ hidden: 'already' });
	});
});
