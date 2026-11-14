/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('@/custom-emojis.js', async () => {
	const { ref } = await import('vue');
	return { customEmojis: ref([]) };
});
vi.mock('@/preferences.js', () => ({ prefer: { s: { showingAnimatedImages: 'always', disableShowingAnimatedImages: false } } }));
vi.mock('@/utility/media-proxy.js', () => ({
	getProxiedImageUrl: (url: string) => `/proxy/image.webp?url=${encodeURIComponent(url)}`,
	getStaticImageUrl: (url: string) => `${url}?static=1`,
}));
vi.mock('@/os.js', () => ({}));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(), misskeyApiGet: vi.fn() }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: {} } }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/components/MkCustomEmojiDetailedDialog.vue', () => ({ default: {} }));
vi.mock('@/utility/emoji-palette.js', () => ({ addToEmojiPalette: vi.fn() }));
vi.mock('@/utility/emoji-mute.js', async () => {
	const { ref } = await import('vue');
	return { makeEmojiMuteKey: () => ':cat:', mute: vi.fn(), unmute: vi.fn(), checkMuted: () => ref(false) };
});

import Emoji from './MkCustomEmoji.vue';
import { customEmojis } from '@/custom-emojis.js';

const cleanups: (() => void)[] = [];
beforeEach(() => { vi.useFakeTimers(); customEmojis.value = []; });
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); vi.useRealTimers(); });

function mount() {
	const props = ref({ name: ':cat@.:', url: undefined as string | undefined, fallbackToImage: true });
	const host = window.document.createElement('div');
	const app = createApp({ render: () => h(Emoji, props.value) });
	app.mount(host);
	cleanups.push(() => app.unmount());
	return { host, props, image: () => host.querySelector('img')! };
}

describe('custom emoji image recovery', () => {
	test('resolves a catalog arriving after mount instead of retaining a missing-image placeholder', async () => {
		const view = mount();
		expect(view.image().getAttribute('src')).toBe('/emoji/cat.webp');
		customEmojis.value = [{ name: 'cat', url: 'https://example.test/cat.png', aliases: [], category: null, localOnly: false, isSensitive: false, roleIdsThatCanBeUsedThisEmojiAsReaction: [] }];
		await nextTick();
		expect(view.image().getAttribute('src')).toContain(encodeURIComponent('https://example.test/cat.png'));
	});
	test('uses the emoji resolver after a proxy failure, then bounded retry and readable fallback', async () => {
		const view = mount();
		view.props.value.url = 'https://example.test/stale.png'; await nextTick();
		view.image().dispatchEvent(new Event('error')); await nextTick();
		expect(view.image().getAttribute('src')).toBe('/emoji/cat.webp');
		view.image().dispatchEvent(new Event('error')); await nextTick();
		expect(view.host.textContent).toBe(':cat:');
		await vi.advanceTimersByTimeAsync(1500);
		expect(view.image().getAttribute('src')).toBe('/emoji/cat.webp');
		view.image().dispatchEvent(new Event('error')); await nextTick();
		await vi.advanceTimersByTimeAsync(1500);
		expect(view.host.querySelector('img')).toBeNull();
		expect(view.host.innerHTML).not.toContain('dummy.png');
	});
	test('recovers after a new URL or reconnection without navigating to note details', async () => {
		const view = mount();
		view.image().dispatchEvent(new Event('error')); await nextTick();
		view.props.value.url = 'https://example.test/new.png'; await nextTick();
		expect(view.image().getAttribute('src')).toContain(encodeURIComponent('https://example.test/new.png'));
		view.image().dispatchEvent(new Event('error')); await nextTick();
		view.image().dispatchEvent(new Event('error')); await nextTick();
		window.dispatchEvent(new Event('online')); await nextTick();
		expect(view.image().getAttribute('src')).toContain(encodeURIComponent('https://example.test/new.png'));
	});
	test('ignores a late error from an image replaced when the component is reused', async () => {
		const view = mount();
		const oldImage = view.image();
		view.props.value = { ...view.props.value, name: ':dog@.:', url: 'https://example.test/dog.png' };
		await nextTick();
		oldImage.dispatchEvent(new Event('error'));
		await nextTick();
		expect(view.image().getAttribute('src')).toContain(encodeURIComponent('https://example.test/dog.png'));
		expect(view.image().getAttribute('alt')).toBe(':dog:');
	});
});
