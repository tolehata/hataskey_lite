/* SPDX-License-Identifier: AGPL-3.0-only */
// @vitest-environment jsdom
import { parse } from '@vue/compiler-sfc';
import { parse as parseCss } from 'postcss';
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import WelcomeNote from './WelcomeNote.vue';
import type { WelcomePublicNote } from '@/utility/welcome-public-notes.js';
import noteSource from '@/components/MkNote.vue?raw';

vi.mock('@@/js/config.js', () => ({ url: 'https://server.test' }));
vi.mock('@/components/global/MkMfm.js', async () => {
	const { defineComponent: component, h: element } = await import('vue');
	return { default: component({ props: { text: String, plain: Boolean }, setup: props => () => element('span', { 'data-mfm-plain': props.plain }, props.text) }) };
});

const NOW = Date.parse('2026-11-11T03:00:00Z');
const cleanups: (() => void)[] = [];
const image: WelcomePublicNote['files'][number] = {
	id: 'photo', name: 'photo.png', type: 'image/png', url: 'https://server.test/photo.png',
	thumbnailUrl: 'https://server.test/photo-thumb.png', isSensitive: false, comment: 'Photo description',
};

function note(fields: Partial<WelcomePublicNote> = {}): WelcomePublicNote {
	return {
		id: 'publicnote', createdAt: new Date(NOW).toISOString(), text: '本文の内容', cw: null,
		user: { id: 'author', name: '投稿者', username: 'author', avatarUrl: null }, files: [], reactions: [], ...fields,
	};
}

function mount(value: WelcomePublicNote, parent = window.document.body) {
	const state = reactive({ note: value, lang: 'ja' as 'ja' | 'en' });
	const signin = vi.fn();
	const element = window.document.createElement('div');
	parent.append(element);
	const app = createApp(defineComponent({ setup: () => () => h(WelcomeNote, { ...state, onSignin: signin }) }));
	app.mount(element);
	cleanups.push(() => { app.unmount(); element.remove(); });
	return { element, state, signin };
}

async function setDisclosure(details: HTMLDetailsElement, open: boolean) {
	details.open = open;
	details.dispatchEvent(new Event('toggle'));
	await nextTick();
}

function timelineGlassBackgrounds(article: Element): string[] {
	const backgrounds: string[] = [];
	const styles = parse(noteSource).descriptor.styles.filter(style => !style.module && !style.scoped);
	for (const { content } of styles) {
		parseCss(content).walkDecls('background', declaration => {
			const rule = declaration.parent;
			if (rule?.type !== 'rule' || !declaration.value.includes('--htk-glass-card-opacity')) return;
			if (article.matches(rule.selector)) backgrounds.push(declaration.value);
		});
	}
	return backgrounds;
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

test.each([['dark', 18], ['light', 8]] as const)('the %s timeline glass background leaves the welcome note untouched', (scheme, tint) => {
	const { document } = window;
	const html = document.documentElement;
	const glassUi = html.classList.contains('hataGlassUi');
	const previousScheme = html.getAttribute('data-color-scheme');
	html.classList.add('hataGlassUi');
	html.setAttribute('data-color-scheme', scheme);

	const timeline = document.createElement('section');
	timeline.setAttribute('data-streaming-notes', '');
	const timelineNote = document.createElement('article');
	timeline.append(timelineNote);
	const welcome = document.createElement('main');
	welcome.setAttribute('data-welcome-peek', '');
	document.body.append(timeline, welcome);
	const { element } = mount(note(), welcome);
	cleanups.push(() => {
		timeline.remove();
		welcome.remove();
		html.classList.toggle('hataGlassUi', glassUi);
		if (previousScheme === null) html.removeAttribute('data-color-scheme');
		else html.setAttribute('data-color-scheme', previousScheme);
	});

	const welcomeNote = element.querySelector('article[data-note-id]');
	if (!welcomeNote) throw new Error('WelcomeNote must render a note article');
	expect(timelineGlassBackgrounds(timelineNote).at(-1)).toContain(`var(--MI_THEME-accent) ${tint}%`);
	expect(timelineGlassBackgrounds(welcomeNote)).toEqual([]);
});

describe('Welcome public note content boundaries', () => {
	test('an empty CW still hides text and attachment sources until explicitly expanded', async () => {
		const { element } = mount(note({ cw: '', files: [image] }));
		const disclosure = element.querySelector<HTMLDetailsElement>('details')!;
		expect(disclosure.querySelector('summary')?.textContent).toBe('内容の注意書き');
		expect(element.textContent).not.toContain('本文の内容');
		expect(element.querySelector(`img[src="${image.thumbnailUrl}"]`)).toBeNull();
		expect(element.querySelector(`a[href="${image.url}"]`)).toBeNull();
		await setDisclosure(disclosure, true);
		expect(element.textContent).toContain('本文の内容');
		expect(element.querySelector(`img[src="${image.thumbnailUrl}"]`)?.getAttribute('alt')).toBe('Photo description');
		await setDisclosure(disclosure, false);
		expect(element.textContent).not.toContain('本文の内容');
		expect(element.querySelector(`img[src="${image.thumbnailUrl}"]`)).toBeNull();
	});

	test('a sensitive file needs its own disclosure even after the CW is opened', async () => {
		const { element } = mount(note({ cw: '内容注意', files: [{ ...image, isSensitive: true }] }));
		const cw = element.querySelector<HTMLDetailsElement>('details')!;
		await setDisclosure(cw, true);
		const file = element.querySelector<HTMLDetailsElement>('.files details')!;
		expect(file.textContent).toContain('閲覧注意のファイル');
		expect(file.querySelector('img, a')).toBeNull();
		await setDisclosure(file, true);
		expect(file.querySelector('img')?.getAttribute('src')).toBe(image.thumbnailUrl);
		expect(file.querySelector('a')?.getAttribute('rel')).toBe('noopener noreferrer');
		await setDisclosure(file, false);
		expect(file.querySelector('img, a')).toBeNull();
	});

	test('reusing a card for another note or a changed CW resets earlier disclosure consent', async () => {
		const { element, state } = mount(note({ cw: '最初の注意書き', files: [image] }));
		await setDisclosure(element.querySelector<HTMLDetailsElement>('details')!, true);
		expect(element.textContent).toContain('本文の内容');
		state.note = note({ cw: '変更後の注意書き', text: '新しい注意書きの内容', files: [image] });
		await nextTick();
		expect(element.textContent).not.toContain('新しい注意書きの内容');
		expect(element.querySelector(`img[src="${image.thumbnailUrl}"]`)).toBeNull();
		await setDisclosure(element.querySelector<HTMLDetailsElement>('details')!, true);
		state.note = note({ id: 'anothernote', cw: '変更後の注意書き', text: '別のノートの内容', files: [image] });
		await nextTick();
		expect(element.textContent).not.toContain('別のノートの内容');
	});

	test('reply, renote and reaction actions request login without mutating public data', async () => {
		const { element, state, signin } = mount(note({ reactions: [{ name: '🌼', count: 3, image: null }] }));
		const buttons = element.querySelectorAll<HTMLButtonElement>('button');
		expect(buttons).toHaveLength(4);
		for (const button of buttons) button.click();
		expect(signin).toHaveBeenCalledTimes(4);
		expect(state.note.reactions[0].count).toBe(3);
		expect(element.querySelector('footer a')?.getAttribute('href')).toBe('https://server.test/notes/publicnote');
		state.lang = 'en';
		await nextTick();
		expect(element.querySelector('footer button')?.getAttribute('aria-label')).toBe('Log in to reply');
	});
});
