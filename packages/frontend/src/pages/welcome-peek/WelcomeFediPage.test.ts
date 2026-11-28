/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import WelcomeFediPage from './WelcomeFediPage.vue';

type Effect = { element: HTMLElement; frames: Keyframe[]; options: KeyframeAnimationOptions; animation: EventTarget & { cancel: ReturnType<typeof vi.fn>; finished: Promise<void> } };
const effects: Effect[] = [];
const cleanups: (() => void)[] = [];
let media: EventTarget & { matches: boolean };
let animateDescriptor: PropertyDescriptor | undefined;
let mediaDescriptor: PropertyDescriptor | undefined;

beforeEach(() => {
	effects.length = 0;
	media = Object.assign(new EventTarget(), { matches: false });
	mediaDescriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');
	Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => media) });
	animateDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
	Object.defineProperty(HTMLElement.prototype, 'animate', {
		configurable: true,
		value(this: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
			const { promise: finished, reject } = Promise.withResolvers<void>();
			const animation = Object.assign(new EventTarget(), { finished, cancel: vi.fn(() => reject(new DOMException('The animation was canceled.', 'AbortError'))) });
			effects.push({ element: this, frames, options, animation });
			return animation;
		},
	});
});

afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	if (animateDescriptor) Object.defineProperty(HTMLElement.prototype, 'animate', animateDescriptor);
	else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
	if (mediaDescriptor) Object.defineProperty(window, 'matchMedia', mediaDescriptor);
	else Reflect.deleteProperty(window, 'matchMedia');
	vi.restoreAllMocks();
});

function mount(props: { lang?: 'ja' | 'en'; motion?: boolean; active?: boolean } = {}) {
	const state = reactive({ lang: 'ja' as 'ja' | 'en', motion: true, active: true, ...props });
	const back = vi.fn();
	const element = window.document.createElement('div');
	window.document.body.append(element);
	const app = createApp(defineComponent({ setup: () => () => h(WelcomeFediPage, { ...state, onBack: back }) }));
	app.mount(element);
	let disposed = false;
	const unmount = () => { if (!disposed) { disposed = true; app.unmount(); element.remove(); } };
	cleanups.push(unmount);
	return { state, element, back, unmount };
}

function changeReducedMotion(matches: boolean) {
	media.matches = matches;
	const event = new Event('change');
	Object.defineProperty(event, 'matches', { value: matches });
	media.dispatchEvent(event);
}

