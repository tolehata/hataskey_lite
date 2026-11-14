/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const state = vi.hoisted(() => ({ mountedUrls: 0 }));
vi.mock('@@/js/config.js', () => ({ host: 'local.test' }));
vi.mock('cherrypick-js', () => ({ nyaize: (text: string) => text }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { advancedMfm: true, animatedMfm: true } } }));
vi.mock('@/components/global/MkUrl.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({
		props: ['url', 'navigationBehavior'],
		setup(props) {
			state.mountedUrls++;
			return () => h('a', { href: props.url, 'data-behavior': props.navigationBehavior }, props.url);
		},
	}) };
});
vi.mock('@/components/global/MkTime.vue', () => ({ default: {} }));
vi.mock('@/components/MkLink.vue', () => ({ default: {} }));
vi.mock('@/components/MkMention.vue', () => ({ default: {} }));
vi.mock('@/components/global/MkEmoji.vue', () => ({ default: {} }));
vi.mock('@/components/global/MkCustomEmoji.vue', () => ({ default: {} }));
vi.mock('@/components/MkCode.vue', () => ({ default: {} }));
vi.mock('@/components/MkCodeInline.vue', () => ({ default: {} }));
vi.mock('@/components/MkGoogle.vue', () => ({ default: {} }));
vi.mock('@/components/MkSparkle.vue', () => ({ default: {} }));
vi.mock('@/components/global/MkA.vue', () => ({ default: {} }));

import Mfm from './MkMfm.js';

const cleanups: (() => void)[] = [];
beforeEach(() => { state.mountedUrls = 0; });
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

test('updates the same URL child instead of remounting it on MFM edits and navigation changes', async () => {
	const text = ref('https://first.test/');
	const behavior = ref<'window' | null>(null);
	const host = window.document.createElement('div');
	const app = createApp({ render: () => h(Mfm, { text: text.value, linkNavigationBehavior: behavior.value }) });
	app.mount(host);
	cleanups.push(() => app.unmount());
	const initialLink = host.querySelector('a');
	if (initialLink == null) throw new Error('MFM URL was not rendered');
	text.value = 'https://second.test/';
	await nextTick();
	expect(host.querySelector('a')).toBe(initialLink);
	expect(initialLink.getAttribute('href')).toBe('https://second.test/');
	behavior.value = 'window';
	await nextTick();
	expect(initialLink.getAttribute('data-behavior')).toBe('window');
	expect(state.mountedUrls).toBe(1);
});
