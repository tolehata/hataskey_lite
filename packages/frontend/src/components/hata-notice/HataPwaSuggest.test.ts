/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { App } from 'vue';
import HataPwaSuggest from '@/components/hata-notice/HataPwaSuggest.vue';
import { HATA_NOTICE_MOTION } from '@/utility/hata-notice.js';
import type { HataPwaPlatform } from '@/utility/hata-pwa-suggest.js';

vi.mock('@/os.js', () => ({ claimZIndex: () => 3000000 }));

const mounted: Array<{ app: App<Element>; container: HTMLDivElement }> = [];
afterEach(() => {
	for (const { app, container } of mounted.splice(0)) { app.unmount(); container.remove(); }
	vi.useRealTimers();
});

function mount(platform: HataPwaPlatform, canInstall: boolean, serverName = '旗鯖') {
	const choose = vi.fn();
	const closed = vi.fn();
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp({ render: () => h(HataPwaSuggest, { platform, canInstall, serverName, serverIconUrl: '/icon.png', onChoose: choose, onClosed: closed }) });
	app.mount(container);
	mounted.push({ app, container });
	return { container, choose, closed };
}

function button(container: HTMLElement, text: string): HTMLButtonElement {
	const found = [...container.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent?.trim() === text);
	if (!found) throw new Error(`Missing button: ${text}`);
	return found;
}

// 旗鯖fork(2026-11-26 キャンバス PwaSuggestPC / PwaSuggestMobile・版 190)
describe('PWA のおすすめ', () => {
	test('PC：見出しにサーバー名・アイコンはサーバーのアイコン・真ん中の窓（幅 546px）', () => {
		const { container } = mount('desktop', true);
		expect(container.querySelector('h2')?.textContent).toBe('旗鯖 をアプリとして使いませんか？');
		expect(container.querySelector<HTMLImageElement>('[data-pwa-server-icon] img')?.getAttribute('src')).toBe('/icon.png');
		const dialog = container.querySelector<HTMLElement>('[role="dialog"]')!;
		expect(dialog.getAttribute('aria-label')).toBe('アプリとして使う');
		expect(dialog.style.getPropertyValue('--hn-width')).toBe('546px');
		expect(container.textContent).toContain('タスクバーやスタートメニューから1回で');
	});

	test('アイコンが読めないときはサーバー名の頭文字', async () => {
		const { container } = mount('desktop', true, 'はたさば');
		container.querySelector('[data-pwa-server-icon] img')!.dispatchEvent(new Event('error'));
		await nextTick();
		expect(container.querySelector('[data-pwa-server-icon]')?.textContent?.trim()).toBe('は');
	});

	test('スマホ：見出しは「ホーム画面に追加しませんか？」・iPhone は手順をはじめから・「インストールする」は無い', () => {
		const { container } = mount('ios', false);
		expect(container.querySelector('h2')?.textContent).toBe('ホーム画面に追加しませんか？');
		expect(container.querySelector('[data-pwa-steps]')?.hasAttribute('data-open')).toBe(true);
		expect(container.textContent).toContain('画面の下の「共有」ボタンを押す');
		expect(() => button(container, '手順を見る')).toThrow();
		expect(() => button(container, 'わかった')).not.toThrow();
	});

	test('インストールを出せる PC は手順をたたみ、「手順を見る」で開く', async () => {
		const { container } = mount('desktop', true);
		const steps = container.querySelector('[data-pwa-steps]')!;
		expect(steps.hasAttribute('data-open')).toBe(false);
		button(container, '手順を見る').click();
		await nextTick();
		expect(steps.hasAttribute('data-open')).toBe(true);
		expect(() => button(container, '手順を閉じる')).not.toThrow();
	});

	test('インストールを出せない PC は手順だけ（「わかった」）', () => {
		const { container } = mount('desktop', false);
		expect(container.querySelector('[data-pwa-steps]')?.hasAttribute('data-open')).toBe(true);
		expect(() => button(container, 'わかった')).not.toThrow();
	});

	// 旗鯖fork(2026-11-26 利用者のキャンバスの手直し): 「あとで」のボタンは無い。× が「あとで」
	test('「あとで」のボタンは無く、× は選んだことを先に知らせ、閉じる動きのあとに閉じる', async () => {
		vi.useFakeTimers();
		const { container, choose, closed } = mount('desktop', true);
		expect(() => button(container, 'あとで')).toThrow();
		container.querySelector<HTMLButtonElement>('button[aria-label="閉じる（あとで）"]')!.click();
		expect(choose).toHaveBeenCalledWith('later');
		vi.advanceTimersByTime(HATA_NOTICE_MOTION.leaveDialogMs - 1);
		expect(closed).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(closed).toHaveBeenCalledTimes(1);
		// 2回押しても1回だけ
		button(container, '今後この案内を表示しない').click();
		expect(choose).toHaveBeenCalledTimes(1);
	});

	test('「既にPWAをご利用中ですか？」はお礼に変わり、1.9秒見せてから閉じる（スマホはシートが下へ）', async () => {
		vi.useFakeTimers();
		const { container, choose, closed } = mount('android', true);
		button(container, '既にPWAをご利用中ですか？').click();
		expect(choose).toHaveBeenCalledWith('already');
		await nextTick();
		const thanks = container.querySelector('[data-pwa-thanks]');
		expect(thanks?.getAttribute('role')).toBe('status');
		expect(thanks?.textContent).toContain('PWAでご利用いただきありがとうございます');
		vi.advanceTimersByTime(HATA_NOTICE_MOTION.thanksHoldMs);
		await nextTick();
		expect(container.querySelector('[data-leaving]')).not.toBeNull();
		expect(closed).not.toHaveBeenCalled();
		// シートは PC の窓より少し長く（0.46秒）かけて下へ
		vi.advanceTimersByTime(HATA_NOTICE_MOTION.leaveSheetMs - 1);
		expect(closed).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(closed).toHaveBeenCalledTimes(1);
	});

	// 旗鯖fork(2026-11-26 利用者の指摘): ノートチャームが窓より上に出ていた。チャームは背景が inert のときだけ隠れる
	test('開いている間は背景を inert にし（body に出るノートチャームも隠れる）、閉じ終わったら戻す', () => {
		vi.useFakeTimers();
		const behind = window.document.createElement('div');
		window.document.body.append(behind);
		const { container, closed } = mount('desktop', true);
		expect(behind.inert).toBe(true);
		button(container, '今後この案内を表示しない').click();
		// 閉じる動きの間は背景を触れないまま
		vi.advanceTimersByTime(HATA_NOTICE_MOTION.leaveDialogMs - 1);
		expect(behind.inert).toBe(true);
		vi.advanceTimersByTime(1);
		expect(closed).toHaveBeenCalledTimes(1);
		expect(behind.inert).toBe(false);
		behind.remove();
	});

	test('スマホのシートは幕を押すと「あとで」', () => {
		const { container, choose } = mount('ios', false);
		expect(container.querySelector('button[aria-label="閉じる（あとで）"]')).toBeNull();
		container.querySelector<HTMLElement>('[role="dialog"]')!.previousElementSibling!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect(choose).toHaveBeenCalledWith('later');
	});
});
