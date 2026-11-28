/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import MkStreamingNotificationsTimeline from './MkStreamingNotificationsTimeline.vue';
import { forgetNotificationUnreadState } from '@/utility/notification-unread-state.js';

const fixture = vi.hoisted(() => ({
	api: vi.fn(),
	events: new Map<string, (event: any) => void>(),
	streamEvents: new Map<string, () => void>(),
	intersection: null as IntersectionObserverCallback | null,
	observed: new Set<Element>(),
	account: null as null | { id: string; hasUnreadNotification: boolean; unreadNotificationsCount: number },
	accountUpdates: vi.fn(),
	realtimeMode: true,
}));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: (...args: unknown[]) => fixture.api(...args) }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { useGroupedNotifications: false, enablePullToRefresh: false, animation: false, enableInfiniteScroll: false, enableAbsoluteTime: false, pollingInterval: 3 } } }));
vi.mock('@/store.js', () => ({ store: { s: { get realtimeMode() { return fixture.realtimeMode; } } } }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { noNotifications: 'empty', loadMore: 'more' } } }));
vi.mock('@/i.js', () => ({ get $i() { return fixture.account; } }));
vi.mock('@/accounts.js', () => ({ updateCurrentAccount: (partial: object) => {
	Object.assign(fixture.account!, partial);
	fixture.accountUpdates(partial);
} }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { getItem: () => null, setItem: vi.fn() } }));
vi.mock('@/events.js', () => ({ globalEvents: { on: vi.fn(), off: vi.fn() } }));
vi.mock('@/stream.js', () => ({ useStream: () => ({
	useChannel: () => ({ on: (name: string, listener: (event: any) => void) => fixture.events.set(name, listener), dispose: vi.fn() }),
	on: (name: string, listener: () => void) => fixture.streamEvents.set(name, listener),
	off: (name: string) => fixture.streamEvents.delete(name),
}) }));
vi.mock('@@/js/use-document-visibility.js', async () => { const { ref } = await import('vue'); return { useDocumentVisibility: () => ref('visible') }; });
vi.mock('@@/js/scroll.js', () => ({ getScrollContainer: () => null, scrollToTop: vi.fn() }));
vi.mock('@/components/MkPullToRefresh.vue', () => ({ default: defineComponent({ render() { return h('div', this.$slots.default?.()); } }) }));
vi.mock('@/components/MkNotification.vue', () => ({ default: defineComponent({ props: ['notification'], render() { return h('article', { 'data-title': this.notification.title }, this.notification.title); } }) }));
vi.mock('@/components/MkHataFeedNotificationGroup.vue', () => ({ default: defineComponent({ render: () => h('div') }) }));
vi.mock('@/components/MkNote.vue', () => ({ default: defineComponent({ render: () => h('div') }) }));

type Notification = { id: string; type: 'app'; title: string; header: string; body: string; createdAt: string };
const item = (id: string, title: string): Notification => ({ id, type: 'app', title, header: 'ordinary', body: '', createdAt: '2026-09-30T00:00:00.000Z' });

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>(done => { resolve = done; });
	return { promise, resolve };
}

let app: ReturnType<typeof createApp> | null;
let host: HTMLElement;

async function settle() { for (let i = 0; i < 8; i++) { await Promise.resolve(); await nextTick(); } }

function mount(props: Record<string, unknown> = {}) {
	host = window.document.createElement('div'); window.document.body.append(host);
	// undefined を渡した props は、渡さなかったことにする（Vue の真偽値の変換は「キーがない」ときだけ起きる）。
	const merged = Object.fromEntries(Object.entries({ active: true, notUseGrouped: true, ...props }).filter(([, value]) => value !== undefined));
	app = createApp(MkStreamingNotificationsTimeline, merged);
	for (const name of ['MkLoading', 'MkError', 'MkResult']) app.component(name, { render: () => h('div') });
	app.directive('appear', {});
	app.mount(host);
}

function changed(ids: string[]) { fixture.events.get('notificationChanged')!({ ids }); }

function title() { return host.querySelector('article')?.getAttribute('data-title') ?? null; }

beforeEach(() => {
	fixture.api.mockReset(); fixture.events.clear(); fixture.streamEvents.clear(); fixture.intersection = null; fixture.observed.clear();
	fixture.account = null; fixture.accountUpdates.mockClear(); fixture.realtimeMode = true;
	vi.stubGlobal('IntersectionObserver', class {
		constructor(callback: IntersectionObserverCallback) { fixture.intersection = callback; }
		observe(target: Element) { fixture.observed.add(target); }
		disconnect() { fixture.observed.clear(); }
	});
});
afterEach(() => { app?.unmount(); app = null; host?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); forgetNotificationUnreadState('owner-a'); });

