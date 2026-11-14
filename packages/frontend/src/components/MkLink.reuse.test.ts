/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Component } from 'vue';

const mocks = vi.hoisted(() => ({ popup: vi.fn(), warning: vi.fn() }));
vi.mock('@@/js/config.js', () => ({ url: 'https://local.test', host: 'local.test' }));
vi.mock('@/os.js', () => ({ popup: mocks.popup }));
vi.mock('@/utility/url-preview.js', async () => ({ isEnabledUrlPreview: (await import('vue')).ref(true) }));
vi.mock('@/utility/warning-external-website.js', () => ({ warningExternalWebsite: mocks.warning }));

import Link from './MkLink.vue';
import Url from './global/MkUrl.vue';

const cleanups: (() => void)[] = [];
beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
	mocks.popup.mockReturnValue({ dispose: vi.fn() });
});
afterEach(() => {
	cleanups.splice(0).forEach(cleanup => cleanup());
	vi.useRealTimers();
});

function mount(component: Component) {
	const url = ref('https://first.test/path?x=1#top');
	const host = window.document.createElement('div');
	window.document.body.appendChild(host);
	const app = createApp({ render: () => h(component, { url: url.value }, { default: () => 'link' }) });
	app.component('MkA', defineComponent({
		props: ['to'],
		setup(props, { slots }) {
			return () => h('a', { href: props.to, 'data-internal': 'true' }, slots.default?.());
		},
	}));
	app.mount(host);
	cleanups.push(() => { app.unmount(); host.remove(); });
	return { url, host, anchor: () => host.querySelector('a')! };
}

test.each([{ name: 'MkLink', component: Link }, { name: 'MkUrl', component: Url }])('$name updates routing, external warning and hover previews on reuse', async ({ component }) => {
	const view = mount(component);
	await nextTick();
	expect(view.anchor().getAttribute('href')).toBe('https://first.test/path?x=1#top');
	expect(view.anchor().getAttribute('target')).toBe('_blank');
	view.anchor().dispatchEvent(new MouseEvent('mouseover'));
	await vi.advanceTimersByTimeAsync(300);
	expect(mocks.popup).toHaveBeenCalledOnce();
	const oldShowing = mocks.popup.mock.calls[0][1].showing;
	expect(oldShowing.value).toBe(true);

	view.url.value = 'https://local.test/notes/second';
	await nextTick();
	expect(oldShowing.value).toBe(false);
	expect(view.anchor().getAttribute('data-internal')).toBe('true');
	expect(view.anchor().getAttribute('href')).toBe('/notes/second');
	expect(view.anchor().getAttribute('target')).toBeNull();
	view.anchor().dispatchEvent(new MouseEvent('click'));
	expect(mocks.warning).toHaveBeenLastCalledWith(expect.any(MouseEvent), 'https://local.test/notes/second');

	view.url.value = 'https://last.test/changed?y=2#end';
	await nextTick();
	expect(view.anchor().getAttribute('href')).toBe('https://last.test/changed?y=2#end');
	expect(view.anchor().getAttribute('target')).toBe('_blank');
	view.anchor().dispatchEvent(new MouseEvent('mouseover'));
	await vi.advanceTimersByTimeAsync(300);
	expect(mocks.popup).toHaveBeenCalledTimes(2);
	expect(mocks.popup.mock.calls[1][1].url).toBe('https://last.test/changed?y=2#end');
	if (component === Url) expect(view.host.textContent).toContain('last.test/changed?y=2#end');
});
