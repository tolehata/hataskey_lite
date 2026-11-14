/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import unknownEmojiImage from '/client-assets/unknown.png';

const mocks = vi.hoisted(() => ({
	popupMenu: vi.fn(), confirm: vi.fn(), copy: vi.fn(), palette: vi.fn(),
	api: vi.fn(), apiGet: vi.fn(), apiWithDialog: vi.fn(), popup: vi.fn(), popupAsync: vi.fn(),
}));
vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	const muted = ref<string[]>([]);
	return { prefer: {
		s: { showingAnimatedImages: 'always', disableShowingAnimatedImages: false },
		r: { emojiStyle: ref('native'), mutingEmojis: muted },
		commit: vi.fn((_key: string, value: string[]) => { muted.value = value; }),
	} };
});
vi.mock('@/custom-emojis.js', async () => ({ customEmojis: (await import('vue')).ref([]) }));
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string) => url, getStaticImageUrl: (url: string) => url }));
vi.mock('@@/js/emojilist.js', () => ({ colorizeEmoji: (emoji: string) => emoji, getEmojiName: (emoji: string) => emoji }));
vi.mock('@@/js/emoji-base.js', () => ({ char2fluentEmojiFilePath: () => '/emoji.png', char2twemojiFilePath: () => '/emoji.png' }));
vi.mock('@/os.js', () => ({ popupMenu: mocks.popupMenu, confirm: mocks.confirm, popup: mocks.popup, popupAsyncWithDialog: mocks.popupAsync, apiWithDialog: mocks.apiWithDialog }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: mocks.copy }));
vi.mock('@/utility/emoji-palette.js', () => ({ addToEmojiPalette: mocks.palette }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api, misskeyApiGet: mocks.apiGet }));
vi.mock('@/i.js', () => ({ $i: { isAdmin: true, isModerator: true, policies: { canManageCustomEmojis: true } } }));
vi.mock('@/i18n.js', () => ({ i18n: {
	ts: { copy: 'copy', doReaction: 'react', addToEmojiPalette: 'palette', emojiMute: 'mute', emojiUnmute: 'unmute', import: 'import', info: 'info', edit: 'edit' },
	tsx: { muteX: ({ x }: { x: string }) => `mute ${x}`, unmuteX: ({ x }: { x: string }) => `unmute ${x}` },
} }));
vi.mock('@/components/MkCustomEmojiDetailedDialog.vue', () => ({ default: {} }));
vi.mock('@/pages/emoji-edit-dialog.vue', () => ({ default: {} }));

import Emoji from './MkEmoji.vue';
import CustomEmoji from './MkCustomEmoji.vue';
import ReactionIcon from '@/components/MkReactionIcon.vue';
import { DI } from '@/di.js';
import { prefer } from '@/preferences.js';

const cleanups: (() => void)[] = [];
let originalDevtoolsHook: PropertyDescriptor | undefined;
beforeEach(() => {
	vi.useFakeTimers();
	// Vue otherwise starts a global 3-second DevTools discovery timer on its first createApp.
	// Supply the hook so timer assertions cover the mounted components' own cleanup.
	originalDevtoolsHook = Object.getOwnPropertyDescriptor(globalThis, '__VUE_DEVTOOLS_GLOBAL_HOOK__');
	Object.defineProperty(globalThis, '__VUE_DEVTOOLS_GLOBAL_HOOK__', {
		configurable: true,
		value: { emit: () => {} },
	});
	vi.clearAllMocks();
	prefer.r.mutingEmojis.value = [];
	prefer.r.emojiStyle.value = 'native';
	mocks.popup.mockReturnValue({ dispose: vi.fn() });
	mocks.popupAsync.mockResolvedValue({ dispose: vi.fn() });
	mocks.apiGet.mockResolvedValue({ name: 'cat' });
	mocks.api.mockResolvedValue({ name: 'cat' });
});
afterEach(() => {
	cleanups.splice(0).forEach(cleanup => cleanup());
	vi.useRealTimers();
	if (originalDevtoolsHook) Object.defineProperty(globalThis, '__VUE_DEVTOOLS_GLOBAL_HOOK__', originalDevtoolsHook);
	else Reflect.deleteProperty(globalThis, '__VUE_DEVTOOLS_GLOBAL_HOOK__');
});

