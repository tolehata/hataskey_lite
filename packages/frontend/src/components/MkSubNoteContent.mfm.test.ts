/* SPDX-License-Identifier: AGPL-3.0-only */
import { EventEmitter } from 'eventemitter3';
import { createApp, h, nextTick } from 'vue';
import { expect, test, vi } from 'vitest';
import MkNoteSimple from './MkNoteSimple.vue';
import MkNoteSub from './MkNoteSub.vue';
import Mfm from './global/MkMfm.js';
import type { entities } from 'cherrypick-js';

const prefs = vi.hoisted(() => ({ hideAvatarsInNote: true, advancedMfm: true, alwaysShowCw: false }));
const stream = Object.assign(new EventEmitter(), { send: vi.fn() });
vi.mock('@/stream.js', () => ({ useStream: () => stream }));
vi.mock('@/store.js', () => ({ store: { s: { realtimeMode: true } } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: prefs } }));
vi.mock('@/i.js', () => ({ $i: { id: 'viewer', mutedWords: [] } }));
vi.mock('@@/js/config.js', () => ({ host: 'local.test', url: 'https://local.test', lang: 'ja' }));
vi.mock('@@/js/interval.js', () => ({ createVisibilityAwareInterval: () => vi.fn() }));
vi.mock('@/router.js', () => ({ mainRouter: {}, useRouter: () => ({}) }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _cw: { show: 'Show', hide: 'Hide' } }, tsx: { _cw: { chars: () => '' } } } }));
vi.mock('@/os.js', () => ({}));
vi.mock('@/instance.js', () => ({ instance: {} }));
vi.mock('@/events.js', () => ({ globalEvents: {} }));
vi.mock('@/utility/scroll-to-visibility.js', () => ({ scrollToVisibility: () => ({ showEl: false }) }));
vi.mock('@/utility/check-word-mute.js', () => ({ checkWordMute: () => false }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/utility/muted-reactions.js', () => ({}));
vi.mock('@/utility/get-note-menu.js', () => ({}));
vi.mock('@/utility/reaction-picker.js', () => ({}));
vi.mock('@/utility/sound.js', () => ({}));
vi.mock('@/utility/please-login.js', () => ({}));
vi.mock('@/utility/show-moved-dialog.js', () => ({}));
vi.mock('@/utility/achievements.js', () => ({}));
vi.mock('@/composables/use-tooltip.js', () => ({ useTooltip: vi.fn() }));
vi.mock('@/components/MkNoteHeader.vue', () => ({ default: () => null }));
vi.mock('@/components/MkEvent.vue', () => ({ default: () => null }));
vi.mock('@/components/MkInstanceTicker.vue', () => ({ default: () => null }));
vi.mock('@/components/MkMediaList.vue', () => ({ default: () => null }));
vi.mock('@/components/MkUsersTooltip.vue', () => ({ default: () => null }));
vi.mock('@/components/MkReactionsViewer.vue', () => ({ default: () => null }));
vi.mock('@/components/MkReactionsViewer.details.vue', () => ({ default: () => null }));
vi.mock('@/components/MkPoll.vue', () => ({ default: () => null }));
vi.mock('@/components/MkLink.vue', () => ({ default: () => null }));
vi.mock('@/components/MkMention.vue', () => ({ default: () => null }));
vi.mock('@/components/MkCode.vue', () => ({ default: () => null }));
vi.mock('@/components/MkCodeInline.vue', () => ({ default: () => null }));
vi.mock('@/components/MkGoogle.vue', () => ({ default: () => null }));
vi.mock('@/components/MkSparkle.vue', () => ({ default: () => null }));
vi.mock('@/components/global/MkA.vue', () => ({ default: () => null }));
vi.mock('@/components/global/MkTime.vue', () => ({ default: () => null }));
vi.mock('@/components/global/MkUrl.vue', () => ({ default: () => null }));
vi.mock('@/components/global/MkEmoji.vue', () => ({ default: () => null }));
vi.mock('@/components/global/MkCustomEmoji.vue', () => ({
	default: (props: { name: string; url: string }) => h('img', { alt: props.name, src: props.url }),
}));

test.each([
	['quote', false], ['reply', false], ['quote', true], ['reply', true],
] as const)('%s updates the same captured subnote and resets the new CW with alwaysShowCw=%s', async (view, alwaysShowCw) => {
	const Parent = view === 'quote' ? MkNoteSimple : MkNoteSub;
	prefs.alwaysShowCw = alwaysShowCw;
	stream.send.mockClear();
	const note = {
		id: 'same', createdAt: new Date().toISOString(), user: { id: 'u', host: 'remote.test' }, visibility: 'public',
		cw: 'old warning :cat:', text: 'old body :cat:', emojis: { cat: 'https://remote.test/old.png' },
		files: [], reactions: {}, reactionCount: 0,
	} as unknown as entities.Note;
	const host = window.document.createElement('div');
	const app = createApp(() => h(Parent, { note }));
	// eslint-disable-next-line vue/multi-word-component-names -- Match the application's global component name.
	app.component('Mfm', Mfm);
	for (const name of ['MkA', 'MkUserName', 'MkTime', 'MkAvatar', 'I18n']) app.component(name, () => null);
	for (const name of ['user-preview', 'tooltip']) app.directive(name, {});
	app.mount(host);
	try {
		expect(stream.send).toHaveBeenCalledExactlyOnceWith('sr', { id: note.id });
		const warning = host.querySelector('p');
		const button = warning?.querySelector('button');
		const body = warning?.nextElementSibling;
		if (!button || !(body instanceof HTMLElement)) throw new Error('Missing CW controls or subnote body');
		expect(body.style.display).toBe(alwaysShowCw ? '' : 'none');
		button.click();
		await nextTick();
		expect(body.style.display).toBe(alwaysShowCw ? 'none' : '');
		expect(body.textContent).toContain('old body');

		stream.emit('noteUpdated', { id: note.id, type: 'updated', body: {
			cw: 'edited warning :dog:', text: '**edited body** :dog:', emojis: { dog: 'https://remote.test/new.png' },
		} });
		await nextTick();
		expect(warning?.textContent).toContain('edited warning');
		expect(warning?.querySelector('img')?.getAttribute('src')).toBe('https://remote.test/new.png');
		expect(body.style.display).toBe(alwaysShowCw ? '' : 'none');
		expect(body.querySelector('b')?.textContent).toBe('edited body');
		expect(body.querySelector('img')?.getAttribute('src')).toBe('https://remote.test/new.png');
		expect(host.textContent).not.toContain('old body');
		expect(host.querySelector('img[alt="cat"]')).toBeNull();
		expect(stream.send).toHaveBeenCalledTimes(1);
	} finally {
		app.unmount();
	}
});
