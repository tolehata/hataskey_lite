/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp, nextTick, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import WelcomePeek from './WelcomePeek.vue';
import type { Ref } from 'vue';
import type { WelcomePublicNote } from '@/utility/welcome-public-notes.js';
import { instance as productionInstance } from '@/instance.js';
import { prefer } from '@/preferences.js';

const mocks = vi.hoisted(() => ({
	waves: vi.fn(),
	authTheme: vi.fn(),
	popup: vi.fn(),
	dispose: vi.fn(),
	pushByPath: vi.fn(),
	setItem: vi.fn(),
	closed: undefined as (() => void) | undefined,
	data: undefined as unknown as {
		notes: Ref<WelcomePublicNote[]>;
		status: Ref<'loading' | 'ready' | 'empty' | 'error' | 'disabled'>;
		enabled: Ref<boolean>;
		previewMode: Ref<'recent' | 'featured'>;
		statsEnabled: Ref<boolean>;
		activity: Ref<{ average: number; yesterday: number } | null>;
		members: Ref<number | null>;
		federation: Ref<[]>;
	},
}));

vi.mock('@@/js/config.js', () => ({ instanceName: 'Hataskey', lang: 'ja-JP', url: 'https://hataskey.test' }));
vi.mock('./welcome-peek-data.js', () => ({ useWelcomePeekData: () => mocks.data }));
vi.mock('./welcome-peek-motion.js', async importOriginal => ({
	...await importOriginal<typeof import('./welcome-peek-motion.js')>(),
	mountWelcomeWaves: mocks.waves,
}));
vi.mock('@/instance.js', async () => {
	const { reactive } = await import('vue');
	return { instance: reactive({
		name: 'テスト旗鯖', description: 'テスト用のサーバーです。', iconUrl: null, themeColor: '#6ba5e3',
		registrationClosed: false, disableRegistration: false, impressumUrl: null, tosUrl: null, privacyPolicyUrl: null,
	}) };
});
vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(true) } } }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { setItem: mocks.setItem } }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: mocks.pushByPath } }));
vi.mock('@/os.js', () => ({ popup: mocks.popup }));
vi.mock('@/utility/scoped-popup-theme.js', () => ({ useScopedPopupTheme: (dark: Ref<boolean>) => { mocks.authTheme(dark); return mocks.popup; } }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { impressum: '運営者情報', termsOfService: '利用規約', privacyPolicy: 'プライバシーポリシー' } } }));
vi.mock('@/utility/welcome-public-notes.js', () => ({ publicAssetUrl: (value: unknown) => typeof value === 'string' ? value : null }));
vi.mock('@/utility/sanitize-server-description.js', () => ({ sanitizeServerDescription: (value: string) => value }));
vi.mock('@/components/MkSigninDialog.vue', () => ({ default: { name: 'ExistingSigninDialog', render: () => null } }));
vi.mock('@/components/MkSignupBranchDialog.vue', () => ({ default: { name: 'ExistingSignupDialog', render: () => null } }));
vi.mock('./WelcomeNote.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: ['note'], setup: props => () => h('article', { 'data-note-id': props.note.id }, props.note.text) }) };
});
vi.mock('./WelcomeFediPage.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({
		props: ['motion'], emits: ['back'], setup: (props, { emit }) => () => h('section', { 'data-federation-detail': '', 'data-motion': props.motion }, [h('button', { onClick: () => emit('back') }, '戻る')]),
	}) };
});

const instance = productionInstance as unknown as { registrationClosed: boolean; disableRegistration: boolean; tosUrl: string | null; privacyPolicyUrl: string | null; impressumUrl: string | null };
const animationPreference = prefer.r.animation as Ref<boolean>;
const observers: TestResizeObserver[] = [];
class TestResizeObserver implements ResizeObserver {
	readonly targets = new Set<Element>();
	observe = vi.fn((target: Element) => { this.targets.add(target); });
	unobserve = vi.fn((target: Element) => { this.targets.delete(target); });
	disconnect = vi.fn(() => { this.targets.clear(); });
	constructor(private readonly callback: ResizeObserverCallback) { observers.push(this); }
	measure() { this.callback([], this); }
}

let width = 1280;
let frameId = 0;
let frames: Map<number, FrameRequestCallback>;
const cleanup = new Set<() => void>();
const controllers: { refresh: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn> }[] = [];

