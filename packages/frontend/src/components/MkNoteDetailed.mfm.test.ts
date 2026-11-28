/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, h, nextTick } from 'vue';
import { expect, test, vi } from 'vitest';
import Detail from './MkNoteDetailed.vue';
import Mfm from './global/MkMfm.js';
import type { entities } from 'cherrypick-js';

const capture = vi.hoisted(() => ({ note: undefined as entities.Note | undefined }));
vi.mock('@/composables/use-note-capture.js', () => ({ useNoteCapture: ({ note }: { note: entities.Note }) => {
	capture.note = note;
	return { $note: { reactions: {}, reactionCount: 0 }, subscribe: vi.fn() };
} }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { advancedMfm: true, hideAvatarsInNote: true, alwaysShowCw: false } } }));
vi.mock('@/store.js', () => ({ store: { s: {} } }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@@/js/config.js', () => ({ host: 'local.test', lang: 'ja-JP', url: 'https://local.test' }));
vi.mock('@/os.js', () => ({}));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _cw: { hide: 'Hide', show: 'Show' }, _visibility: {} }, tsx: { noteUpdatedAt: () => '' } } }));
vi.mock('@/instance.js', () => ({ instance: {} }));
vi.mock('@/events.js', () => ({ useGlobalEvent: vi.fn(), globalEvents: {} }));
vi.mock('@/plugin.js', () => ({ getPluginHandlers: () => [] }));
vi.mock('@/composables/use-note-charm-context.js', () => ({ useNoteCharmAvailability: () => ({ value: false }) }));
vi.mock('@/composables/use-note-removal.js', () => ({ useNoteRemoval: () => ({}) }));
vi.mock('@/composables/use-tooltip.js', () => ({ useTooltip: vi.fn() }));
vi.mock('@/utility/paginator.js', () => ({ Paginator: class {} }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: async () => [] }));
vi.mock('@/utility/hatasaba-device-prefs.js', () => ({ noteCharmDisplay: { value: {} } }));
vi.mock('@/utility/get-note-menu.js', () => ({}));
vi.mock('@/utility/reaction-picker.js', () => ({}));
vi.mock('@/utility/achievements.js', () => ({}));
vi.mock('@/utility/sound.js', () => ({}));
vi.mock('@/utility/please-login.js', () => ({}));
vi.mock('@/utility/check-word-mute.js', () => ({}));
vi.mock('@/utility/show-moved-dialog.js', () => ({}));
vi.mock('@/utility/url-preview.js', () => ({ isEnabledUrlPreview: () => false }));
vi.mock('@/components/global/MkCustomEmoji.vue', () => ({ default: (props: { name: string; url: string }) => h('img', { src: props.url, alt: props.name }) }));
vi.mock('@/components/MkGoogle.vue', () => ({ default: (props: { q: string }) => h('input', { 'data-mfm-search': '', value: props.q }) }));
vi.mock('@/components/MkNoteSub.vue', () => ({ default: () => null }));
vi.mock('@/components/MkNoteSimple.vue', () => ({ default: () => null }));
vi.mock('@/components/MkReactionsViewer.vue', () => ({ default: () => null }));
vi.mock('@/components/MkReactionsViewer.details.vue', () => ({ default: () => null }));
vi.mock('@/components/MkMediaList.vue', () => ({ default: () => null }));
vi.mock('@/components/MkCwButton.vue', () => ({ default: () => null }));
vi.mock('@/components/MkPoll.vue', () => ({ default: () => null }));
vi.mock('@/components/MkUsersTooltip.vue', () => ({ default: () => null }));
vi.mock('@/components/MkUrlPreview.vue', () => ({ default: () => null }));
vi.mock('@/components/MkInstanceTicker.vue', () => ({ default: () => null }));
vi.mock('@/components/MkUserRoleBadges.vue', () => ({ default: () => null }));
vi.mock('@/components/MkEvent.vue', () => ({ default: () => null }));
vi.mock('@/components/MkUserCardMini.vue', () => ({ default: () => null }));
vi.mock('@/components/MkPagination.vue', () => ({ default: () => null }));
vi.mock('@/components/MkReactionIcon.vue', () => ({ default: () => null }));
vi.mock('@/components/MkPostFormSimple.vue', () => ({ default: () => null }));
vi.mock('@/components/MkInfo.vue', () => ({ default: () => null }));
vi.mock('@/components/MkNoteCharm.vue', () => ({ default: () => null }));
vi.mock('@/components/MkNoteHistory.vue', () => ({ default: () => null }));
vi.mock('@/components/MkSwitch.vue', () => ({ default: () => null }));
vi.mock('@/components/MkLink.vue', () => ({ default: () => null }));
vi.mock('@/components/MkMention.vue', () => ({ default: () => null }));
vi.mock('@/components/MkCode.vue', () => ({ default: () => null }));
vi.mock('@/components/MkCodeInline.vue', () => ({ default: () => null }));
vi.mock('@/components/MkSparkle.vue', () => ({ default: () => null }));
vi.mock('@/components/global/MkA.vue', () => ({ default: () => null }));
vi.mock('@/components/global/MkTime.vue', () => ({ default: () => null }));
vi.mock('@/components/global/MkUrl.vue', () => ({ default: () => null }));
vi.mock('@/components/global/MkEmoji.vue', () => ({ default: () => null }));

test('detail view reparses live note text and CW with the current remote emoji dictionary', async () => {
	const note = {
		id: 'n', user: { id: 'u', username: 'u', host: 'remote.test' }, visibility: 'public',
		cw: 'warning :cat:', text: 'body :cat:', emojis: { cat: 'https://remote.test/cat.png' },
		createdAt: '2026-11-18T00:00:00Z', files: [], fileIds: [], reactions: {}, reactionCount: 0,
	} as unknown as entities.Note;
	const host = window.document.createElement('div');
	const app = createApp(() => h(Detail, { note }));
	app.component('Mfm', Mfm);
	for (const name of ['MkA', 'MkUserName', 'MkAcct', 'MkTime', 'MkAvatar', 'MkResult', 'MkVisibility', 'MkLoading', 'MkInstanceCardMini', 'MkChannelPreview']) app.component(name, () => null);
	for (const name of ['hotkey', 'tooltip', 'user-preview', 'click-anime']) app.directive(name, {});
	app.mount(host);
	try {
		expect(Array.from(host.querySelectorAll('img[alt="cat"]'), node => node.getAttribute('src'))).toEqual([note.emojis?.cat, note.emojis?.cat]);
		const live = capture.note;
		if (!live) throw new Error('Detail did not register its displayed note for updates');
		Object.assign(live, { cw: 'warning :dog:', text: '新しい用語 [検索]', emojis: { dog: 'https://remote.test/dog.png' } });
		await nextTick();
		expect(host.querySelector('img[alt="dog"]')?.getAttribute('src')).toBe('https://remote.test/dog.png');
		expect(host.querySelector('img[alt="cat"]')).toBeNull();
		const query = () => host.querySelector<HTMLInputElement>('[data-mfm-search]')?.value;
		expect(query()).toBe('新しい用語');
		live.text = 'updated term [Search]';
		await nextTick();
		expect(query()).toBe('updated term');
		live.text = '그대로 [검색]';
		await nextTick();
		expect(query()).toBeUndefined();
		expect(host.textContent).toContain('그대로 [검색]');
	} finally {
		app.unmount();
	}
});
