/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import type { Component, Ref } from 'vue';
import type { entities } from 'cherrypick-js';
import * as os from '@/os.js';
import MkSigninDialog from '@/components/MkSigninDialog.vue';
import MkSignupBranchDialog from '@/components/MkSignupBranchDialog.vue';
import { scopedPopupForElement, useScopedPopupTheme } from './scoped-popup-theme.js';
import { tooltipDirective } from '@/directives/tooltip.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { prefer } from '@/preferences.js';

vi.mock('cherrypick-js', () => ({}));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn().mockResolvedValue({ available: true }) }));
vi.mock('@/preferences.js', async () => ({ prefer: {
	s: { animation: false, useBlurEffectForModal: false, dataSaver: {}, showingAnimatedImages: 'always' },
	r: { animation: (await import('vue')).ref(false) }, commit: vi.fn(),
} }));
// 実際の locale を読む（Hataskey の hatask-test-i18n と同じ処理。Lite には Hatask が無いのでテスト内に置く）。
vi.mock('@/i18n.js', async () => {
	const { load } = await import('js-yaml');
	const { I18n } = await import('@@/js/i18n.js');
	const readFileSync = process.getBuiltinModule('fs')!.readFileSync;
	const resolve = process.getBuiltinModule('path')!.resolve;
	return { i18n: new I18n(load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) as never) };
});
vi.mock('@/components/MkPostFormDialog.vue', () => ({ default: {} }));
vi.mock('@/components/MkWaitingDialog.vue', () => ({ default: {} }));
vi.mock('@/components/MkPageWindow.vue', () => ({ default: {} }));
vi.mock('@/components/MkToast.vue', () => ({ default: {} }));
vi.mock('@/components/MkDialog.vue', () => ({ default: defineComponent({
	props: ['text'], emits: ['done', 'closed'], setup: (props, { emit }) => () => h('button', { 'data-alert': '', onClick: () => { emit('done', {}); emit('closed'); } }, props.text),
}) }));
vi.mock('@/components/MkPopupMenu.vue', () => ({ default: {} }));
vi.mock('@/components/MkContextMenu.vue', () => ({ default: {} }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/utility/please-login.js', () => ({ pleaseLogin: vi.fn() }));
vi.mock('@/utility/show-moved-dialog.js', () => ({ showMovedDialog: vi.fn() }));
vi.mock('@/utility/get-dom-node-or-null.js', () => ({ getHTMLElementOrNull: vi.fn() }));
vi.mock('@/utility/focus.js', () => ({ focusParent: vi.fn() }));
vi.mock('@/utility/hataskey-notification-toast.js', () => ({ enqueuePageStatusToast: vi.fn() }));

vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/accounts.js', () => ({ login: vi.fn() }));
vi.mock('@/utility/media-proxy.js', () => ({ getStaticImageUrl: (url: string) => url }));
vi.mock('@/utility/touch.js', () => ({ isTouchUsing: false }));
vi.mock('@/utility/device-kind.js', () => ({ deviceKind: 'desktop' }));
vi.mock('@/utility/viewport-inset.js', () => ({ getViewportTopInset: () => 0 }));
vi.mock('@/utility/hatakyu-assets.js', () => ({ useHatakyuBranding: () => false }));
vi.mock('@/components/MkHatakyuIllustration.vue', () => ({ default: defineComponent(() => () => null) }));
vi.mock('@/components/MkCaptcha.vue', () => ({ default: defineComponent(() => () => null) }));
vi.mock('@/components/MkInfo.vue', () => ({ default: defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) }) }));
vi.mock('@/components/MkButton.vue', () => ({ default: defineComponent({
	props: ['disabled', 'type'], setup: (props, { slots }) => () => h('button', { type: props.type ?? 'button', disabled: props.disabled }, slots.default?.()),
}) }));
vi.mock('@/components/MkInput.vue', () => ({ default: defineComponent({
	props: ['modelValue', 'type'], emits: ['update:modelValue'], setup: (props, { emit, slots }) => () => h('div', [
		slots.label?.(), h('input', { type: props.type ?? 'text', value: props.modelValue, onInput: (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).value) }), slots.caption?.(),
	]),
}) }));
vi.mock('@/components/MkSignin.vue', async () => {
	// Keep the real password step and its detached reset-password dialog.
	const { default: Password } = await import('@/components/MkSignin.password.vue');
	return { default: defineComponent({ setup: () => () => h(Password, { user: { username: 'tester', name: 'Tester', avatarUrl: '/avatar' } as entities.UserDetailed, needCaptcha: false }) }) };
});
vi.mock('@/components/MkRegistrationRules.vue', () => ({ default: defineComponent({
	emits: ['done', 'update:agreed'], setup: (_, { emit }) => () => h('button', { 'data-rules-next': '', onClick: () => { emit('update:agreed', true); emit('done'); } }, 'Continue rules'),
}) }));
vi.mock('@/instance.js', async () => ({ instance: (await import('vue')).reactive({
	registrationClosed: false, disableRegistration: true, enableEmail: true, emailRequiredForSignup: false,
	// 申請はルール等が無いと同意の段を飛ばすので、同意の段を通る流れを見るためにルールを1つ置く
	serverRules: ['規則'], tosUrl: null, privacyPolicyUrl: null,
}), fetchInstance: vi.fn() }));

