/* SPDX-License-Identifier: AGPL-3.0-only */

import { createApp, defineComponent, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import MkUserSelectDialog from './MkUserSelectDialog.vue';

const state = vi.hoisted(() => ({ api: vi.fn(), save: vi.fn(), close: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: state.api }));
vi.mock('@/store.js', () => ({ store: { s: { recentlyUsedUsers: ['alice'] }, set: state.save } }));
vi.mock('@/i.js', () => ({ $i: { id: 'self' } }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@@/js/config.js', () => ({ host: 'example.test', hostname: 'example.test' }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { selectUser: 'Select', username: 'Username', host: 'Host' } } }));
vi.mock('@/components/MkInput.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/form/split.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ setup: (_props, { slots }) => () => h('div', slots.default?.()) }) };
});
vi.mock('@/components/MkModalWindow.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({
		emits: ['ok', 'close', 'click', 'closed'],
		setup(_props, { emit, expose, slots }) {
			expose({ close: state.close });
			return () => h('div', [slots.default?.(), h('button', { 'data-ok': '', onClick: () => emit('ok') }, 'OK')]);
		},
	}) };
});

const selected = { id: 'alice', username: 'alice', name: 'Alice', host: null, isBot: true };
const cleanups: (() => void)[] = [];

async function flush() { await Promise.resolve(); await nextTick(); await Promise.resolve(); await nextTick(); }

async function mount(botOnly = false) {
	const emit = vi.fn();
	const container = window.document.createElement('div');
	const app = createApp(defineComponent({ setup: () => () => h(MkUserSelectDialog, { botOnly, onOk: emit }) }));
	for (const name of ['MkAvatar', 'MkUserName', 'MkAcct']) app.component(name, { render: () => null });
	app.mount(container);
	cleanups.push(() => app.unmount());
	await flush();
	(container.querySelector('div._button') as HTMLElement).click();
	await nextTick();
	return { emit, confirm: () => (container.querySelector('[data-ok]') as HTMLButtonElement).click() };
}

beforeEach(() => {
	state.api.mockReset().mockResolvedValue([selected]);
	state.save.mockReset();
	state.close.mockReset();
});
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

describe('user selection contract', () => {
	test('returns the selected lightweight user without another users/show request', async () => {
		const dialog = await mount();
		dialog.confirm();
		await flush();
		expect(state.api.mock.calls).toEqual([['users/show', { userIds: ['alice'] }]]);
		expect(dialog.emit).toHaveBeenCalledWith(selected);
		expect(state.save).toHaveBeenCalledWith('recentlyUsedUsers', ['alice']);
		expect(state.close).toHaveBeenCalledOnce();
	});

	test('still checks bot status again for bot-only callers and rejects a changed account', async () => {
		const dialog = await mount(true);
		state.api.mockResolvedValueOnce({ ...selected, isBot: false });
		dialog.confirm();
		await flush();
		expect(state.api).toHaveBeenLastCalledWith('users/show', { userId: 'alice' });
		expect(dialog.emit).not.toHaveBeenCalled();
		expect(state.save).not.toHaveBeenCalled();
		expect(state.close).not.toHaveBeenCalled();
	});

	test('accepts a revalidated bot and keeps its current lightweight fields', async () => {
		const dialog = await mount(true);
		const refreshed = { ...selected, name: 'Updated bot' };
		state.api.mockResolvedValueOnce(refreshed);
		dialog.confirm();
		await flush();
		expect(dialog.emit).toHaveBeenCalledWith(refreshed);
		expect(state.close).toHaveBeenCalledOnce();
	});
});