describe('Welcome federation detail', () => {
	test('disclosure, back navigation and language changes remain usable with animation paused', async () => {
		const { element, state, back } = mount({ motion: false });
		await nextTick();
		const toggle = element.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
		const panel = element.querySelector<HTMLElement>('[role="region"]')!;
		expect(toggle.textContent).toContain('連合って？');
		expect(toggle.getAttribute('aria-controls')).toBe(panel.id);
		expect(toggle.getAttribute('aria-expanded')).toBe('false');
		expect(panel.getAttribute('aria-hidden')).toBe('true');
		const credits = element.querySelector('section[aria-labelledby]')!;
		expect(credits.querySelector('h3')?.textContent).toBe('謝辞');
		expect(credits.textContent).toContain('Hataskey LiteはHataskeyの軽量版です。HataskeyはCherryPickのフォークで、CherryPickはMisskeyのフォークです。各プロジェクトへ深く感謝します。');
		expect(credits.textContent).toContain('この実装はそのうえに立っています');
		expect(credits.closest('[inert], [aria-hidden="true"]')).toBeNull();
		toggle.click();
		await nextTick();
		expect(toggle.getAttribute('aria-expanded')).toBe('true');
		expect(panel.getAttribute('aria-hidden')).toBe('false');
		expect(panel.textContent).toContain('例えると、連合はメールに似ています');
		state.lang = 'en';
		await nextTick();
		expect(toggle.textContent).toContain('What is federation?');
		expect(panel.textContent).toContain('Federation works a lot like email.');
		expect(credits.querySelector('h3')?.textContent).toBe('Acknowledgements');
		expect(credits.textContent).toContain('Hataskey Lite is a lighter edition of Hataskey. Hataskey is a fork of CherryPick, and CherryPick is a fork of Misskey.');
		expect(element.querySelector('h2')?.getAttribute('aria-label')).toBe('Hataskey Lite brings other servers closer.');
		toggle.click();
		await nextTick();
		expect(panel.getAttribute('aria-hidden')).toBe('true');
		element.querySelector<HTMLButtonElement>('button')!.click();
		expect(back).toHaveBeenCalledOnce();
		expect(effects).toHaveLength(0);
	});

	test('activation plays the mock globe reveal and pausing clears in-progress effects', async () => {
		const { element, state } = mount({ active: false });
		await nextTick();
		expect(effects).toHaveLength(0);
		state.active = true;
		await nextTick();
		await nextTick();
		const globe = effects.find(effect => effect.element.classList.contains('ti-world'));
		expect(globe?.options).toMatchObject({ duration: 1850, delay: 120 });
		expect(globe?.frames.at(-1)).toMatchObject({ transform: 'rotate(-360deg)' });
		const word = effects.find(effect => effect.element.textContent === 'Hataskey Lite' && effect.frames.some(frame => frame.clipPath));
		expect(word?.frames.at(-1)).toMatchObject({ opacity: 1, clipPath: 'inset(0 0 0 0)' });
		expect(effects.length).toBeGreaterThan(0);
		const running = effects.slice();
		state.motion = false;
		await nextTick();
		for (const effect of running) expect(effect.animation.cancel).toHaveBeenCalledOnce();
		element.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
		await nextTick();
		expect(effects).toHaveLength(running.length);
	});

	test('uses the parent motion decision even when Firefox reports OS reduced motion', async () => {
		media.matches = true;
		const { state, unmount } = mount();
		await nextTick();
		await nextTick();
		expect(effects.length).toBeGreaterThan(0);
		expect(window.matchMedia).not.toHaveBeenCalled();
		const running = effects.slice();
		changeReducedMotion(false);
		changeReducedMotion(true);
		await nextTick();
		for (const effect of running) expect(effect.animation.cancel).not.toHaveBeenCalled();
		state.motion = false;
		await nextTick();
		for (const effect of running) expect(effect.animation.cancel).toHaveBeenCalledOnce();
		unmount();
		const count = effects.length;
		changeReducedMotion(false);
		await nextTick();
		expect(effects).toHaveLength(count);
	});

	test('retains the mock mail reveal and adds the previous entrance letter wipe with one accessible label', async () => {
		const { element, state, unmount } = mount();
		await nextTick();
		element.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
		await nextTick();
		const mail = effects.find(effect => effect.element.classList.contains('ti-mail'));
		expect(mail?.options).toMatchObject({ duration: 700, delay: 120 });
		const text = effects.find(effect => effect.element.textContent === '例えると、連合はメールに似ています' && effect.frames.some(frame => frame.filter));
		expect(text?.options).toMatchObject({ duration: 520, delay: 520 });
		const characters = effects.filter(effect => effect.element.hasAttribute('data-mail-character'));
		expect(characters.map(effect => effect.element.textContent).join('')).toBe('例えると、連合はメールに似ています');
		expect(characters[0].frames[0]).toMatchObject({ opacity: 0, transform: 'translate3d(0,88px,0) rotate(5deg)', filter: 'blur(5px)' });
		expect(characters[0].options.fill).toBe('backwards');
		expect(characters.at(-1)?.frames.at(-1)).toMatchObject({ opacity: 1, transform: 'none', filter: 'none' });
		expect(characters.at(-1)!.frames.find(frame => frame.opacity === 1)!.offset).toBeGreaterThan(characters[0].frames.find(frame => frame.opacity === 1)!.offset!);
		const decoration = characters[0].element.closest('[aria-hidden="true"]')!;
		expect(decoration.textContent).toBe('例えると、連合はメールに似ています');
		expect(decoration.previousElementSibling?.textContent).toBe(decoration.textContent);
		expect(decoration.previousElementSibling?.hasAttribute('aria-hidden')).toBe(false);
		state.active = false;
		await nextTick();
		expect(mail?.animation.cancel).toHaveBeenCalledOnce();
		for (const effect of characters) expect(effect.animation.cancel).toHaveBeenCalledOnce();
		state.active = true;
		await nextTick();
		await nextTick();
		const latest = effects.at(-1)!;
		unmount();
		expect(latest.animation.cancel).toHaveBeenCalledOnce();
	});

	test('renders the requested paragraph boundaries as real line breaks while retaining sentence punctuation', async () => {
		const { element } = mount({ motion: false });
		element.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
		await nextTick();
		const paragraphs = Array.from(element.querySelectorAll('[role="region"] p'));
		const lines = paragraphs.map(paragraph => {
			expect(paragraph.querySelectorAll('br')).toHaveLength(2);
			return paragraph.innerHTML.split(/<br\b[^>]*>/u).map(html => {
				const content = window.document.createElement('div');
				content.innerHTML = html;
				return content.textContent;
			});
		});
		expect(lines).toEqual([
			['メールは、使うサービスが違っても送り合えますよね。', 'SNSでも、みんなが同じサーバーに集まらなくても会話できる。', 'そんなつながり方が「連合」です'],
			['サーバーは、集まる人やルールがそれぞれ違う居場所。', 'ActivityPubは、その間で投稿や返信を届け合うための共通の仕組みです。', 'こうしてつながる世界全体を「Fediverse（フェディバース）」と呼びます'],
		]);
		for (const block of element.querySelectorAll('h2, p')) expect(block.textContent?.trim().endsWith('。')).toBe(false);
		expect(element.querySelector('h2')?.getAttribute('aria-label')).toBe('Hataskey Liteから、サーバーの向こうへ');
	});

	test('closing and reopening the explanation cancels the previous letters and starts a fresh reveal', async () => {
		const { element } = mount();
		await nextTick();
		const toggle = element.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
		toggle.click();
		await nextTick();
		const first = effects.filter(effect => effect.element.hasAttribute('data-mail-character'));
		expect(first.length).toBeGreaterThan(0);
		toggle.click();
		await nextTick();
		for (const effect of first) expect(effect.animation.cancel).toHaveBeenCalledOnce();
		expect(element.querySelector('[role="region"]')?.hasAttribute('inert')).toBe(true);
		toggle.click();
		await nextTick();
		const latest = effects.filter(effect => effect.element.hasAttribute('data-mail-character')).slice(first.length);
		expect(latest).toHaveLength(first.length);
		for (const effect of latest) expect(effect.animation.cancel).not.toHaveBeenCalled();
	});

	test('pausing exposes the complete heading and language switching replaces the old animation safely', async () => {
		const { element, state, unmount } = mount();
		await nextTick();
		element.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
		await nextTick();
		const first = effects.filter(effect => effect.element.hasAttribute('data-mail-character'));
		state.motion = false;
		await nextTick();
		for (const effect of first) expect(effect.animation.cancel).toHaveBeenCalledOnce();
		expect(Array.from(element.querySelectorAll('[data-mail-character]'), character => character.textContent).join('')).toBe('例えると、連合はメールに似ています');
		state.lang = 'en';
		await nextTick();
		expect(Array.from(element.querySelectorAll('[data-mail-character]'), character => character.textContent).join('')).toBe('Federation works a lot like email.');
		expect(effects.filter(effect => effect.element.hasAttribute('data-mail-character'))).toHaveLength(first.length);
		state.motion = true;
		await nextTick();
		await nextTick();
		const latest = effects.filter(effect => effect.element.hasAttribute('data-mail-character')).slice(first.length);
		expect(latest.map(effect => effect.element.textContent).join('')).toBe('Federation works a lot like email.');
		unmount();
		for (const effect of latest) expect(effect.animation.cancel).toHaveBeenCalledOnce();
	});

	test('native Web Animations can be stopped, restarted and unmounted without unhandled cancellation', async () => {
		Reflect.deleteProperty(HTMLElement.prototype, 'animate');
		const nativeAnimate = vi.spyOn(Element.prototype, 'animate');
		const { element, state, back, unmount } = mount();
		await nextTick();
		element.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
		await nextTick();
		const first = nativeAnimate.mock.results.map(result => result.value as Animation);
		expect(first.length).toBeGreaterThan(0);
		expect(first.every(animation => animation instanceof Animation && animation.playState === 'running')).toBe(true);
		state.motion = false;
		await nextTick();
		expect(first.every(animation => animation.playState === 'idle')).toBe(true);
		expect(element.querySelector('[role="region"]')?.getAttribute('aria-hidden')).toBe('false');
		expect(element.querySelector('[role="region"]')?.textContent).toContain('こうしてつながる世界全体を「Fediverse（フェディバース）」と呼びます');
		state.motion = true;
		await nextTick();
		await nextTick();
		const latest = nativeAnimate.mock.results.slice(first.length).map(result => result.value as Animation);
		expect(latest.length).toBeGreaterThan(0);
		expect(latest.every(animation => animation.playState === 'running')).toBe(true);
		element.querySelector<HTMLButtonElement>('button')!.click();
		expect(back).toHaveBeenCalledOnce();
		unmount();
		await nextTick();
		expect(latest.every(animation => animation.playState === 'idle')).toBe(true);
	});

	test('without Web Animations the full explanation and navigation remain available', async () => {
		Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: undefined });
		const { element, back } = mount();
		await nextTick();
		element.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
		await nextTick();
		expect(effects).toHaveLength(0);
		expect(element.querySelector('[role="region"]')?.getAttribute('aria-hidden')).toBe('false');
		expect(element.querySelector('[role="region"]')?.textContent).toContain('こうしてつながる世界全体を「Fediverse（フェディバース）」と呼びます');
		element.querySelector<HTMLButtonElement>('button')!.click();
		expect(back).toHaveBeenCalledOnce();
	});

	test('changing language during the reveal releases old letters before animating the replacement', async () => {
		const { element, state } = mount();
		await nextTick();
		element.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
		await nextTick();
		const first = effects.filter(effect => effect.element.hasAttribute('data-mail-character'));
		state.lang = 'en';
		await nextTick();
		await nextTick();
		for (const effect of first) {
			expect(effect.animation.cancel).toHaveBeenCalledOnce();
			expect(effect.element.isConnected).toBe(false);
		}
		const latest = effects.filter(effect => effect.element.hasAttribute('data-mail-character')).slice(first.length);
		expect(latest.map(effect => effect.element.textContent).join('')).toBe('Federation works a lot like email.');
		for (const effect of latest) expect(effect.element.isConnected).toBe(true);
	});

	test('unmounting before the pending activation flush cannot start a detached reveal', async () => {
		const { unmount } = mount();
		unmount();
		await nextTick();
		expect(effects).toHaveLength(0);
	});
});
