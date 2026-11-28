/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const state = vi.hoisted(() => ({ mountedUrls: 0 }));
vi.mock('@@/js/config.js', () => ({ host: 'local.test' }));
vi.mock('cherrypick-js', () => ({ nyaize: (text: string) => text }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { advancedMfm: true, animatedMfm: true } } }));
vi.mock('@/i18n.js', () => ({ i18n: {
	ts: { deletedNote: 'deleted', invisibleNote: 'private', poll: 'poll' },
	tsx: { withNFiles: ({ n }: { n: number }) => `${n} files` },
} }));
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
vi.mock('@/components/global/MkCustomEmoji.vue', async () => {
	const { h: element } = await import('vue');
	return { default: ({ url }: { url: string }) => element('img', { src: url }) };
});
vi.mock('@/components/MkCode.vue', () => ({ default: {} }));
vi.mock('@/components/MkCodeInline.vue', () => ({ default: {} }));
vi.mock('@/components/MkGoogle.vue', () => ({ default: {} }));
vi.mock('@/components/MkSparkle.vue', () => ({ default: {} }));
vi.mock('@/components/global/MkA.vue', () => ({ default: {} }));

import Mfm from './MkMfm.js';
import type { entities } from 'cherrypick-js';
import MkNoteSummary from '@/components/MkNoteSummary.vue';
import { getNoteSummary } from '@/utility/get-note-summary.js';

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

function remoteNote(host: string, text: string, fields: Partial<entities.Note> = {}): entities.Note {
	return {
		id: host, user: { id: host, host, emojis: { wave: `https://${host}/name.png` } },
		text, emojis: { wave: `https://${host}/wave.png` }, ...fields,
	} as entities.Note;
}

test('collapsed notes render each reply and quote with its own dictionary and respect CW edits', async () => {
	const note = ref(remoteNote('a.test', ' private :wave: ', {
		cw: '  CW :wave:  ', replyId: 'b', reply: remoteNote('b.test', '  reply :wave:  '),
		renoteId: 'c', renote: remoteNote('c.test', 'quote :wave: :absent:'),
	}));
	const host = window.document.createElement('div');
	const app = createApp(() => h(MkNoteSummary, { note: note.value }));
	app.mount(host);
	cleanups.push(() => app.unmount());
	const urls = () => Array.from(host.querySelectorAll('img'), img => img.getAttribute('src'));
	expect(urls()).toEqual(['https://a.test/wave.png', 'https://b.test/wave.png', 'https://c.test/wave.png']);
	expect(host.textContent).toBe('CW     RE: reply   RN: quote  :absent:');
	expect(getNoteSummary(note.value)).toBe('CW :wave:  \n\nRE: reply :wave:\n\nRN: quote :wave: :absent:');

	if (!note.value.reply || !note.value.renote) throw new Error('Both summary references must be present');
	note.value.reply.emojis = {};
	note.value.renote.isHidden = true;
	await nextTick();
	expect(urls()).toEqual(['https://a.test/wave.png']);
	expect(host.textContent).toContain('RE: reply :wave:');
	expect(host.textContent).toContain('RN: (private)');
	expect(host.textContent).not.toContain('quote');
});

test('summary text retains attachment and poll labels, missing references and visibility boundaries', () => {
	const nested = remoteNote('b.test', 'secret', {
		deletedAt: '2026-11-18', replyId: 'a', reply: remoteNote('c.test', 'private reference'),
	});
	const note = remoteNote('a.test', '  ', {
		files: [{} as entities.DriveFile], poll: { choices: [], multiple: false, expiresAt: null },
		replyId: 'b', reply: nested, renoteId: 'missing',
	});
	expect(getNoteSummary(note)).toBe('(1 files) (poll)\n\nRE: (deleted)\n\nRN: ...');
	expect(getNoteSummary(note, { showFiles: false, showPoll: false, showReply: false })).toBe('RN: ...');
	expect(getNoteSummary({ ...note, isHidden: true })).toBe('(private)');
	expect(getNoteSummary({ ...note, cw: '', replyId: null, renoteId: null }, { showFiles: false, showPoll: false })).toBe('');
});