async function flush() {
	for (let index = 0; index < 4; index++) { await Promise.resolve(); await nextTick(); }
}

async function frame() {
	const callbacks = [...frames.values()];
	frames.clear();
	callbacks.forEach(callback => callback(16));
	await flush();
}

async function mount(initialWidth = 1280) {
	width = initialWidth;
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp(WelcomePeek);
	app.mount(container);
	const unmount = () => { if (cleanup.delete(unmount)) { app.unmount(); container.remove(); } };
	cleanup.add(unmount);
	await flush(); await frame();
	const root = container.querySelector<HTMLElement>('[data-welcome-peek]')!;
	expect(root).not.toBeNull();
	return { container, root, unmount, async resize(nextWidth: number) {
		width = nextWidth;
		const observer = observers.find(item => item.targets.has(root));
		if (!observer) throw new Error('The entrance root must have an active resize observer');
		observer.measure();
		await flush(); await frame();
	} };
}

function button(container: Element, label: string): HTMLButtonElement {
	const result = [...container.querySelectorAll<HTMLButtonElement>('button')].find(item => item.getAttribute('aria-label') === label || item.textContent?.trim() === label);
	expect(result, label).toBeTruthy();
	return result!;
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
	width = 1280; frameId = 0; frames = new Map(); observers.length = 0; controllers.length = 0;
	instance.registrationClosed = false; instance.disableRegistration = false;
	animationPreference.value = true;
	instance.tosUrl = null; instance.privacyPolicyUrl = null; instance.impressumUrl = null;
	mocks.closed = undefined;
	mocks.data = {
		notes: ref([]), status: ref('empty'), enabled: ref(true), previewMode: ref('recent'), statsEnabled: ref(true),
		activity: ref({ average: 38, yesterday: 41 }), members: ref(126), federation: ref([]),
	};
	mocks.waves.mockImplementation(() => { const controller = { refresh: vi.fn(), destroy: vi.fn() }; controllers.push(controller); return controller; });
	mocks.popup.mockImplementation((_component, _props, events) => { mocks.closed = events.closed; return { dispose: mocks.dispose }; });
	vi.stubGlobal('ResizeObserver', TestResizeObserver);
	vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => { return width; });
	vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++frameId, callback); return frameId; });
	vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
	vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ matches: false, media: query, onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(() => true) }));
	vi.spyOn(HTMLElement.prototype, 'scrollTo').mockImplementation(function (this: HTMLElement, options: number | ScrollToOptions, top?: number) {
		if (typeof options === 'number') {
			this.scrollLeft = options;
			this.scrollTop = top ?? 0;
		} else {
			if (options.top !== undefined) this.scrollTop = options.top;
			if (options.left !== undefined) this.scrollLeft = options.left;
		}
	});
});

