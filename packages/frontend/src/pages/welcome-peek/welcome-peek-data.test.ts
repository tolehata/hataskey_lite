/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { featuredWelcomeNotes, PEEK_WINDOW, recentWelcomeNotes, useWelcomePeekData } from './welcome-peek-data.js';
import { instance } from '@/instance.js';

const mocks = vi.hoisted(() => ({ api: vi.fn(), get: vi.fn() }));
vi.mock('@@/js/config.js', () => ({ url: 'https://server.test' }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api, misskeyApiGet: mocks.get }));
vi.mock('@/instance.js', async () => {
	const { reactive } = await import('vue');
	return { instance: reactive({
		policies: { ltlAvailable: true }, clientOptions: { showTimelineForVisitor: true, showActivitiesForVisitor: false }, federation: 'none',
	}) };
});

const settings = instance as unknown as {
	policies: { ltlAvailable: boolean };
	clientOptions: { showTimelineForVisitor: boolean; showActivitiesForVisitor: boolean };
	federation: 'all' | 'none' | 'specified';
};
const NOW = Date.parse('2026-11-11T03:00:00Z');
const note = (id: string, time = NOW, fields: Record<string, unknown> = {}) => ({
	id, createdAt: new Date(time).toISOString(), visibility: 'public', text: `note ${id}`,
	user: { id: 'author', name: 'Author', username: 'author', host: null }, ...fields,
});
const cleanups: (() => void)[] = [];

function mountData(initialFlow = true) {
	const flowing = ref(initialFlow);
	let state!: ReturnType<typeof useWelcomePeekData>;
	const app = createApp(defineComponent({ setup() { state = useWelcomePeekData(flowing); return () => h('div'); } }));
	const element = window.document.createElement('div');
	window.document.body.append(element);
	app.mount(element);
	let disposed = false;
	const unmount = () => { if (!disposed) { disposed = true; app.unmount(); element.remove(); } };
	cleanups.push(unmount);
	return { state, flowing, unmount };
}

async function settle() {
	for (let index = 0; index < 6; index++) await Promise.resolve();
	await nextTick();
}

