/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, h, nextTick } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import MkEmojiPicker from './MkEmojiPicker.vue';
import { customEmojis } from '@/custom-emojis.js';

vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(), set: vi.fn(), exist: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({}));
vi.mock('@/router.js', () => ({ useRouter: () => ({}) }));
vi.mock('@/os.js', () => ({}));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: {} } }));
vi.mock('@/utility/haptic.js', () => ({ haptic: vi.fn() }));
vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	return { prefer: { s: { animation: false }, r: { emojiPickerScale: ref(3), emojiPickerWidth: ref(3), emojiPickerHeight: ref(3) } } };
});
vi.mock('@/store.js', async () => {
	const { ref } = await import('vue');
	return { store: { r: { recentlyUsedEmojis: ref([]) }, s: { recentlyUsedEmojis: [], additionalUnicodeEmojiIndexes: {} }, set: vi.fn() } };
});

const cleanup: (() => void)[] = [];
afterEach(() => {
	cleanup.splice(0).forEach(unmount => unmount());
	customEmojis.value = [];
	vi.unstubAllGlobals();
});

function emoji(name: string, aliases: string[] = []) {
	return { name, aliases, url: '/files/' + name, category: 'test', isSensitive: false, localOnly: false, roleIdsThatCanBeUsedThisEmojiAsReaction: [] };
}

function mount() {
	const chosen = vi.fn();
	const app = createApp(() => h(MkEmojiPicker, { autofocus: false, onChosen: chosen }));
	app.component('MkCustomEmoji', (props: { name: string }) => h('img', { alt: props.name }));
	app.component('MkEmoji', (props: { emoji: string }) => h('img', { alt: props.emoji }));
	app.directive('tooltip', {});
	const host = window.document.createElement('div');
	app.mount(host);
	cleanup.push(() => app.unmount());
	const input = host.querySelector('input');
	if (!input) throw new Error('Picker search input was not mounted');
	return { host, chosen, input, search: async (text: string) => {
		input.value = text;
		input.dispatchEvent(new Event('input'));
		await nextTick();
	} };
}

it('shows catalog additions and updated aliases without retyping and selects the current result with Enter', async () => {
	vi.stubGlobal('IntersectionObserver', undefined);
	const view = mount();
	await view.search('flower-test');
	customEmojis.value = [emoji('rose', ['flower-test'])];
	await nextTick();
	expect(view.host.querySelector('.result img')?.getAttribute('alt')).toBe('rose');
	customEmojis.value = [emoji('rose'), emoji('tulip', ['flower-test'])];
	await nextTick();
	expect(view.host.querySelector('.result img')?.getAttribute('alt')).toBe('tulip');
	view.input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
	expect(view.chosen).toHaveBeenCalledWith(':tulip:');
	customEmojis.value = [];
	await nextTick();
	expect(view.host.querySelector('.result button')).toBeNull();
});

it('uses the picker scrollport for viewport images and leaves offscreen choices keyboard-accessible', async () => {
	const observed = new Set<Element>();
	let root: Element | Document | null | undefined;
	let notify!: (target: Element, isIntersecting: boolean) => void;
	vi.stubGlobal('IntersectionObserver', class {
		constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void, options: IntersectionObserverInit) {
			root = options.root;
			notify = (target, isIntersecting) => callback([{ target, isIntersecting }]);
		}
		observe(el: Element) { observed.add(el); }
		unobserve(el: Element) { observed.delete(el); }
		disconnect() { observed.clear(); }
	});
	customEmojis.value = Array.from({ length: 120 }, (_, i) => emoji('pickerfixture_' + i));
	const view = mount();
	await view.search('pickerfixture_');
	const buttons = view.host.querySelectorAll<HTMLButtonElement>('.result button');
	expect(buttons).toHaveLength(100);
	expect(root).toBe(view.host.querySelector('.emojis'));
	expect(observed.has(buttons[99])).toBe(true);
	notify(buttons[0], true);
	await nextTick();
	expect(view.host.querySelectorAll('.result img')).toHaveLength(1);
	expect(buttons[0].querySelector('img')?.alt).toBe('pickerfixture_0');
	notify(buttons[0], false);
	notify(buttons[99], true);
	await nextTick();
	expect(view.host.querySelectorAll('.result img')).toHaveLength(2);
	expect(buttons[99].querySelector('img')?.alt).toBe('pickerfixture_99');
	buttons[40].dispatchEvent(new FocusEvent('focus'));
	await nextTick();
	expect(buttons[40].querySelector('img')?.alt).toBe('pickerfixture_40');
	buttons[40].click();
	expect(view.chosen).toHaveBeenCalledWith(':pickerfixture_40:');
	await view.search('pickerfixture_99');
	expect(observed.has(buttons[40])).toBe(false);
});
