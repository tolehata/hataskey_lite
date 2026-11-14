/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import dummyImage from '/client-assets/dummy.png';

vi.mock('@/custom-emojis.js', () => ({ customEmojisMap: new Map() }));
vi.mock('@/di.js', () => ({ DI: { mediaProxy: Symbol('mediaProxy') } }));

import Emoji from './EmCustomEmoji.vue';
import { customEmojisMap } from '@/custom-emojis.js';
import { DI } from '@/di.js';
import type { MediaProxy } from '@@/js/media-proxy.js';

const cleanups: (() => void)[] = [];
beforeEach(() => { customEmojisMap.clear(); });
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

function mount(initialUrl?: string, fallbackToImage = false) {
	const props = ref({ name: 'missing', url: initialUrl, fallbackToImage });
	const host = window.document.createElement('div');
	const app = createApp({ render: () => h(Emoji, props.value) });
	app.provide(DI.mediaProxy, { getProxiedImageUrl: (url: string) => url } as MediaProxy);
	app.mount(host);
	cleanups.push(() => app.unmount());
	return { props, host };
}

describe('embedded MFM custom emoji reuse', () => {
	test('recovers from an initially unresolved emoji when the same component receives a valid URL', async () => {
		const view = mount();
		expect(view.host.textContent).toBe(':missing:');
		view.props.value = { ...view.props.value, name: 'cat', url: 'https://example.test/cat.png' };
		await nextTick();
		expect(view.host.querySelector('img')?.getAttribute('src')).toBe('https://example.test/cat.png');
	});

	test.each([false, true])('recovers after an image error (image fallback: %s)', async (fallbackToImage) => {
		const view = mount('https://example.test/old.png', fallbackToImage);
		view.host.querySelector('img')!.dispatchEvent(new Event('error'));
		await nextTick();
		if (fallbackToImage) expect(view.host.querySelector('img')?.getAttribute('src')).toBe(dummyImage);
		else expect(view.host.textContent).toBe(':missing:');
		view.props.value = { ...view.props.value, name: 'cat', url: 'https://example.test/cat.png' };
		await nextTick();
		expect(view.host.querySelector('img')?.getAttribute('src')).toBe('https://example.test/cat.png');
	});

	test('ignores an error delivered by the image replaced during reuse', async () => {
		const view = mount('https://example.test/old.png');
		const oldImage = view.host.querySelector('img')!;
		view.props.value.url = 'https://example.test/new.png';
		await nextTick();
		oldImage.dispatchEvent(new Event('error'));
		await nextTick();
		expect(view.host.querySelector('img')?.getAttribute('src')).toBe('https://example.test/new.png');
	});
});
