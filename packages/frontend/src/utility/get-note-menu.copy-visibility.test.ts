/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ref } from 'vue';
import { getNoteMenu } from './get-note-menu.js';
import type * as Misskey from 'cherrypick-js';
import type { MenuItem } from '@/types/menu.js';

const mocks = vi.hoisted(() => ({
	signedIn: true,
	account: { id: 'me', policies: { canEditNote: false, canAutoRenote: true, autoRenoteMonthlyLimit: 10, canPublicNote: true } },
	prefs: { devMode: false, disableNyaize: false, showCopyVisibilityButtonInNoteFooter: false },
	api: vi.fn(),
	post: vi.fn(),
	popup: vi.fn(),
}));
vi.mock('@/i.js', () => ({ get $i() { return mocks.signedIn ? mocks.account : null; } }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { note: 'Note', copyLink: 'Copy link', copyContent: 'Copy content', _autoRenote: { set: 'Automatic renotes', manage: 'Manage automatic renotes' }, _noteCharm: {}, _hata: { _favoriteFolders: {}, _copyVisibility: { title: '公開範囲のコピー' } } } } }));
vi.mock('@/os.js', () => ({ popup: mocks.popup, post: mocks.post }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/events.js', () => ({ globalEvents: { emit: vi.fn() } }));
vi.mock('./achievements.js', () => ({ claimAchievement: vi.fn() }));
vi.mock('@/utility/navigator.js', () => ({ isSupportShare: () => false }));
vi.mock('@/preferences.js', () => ({ prefer: { get s() { return mocks.prefs; } } }));
vi.mock('@/plugin.js', () => ({ getPluginHandlers: () => [] }));
vi.mock('@/components/MkRippleEffect.vue', () => ({ default: { render: () => null } }));
vi.mock('@/utility/get-user-menu.js', () => ({ getUserMenu: () => [] }));
vi.mock('@/utility/favorite-folders.js', () => ({ openFavoriteFolderPicker: vi.fn(), removeFavoriteNote: vi.fn() }));
vi.mock('@/store.js', () => ({ store: { s: {} } }));
vi.mock('@/instance.js', () => ({ instance: {} }));
vi.mock('@/cache.js', () => ({ clipsCache: { fetch: vi.fn() }, favoritedChannelsCache: { fetch: vi.fn(async () => []) } }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { getItem: () => null, setItem: vi.fn() } }));

function fixture(overrides: Partial<Misskey.entities.Note> = {}): Misskey.entities.Note {
	return {
		id: 'note-1', userId: 'other', user: { id: 'other', username: 'other', host: null },
		createdAt: new Date().toISOString(), visibility: 'followers', localOnly: true, text: 'text',
		renote: null, reply: null, channel: null, renoteId: null, replyId: null, files: [], fileIds: [], poll: null, cw: null,
		...overrides,
	} as unknown as Misskey.entities.Note;
}

function plainItems(note: Misskey.entities.Note) {
	const { menu } = getNoteMenu({ note, viewTextSource: ref(false), noNyaize: ref(false) });
	return menu.filter((item): item is Exclude<MenuItem, Promise<MenuItem>> => !(item instanceof Promise));
}

function copyVisibilityItem(note: Misskey.entities.Note) {
	return plainItems(note).find(item => 'text' in item && item.text === '公開範囲のコピー');
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.signedIn = true;
	mocks.prefs.showCopyVisibilityButtonInNoteFooter = false;
	mocks.api.mockImplementation(async () => ({ isFavorited: false, isMutedThread: false }));
});

describe('note menu: 公開範囲のコピー', () => {
	// 旗鯖fork(2026-11-27 利用者の指示): メニューの項目は設定に関係なく出す。設定はボタン列のコピーボタンだけを切り替える
	test.each([false, true])('appears right after copy content with the copy icon regardless of the footer button setting (%s)', setting => {
		mocks.prefs.showCopyVisibilityButtonInNoteFooter = setting;
		const items = plainItems(fixture());
		const contentIndex = items.findIndex(item => 'text' in item && item.text === 'Copy content');
		expect(contentIndex).toBeGreaterThanOrEqual(0);
		expect(items[contentIndex + 1]).toMatchObject({ text: '公開範囲のコピー', icon: 'ti ti-copy' });
	});

	test('is hidden for signed-out viewers', () => {
		mocks.signedIn = false;
		expect(copyVisibilityItem(fixture())).toBeUndefined();
	});

	test('opens a post request with the note visibility and federation setting', () => {
		const item = copyVisibilityItem(fixture());
		expect(item).toHaveProperty('action');
		(item as unknown as { action: () => void }).action();
		expect(mocks.post).toHaveBeenCalledWith({ initialVisibility: 'followers', initialLocalOnly: true, visibilityCopy: true });
	});

	test('copies the renoted note for a pure renote', () => {
		const target = fixture({ id: 'target', visibility: 'home', localOnly: false });
		const renote = fixture({ id: 'renote', visibility: 'public', localOnly: true, text: null, renote: target, renoteId: 'target' } as Partial<Misskey.entities.Note>);
		(copyVisibilityItem(renote) as unknown as { action: () => void }).action();
		expect(mocks.post).toHaveBeenCalledWith({ initialVisibility: 'home', initialLocalOnly: false, visibilityCopy: true });
	});
});
