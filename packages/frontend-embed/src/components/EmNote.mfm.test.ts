/* SPDX-License-Identifier: AGPL-3.0-only */
// @vitest-environment happy-dom
import { createApp, h, nextTick, reactive } from 'vue';
import { expect, test, vi } from 'vitest';
import { MediaProxy } from '@@/js/media-proxy.js';
import EmNote from './EmNote.vue';
import EmNoteDetailed from './EmNoteDetailed.vue';
import EmNoteSub from './EmNoteSub.vue';
import type { entities } from 'cherrypick-js';
import { DI } from '@/di.js';

vi.mock('@@/js/config.js', () => ({ host: 'local.test', url: 'https://local.test' }));
vi.mock('@/custom-emojis.js', () => ({ customEmojisMap: new Map() }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _cw: { show: 'Show', hide: 'Hide' } } } }));
vi.mock('@/components/EmNoteHeader.vue', () => ({ default: () => null }));
vi.mock('@/components/EmAvatar.vue', () => ({ default: () => null }));
vi.mock('@/components/EmAcct.vue', () => ({ default: () => null }));
vi.mock('@/components/EmUserName.vue', () => ({ default: () => null }));
vi.mock('@/components/EmTime.vue', () => ({ default: () => null }));
vi.mock('@/components/EmReactionsViewer.vue', () => ({ default: () => null }));
vi.mock('@/components/EmPoll.vue', () => ({ default: () => null }));
vi.mock('@/components/EmMediaList.vue', () => ({ default: () => null }));
vi.mock('@/components/EmNoteSimple.vue', () => ({ default: () => null }));

test.each([['list', EmNote], ['detail', EmNoteDetailed], ['subnote', EmNoteSub]] as const)('embedded %s passes note emoji URLs to both CW and body', async (_, Note) => {
	const note = reactive({
		id: 'n', user: { id: 'u', host: 'remote.test', username: 'u' }, visibility: 'public',
		cw: 'CW :wave:', text: 'body :wave: :unlisted:', emojis: { wave: 'https://remote.test/new.png' },
		files: [], fileIds: [], reactions: {}, createdAt: '2026-11-18T00:00:00Z',
	} as unknown as entities.Note);
	const host = window.document.createElement('div');
	const app = createApp(() => h(Note, { note }));
	const meta = { mediaProxy: 'https://local.test/proxy' } as entities.MetaDetailed;
	app.provide(DI.serverMetadata, meta);
	app.provide(DI.mediaProxy, new MediaProxy(meta, 'https://local.test'));
	app.directive('user-preview', {});
	app.directive('tooltip', {});
	app.mount(host);
	try {
		const images = () => Array.from(host.querySelectorAll('img[alt=":wave:"]'), img => img.getAttribute('src'));
		expect(images()).toHaveLength(2);
		expect(images().every(src => src?.includes(encodeURIComponent('https://remote.test/new.png')))).toBe(true);
		expect(host.textContent).toContain(':unlisted:');
		note.text = 'updated search [Search]';
		await nextTick();
		expect(host.textContent).toContain('updated search');
		expect(images()).toHaveLength(1);
	} finally {
		app.unmount();
	}
});
