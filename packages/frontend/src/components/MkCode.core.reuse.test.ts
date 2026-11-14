/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, h, nextTick, ref, Suspense } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const pending = vi.hoisted(() => new Map<string, () => void>());
vi.mock('shiki/langs', () => ({ bundledLanguagesInfo: [
	{ id: 'python', import: 'python' },
	{ id: 'ruby', import: 'ruby' },
] }));
vi.mock('@/utility/code-highlighter.js', () => ({
	getTheme: async () => 'test-theme',
	getHighlighter: async () => ({
		getLoadedLanguages: () => ['js'],
		loadLanguage: (name: string) => new Promise<void>(resolve => { pending.set(name, resolve); }),
		codeToHtml: (code: string, options: { lang: string }) => `<pre data-lang="${options.lang}">${code}</pre>`,
	}),
}));
vi.mock('@/store.js', async () => ({ store: { r: { darkMode: (await import('vue')).ref(false) } } }));

import Code from './MkCode.core.vue';

const cleanups: (() => void)[] = [];
beforeEach(() => { pending.clear(); });
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

test('does not overwrite the current language when an older language finishes loading later', async () => {
	const lang = ref('python');
	const host = window.document.createElement('div');
	const app = createApp({ render: () => h(Suspense, null, { default: () => h(Code, { code: 'example', lang: lang.value }) }) });
	app.mount(host);
	cleanups.push(() => app.unmount());
	await vi.waitFor(() => expect(pending.has('python')).toBe(true));
	lang.value = 'ruby';
	await nextTick();
	await vi.waitFor(() => expect(pending.has('ruby')).toBe(true));
	pending.get('ruby')!();
	await vi.waitFor(() => expect(host.querySelector('pre')?.getAttribute('data-lang')).toBe('ruby'));
	pending.get('python')!();
	await nextTick();
	await nextTick();
	expect(host.querySelector('pre')?.getAttribute('data-lang')).toBe('ruby');
});

test.each([false, true])('returns to the default language when the hint is removed (already loaded: %s)', async (loaded) => {
	const lang = ref<string | undefined>('python');
	const host = window.document.createElement('div');
	const app = createApp({ render: () => h(Suspense, null, { default: () => h(Code, { code: 'example', lang: lang.value }) }) });
	app.mount(host);
	cleanups.push(() => app.unmount());
	await vi.waitFor(() => expect(pending.has('python')).toBe(true));
	if (loaded) {
		pending.get('python')!();
		await vi.waitFor(() => expect(host.querySelector('pre')?.getAttribute('data-lang')).toBe('python'));
	}
	lang.value = undefined;
	await nextTick();
	if (!loaded) pending.get('python')!();
	await nextTick();
	await nextTick();
	expect(host.querySelector('pre')?.getAttribute('data-lang')).toBe('js');
});
