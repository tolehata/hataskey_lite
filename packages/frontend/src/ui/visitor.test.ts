/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, defineComponent, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Visitor from './visitor.vue';
import { mainRouter } from '@/router.js';
import { instance } from '@/instance.js';

vi.mock('@@/js/config.js', () => ({ instanceName: 'Test instance' }));
vi.mock('@/os.js', () => ({}));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { home: 'ホーム' } } }));
vi.mock('@/instance.js', async () => ({ instance: (await import('vue')).reactive({ requireSetup: false, backgroundImageUrl: null }) }));
vi.mock('@/page.js', () => ({ provideMetadataReceiver: vi.fn(), provideReactiveMetadata: vi.fn() }));
vi.mock('./_common_/common.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkVisitorDashboard.vue', async () => {
	const { h } = await import('vue');
	return { __esModule: true, default: { render: () => h('aside', { 'data-visitor-dashboard': '' }, 'Visitor login dashboard') } };
});
vi.mock('@/router.js', async () => {
	const { Nirax } = await import('@/lib/nirax.js');
	const component = { render: () => null };
	return { mainRouter: new Nirax([
		{ name: 'index', path: '/', component },
		{ path: '/about', hash: 'initialTab', component },
		{ path: '/about-misskey', component },
		{ path: '/contact', component },
	], '/', false, component) };
});

const cleanups: (() => void)[] = [];
const originalWidth = Object.getOwnPropertyDescriptor(window, 'innerWidth');

async function mount(path: string, width: number) {
	Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
	mainRouter.replaceByPath(path);
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp(Visitor);
	app.component('RouterView', defineComponent({
		setup: () => () => h('main', { 'data-current-page': mainRouter.currentRoute.value.path }, 'Current page'),
	}));
	app.mount(container);
	cleanups.push(() => { app.unmount(); container.remove(); });
	// The dashboard loads only when a route needs the visitor sidebar.
	await vi.dynamicImportSettled();
	await nextTick();
	return container;
}

async function navigate(path: string) {
	mainRouter.pushByPath(path);
	await vi.dynamicImportSettled();
	await nextTick();
}

beforeEach(() => { instance.requireSetup = false; });
afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	if (originalWidth) Object.defineProperty(window, 'innerWidth', originalWidth);
	else Reflect.deleteProperty(window, 'innerWidth');
	vi.restoreAllMocks();
});

describe('visitor shell on About Hataskey', () => {
	test.each([1280, 1440])('omits the legacy dashboard only on About Hataskey at %ipx', async width => {
		const container = await mount('/about#overview', width);
		// Positive control: the existing dashboard remains on server information.
		expect(container.querySelector('[data-visitor-dashboard]')).not.toBeNull();
		await navigate('/about-misskey?from=welcome#credits');
		expect(mainRouter.currentRoute.value.path).toBe('/about-misskey');
		expect(container.querySelector('[data-current-page="/about-misskey"]')).not.toBeNull();
		expect(container.querySelector('[data-visitor-dashboard]')).toBeNull();
		expect(container.querySelector('button[aria-label="ホーム"]')).not.toBeNull();
		await navigate('/contact');
		expect(container.querySelector('[data-visitor-dashboard]')).not.toBeNull();
		await navigate('/about#emojis');
		expect(container.querySelector('[data-visitor-dashboard]')).not.toBeNull();
	});

	test.each([390, 1000])('keeps the About page and home action available at %ipx', async width => {
		const container = await mount('/about-misskey', width);
		expect(container.querySelector('[data-current-page="/about-misskey"]')).not.toBeNull();
		expect(container.querySelector('[data-visitor-dashboard]')).toBeNull();
		container.querySelector<HTMLButtonElement>('button[aria-label="ホーム"]')!.click();
		await nextTick();
		expect(mainRouter.currentRoute.value.name).toBe('index');
		expect(container.querySelector('[data-current-page="/"]')).not.toBeNull();
		expect(container.querySelector('button[aria-label="ホーム"]')).toBeNull();
		expect(container.querySelector('[data-visitor-dashboard]')).toBeNull();
	});

	test('preserves the index-only setup link and does not treat About Hataskey as the root', async () => {
		instance.requireSetup = true;
		const container = await mount('/', 1440);
		expect(container.querySelector('.github-corner')).not.toBeNull();
		// Hataskey Lite: the corner points at the Lite repository, not the original Hataskey account.
		expect(container.querySelector('.github-corner')?.getAttribute('href')).toBe('https://github.com/tolehata/hataskey_lite');
		expect(container.querySelector('.github-corner')?.getAttribute('aria-label')).toBe('View the Hataskey Lite source code repository');
		expect(container.querySelector('[data-visitor-dashboard]')).toBeNull();
		await navigate('/about-misskey');
		expect(container.querySelector('.github-corner')).toBeNull();
		expect(container.querySelector('button[aria-label="ホーム"]')).not.toBeNull();
		expect(container.querySelector('[data-current-page="/about-misskey"]')).not.toBeNull();
		expect(container.querySelector('[data-visitor-dashboard]')).toBeNull();
	});
});