function showList(isIntersecting = true) {
	if (!fixture.intersection) throw new Error('The list must watch whether it is on screen');
	fixture.intersection([{ target: host.firstElementChild!, isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver);
}

function calls(endpoint: string) { return fixture.api.mock.calls.filter(([name]) => name === endpoint); }

function readableApi(list: unknown[]) {
	fixture.api.mockImplementation((endpoint: string) => endpoint === 'i/notifications'
		? Promise.resolve(list)
		: endpoint === 'notifications/unread-count'
			? Promise.resolve({ unreadNotificationsCount: 0, revision: String(calls('notifications/unread-count').length) })
			: Promise.resolve());
}

// 旗鯖fork: 一覧が画面に出ているあいだは、届いている通知をすべて既読にする（本家と同じ）。
// 画面に映った行だけを既読にしていた頃は、スクロールしなかった通知やタブ・種類フィルタで
// 隠れた通知が未読のまま残り、サイドメニューと下部ナビのバッジが増え続けていた。
test.each([
	{},
	{ excludeTypes: ['app'] },
	{ excludeTypes: ['app'], excludeBots: true },
])('showing the list reads every delivered notification, even ones it does not display: %j', async filters => {
	fixture.realtimeMode = false;
	fixture.account = { id: 'owner-a', hasUnreadNotification: true, unreadNotificationsCount: 3 };
	readableApi([item('one', 'shown')]);
	mount(filters); await settle();
	expect(calls('notifications/mark-all-as-read')).toHaveLength(0);
	showList(); await settle();
	expect(calls('notifications/mark-all-as-read')).toEqual([['notifications/mark-all-as-read', {}]]);
	expect(calls('notifications/mark-as-read')).toHaveLength(0);
	expect(fixture.account).toMatchObject({ hasUnreadNotification: false, unreadNotificationsCount: 0 });
});

// ウィジェットとデッキのカラムは active を渡さない。Vue は省略された真偽値の props を false にするため、
// 既定値がないと「非アクティブ」と判定され、いつまでも既読にならなかった。
test('a widget or deck column that omits active still reads while shown', async () => {
	fixture.account = { id: 'owner-a', hasUnreadNotification: true, unreadNotificationsCount: 2 };
	readableApi([item('one', 'shown')]);
	mount({ active: undefined }); await settle();
	showList(); await settle();
	expect(calls('notifications/mark-all-as-read')).toHaveLength(1);
	expect(fixture.account).toMatchObject({ hasUnreadNotification: false, unreadNotificationsCount: 0 });
});

test('an empty list still reads what its filters hide', async () => {
	fixture.account = { id: 'owner-a', hasUnreadNotification: true, unreadNotificationsCount: 2 };
	readableApi([]);
	mount({ excludeTypes: ['app'], excludeBots: true }); await settle();
	showList(); await settle();
	expect(calls('notifications/mark-all-as-read')).toHaveLength(1);
	expect(fixture.account).toMatchObject({ hasUnreadNotification: false, unreadNotificationsCount: 0 });
});

test.each([
	['off screen or in a hidden deck tab', {}, false],
	['an inactive tab', { active: false }, true],
])('a list that is %s reads nothing', async (_label, props, onScreen) => {
	fixture.account = { id: 'owner-a', hasUnreadNotification: true, unreadNotificationsCount: 3 };
	readableApi([item('one', 'shown')]);
	mount(props); await settle();
	showList(onScreen); await settle();
	expect(calls('notifications/mark-all-as-read')).toHaveLength(0);
	expect(fixture.account).toMatchObject({ hasUnreadNotification: true, unreadNotificationsCount: 3 });
});

test('the list reads as soon as a hidden tab becomes visible', async () => {
	fixture.account = { id: 'owner-a', hasUnreadNotification: true, unreadNotificationsCount: 1 };
	readableApi([item('one', 'shown')]);
	mount(); await settle();
	showList(false); await settle();
	expect(calls('notifications/mark-all-as-read')).toHaveLength(0);
	showList(true); await settle();
	expect(calls('notifications/mark-all-as-read')).toHaveLength(1);
});

test('a notification that arrives while the list is shown is read too', async () => {
	fixture.account = reactive({ id: 'owner-a', hasUnreadNotification: true, unreadNotificationsCount: 1 });
	readableApi([item('one', 'shown')]);
	mount(); await settle();
	showList(); await settle();
	expect(calls('notifications/mark-all-as-read')).toHaveLength(1);
	expect(fixture.account).toMatchObject({ hasUnreadNotification: false, unreadNotificationsCount: 0 });
	Object.assign(fixture.account, { hasUnreadNotification: true, unreadNotificationsCount: 1 });
	await settle();
	expect(calls('notifications/mark-all-as-read')).toHaveLength(2);
	expect(fixture.account).toMatchObject({ hasUnreadNotification: false, unreadNotificationsCount: 0 });
});

test('nothing is sent while nothing is unread', async () => {
	fixture.account = { id: 'owner-a', hasUnreadNotification: false, unreadNotificationsCount: 0 };
	readableApi([item('one', 'shown')]);
	mount(); await settle();
	showList(); await settle();
	expect(calls('notifications/mark-all-as-read')).toHaveLength(0);
});

test('a list that failed to load reads nothing', async () => {
	fixture.account = { id: 'owner-a', hasUnreadNotification: true, unreadNotificationsCount: 1 };
	fixture.api.mockImplementation((endpoint: string) => endpoint === 'i/notifications' ? Promise.reject(new Error('failed')) : Promise.resolve());
	mount(); await settle();
	showList(); await settle();
	expect(calls('notifications/mark-all-as-read')).toHaveLength(0);
});

test('a failed read does not reconcile the badge', async () => {
	fixture.account = { id: 'owner-a', hasUnreadNotification: true, unreadNotificationsCount: 1 };
	fixture.api.mockImplementation((endpoint: string) => endpoint === 'i/notifications'
		? Promise.resolve([item('one', 'shown')])
		: endpoint === 'notifications/mark-all-as-read'
			? Promise.reject(new Error('failed'))
			: Promise.resolve());
	mount(); await settle();
	showList(); await settle();
	expect(calls('notifications/unread-count')).toHaveLength(0);
	expect(fixture.accountUpdates).not.toHaveBeenCalled();
});

test('out-of-order show responses cannot replace a newer notification revision', async () => {
	const first = deferred<Notification[]>();
	let showCalls = 0;
	fixture.api.mockImplementation((endpoint: string) => endpoint === 'i/notifications' ? Promise.resolve([item('one', 'initial')]) : endpoint === 'notifications/show' ? ++showCalls === 1 ? first.promise : Promise.resolve([item('one', 'newest')]) : Promise.resolve());
	mount(); await settle();
	changed(['one']); changed(['one']); await settle();
	expect(title()).toBe('newest');
	first.resolve([item('one', 'stale')]); await settle();
	expect(title()).toBe('newest');
});

test('a deleted sole row restores at its recorded position without treating it as a new arrival', async () => {
	let showCalls = 0;
	fixture.api.mockImplementation((endpoint: string) => endpoint === 'i/notifications' ? Promise.resolve([item('one', 'before')]) : endpoint === 'notifications/show' ? Promise.resolve(++showCalls === 1 ? [] : [item('one', 'restored')]) : Promise.resolve());
	mount(); await settle();
	changed(['one']); await settle(); expect(title()).toBeNull();
	changed(['one']); await settle(); expect(title()).toBe('restored');
	expect(fixture.api.mock.calls.filter(([endpoint]) => endpoint === 'notifications/mark-as-read')).toHaveLength(0);
});

test('an old list response stays hidden until its changed ID is revalidated after commit', async () => {
	const oldList = deferred<Notification[]>();
	const recheck = deferred<Notification[]>();
	let showCalls = 0;
	fixture.api.mockImplementation((endpoint: string) => endpoint === 'i/notifications' ? oldList.promise : endpoint === 'notifications/show' ? ++showCalls === 1 ? Promise.resolve([]) : recheck.promise : Promise.resolve());
	mount(); await settle();
	changed(['one']); await settle();
	oldList.resolve([item('one', 'deleted title')]); await settle();
	expect(title()).toBeNull();
	expect(showCalls).toBe(2);
	recheck.resolve([]); await settle();
	expect(title()).toBeNull();
});

test('a stale initial response cannot overwrite a completed reload after a deletion', async () => {
	const stale = deferred<Notification[]>();
	let listCalls = 0;
	fixture.api.mockImplementation((endpoint: string) => endpoint === 'i/notifications' ? ++listCalls === 1 ? stale.promise : Promise.resolve([]) : endpoint === 'notifications/show' ? Promise.resolve([]) : Promise.resolve());
	mount(); await settle();
	changed(['one']); await settle();
	fixture.events.get('notificationFlushed')!({ unreadNotificationsCount: 0, revision: '2' });
	await settle();
	expect(title()).toBeNull();
	stale.resolve([item('one', 'deleted title')]); await settle();
	expect(title()).toBeNull();
});

test('reconnection reloads the authorized page to drop stale loaded rows', async () => {
	let listCalls = 0;
	fixture.api.mockImplementation((endpoint: string) => endpoint === 'i/notifications' ? Promise.resolve(++listCalls === 1 ? [item('one', 'before')] : []) : Promise.resolve());
	mount(); await settle();
	expect(title()).toBe('before');
	fixture.streamEvents.get('_connected_')!(); await settle();
	expect(title()).toBeNull();
	expect(listCalls).toBe(2);
});