const helpDirective = tooltipDirective as {
	mounted: (element: HTMLElement, binding: { value: string; modifiers: Record<string, boolean>; arg: 'dialog' }) => void;
	beforeUnmount: (element: HTMLElement) => void;
};
const cleanup: (() => void)[] = [];

async function settle() { for (let index = 0; index < 4; index++) { await Promise.resolve(); await nextTick(); } }

function mount(component: Component) {
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp(component);
	app.directive('hotkey', {});
	app.directive('tooltip', tooltipDirective);
	app.component('I18n', { render: () => h('span') });
	app.component('Mfm', { render: () => h('span') });
	app.mount(container);
	let removed = false;
	const unmount = () => { if (!removed) { removed = true; app.unmount(); container.remove(); } };
	cleanup.push(unmount);
	return { container, unmount };
}

function entrance(dark: Ref<boolean>) {
	let launch!: typeof os.popup;
	const owner = mount(defineComponent({ setup() { launch = useScopedPopupTheme(dark); return () => h('main', 'Entrance'); } }));
	return { ...owner, launch };
}

function host() {
	return mount(defineComponent({ setup: () => () => os.popups.value.map(popup => h(popup.component, {
		...popup.props,
		...Object.fromEntries(Object.entries(popup.events).map(([name, callback]) => [`on${name[0].toUpperCase()}${name.slice(1)}`, callback])),
		key: popup.id,
	})) }));
}

function scopes(container: Element) { return [...container.querySelectorAll<HTMLElement>('[data-popup-color-scheme]')]; }