function deferApi() {
	const requests: { endpoint: string; signal: AbortSignal; resolve: (value: unknown) => void; reject: (reason: Error) => void }[] = [];
	mocks.api.mockImplementation((endpoint: string, _params: unknown, _token: unknown, signal: AbortSignal) => new Promise((resolve, reject) => {
		requests.push({ endpoint, signal, resolve, reject });
	}));
	return requests;
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(NOW);
	mocks.api.mockReset().mockResolvedValue([]);
	mocks.get.mockReset().mockResolvedValue([]);
	settings.policies.ltlAvailable = true;
	settings.clientOptions.showTimelineForVisitor = true;
	settings.clientOptions.showActivitiesForVisitor = false;
	settings.federation = 'none';
});
afterEach(async () => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	await settle();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('six-hour public welcome preview', () => {
	test('includes both time boundaries, excludes invalid/future/older dates and sorts newest first', () => {
		const rows = recentWelcomeNotes([
			note('boundary', NOW - PEEK_WINDOW), note('old', NOW - PEEK_WINDOW - 1), note('current'),
			note('future', NOW + 1), note('invalid', NOW, { createdAt: 'invalid' }), note('current'),
		], NOW);
		expect(rows.map(row => row.id)).toEqual(['current', 'boundary']);
		expect(() => recentWelcomeNotes({}, NOW)).toThrow('Invalid public timeline');
	});

	test('retains only public local untargeted notes and preserves CW and sensitive flags', () => {
		const excluded = [
			{ visibility: 'home' }, { visibility: 'followers' }, { visibility: 'specified' }, { isHidden: true },
			{ channelId: 'channel' }, { channel: { id: 'channel' } }, { hasDeliveryTargets: true }, { visibleUserIds: ['viewer'] },
			{ user: { username: 'remote', host: 'remote.test' } }, { text: null, renoteId: 'original' },
		];
		const rows = recentWelcomeNotes([
			note('public', NOW, { cw: '', files: [
				{ id: 'photo', name: 'photo.png', type: 'image/png', url: 'https://server.test/photo.png', isSensitive: true },
				{ id: 'unsafe', name: 'bad', type: 'image/png', url: 'javascript:alert(1)' },
			] }),
			...excluded.map((fields, index) => note(`excluded${index}`, NOW, fields)),
		], NOW);
		expect(rows.map(row => row.id)).toEqual(['public']);
		expect(rows[0].cw).toBe('');
		expect(rows[0].files).toMatchObject([{ id: 'photo', isSensitive: true }]);
	});

	test('preserves safe reply counts from accepted rows and defaults malformed counts to zero', () => {
		const rows = recentWelcomeNotes([
			note('replies', NOW, { repliesCount: 3 }), note('zero', NOW, { repliesCount: 0 }),
			note('maximum', NOW, { repliesCount: Number.MAX_SAFE_INTEGER }), note('missing'),
			...[-1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, '4', null].map((repliesCount, index) => note(`invalid${index}`, NOW, { repliesCount })),
			note('duplicate', NOW, { visibility: 'followers', repliesCount: 999 }),
			note('duplicate', NOW, { repliesCount: 2 }), note('duplicate', NOW, { repliesCount: 5 }),
		], NOW);
		const counts = Object.fromEntries(rows.map(row => [row.id, row.repliesCount]));
		expect(counts.replies).toBe(3);
		expect(counts.zero).toBe(0);
		expect(counts.maximum).toBe(Number.MAX_SAFE_INTEGER);
		expect(counts.missing).toBe(0);
		expect(counts.duplicate).toBe(2);
		for (let index = 0; index < 7; index++) expect(counts[`invalid${index}`]).toBe(0);
	});

	test('featured keeps the existing ranking selection beyond six hours and excludes inaccessible candidates', () => {
		const old = NOW - 2 * PEEK_WINDOW;
		const excluded = [
			{ visibility: 'home' }, { visibility: 'followers' }, { visibility: 'specified' }, { isHidden: true },
			{ channelId: 'channel' }, { channel: { id: 'channel' } }, { hasDeliveryTargets: true }, { visibleUserIds: ['viewer'] },
			{ user: { username: 'remote', host: 'remote.test' } }, { text: null, renoteId: 'original' },
			{ isDeleted: true }, { deletedAt: new Date(NOW).toISOString() },
			...[{ isDeleted: true }, { isSuspended: true }, { requireSigninToViewContents: true }].map(fields => ({ user: { username: 'author', host: null, ...fields } })),
		];
		const rows = featuredWelcomeNotes([
			note('reaction', old, { reactions: { '🌼': 2 }, repliesCount: 4, cw: '内容の注意' }),
			note('renoted', old, { reactions: {}, renoteCount: 3 }),
			note('reaction', old, { repliesCount: 99 }),
			...excluded.map((fields, index) => note(`excluded${index}`, old, fields)),
			note('future', NOW + 1), note('invalid', NOW, { createdAt: 'invalid' }),
		], NOW);
		expect(rows.map(row => row.id)).toEqual(['reaction', 'renoted']);
		expect(rows[0]).toMatchObject({ repliesCount: 4, cw: '内容の注意', reactions: [{ name: '🌼', count: 2 }] });
		expect(() => featuredWelcomeNotes({}, NOW)).toThrow('Invalid public timeline');
	});

	test('uses anonymous featured only after a successful empty recent response and retains old notes while paused', async () => {
		vi.spyOn(window.document, 'hidden', 'get').mockReturnValue(false);
		const requests = deferApi();
		const { state } = mountData(false);
		expect(requests.map(request => request.endpoint)).toEqual(['notes/local-timeline']);
		requests[0].resolve([]);
		await settle();
		expect(requests.map(request => request.endpoint)).toEqual(['notes/local-timeline', 'notes/featured']);
		expect(mocks.api).toHaveBeenLastCalledWith('notes/featured', { limit: 40 }, null, requests[0].signal);
		expect(state.previewMode.value).toBe('recent');
		requests[1].resolve([note('featured', NOW - 2 * PEEK_WINDOW, { reactions: { '🌼': 1 } })]);
		await settle();
		expect(state.status.value).toBe('ready');
		expect(state.previewMode.value).toBe('featured');
		expect(state.notes.value.map(row => row.id)).toEqual(['featured']);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(state.notes.value.map(row => row.id)).toEqual(['featured']);
		expect(requests).toHaveLength(2);
	});

	test('does not request featured while a recent public local note exists', async () => {
		mocks.api.mockResolvedValue([note('recent')]);
		const { state } = mountData();
		await settle();
		expect(state.previewMode.value).toBe('recent');
		expect(state.notes.value.map(row => row.id)).toEqual(['recent']);
		expect(mocks.api.mock.calls.map(call => call[0])).toEqual(['notes/local-timeline']);
	});

	test.each(['failure', 'invalid'] as const)('does not turn a recent %s into a featured fallback', async kind => {
		if (kind === 'failure') mocks.api.mockRejectedValueOnce(new Error('LTL_DISABLED'));
		else mocks.api.mockResolvedValueOnce({ notes: [] });
		const { state } = mountData();
		await settle();
		expect(state.status.value).toBe('error');
		expect(state.previewMode.value).toBe('recent');
		expect(state.notes.value).toEqual([]);
		expect(mocks.api.mock.calls.map(call => call[0])).toEqual(['notes/local-timeline']);
	});

	test.each(['timeline', 'visitor'] as const)('does not fetch either feed when %s preview is disabled', async option => {
		if (option === 'timeline') settings.policies.ltlAvailable = false;
		else settings.clientOptions.showTimelineForVisitor = false;
		const { state } = mountData();
		await settle();
		expect(state.status.value).toBe('disabled');
		expect(state.previewMode.value).toBe('recent');
		expect(mocks.api).not.toHaveBeenCalled();
	});

	test('distinguishes an empty featured feed from its failure', async () => {
		const { state } = mountData();
		await settle();
		expect(state.status.value).toBe('empty');
		expect(state.previewMode.value).toBe('featured');
		expect(state.notes.value).toEqual([]);
		mocks.api.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('featured unavailable'));
		await state.refresh();
		expect(state.status.value).toBe('error');
		expect(state.notes.value).toEqual([]);
	});

	test('buffers notes and their mode together while paused, then returns to recent when new notes arrive', async () => {
		mocks.api.mockResolvedValueOnce([note('initial')]);
		const { state, flowing } = mountData(false);
		await settle();
		mocks.api.mockResolvedValueOnce([]).mockResolvedValueOnce([note('featured', NOW - 2 * PEEK_WINDOW)]);
		await state.refresh();
		expect(state.notes.value.map(row => row.id)).toEqual(['initial']);
		expect(state.previewMode.value).toBe('recent');
		flowing.value = true;
		await nextTick();
		expect(state.notes.value.map(row => row.id)).toEqual(['featured']);
		expect(state.previewMode.value).toBe('featured');
		flowing.value = false;
		await nextTick();
		mocks.api.mockResolvedValueOnce([note('newest')]);
		await state.refresh();
		expect(state.notes.value.map(row => row.id)).toEqual(['featured']);
		expect(state.previewMode.value).toBe('featured');
		flowing.value = true;
		await nextTick();
		expect(state.notes.value.map(row => row.id)).toEqual(['newest']);
		expect(state.previewMode.value).toBe('recent');
	});

	test('expires recent notes even while paused and rechecks recent before requesting featured', async () => {
		vi.spyOn(window.document, 'hidden', 'get').mockReturnValue(false);
		mocks.api.mockResolvedValueOnce([note('expiring', NOW - PEEK_WINDOW + 5_000)]);
		const { state } = mountData(false);
		await settle();
		mocks.api.mockResolvedValueOnce([]).mockResolvedValueOnce([note('featured', NOW - 2 * PEEK_WINDOW)]);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(mocks.api.mock.calls.map(call => call[0])).toEqual(['notes/local-timeline', 'notes/local-timeline', 'notes/featured']);
		expect(state.notes.value.map(row => row.id)).toEqual(['featured']);
		expect(state.previewMode.value).toBe('featured');
		await vi.advanceTimersByTimeAsync(30_000);
		expect(state.notes.value.map(row => row.id)).toEqual(['featured']);
		expect(mocks.api).toHaveBeenCalledTimes(3);
	});

	test('revocation during featured loading aborts it and a stale featured response cannot replace a newer permission state', async () => {
		const requests = deferApi();
		const { state } = mountData();
		requests[0].resolve([]);
		await settle();
		expect(requests[1].endpoint).toBe('notes/featured');
		settings.clientOptions.showTimelineForVisitor = false;
		expect(requests[1].signal.aborted).toBe(true);
		expect(state.status.value).toBe('disabled');
		expect(state.previewMode.value).toBe('recent');
		settings.clientOptions.showTimelineForVisitor = true;
		requests[2].resolve([note('newPermission')]);
		await settle();
		requests[1].resolve([note('oldPermission', NOW - 2 * PEEK_WINDOW)]);
		await settle();
		expect(state.notes.value.map(row => row.id)).toEqual(['newPermission']);
		expect(state.previewMode.value).toBe('recent');
	});

	test('unmount aborts featured loading and prevents its late publication', async () => {
		const requests = deferApi();
		const { state, unmount } = mountData();
		requests[0].resolve([]);
		await settle();
		unmount();
		expect(requests[1].signal.aborted).toBe(true);
		requests[1].resolve([note('afterUnmount', NOW - 2 * PEEK_WINDOW)]);
		await settle();
		expect(state.notes.value).toEqual([]);
		expect(state.previewMode.value).toBe('recent');
	});

	test('featured timeout releases the request lock and cannot overwrite a successful recent retry', async () => {
		const requests = deferApi();
		const { state } = mountData();
		requests[0].resolve([]);
		await settle();
		await vi.advanceTimersByTimeAsync(20_001);
		expect(requests[1].signal.aborted).toBe(true);
		expect(state.status.value).toBe('error');
		expect(state.previewMode.value).toBe('recent');
		const retry = state.refresh();
		requests[2].resolve([note('retry', Date.now())]);
		await retry;
		requests[1].resolve([note('timedout', NOW - 2 * PEEK_WINDOW)]);
		await settle();
		expect(state.notes.value.map(row => row.id)).toEqual(['retry']);
		expect(state.previewMode.value).toBe('recent');
	});

	test('requests anonymous data and distinguishes ready, empty and failure without invented notes', async () => {
		mocks.api.mockResolvedValueOnce([note('actual')]);
		const { state } = mountData();
		await settle();
		expect(mocks.api).toHaveBeenCalledWith('notes/local-timeline', { limit: 100, withRenotes: false, sinceDate: NOW - PEEK_WINDOW }, null, expect.any(AbortSignal));
		expect(state.status.value).toBe('ready');
		expect(state.notes.value.map(row => row.id)).toEqual(['actual']);
		await state.refresh();
		expect(state.status.value).toBe('empty');
		mocks.api.mockRejectedValueOnce(new Error('offline'));
		await state.refresh();
		expect(state.status.value).toBe('error');
		expect(state.notes.value).toEqual([]);
	});

	test('admin revocation aborts requests, clears data and rejects replies from earlier permission states', async () => {
		settings.clientOptions.showTimelineForVisitor = false;
		const requests = deferApi();
		const { state, unmount } = mountData();
		expect(requests).toHaveLength(0);
		expect(state.status.value).toBe('disabled');
		settings.clientOptions.showTimelineForVisitor = true;
		expect(requests).toHaveLength(1);
		settings.policies.ltlAvailable = false;
		expect(requests[0].signal.aborted).toBe(true);
		expect(state.notes.value).toEqual([]);
		settings.policies.ltlAvailable = true;
		expect(requests).toHaveLength(2);
		requests[1].resolve([note('fresh')]);
		await settle();
		requests[0].resolve([note('stale')]);
		await settle();
		expect(state.notes.value.map(row => row.id)).toEqual(['fresh']);
		const pending = state.refresh();
		unmount();
		expect(requests[2].signal.aborted).toBe(true);
		requests[2].resolve([note('afterUnmount')]);
		await pending;
		expect(state.notes.value.map(row => row.id)).toEqual(['fresh']);
	});

	test('buffers a request that finishes while paused and publishes it when flow resumes', async () => {
		const requests = deferApi();
		const { state, flowing } = mountData();
		requests[0].resolve([note('first')]);
		await settle();
		const update = state.refresh();
		flowing.value = false;
		requests[1].resolve([note('second')]);
		await update;
		expect(state.notes.value.map(row => row.id)).toEqual(['first']);
		flowing.value = true;
		await nextTick();
		expect(state.notes.value.map(row => row.id)).toEqual(['second']);
	});

	test('rechecks the six-hour boundary before publishing paused notes', async () => {
		mocks.api.mockResolvedValueOnce([note('first')]).mockResolvedValueOnce([note('buffered')]);
		const { state, flowing } = mountData(false);
		await settle();
		await state.refresh();
		expect(state.notes.value.map(row => row.id)).toEqual(['first']);
		vi.setSystemTime(NOW + PEEK_WINDOW + 1);
		flowing.value = true;
		await nextTick();
		expect(state.notes.value).toEqual([]);
		expect(state.status.value).toBe('empty');
	});

	test('an expired paused buffer cannot overwrite a newer first display after expiry', async () => {
		mocks.api.mockImplementation(async endpoint => endpoint === 'notes/featured' ? [] : [note('expiring', NOW - PEEK_WINDOW + 5_000)]);
		const { state, flowing } = mountData(false);
		await settle();
		await state.refresh();
		await vi.advanceTimersByTimeAsync(30_000);
		expect(state.notes.value).toEqual([]);
		mocks.api.mockResolvedValue([note('newest', Date.now())]);
		await state.refresh();
		expect(state.notes.value.map(row => row.id)).toEqual(['newest']);
		flowing.value = true;
		await nextTick();
		expect(state.notes.value.map(row => row.id)).toEqual(['newest']);
	});

	test('expiry of visible notes preserves newer paused notes for resume', async () => {
		mocks.api.mockResolvedValueOnce([note('expiring', NOW - PEEK_WINDOW + 5_000)]).mockResolvedValueOnce([note('buffered')]);
		const { state, flowing } = mountData(false);
		await settle();
		await state.refresh();
		await vi.advanceTimersByTimeAsync(30_000);
		expect(state.notes.value).toEqual([]);
		flowing.value = true;
		await nextTick();
		expect(state.notes.value.map(row => row.id)).toEqual(['buffered']);
	});

	test('a transport that ignores abort still times out and cannot block retry or overwrite it', async () => {
		const requests = deferApi();
		const { state } = mountData();
		await state.refresh();
		expect(requests).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(20_001);
		expect(requests[0].signal.aborted).toBe(true);
		expect(state.status.value).toBe('error');
		const retry = state.refresh();
		expect(requests).toHaveLength(2);
		requests[1].resolve([note('retry', Date.now())]);
		await retry;
		requests[0].resolve([note('timedout', Date.now())]);
		await settle();
		expect(state.status.value).toBe('ready');
		expect(state.notes.value.map(row => row.id)).toEqual(['retry']);
	});

	test('polls while flowing and stops background refresh while paused', async () => {
		vi.spyOn(window.document, 'hidden', 'get').mockReturnValue(false);
		mocks.api.mockResolvedValue([note('initial')]);
		const { state, flowing } = mountData();
		await settle();
		mocks.api.mockResolvedValue([note('later', NOW + 30_000)]);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(mocks.api).toHaveBeenCalledTimes(2);
		expect(state.notes.value.map(row => row.id)).toEqual(['later']);
		flowing.value = false;
		await vi.advanceTimersByTimeAsync(30_000);
		expect(mocks.api).toHaveBeenCalledTimes(2);
	});

	test('statistics respond to administrator visibility changes and ignore aborted results', async () => {
		settings.policies.ltlAvailable = false;
		settings.clientOptions.showActivitiesForVisitor = true;
		const requests = deferApi();
		const { state } = mountData();
		expect(requests.map(request => request.endpoint)).toEqual(['stats', 'charts/active-users']);
		requests[0].resolve({ originalUsersCount: 7, usersCount: 300 });
		requests[1].resolve({ read: [999, 2, 3, 4, 5, 6, 7, 8] });
		await settle();
		expect(state.members.value).toBe(7);
		expect(state.activity.value).toEqual({ yesterday: 2, average: 5 });
		settings.clientOptions.showActivitiesForVisitor = false;
		expect(state.members.value).toBeNull();
		expect(state.activity.value).toBeNull();
		settings.clientOptions.showActivitiesForVisitor = true;
		settings.clientOptions.showActivitiesForVisitor = false;
		requests[2].resolve({ originalUsersCount: 900 });
		requests[3].resolve({ read: Array(8).fill(900) });
		await settle();
		expect(requests[2].signal.aborted).toBe(true);
		expect(state.members.value).toBeNull();
		expect(state.activity.value).toBeNull();
	});

	test('federation changes clear the belt and cannot revive data from a previous mode', async () => {
		const pending: ((value: unknown) => void)[] = [];
		mocks.get.mockImplementation(() => new Promise(resolve => pending.push(resolve)));
		const { state, unmount } = mountData();
		expect(pending).toHaveLength(0);
		settings.federation = 'all';
		settings.federation = 'specified';
		settings.federation = 'all';
		expect(pending).toHaveLength(2);
		pending[1]([{ id: 'new', host: 'current.example' }]);
		await settle();
		pending[0]([{ id: 'old', host: 'stale.example' }]);
		await settle();
		expect(state.federation.value.map(server => server.host)).toEqual(['current.example']);
		settings.federation = 'none';
		expect(state.federation.value).toEqual([]);
		settings.federation = 'all';
		unmount();
		pending[2]([{ id: 'late', host: 'late.example' }]);
		await settle();
		expect(state.federation.value).toEqual([]);
	});
});
