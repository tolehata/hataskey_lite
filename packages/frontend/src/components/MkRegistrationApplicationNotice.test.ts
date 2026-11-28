/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';
import MkRegistrationApplicationNotice from './MkRegistrationApplicationNotice.vue';

vi.mock('@/i18n.js', () => {
	const words = new Proxy({}, { get: (_target, key) => String(key) });
	return { i18n: { ts: { _hata: { _registrationApplications: { _flow: words } } } } };
});

const cleanup: (() => void)[] = [];
afterEach(() => { for (const fn of cleanup.splice(0)) fn(); });

function mount() {
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp({ render: () => h(MkRegistrationApplicationNotice) });
	app.mount(container);
	cleanup.push(() => { app.unmount(); container.remove(); });
	return container;
}

describe('送信前の申請情報の扱い', () => {
	test('審査中・承認・見送り・そのあとの4つを、この順と文の数で示す', () => {
		const container = mount();
		const cases = Array.from(container.querySelectorAll<HTMLElement>('[data-case]'));
		expect(cases.map(element => element.dataset.case)).toEqual(['pending', 'approved', 'rejected', 'after']);
		expect(cases.map(element => element.querySelectorAll('li').length)).toEqual([4, 4, 3, 2]);
		expect(cases[0].textContent).toContain('noticePendingTitle');
		expect(cases[2].querySelectorAll('li')[2].textContent).toBe('noticeRejected3');
	});

	test('見出しで名前の付いた区画として読み上げられる', () => {
		const container = mount();
		const section = container.querySelector('section');
		const heading = container.querySelector('h3');
		expect(heading?.id).toBeTruthy();
		expect(section?.getAttribute('aria-labelledby')).toBe(heading?.id);
		expect(heading?.textContent).toContain('noticeTitle');
	});
});
