/* SPDX-License-Identifier: AGPL-3.0-only */
import { computed, defineComponent, h, inject, onBeforeUnmount, provide } from 'vue';
import lightBase from '@@/themes/_light.json5';
import darkBase from '@@/themes/_dark.json5';
import lightTheme from '@@/themes/l-cherrypick.json5';
import darkTheme from '@@/themes/d-cherrypick.json5';
import type { Ref } from 'vue';
import type { Theme } from '@/theme.js';
import * as os from '@/os.js';
import { compile } from '@/theme.js';
import { SCOPED_POPUP_THEME } from '@/utility/scoped-popup-theme-context.js';

const roots = new WeakMap<Element, typeof os.popup>();

function abandoned(events: object) {
	queueMicrotask(() => (events as { closed?: () => void }).closed?.());
	return { dispose: () => {} };
}

function palette(dark: boolean) {
	const base = dark ? darkBase : lightBase;
	const theme = dark ? darkTheme : lightTheme;
	const values = compile({ ...theme, props: { ...base.props, ...theme.props } } as Theme);
	return Object.fromEntries(Object.entries(values).map(([name, value]) => [`--MI_THEME-${name}`, value]));
}

/** Directives retain their originating popup even though their dialogs mount elsewhere. */
export function scopedPopupForElement(element: Element): typeof os.popup {
	let current: Element | null = element;
	while (current) {
		const launch = roots.get(current);
		if (launch) return launch;
		current = current.parentElement;
	}
	return os.popup;
}

/** Capture during setup; an omitted mode inherits only an explicitly scoped parent. */
export function useScopedPopupTheme(dark?: Readonly<Ref<boolean>>): typeof os.popup {
	const inherited = inject(SCOPED_POPUP_THEME, null);
	if (!dark) {
		if (!inherited) return os.popup;
		let mounted = true;
		onBeforeUnmount(() => { mounted = false; });
		return (component, props, events = {}) => mounted ? inherited.launch(component, props, events) : abandoned(events);
	}
	const light = palette(false);
	const night = palette(true);
	const style = computed(() => ({
		display: 'contents',
		colorScheme: dark.value ? 'dark' : 'light',
		color: 'var(--MI_THEME-fg)',
		...(dark.value ? night : light),
	}));
	let alive = true;
	const dismissals = new Set<() => void>();
	onBeforeUnmount(() => {
		alive = false;
		for (const dismiss of [...dismissals]) dismiss();
	});
	const launch: typeof os.popup = (component, props, events = {}) => {
		if (!alive) return abandoned(events);
		const state: { disposed: boolean; handle?: { dispose: () => void } } = { disposed: false };

		function dispose() {
			if (state.disposed) return;
			state.disposed = true;
			dismissals.delete(notifyClosed);
			state.handle?.dispose();
		}

		function notifyClosed() {
			if (state.disposed) return;
			try { (events as { closed?: () => void }).closed?.(); } finally { dispose(); }
		}

		const contextual = defineComponent({
			name: 'ScopedPopupTheme',
			inheritAttrs: false,
			setup(_, { attrs }) {
				provide(SCOPED_POPUP_THEME, { dark, launch });
				return () => h('div', {
					'data-popup-color-scheme': dark.value ? 'dark' : 'light',
					style: style.value,
					ref: element => { if (element instanceof Element) roots.set(element, launch); },
				}, h(component, attrs));
			},
		});
		dismissals.add(notifyClosed);
		const guardedEvents = Object.fromEntries(Object.entries(events).map(([name, callback]) => {
			const handler = typeof callback === 'function' ? (...args: unknown[]) => { if (!state.disposed) return callback(...args); } : callback;
			return [name, handler];
		})) as typeof events;
		state.handle = os.popup(contextual, props, { ...guardedEvents, closed: notifyClosed });
		if (state.disposed) state.handle.dispose();
		return { dispose };
	};
	return launch;
}