function button(container: Element, text: string) {
	const found = [...container.querySelectorAll<HTMLButtonElement>('button')].find(element => element.textContent?.includes(text));
	if (!found) throw new Error(`Missing button: ${text}`);
	return found;
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
	instance.registrationClosed = false;
	instance.disableRegistration = true;
});
afterEach(async () => {
	cleanup.splice(0).reverse().forEach(dispose => dispose());
	await vi.runOnlyPendingTimersAsync();
	os.popups.value = [];
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('scoped authentication popup themes', () => {
	test('legacy launchers keep the unwrapped global popup path', () => {
		let launch!: typeof os.popup;
		mount(defineComponent({ setup() { launch = useScopedPopupTheme(); return () => null; } }));
		expect(launch).toBe(os.popup);
		expect(scopedPopupForElement(window.document.body)).toBe(os.popup);
	});

	test('real sign-in and password-reset windows follow the clock without remounting or global writes', async () => {
		const dark = ref(true);
		const rootStyle = window.document.documentElement.getAttribute('style');
		const writes = vi.spyOn(window.localStorage, 'setItem');
		const owner = entrance(dark);
		const view = host();
		owner.launch(MkSigninDialog, {});
		await settle();
		const password = view.container.querySelector<HTMLInputElement>('input[type="password"]')!;
		expect(password).not.toBeNull();
		password.value = 'kept-during-clock-change';
		password.dispatchEvent(new Event('input', { bubbles: true }));
		button(view.container, i18n.ts.forgotPassword).click();
		await vi.waitFor(() => expect(view.container.querySelector('input[type="email"]')).not.toBeNull());
		expect(scopes(view.container)).toHaveLength(2);
		for (const scope of scopes(view.container)) {
			expect(scope.dataset.popupColorScheme).toBe('dark');
			expect(scope.style.colorScheme).toBe('dark');
			expect(scope.style.getPropertyValue('--MI_THEME-panel')).toBeTruthy();
			expect(window.getComputedStyle(scope).color).toBe(scope.style.getPropertyValue('--MI_THEME-fg'));
		}
		const initialScopes = scopes(view.container);
		const darkPanel = initialScopes[0].style.getPropertyValue('--MI_THEME-panel');
		dark.value = false;
		await settle();
		expect(scopes(view.container)).toEqual(initialScopes);
		expect(view.container.querySelector('input[type="password"]')).toBe(password);
		expect(password.value).toBe('kept-during-clock-change');
		for (const scope of scopes(view.container)) {
			expect(scope.style.colorScheme).toBe('light');
			expect(scope.style.getPropertyValue('--MI_THEME-panel')).not.toBe(darkPanel);
		}
		expect(window.document.documentElement.getAttribute('style')).toBe(rootStyle);
		expect(writes).not.toHaveBeenCalled();
		expect(prefer.commit).not.toHaveBeenCalled();
	});

	test.each(['invite', 'application'] as const)('the %s registration branch retains input and scoped help alerts', async branch => {
		const dark = ref(true);
		const owner = entrance(dark);
		const view = host();
		owner.launch(MkSignupBranchDialog, {});
		await settle();
		button(view.container, branch === 'invite' ? i18n.ts._hata._common.haveInviteCodeYes : i18n.ts._hata._common.haveInviteCodeNo).click();
		await settle();
		const rules = [...view.container.querySelectorAll<HTMLButtonElement>('[data-rules-next]')].find(element => {
			let parent: HTMLElement | null = element;
			while (parent) { if (parent.style.display === 'none') return false; parent = parent.parentElement; }
			return true;
		})!;
		expect(rules).toBeTruthy();
		rules.click();
		await settle();
		if (branch === 'application') {
			// 申請は同意の次が関係の2択なので、選んで理由の段へ進めてから入力欄を使う
			view.container.querySelector<HTMLElement>('[data-relation="new"]')!.click();
			await settle();
			view.container.querySelector<HTMLFormElement>('form[data-step="relation"]')!.dispatchEvent(new Event('submit', { cancelable: true }));
			await settle();
		}
		const field = [...view.container.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].find(element => {
			let parent: HTMLElement | null = element;
			while (parent) { if (parent.style.display === 'none') return false; parent = parent.parentElement; }
			return true;
		})!;
		expect(field).toBeTruthy();
		field.value = 'retained';
		field.dispatchEvent(new Event('input', { bubbles: true }));
		await settle();
		const launch = scopedPopupForElement(field);
		expect(launch).toBe(owner.launch);
		void os.alert({ type: 'info', text: 'Scoped information' }, launch);
		await settle();
		expect(scopes(view.container)).toHaveLength(2);
		dark.value = false;
		await settle();
		expect(view.container.contains(field)).toBe(true);
		expect(field.value).toBe('retained');
		for (const scope of scopes(view.container)) expect(scope.style.colorScheme).toBe('light');
		button(view.container, 'Scoped information').click();
		await vi.advanceTimersByTimeAsync(1);
		await settle();
		expect(scopes(view.container)).toHaveLength(1);
	});

	test('help directives inherit the local palette and closing them leaves the owner alive', async () => {
		const dark = ref(true);
		const owner = entrance(dark);
		const view = host();
		const Help = defineComponent({ setup() { const launch = useScopedPopupTheme(); expect(launch).not.toBe(os.popup); return () => h('button', { 'data-help': '' }, 'Help'); } });
		owner.launch(Help, {});
		await settle();
		const help = view.container.querySelector<HTMLButtonElement>('[data-help]')!;
		const binding = { value: 'Contextual help', modifiers: {}, arg: 'dialog' as const };
		// Exercise the real directive's event handler, not a replacement alert launcher.
		helpDirective.mounted(help, binding);
		help.click();
		await settle();
		expect(scopes(view.container)).toHaveLength(2);
		expect(scopes(view.container)[1].style.colorScheme).toBe('dark');
		button(view.container, 'Contextual help').click();
		await vi.advanceTimersByTimeAsync(1);
		await settle();
		expect(scopes(view.container)).toHaveLength(1);
		helpDirective.beforeUnmount(help);
	});

	test('a synchronous close before popup returns still disposes its handle once', () => {
		const owner = entrance(ref(true));
		const dispose = vi.fn();
		const closed = vi.fn();
		vi.spyOn(os, 'popup').mockImplementationOnce((_component, _props, events) => {
			(events as { closed: () => void }).closed();
			return { dispose };
		});
		const handle = owner.launch(defineComponent(() => () => null), {}, { closed });
		expect(closed).toHaveBeenCalledTimes(1);
		expect(dispose).toHaveBeenCalledTimes(1);
		handle.dispose();
		owner.unmount();
		expect(dispose).toHaveBeenCalledTimes(1);
	});

	test('a disposed form cannot reopen a delayed child dialog', async () => {
		const owner = entrance(ref(true));
		host();
		let late!: typeof os.popup;
		const Form = defineComponent({ setup() { late = useScopedPopupTheme(); return () => h('input'); } });
		const form = owner.launch(Form, {});
		await settle();
		form.dispose();
		await vi.advanceTimersByTimeAsync(1);
		await settle();
		const closed = vi.fn();
		late(Form, {}, { closed });
		await settle();
		expect(os.popups.value).toHaveLength(0);
		expect(closed).toHaveBeenCalledTimes(1);
	});

	test('detached notices survive their form closing but all owned popups end with the entrance', async () => {
		const dark = ref(true);
		const owner = entrance(dark);
		const view = host();
		const closed = vi.fn();
		const Form = defineComponent({ setup() { return () => h('input'); } });
		const dialog = owner.launch(Form, {}, { closed });
		await settle();
		const form = view.container.querySelector('input')!;
		void os.alert({ type: 'success', text: 'Email sent' }, scopedPopupForElement(form));
		dialog.dispose();
		await vi.advanceTimersByTimeAsync(1);
		await settle();
		expect(scopes(view.container)).toHaveLength(1);
		expect(view.container.textContent).toContain('Email sent');
		os.popup(Form, {});
		await settle();
		expect(view.container.querySelector('input')!.closest('[data-popup-color-scheme]')).toBeNull();
		owner.unmount();
		await vi.advanceTimersByTimeAsync(1);
		await settle();
		expect(scopes(view.container)).toHaveLength(0);
		expect(os.popups.value).toHaveLength(1);
		dark.value = false;
		await settle();
		expect(view.container.querySelector('input')!.closest('[data-popup-color-scheme]')).toBeNull();
		owner.launch(Form, {}, { closed });
		await settle();
		expect(os.popups.value).toHaveLength(1);
		expect(closed).toHaveBeenCalledTimes(1);
	});
});
