/* SPDX-License-Identifier: AGPL-3.0-only */

import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import ChannelColumn from './channel-column.vue';
import ClipColumn from './clip-column.vue';
import type { Component } from 'vue';
import type { Column } from '@/deck.js';
import { prefer } from '@/preferences.js';

const state = vi.hoisted(() => ({ api: vi.fn(), updateColumn: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: state.api }));
vi.mock('@/deck.js', () => ({ updateColumn: state.updateColumn }));
vi.mock('@/os.js', () => ({ post: vi.fn(), select: vi.fn().mockResolvedValue({ canceled: true }) }));
vi.mock('@/i.js', () => ({ $i: { id: 'self' } }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { showFixedPostFormInChannel: (await import('vue')).ref(true) } } }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _deck: { _columns: { channel: 'Channel', clip: 'Clip' } } } } }));
vi.mock('@/cache.js', () => ({
	favoritedChannelsCache: { fetch: vi.fn().mockResolvedValue([]) },
	clipsCache: { fetch: vi.fn().mockResolvedValue([]) },
	favoritedClipsCache: { fetch: vi.fn().mockResolvedValue([]) },
}));
vi.mock('@/stream.js', () => ({ useStream: () => ({ useChannel: () => ({ on: vi.fn(), dispose: vi.fn() }) }) }));
vi.mock('@/utility/paginator.js', () => ({ Paginator: class { reload = vi.fn(); } }));
vi.mock('@/ui/deck/tl-note-notification.js', () => ({ soundSettingsButton: vi.fn() }));
vi.mock('./column.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ setup: (_props, { slots }) => () => h('div', slots.default?.()) }) };
});
vi.mock('@/components/MkButton.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkStreamingNotesTimeline.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkPostForm.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: ['channel'], setup: props => () => h('div', { 'data-channel': props.channel.id }) }) };
});
vi.mock('@/components/MkNotesTimeline.vue', async () => {
	const { defineComponent, h, inject } = await import('vue');
	return { default: defineComponent({ setup() {
		const clip = inject<import('vue').Ref<{ id: string } | null>>('currentClip');
		return () => h('div', { 'data-clip': clip?.value?.id ?? '' });
	} }) };
});

const cleanups: (() => void)[] = [];

function request() {
	let resolve!: (value: { id: string; name: string }) => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<{ id: string; name: string }>((res, rej) => { resolve = res; reject = rej; });
	return { promise, resolve, reject };
}

async function flush() { await Promise.resolve(); await nextTick(); await Promise.resolve(); await nextTick(); }

function mount(kind: 'channel' | 'clip') {
	const column = reactive<Column>({ id: 'column', name: null, width: 300, type: kind, [kind === 'channel' ? 'channelId' : 'clipId']: 'old' });
	const container = window.document.createElement('div');
	const component: Component = kind === 'channel' ? ChannelColumn : ClipColumn;
	const app = createApp(defineComponent({ setup: () => () => h(component, { column, isStacked: false }) }));
	app.component('MkResult', { props: ['type'], setup: props => () => h('div', { 'data-error': props.type }) });
	app.mount(container);
	cleanups.push(() => app.unmount());
	return { column, container };
}

beforeEach(() => {
	state.api.mockReset();
	state.updateColumn.mockReset();
	prefer.r.showFixedPostFormInChannel.value = true;
});
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

describe('deck column request replacement', () => {
	test('does not use an old channel response for a fixed post form or column title', async () => {
		const old = request();
		const current = request();
		state.api.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
		const { column, container } = mount('channel');
		column.channelId = 'new';
		await nextTick();
		current.resolve({ id: 'new', name: 'New channel' });
		await flush();
		old.resolve({ id: 'old', name: 'Old channel' });
		await flush();
		expect(container.querySelector('[data-channel]')?.getAttribute('data-channel')).toBe('new');
		expect(state.updateColumn.mock.calls).toEqual([['column', { timelineNameCache: 'New channel' }]]);
		prefer.r.showFixedPostFormInChannel.value = false;
		await nextTick();
		expect(container.querySelector('[data-channel]')).toBeNull();
	});

	test.each(['resolve', 'reject'] as const)('ignores an old clip %s after switching to a new clip', async result => {
		const old = request();
		const current = request();
		state.api.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
		const { column, container } = mount('clip');
		column.clipId = 'new';
		await nextTick();
		current.resolve({ id: 'new', name: 'New clip' });
		await flush();
		if (result === 'resolve') old.resolve({ id: 'old', name: 'Old clip' });
		else old.reject(new Error('old request failed'));
		await flush();
		expect(container.querySelector('[data-clip]')?.getAttribute('data-clip')).toBe('new');
		expect(container.querySelector('[data-error]')).toBeNull();
		expect(state.updateColumn.mock.calls).toEqual([['column', { timelineNameCache: 'New clip' }]]);
	});

	test('renders a failure from the current clip request', async () => {
		state.api.mockRejectedValueOnce(new Error('not found'));
		const { container } = mount('clip');
		await flush();
		expect(container.querySelector('[data-error]')?.getAttribute('data-error')).toBe('notFound');
		expect(container.querySelector('[data-clip]')).toBeNull();
	});
});