function mountUnicode() {
	const props = ref({ emoji: '😀', menu: true, menuReaction: true });
	const react = vi.fn();
	const host = window.document.createElement('div');
	const app = createApp({ render: () => h(Emoji, props.value) });
	app.provide(DI.mfmEmojiReactCallback, react);
	app.mount(host);
	cleanups.push(() => app.unmount());
	return { props, host, react, open: () => host.firstElementChild!.dispatchEvent(new MouseEvent('click')) };
}

function mountCustom() {
	const props = ref({ name: 'cat', host: null as string | null, menu: true, menuReaction: true });
	const react = vi.fn();
	const host = window.document.createElement('div');
	const app = createApp({ render: () => h(CustomEmoji, props.value) });
	app.provide(DI.mfmEmojiReactCallback, react);
	app.mount(host);
	cleanups.push(() => app.unmount());
	return { props, host, react, open: () => host.firstElementChild!.dispatchEvent(new MouseEvent('click')) };
}

function action(text: string) {
	const menu = mocks.popupMenu.mock.calls.at(-1)?.[0] as { text?: string; action?: () => unknown }[];
	const run = menu.find(item => item.text === text)?.action;
	if (!run) throw new Error(`Missing menu action: ${text}`);
	return run;
}

describe('reused MFM emoji children', () => {
	test.each(['😀', ':cat:'])('rebinds the real reaction tooltip when %s internally falls back from an image to text', async reaction => {
		prefer.r.emojiStyle.value = 'twemoji';
		const host = window.document.createElement('div');
		window.document.body.appendChild(host);
		const app = createApp({ render: () => h(ReactionIcon, { reaction, withTooltip: true }) });
		app.component('MkEmoji', Emoji);
		app.component('MkCustomEmoji', CustomEmoji);
		app.mount(host);
		cleanups.push(() => { app.unmount(); host.remove(); });
		await nextTick();

		const oldRoot = host.querySelector('img')!;
		expect(oldRoot).not.toBeNull();
		oldRoot.dispatchEvent(new MouseEvent('mouseover'));
		await vi.advanceTimersByTimeAsync(300);
		expect(mocks.popup).toHaveBeenCalledOnce();
		expect(vi.getTimerCount()).toBeGreaterThan(0);
		const oldShowing = mocks.popup.mock.calls[0][1].showing;
		expect(oldShowing.value).toBe(true);

		// Only the emoji's internal error state changes; the parent and component ref stay the same.
		oldRoot.dispatchEvent(new Event('error'));
		await nextTick();
		expect(host.querySelector('span')).not.toBeNull();
		expect(oldShowing.value).toBe(false);
		oldRoot.dispatchEvent(new MouseEvent('mouseover'));
		await vi.advanceTimersByTimeAsync(300);
		expect(mocks.popup).toHaveBeenCalledOnce();

		const fallback = host.querySelector('span')!;
		fallback.dispatchEvent(new MouseEvent('mouseover'));
		await vi.advanceTimersByTimeAsync(300);
		expect(mocks.popup).toHaveBeenCalledTimes(2);
		expect(mocks.popup.mock.calls[1][1].anchorElement).toBe(fallback);
		const showing = mocks.popup.mock.calls[1][1].showing;
		cleanups.pop()!();
		expect(showing.value).toBe(false);
		expect(vi.getTimerCount()).toBe(0);
	});

	test('updates mute matching for Unicode and local/remote custom emoji props', async () => {
		prefer.r.mutingEmojis.value = ['😀', ':cat:', ':cat@remote.test:'];
		const unicode = mountUnicode();
		const custom = mountCustom();
		expect(unicode.host.querySelector('img')?.getAttribute('src')).toBe(unknownEmojiImage);
		expect(custom.host.querySelector('img')?.getAttribute('src')).toBe(unknownEmojiImage);
		unicode.props.value.emoji = '😎';
		custom.props.value = { ...custom.props.value, name: 'dog', host: 'remote.test' };
		await nextTick();
		expect(unicode.host.textContent).toBe('😎');
		expect(custom.host.querySelector('img')?.getAttribute('src')).toBe('/emoji/dog@remote.test.webp');
		custom.props.value.name = 'cat';
		await nextTick();
		expect(custom.host.querySelector('img')?.getAttribute('src')).toBe(unknownEmojiImage);
	});

	test('keeps Unicode menu actions and a pending mute confirmation on the opened emoji', async () => {
		let confirm!: (result: { canceled: boolean }) => void;
		mocks.confirm.mockImplementation(() => new Promise(resolve => { confirm = resolve; }));
		const view = mountUnicode();
		view.open();
		view.props.value.emoji = '😎';
		await nextTick();
		action('copy')(); action('react')(); action('palette')(); action('mute')();
		expect(mocks.copy).toHaveBeenCalledWith('😀');
		expect(view.react).toHaveBeenCalledWith('😀');
		expect(mocks.palette).toHaveBeenCalledWith('😀');
		expect(mocks.confirm).toHaveBeenCalledWith({ type: 'question', title: 'mute 😀' });
		view.props.value.emoji = '🥰';
		await nextTick();
		confirm({ canceled: false });
		await nextTick();
		expect(prefer.r.mutingEmojis.value).toEqual(['😀']);
	});

	test('keeps custom menu actions, metadata and confirmation on the opened emoji', async () => {
		let confirm!: (result: { canceled: boolean }) => void;
		mocks.confirm.mockImplementation(() => new Promise(resolve => { confirm = resolve; }));
		const view = mountCustom();
		view.open();
		view.props.value.name = 'dog';
		await nextTick();
		action('copy')(); action('react')(); action('palette')();
		await action('info')();
		await action('edit')();
		action('mute')();
		expect(mocks.copy).toHaveBeenCalledWith(':cat:');
		expect(view.react).toHaveBeenCalledWith(':cat:');
		expect(mocks.palette).toHaveBeenCalledWith(':cat:');
		expect(mocks.apiGet).toHaveBeenCalledWith('emoji', { name: 'cat' });
		expect(mocks.api).toHaveBeenCalledWith('emoji', { name: 'cat' });
		expect(mocks.confirm).toHaveBeenCalledWith({ type: 'question', title: 'mute :cat:' });
		view.props.value.name = 'bird';
		await nextTick();
		confirm({ canceled: false });
		await nextTick();
		expect(prefer.r.mutingEmojis.value).toEqual([':cat:']);
	});

	test('keeps a remote import and unmute confirmation on the opened host', async () => {
		let confirm!: (result: { canceled: boolean }) => void;
		mocks.confirm.mockImplementation(() => new Promise(resolve => { confirm = resolve; }));
		prefer.r.mutingEmojis.value = [':cat@first.test:', ':dog@second.test:'];
		const view = mountCustom();
		view.props.value.host = 'first.test';
		await nextTick();
		view.open();
		view.props.value = { ...view.props.value, name: 'dog', host: 'second.test' };
		await nextTick();
		action('import')(); action('unmute')();
		expect(mocks.apiWithDialog).toHaveBeenCalledWith('admin/emoji/steal', { name: 'cat', host: 'first.test' });
		expect(mocks.confirm).toHaveBeenCalledWith({ type: 'question', title: 'unmute :cat@first.test:' });
		confirm({ canceled: false });
		await nextTick();
		expect(prefer.r.mutingEmojis.value).toEqual([':dog@second.test:']);
	});
});