afterEach(() => {
	for (const unmount of cleanup) unmount();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('welcome entrance integration', () => {
	test.each([390, 1280])('passes a live local-time theme to both auth dialogs at %ipx', async initialWidth => {
		vi.setSystemTime(new Date(2026, 10, 15, 18, 59));
		vi.spyOn(window.document, 'hidden', 'get').mockReturnValue(false);
		const page = await mount(initialWidth);
		expect(mocks.authTheme).toHaveBeenCalledOnce();
		const theme = mocks.authTheme.mock.calls[0][0] as Ref<boolean>;
		expect(theme.value).toBe(false);
		button(page.root, 'ログイン').click(); await flush();
		expect(mocks.popup.mock.calls.at(-1)![0].name).toBe('ExistingSigninDialog');
		await vi.advanceTimersByTimeAsync(60_000); await flush();
		expect(theme.value).toBe(true);
		mocks.closed!(); await flush();
		button(page.root, '参加する').click(); await flush();
		expect(mocks.popup.mock.calls.at(-1)![0].name).toBe('ExistingSignupDialog');
		vi.setSystemTime(new Date(2026, 10, 16, 5, 0));
		window.dispatchEvent(new Event('focus')); await flush();
		expect(theme.value).toBe(false);
		expect(mocks.setItem).not.toHaveBeenCalled();
	});

	// 旗鯖fork(lite-14.0b): Hataskey Lite の入口にはアプリ紹介の面が無いので、背景はいつもログインの場面
	test.each([390, 1280])('keeps the login background scene without an Apps panel at %ipx', async initialWidth => {
		const page = await mount(initialWidth);
		expect(mocks.waves.mock.calls.at(-1)![1].scene()).toBe('login');
		expect(page.root.querySelector('[data-entrance-panel], [data-entrance-arrow], [data-entrance-dot]')).toBeNull();
	});

	test('retains the mobile introduction while opening and closing', async () => {
		const page = await mount(390);
		const trigger = button(page.root, 'サーバー紹介');
		const summary = page.root.querySelector<HTMLElement>('#peek-server-summary')!;
		expect(summary.inert).toBe(true);
		trigger.click(); await flush();
		expect(trigger.getAttribute('aria-expanded')).toBe('true');
		expect(summary.inert).toBe(false);
		expect(page.root.querySelector('#peek-server-summary')).toBe(summary);
		expect(trigger.getAttribute('aria-expanded')).toBe('true');
		trigger.click(); await flush();
		expect(summary.inert).toBe(true);
		expect(summary.getAttribute('aria-hidden')).toBe('true');
		expect(summary.textContent).toContain('サーバー人数');
	});

	test.each([390, 1280])('starts animated independently of OS/global settings and keeps playback local at %ipx', async initialWidth => {
		animationPreference.value = false;
		vi.mocked(window.matchMedia).mockImplementation(query => ({ matches: true, media: query, onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(() => true) }));
		const page = await mount(initialWidth);
		expect(page.root.dataset.motion).toBe('true');
		expect(button(page.root, 'アニメーションを停止').querySelector('.ti-player-pause')).not.toBeNull();
		const firstWave = mocks.waves.mock.calls[0][1];
		expect(firstWave.motion()).toBe(true);
		expect(firstWave.reducedMotion()).toBe(false);

		button(page.root, 'アニメーションを停止').click(); await flush(); await frame();
		expect(page.root.dataset.motion).toBe('false');
		expect(button(page.root, 'アニメーションを再開').querySelector('.ti-player-play')).not.toBeNull();
		expect(firstWave.motion()).toBe(false);
		expect(firstWave.reducedMotion()).toBe(true);
		await page.resize(initialWidth === 390 ? 1280 : 390);
		expect(page.root.dataset.motion).toBe('false');
		expect(mocks.waves.mock.calls.at(-1)![1].motion()).toBe(false);
		button(page.root, 'アニメーションを再開').click(); await flush(); await frame();
		expect(page.root.dataset.motion).toBe('true');
		expect(mocks.waves.mock.calls.at(-1)![1].motion()).toBe(true);
		expect(mocks.waves.mock.calls.at(-1)![1].reducedMotion()).toBe(false);
		button(page.root, 'Hataskey Liteと連合について').click(); await flush(); await frame(); await frame();
		expect(page.root.querySelector<HTMLElement>('[data-federation-detail]')?.dataset.motion).toBe('true');
		expect(animationPreference.value).toBe(false);
		expect(mocks.setItem).not.toHaveBeenCalled();
		window.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await flush();
		button(page.root, 'アニメーションを停止').click(); await flush();
		page.unmount();
		const reopened = await mount(initialWidth);
		expect(reopened.root.dataset.motion).toBe('true');
	});

	test.each([390, 1280])('retains the average active count and member count without the yesterday count at %ipx', async initialWidth => {
		const page = await mount(initialWidth);
		if (initialWidth === 390) { button(page.root, 'テスト用のサーバーです。').click(); await flush(); }
		const statsElement = page.root.querySelector('.peek-stats');
		if (!statsElement) throw new Error('The login panel must retain its server statistics');
		expect(statsElement.closest('[inert]')).toBeNull();
		const stats = statsElement.textContent?.replace(/\s+/g, '');
		expect(stats).toContain('アクティブ人数(7日平均)38人');
		expect(stats).toContain('サーバー人数126人');
		expect(stats).not.toContain('昨日');
		expect(stats).not.toContain('41人');
	});

	test('has no Apps label on mobile and omits the six-hour login prompt', async () => {
		const page = await mount(390);
		expect(page.root.querySelector('.peek-apps-heading, .peek-mobile-apps')).toBeNull();
		expect(page.root.textContent).not.toContain('Hataskey Apps');
		expect(page.root.textContent).not.toContain('6時間より前のノート');
		expect(page.root.textContent).toContain('アクティブ人数(7日平均)');
		await page.resize(1280);
		expect(page.root.textContent).toContain('6時間より前のノート');
	});

	test('keeps the desktop age gate specific to recent notes and shows the empty fallback state', async () => {
		const page = await mount();
		expect(page.root.textContent).toContain('6時間より前のノート');
		mocks.data.previewMode.value = 'featured';
		await flush();
		expect(page.root.textContent).not.toContain('6時間より前のノート');
		expect(page.root.querySelector('[role="status"]')?.textContent).toBe('表示できる公開ノートはありません');
		mocks.data.previewMode.value = 'recent';
		await flush();
		expect(page.root.textContent).toContain('6時間より前のノート');
	});

	test('starts only one mobile effect controller and replaces it when crossing the layout boundary', async () => {
		const page = await mount(390);
		expect(page.root.dataset.mobile).toBe('true');
		expect(page.root.querySelectorAll('canvas')).toHaveLength(1);
		expect(controllers).toHaveLength(1);
		const mobileCredit = page.root.querySelector<HTMLElement>('.peek-credit');
		if (!mobileCredit) throw new Error('The mobile scene must expose its credit to the background renderer');
		expect(page.root.querySelectorAll('.peek-credit')).toHaveLength(1);
		expect(page.root.textContent?.match(/Based on/g)).toHaveLength(1);
		expect(mobileCredit.closest('.peek-mobile-rail')).toBeNull();
		expect(mocks.waves.mock.calls[0][1].toneElement()).toBe(mobileCredit);
		mocks.waves.mock.calls[0][1].onTone('#ffffff'); await flush();
		expect(mobileCredit.style.color).toBe('#ffffff');
		const timeline = page.root.querySelector<HTMLElement>('.peek-timeline');
		if (!timeline) throw new Error('The mobile timeline must mount');
		timeline.scrollTop = 120; timeline.dispatchEvent(new Event('scroll')); await flush();
		expect(mobileCredit.getAttribute('aria-hidden')).toBe('true');
		expect(mobileCredit.inert).toBe(true);
		timeline.scrollTop = 0; timeline.dispatchEvent(new Event('scroll')); await flush();
		expect(mobileCredit.getAttribute('aria-hidden')).toBe('false');
		expect(controllers[0].destroy).not.toHaveBeenCalled();
		await page.resize(1280);
		expect(page.root.dataset.mobile).toBe('false');
		expect(controllers).toHaveLength(2);
		const desktopCredit = page.root.querySelector<HTMLElement>('.peek-credit');
		if (!desktopCredit) throw new Error('The desktop scene must expose its credit to the background renderer');
		expect(page.root.querySelectorAll('.peek-credit')).toHaveLength(1);
		expect(page.root.textContent?.match(/Based on/g)).toHaveLength(1);
		expect(desktopCredit).not.toBe(mobileCredit);
		expect(desktopCredit.closest('.peek-desktop-footer, .peek-desktop-sidebar')).toBeNull();
		expect(mocks.waves.mock.calls[1][1].toneElement()).toBe(desktopCredit);
		mocks.waves.mock.calls[1][1].onTone('#141414'); await flush();
		expect(desktopCredit.style.color).toBe('#141414');
		expect(controllers[0].destroy).toHaveBeenCalledOnce();
		expect(controllers[1].destroy).not.toHaveBeenCalled();
		const rootObserver = observers.find(item => item.targets.has(page.root));
		if (!rootObserver) throw new Error('The entrance root must have an active resize observer before unmount');
		page.unmount();
		expect(controllers[1].destroy).toHaveBeenCalledOnce();
		expect(rootObserver.disconnect).toHaveBeenCalled();
		expect(frames.size).toBe(0);
	});

	test('opens the federation page, disables the underlying controls and restores focus on back', async () => {
		const page = await mount();
		const help = button(page.root, 'Hataskey Liteと連合について');
		help.focus(); help.click();
		await flush(); await frame(); await frame();
		const detail = page.root.querySelector<HTMLElement>('.peek-detail')!;
		expect(detail.inert).toBe(false);
		expect(detail.querySelector('[data-federation-detail]')).not.toBeNull();
		expect(page.root.querySelector<HTMLElement>('.peek-timeline')!.inert).toBe(true);
		expect(page.root.querySelector('.peek-credit')?.getAttribute('aria-hidden')).toBe('true');
		expect(button(page.root, 'ログイン').closest('[inert]')).not.toBeNull();
		expect(window.document.activeElement).toBe(detail);
		button(detail, '戻る').click();
		await flush();
		expect(detail.inert).toBe(true);
		expect(detail.getAttribute('aria-hidden')).toBe('true');
		expect(page.root.querySelector<HTMLElement>('.peek-timeline')!.inert).toBe(false);
		expect(page.root.querySelector('.peek-credit')?.getAttribute('aria-hidden')).toBe('false');
		expect(button(page.root, 'ログイン').closest('[inert]')).toBeNull();
		expect(window.document.activeElement).toBe(help);
	});

	// 旗鯖fork(lite-14.0b): Hataskey Lite には Hatask・Hatady・HataFeed が無いので、入口でも紹介しない
	test.each([390, 1280])('does not introduce Hataskey Apps at %ipx', async initialWidth => {
		const page = await mount(initialWidth);
		const labels = [...page.root.querySelectorAll('button')].flatMap(item => [item.textContent?.trim(), item.getAttribute('aria-label')]);
		for (const name of ['Hatask', 'Hatady', 'HataFeed', 'HataGoes']) expect(labels).not.toContain(name);
		expect(page.root.textContent).not.toContain('Hataskey Apps');
		expect(page.root.querySelector('[data-app-detail], [data-app-mark]')).toBeNull();
	});

	test('keeps collapsed language/menu out of keyboard navigation', async () => {
		const page = await mount(390);
		const language = button(page.root, '言語を選択');
		language.click(); await flush();
		expect(language.getAttribute('aria-expanded')).toBe('true');
		// The mock includes the visible "あ" symbol before this label.
		const japanese = [...page.root.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find(item => item.querySelector('span:nth-child(2)')?.textContent === '日本語');
		expect(japanese).toBeTruthy();
		if (!japanese) throw new Error('The open language menu must contain Japanese');
		expect(japanese.closest('[inert]')).toBeNull();
		japanese.click(); await flush();
		expect(japanese.closest('[inert]')).not.toBeNull();
		expect(language.getAttribute('aria-expanded')).toBe('false');
		expect(mocks.setItem).toHaveBeenCalledWith('lang', 'ja-JP');
	});

	test('routes tools through the existing menu and dismisses a popup on an outside pointer', async () => {
		const page = await mount();
		button(page.root, 'サーバーメニュー').click(); await flush();
		button(page.root, 'ツール').click(); await flush();
		button(page.root, 'API Console').click(); await flush();
		expect(mocks.pushByPath).toHaveBeenCalledWith('/api-console');
		expect(button(page.root, 'サーバーメニュー').getAttribute('aria-expanded')).toBe('false');
		button(page.root, '言語を選択').click(); await flush();
		window.document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		await flush();
		expect(button(page.root, '言語を選択').getAttribute('aria-expanded')).toBe('false');
	});

	test.each([390, 1280])('keeps submenu navigation and focus intact without a duplicate server heading at %ipx', async viewportWidth => {
		const page = await mount(viewportWidth);
		const trigger = button(page.root, 'サーバーメニュー');
		controllers[0].refresh.mockClear();
		trigger.focus(); trigger.click(); await flush(); await frame();
		const menu = page.root.querySelector<HTMLElement>('.peek-menu-body');
		expect(menu).not.toBeNull();
		expect(menu?.textContent).not.toContain('テスト旗鯖');
		expect(page.root.querySelector('h2')?.textContent).toBe('テスト旗鯖');
		for (const label of ['ツール', 'ドキュメント']) {
			const submenu = button(page.root, label);
			submenu.focus(); submenu.click(); await flush();
			expect(window.document.activeElement).toBe(button(page.root, '戻る'));
			expect(menu?.inert).toBe(false);
			button(page.root, '戻る').click(); await flush();
			expect(window.document.activeElement).toBe(button(page.root, label));
		}
		window.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		await flush();
		expect(menu?.inert).toBe(true);
		expect(menu?.getAttribute('aria-hidden')).toBe('true');
		expect(window.document.activeElement).toBe(trigger);
		const languageTrigger = button(page.root, '言語を選択');
		languageTrigger.focus(); languageTrigger.click(); await flush();
		window.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		await flush(); await frame();
		expect(window.document.activeElement).toBe(languageTrigger);
		// Moving focus within the menu does not redraw or read back the canvas.
		expect(controllers[0].refresh).not.toHaveBeenCalled();
	});

	test.each([[390, 0], [1280, 12]])('respects the gap between notes when a new one arrives at %ipx', async (initialWidth, gap) => {
		const note = (id: string): WelcomePublicNote => ({
			id, createdAt: '2026-11-11T00:00:00Z', text: id, cw: null,
			user: { id: 'user', name: 'User', username: 'user', avatarUrl: null }, files: [], reactions: [],
		});
		mocks.data.status.value = 'ready';
		mocks.data.notes.value = [note('first')];
		const page = await mount(initialWidth);
		const feed = page.root.querySelector('.peek-feed')!;
		const sheet = window.document.createElement('style');
		sheet.textContent = readFileSync(resolve(process.cwd(), 'src/pages/welcome-peek/welcome-peek.css'), 'utf8');
		window.document.head.append(sheet);
		onTestFinished(() => sheet.remove());
		const animate = vi.spyOn(HTMLElement.prototype, 'animate').mockReturnValue({ cancel() {} } as Animation);
		vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(120);
		// The test DOM has no layout engine. Give the previous card its layout position.
		const previous = feed.querySelector<HTMLElement>('[data-flow-item]')!;
		Object.defineProperty(previous, 'offsetTop', { value: 120 + gap });

		mocks.data.notes.value = [note('new'), note('first')];
		await flush();

		page.root.style.setProperty('--hk-glass', 'rgb(11, 22, 33)');
		expect(animate.mock.contexts[0]).toBe(feed);
		expect(animate.mock.calls[0]?.[0]).toEqual([{ transform: `translateY(-${120 + gap}px)` }, { transform: 'translateY(0)' }]);
		const cards = feed.querySelectorAll<HTMLElement>('[data-flow-item]');
		const container = cards[0].parentElement!;
		expect(cards[1].parentElement).toBe(container);
		expect(parseFloat(getComputedStyle(container).rowGap) || 0).toBe(gap);
		const surface = gap ? cards[0] : container;
		expect(getComputedStyle(surface).backgroundColor).toBe(page.root.style.getPropertyValue('--hk-glass'));

		mocks.data.notes.value = [];
		await flush();
		expect(feed.querySelector('.peek-note-list')).toBeNull();
		expect(feed.querySelector('[data-note-id]')).toBeNull();
	});

	test('keeps offscreen notes inert and restores them when scrolled into view', async () => {
		mocks.data.notes.value = ['first', 'second'].map(id => ({ id, createdAt: '2026-11-11T00:00:00Z', text: id, cw: null, user: { id: 'user', name: 'User', username: 'user', avatarUrl: null }, files: [], reactions: [] }));
		mocks.data.enabled.value = false;
		const page = await mount();
		const timeline = page.root.querySelector<HTMLElement>('.peek-timeline');
		if (!timeline) throw new Error('Timeline must exist');
		Object.defineProperty(timeline, 'clientHeight', { value: 600 });
		const cards = [...timeline.querySelectorAll<HTMLElement>('[data-flow-item]')];
		cards.forEach((card, index) => Object.defineProperties(card, { offsetTop: { value: index * 800 }, offsetHeight: { value: 100 } }));
		mocks.waves.mock.calls[0][1].onFrame(100);
		expect(cards[0].inert).toBe(false);
		expect(cards[1].inert).toBe(true);
		expect(cards[1].style.opacity).toBe('0');
		timeline.scrollTop = 500;
		timeline.dispatchEvent(new Event('scroll')); await flush();
		expect(cards[1].inert).toBe(false);
		expect(cards[1].style.opacity).toBe('');
		expect(cards[1].style.transform).toBe('');
	});

	test.each([390, 1280])('opens configured policies directly from the %ipx menu', async initialWidth => {
		instance.tosUrl = '/terms';
		instance.privacyPolicyUrl = 'https://policy.example/privacy';
		instance.impressumUrl = 'http://operator.example/about';
		const openWindow = vi.spyOn(window, 'open').mockReturnValue(null);
		const page = await mount(initialWidth);
		for (const [label, url] of [
			['利用規約', 'https://hataskey.test/terms'],
			['プライバシーポリシー', 'https://policy.example/privacy'],
			['運営者情報', 'http://operator.example/about'],
		]) {
			button(page.root, 'サーバーメニュー').click(); await flush();
			const policy = button(page.root, label);
			expect(policy.closest('[inert]')).toBeNull();
			policy.click(); await flush();
			expect(openWindow).toHaveBeenLastCalledWith(url, '_blank', 'noopener,noreferrer');
			expect(button(page.root, 'サーバーメニュー').getAttribute('aria-expanded')).toBe('false');
		}
		expect(page.root.textContent).not.toContain('法的リンク');
	});

	test.each([null, 'javascript:alert(1)', 'https://user:password@example.test/', 'https://exa\nmple.test/'])('omits unconfigured or unsafe policy links (%s)', async url => {
		instance.tosUrl = url; instance.privacyPolicyUrl = url; instance.impressumUrl = url;
		const page = await mount();
		button(page.root, 'サーバーメニュー').click(); await flush();
		const labels = [...page.root.querySelectorAll('button')].map(item => item.textContent?.trim());
		expect(labels).not.toContain('利用規約');
		expect(labels).not.toContain('プライバシーポリシー');
		expect(labels).not.toContain('運営者情報');
		expect(labels).not.toContain('法的リンク');
	});

	test('uses the existing login modal exactly once and restores the entrance after close', async () => {
		const page = await mount();
		const login = button(page.root, 'ログイン');
		login.focus(); login.click(); login.click(); await flush();
		expect(mocks.popup).toHaveBeenCalledOnce();
		expect(mocks.popup.mock.calls[0][0].name).toBe('ExistingSigninDialog');
		expect(mocks.popup.mock.calls[0][1]).toEqual({ autoSet: true });
		expect(page.root.inert).toBe(true);
		expect(page.root.querySelector('.peek-credit')?.closest('[inert]')).toBe(page.root);
		mocks.closed!(); await flush();
		expect(page.root.inert).toBe(false);
		expect(mocks.dispose).toHaveBeenCalledOnce();
		expect(window.document.activeElement).toBe(login);
	});

	test.each(['ログイン', '参加する'])('restores the %s action after resizing with an auth modal open', async label => {
		const page = await mount();
		const trigger = button(page.root, label);
		trigger.focus(); trigger.click(); await flush();
		await page.resize(390);
		expect(page.root.inert).toBe(true);
		mocks.closed!(); await flush();
		expect(window.document.activeElement).toBe(button(page.root, label));
		expect(page.root.inert).toBe(false);
	});

	test('returns focus to the login action when an auth dialog closes after its timeline trigger is removed by resizing', async () => {
		const page = await mount();
		const timeline = page.root.querySelector('.peek-timeline');
		if (!timeline) throw new Error('The desktop timeline must exist');
		const trigger = button(timeline, 'ログイン');
		trigger.focus(); trigger.click(); await flush();
		expect(mocks.popup).toHaveBeenCalledOnce();
		await page.resize(390);
		expect(trigger.isConnected).toBe(false);
		mocks.closed!(); await flush(); await frame();
		expect(page.root.inert).toBe(false);
		expect(window.document.activeElement).toBe(page.root.querySelector('[data-auth-action="login"]'));
		expect(window.document.activeElement?.closest('[inert]')).toBeNull();
	});

	test.each([390, 1280])('opens the existing Hataskey Lite information route from the %ipx menu', async initialWidth => {
		const page = await mount(initialWidth);
		button(page.root, 'サーバーメニュー').click(); await flush();
		button(page.root, 'Hataskey Liteについて').click(); await flush();
		expect(mocks.pushByPath).toHaveBeenCalledExactlyOnceWith('/about-misskey');
		expect(button(page.root, 'サーバーメニュー').getAttribute('aria-expanded')).toBe('false');
	});

	test.each([390, 1280])('keeps the registration notice above the auth buttons and reacts to all modes at %ipx', async initialWidth => {
		const page = await mount(initialWidth);
		expect(page.root.querySelector('.peek-registration-notice')).toBeNull();
		instance.disableRegistration = true; await flush();
		const notice = page.root.querySelector<HTMLElement>('.peek-registration-notice')!;
		expect(notice.textContent).toBe('招待コードをお持ちでない方も、\n参加申請を行うことでサーバーに登録できます');
		expect(notice.querySelector('i')).toBeNull();
		const summary = notice.closest<HTMLElement>('#peek-server-summary');
		if (initialWidth === 390) {
			expect(summary?.inert).toBe(true);
			expect(summary?.getAttribute('aria-hidden')).toBe('true');
			expect(button(page.root, '参加する').hasAttribute('aria-describedby')).toBe(false);
			button(page.root, 'サーバー紹介').click(); await flush();
			expect(summary?.inert).toBe(false);
		}
		const beforeActions = initialWidth === 1280 ? notice.nextElementSibling : summary;
		if (initialWidth === 1280) expect(beforeActions?.classList.contains('peek-stats')).toBe(true);
		expect(beforeActions?.nextElementSibling?.querySelector('[data-auth-action="login"]')).toBe(page.root.querySelector('[data-auth-action="login"]'));
		expect(button(page.root, '参加する').getAttribute('aria-describedby')).toBe(notice.id);
		expect(button(page.root, '参加する').disabled).toBe(false);
		button(page.root, '参加する').click(); await flush();
		expect(mocks.popup.mock.calls.at(-1)![0].name).toBe('ExistingSignupDialog');
		mocks.closed!(); await flush();
		if (initialWidth === 390) {
			button(page.root, 'サーバー紹介').click(); await flush();
			expect(summary?.inert).toBe(true);
			expect(button(page.root, '参加する').hasAttribute('aria-describedby')).toBe(false);
		}
		instance.registrationClosed = true; await flush();
		expect(notice.textContent).toBe('このサーバーは現在未開放です');
		expect(button(page.root, '新規受付停止中').disabled).toBe(true);
		expect(page.root.querySelector<HTMLButtonElement>('[data-auth-action="login"]')!.disabled).toBe(false);
		button(page.root, '言語を選択').click(); await flush();
		button(page.root, 'EEnglish').click(); await flush();
		expect(notice.textContent).toBe('This server is currently closed to registration');
		expect(button(page.root, 'Registration closed').disabled).toBe(true);
		instance.registrationClosed = false; await flush();
		expect(notice.textContent).toBe('If you do not have an invitation code, you can still register by submitting a membership application.');
		expect(button(page.root, 'Join').disabled).toBe(false);
		instance.disableRegistration = false; await flush();
		expect(page.root.querySelector('.peek-registration-notice')).toBeNull();
		expect(button(page.root, 'Join').hasAttribute('aria-describedby')).toBe(false);
	});

	test('keeps registration closed on both layouts and reuses the existing signup branch when open', async () => {
		instance.registrationClosed = true;
		const page = await mount(390);
		expect(button(page.root, '新規受付停止中').disabled).toBe(true);
		button(page.root, '新規受付停止中').click();
		expect(mocks.popup).not.toHaveBeenCalled();
		await page.resize(1280);
		expect(button(page.root, '新規受付停止中').disabled).toBe(true);
		instance.registrationClosed = false; await flush();
		button(page.root, '参加する').click(); await flush();
		expect(mocks.popup.mock.calls[0][0].name).toBe('ExistingSignupDialog');
		expect(page.root.inert).toBe(true);
	});

	// 旗鯖fork(lite-14.0b): クレジットとリポジトリは Hataskey Lite のもの。管理者が設定したリポジトリの URL を優先する
	test('credits Hataskey Lite and links to its repository unless the server sets one', async () => {
		const page = await mount();
		expect(page.root.querySelector('.peek-credit')?.textContent).toBe('Based onHataskey Lite');
		const link = page.root.querySelector<HTMLAnchorElement>('a[aria-label="GitHubでHataskey Liteを見る"]');
		expect(link?.getAttribute('href')).toBe('https://github.com/tolehata/hataskey_lite');
		page.unmount();
		(productionInstance as unknown as { repositoryUrl: string | null }).repositoryUrl = 'https://git.example/lite';
		onTestFinished(() => { (productionInstance as unknown as { repositoryUrl: string | null }).repositoryUrl = null; });
		const custom = await mount();
		expect(custom.root.querySelector('a[aria-label="GitHubでHataskey Liteを見る"]')?.getAttribute('href')).toBe('https://git.example/lite');
	});
});
