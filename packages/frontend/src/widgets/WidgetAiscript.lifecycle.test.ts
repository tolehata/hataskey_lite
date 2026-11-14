/* SPDX-License-Identifier: AGPL-3.0-only */

import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Component } from 'vue';
import WidgetAiscriptApp from './WidgetAiscriptApp.vue';
import WidgetButton from './WidgetButton.vue';

const state = vi.hoisted(() => ({
	props: { script: '', showHeader: true, label: 'Run', colored: true },
	aborts: [] as ReturnType<typeof vi.fn>[],
	parseError: null as Error | null,
}));
vi.mock('@syuilo/aiscript', () => ({
	Parser: class { parse() { if (state.parseError) throw state.parseError; return []; } },
	Interpreter: class {
		abort = vi.fn();
		constructor() { state.aborts.push(this.abort); }
		async exec() {}
	},
}));
vi.mock('./widget.js', () => ({ useWidgetPropsManager: () => ({ widgetProps: state.props, configure: vi.fn() }) }));
vi.mock('@/os.js', () => ({ alert: vi.fn() }));
vi.mock('@/aiscript/api.js', () => ({ aiScriptReadline: vi.fn(), createAiScriptEnv: () => ({}) }));
vi.mock('@/aiscript/ui.js', () => ({ registerAsUiLib: () => ({}) }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/components/MkAsUi.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkContainer.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ setup: (_props, { slots }) => () => h('div', slots.default?.()) }) };
});
vi.mock('@/components/MkButton.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ emits: ['click'], setup: (_props, { emit }) => () => h('button', { onClick: () => emit('click') }) }) };
});

const cleanups: (() => void)[] = [];
beforeEach(() => {
	state.aborts = [];
	state.parseError = null;
	state.props = reactive({ script: 'initial', showHeader: true, label: 'Run', colored: true });
});
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

describe('AiScript widget lifetimes', () => {
	test.each(['app', 'button'] as const)('%s stops replaced and unmounted interpreters', async kind => {
		const container = window.document.createElement('div');
		const component: Component = kind === 'app' ? WidgetAiscriptApp : WidgetButton;
		const app = createApp(defineComponent({ setup: () => () => h(component) }));
		app.mount(container);
		let mounted = true;
		cleanups.push(() => { if (mounted) app.unmount(); });
		if (kind === 'button') container.querySelector('button')!.click();
		await nextTick();
		expect(state.aborts).toHaveLength(1);
		if (kind === 'app') state.props.script = 'replacement';
		else container.querySelector('button')!.click();
		await nextTick();
		expect(state.aborts).toHaveLength(2);
		expect(state.aborts[0]).toHaveBeenCalledOnce();
		expect(state.aborts[1]).not.toHaveBeenCalled();
		app.unmount();
		mounted = false;
		expect(state.aborts[1]).toHaveBeenCalledOnce();
	});
});
