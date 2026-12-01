/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';

vi.mock('@/os.js', () => ({ claimZIndex: () => 1000 }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _hata: { _emojiWordSuggest: {
	replace: '「{word}」を置き換え', candidates: '「{word}」の絵文字の候補', choose: 'えらぶ', next: '次へ', prev: '前へ',
	insert: '入れる', stop: 'やめる', close: '閉じる', enterKeepsNewline: 'Enter は改行のまま',
} } } } }));

const { default: MkEmojiWordSuggest } = await import('./MkEmojiWordSuggest.vue');
import MkEmojiWordSuggestUnderline from './MkEmojiWordSuggestUnderline.vue';
import type { EmojiWordMatch } from '@/utility/emoji-word-suggest.js';

const ITEMS: EmojiWordMatch[] = [
	{ name: 'nemui', word: 'ねむい', length: 3 },
	{ name: 'nemui_neko', word: 'ねむい', length: 3 },
	{ name: 'suyaa', word: 'ねむい', length: 3 },
];
const rect = (top: number, left = 100, width = 400, height = 24) => new DOMRect(left, top, width, height);

const cleanup: (() => void)[] = [];
beforeEach(() => { vi.useFakeTimers(); Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true }); });
afterEach(() => { cleanup.splice(0).forEach(run => run()); vi.useRealTimers(); vi.restoreAllMocks(); });

function mount(initial: Partial<{ items: EmojiWordMatch[]; focus: number; selecting: boolean; armed: boolean; variant: 'bubble' | 'strip'; density: 'normal' | 'compact' | 'touch'; anchorRect: DOMRect | null; lineRect: DOMRect | null }> = {}) {
	const props = reactive({ items: ITEMS, focus: 0, selecting: false, armed: true, variant: 'strip' as 'bubble' | 'strip', density: 'normal' as 'normal' | 'compact' | 'touch', anchorRect: rect(500) as DOMRect | null, lineRect: rect(510, 120, 60, 22) as DOMRect | null, theme: { '--sg-bg': '#fff' }, ...initial });
	const onPick = vi.fn();
	const onClose = vi.fn();
	const onMute = vi.fn();
	const emojiMenu = vi.fn();
	const app = createApp(defineComponent({ render: () => h(MkEmojiWordSuggest, { ...props, onPick, onClose, onMute }) }));
	// 本物の MkCustomEmoji と同じく、絵文字の画像は自分のクリックで伝播を止める（メニューを開く）
	app.component('MkCustomEmoji', defineComponent({ props: ['name'], render() { return h('img', { 'data-emoji': this.name, onClick: (ev: MouseEvent) => { ev.stopPropagation(); emojiMenu(); } }); } }));
	app.directive('tooltip', {});
	const root = window.document.createElement('div');
	window.document.body.append(root);
	const index = window.document.body.querySelectorAll('[data-emoji-word-suggest]').length;
	app.mount(root);
	cleanup.push(() => { app.unmount(); root.remove(); });
	// body へ Teleport されるので、このマウントで増えた分を拾う
	const el = () => window.document.body.querySelectorAll<HTMLElement>('[data-emoji-word-suggest]')[index] ?? null;
	return { props, onPick, onClose, onMute, emojiMenu, el, chips: () => [...el()!.querySelectorAll<HTMLButtonElement>('[data-index]')] };
}

describe('MkEmojiWordSuggest', () => {
	test('候補の下端は anchorRect の上端より上', async () => {
		const strip = mount();
		expect(strip.el()!.style.bottom).toBe(`${800 - (500 - 8)}px`);
		strip.props.variant = 'bubble';
		await nextTick();
		expect(strip.el()!.style.bottom).toBe(`${800 - (500 - 10)}px`);
	});

	test('上が足りなければ一覧の max-height を縮め、上端は 6px で止まる', () => {
		const view = mount({ anchorRect: rect(120) });
		// 120 - 帯との間 8 - 上の余白 6 - 帯の枠と余白 14 = 92
		expect(view.el()!.querySelector<HTMLElement>('[data-list]')!.style.maxHeight).toBe('92px');
		const roomy = mount({ anchorRect: rect(700) });
		expect(roomy.el()!.querySelector<HTMLElement>('[data-list]')!.style.maxHeight).toBe('184px');
	});

	test('上に1段ぶんも入らないときは、入力中の行の下に出し、口を上向きにする（文字に被さらない）', async () => {
		// 上の空き 40 - 8 - 6 - 14 = 12 < 1段 48。入力中の行（50〜72）の下 72 + 8 から下へ
		const view = mount({ anchorRect: rect(40), lineRect: rect(50, 120, 60, 22) });
		expect(view.el()!.dataset.side).toBe('below');
		expect(view.el()!.style.top).toBe(`${72 + 8}px`);
		expect(view.el()!.style.bottom).toBe('');
		expect(view.el()!.querySelector<HTMLElement>('[data-list]')!.style.maxHeight).toBe('184px');
		view.props.variant = 'bubble';
		await nextTick();
		expect(view.el()!.dataset.side).toBe('below');
		expect(view.el()!.style.top).toBe(`${72 + 10}px`);
		// 上に入るときは上（口は下向き）
		const above = mount({ variant: 'bubble', anchorRect: rect(500), lineRect: rect(500, 120, 60, 22) });
		expect(above.el()!.dataset.side).toBe('above');
	});

	test('一覧は1段ぶん（PC 48px・スマホ 60px）を下回らない。入らなければ下へ', () => {
		// 上の空き 90 - 8 - 6 - 14 = 62
		const pc = mount({ anchorRect: rect(90), lineRect: rect(90, 120, 60, 22) });
		expect(pc.el()!.dataset.side).toBe('above');
		expect(pc.el()!.querySelector<HTMLElement>('[data-list]')!.style.maxHeight).toBe('62px');
		// 上の空き 82 - 8 - 6 - 14 = 54：PC は入る、スマホ（60）は入らないので下
		const pcTight = mount({ anchorRect: rect(82), lineRect: rect(82, 120, 60, 22) });
		expect(pcTight.el()!.dataset.side).toBe('above');
		const touch = mount({ density: 'touch', anchorRect: rect(82), lineRect: rect(82, 120, 60, 22) });
		expect(touch.el()!.dataset.side).toBe('below');
	});

	test('絵文字の絵を押しても入る（絵の部品のクリックに邪魔されない）', () => {
		const view = mount();
		view.chips()[1].querySelector('img')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
		expect(view.onPick).toHaveBeenCalledWith(1);
		expect(view.emojiMenu).not.toHaveBeenCalled();
	});

	test('候補12件は折り返し、横スクロールしない', () => {
		const many = Array.from({ length: 12 }, (_, i) => ({ name: `n${i}`, word: 'ねこ', length: 2 }));
		const view = mount({ items: many });
		expect(view.chips()).toHaveLength(12);
		expect(view.el()!.querySelector('[data-list]')!.getAttribute('data-wrap')).toBe('true');
	});

	test('選んでいる候補に data-on、ほかには付かない', async () => {
		const view = mount({ selecting: true, focus: 1 });
		expect(view.chips().map(c => c.hasAttribute('data-on'))).toEqual([false, true, false]);
		view.props.focus = 2;
		await nextTick();
		expect(view.chips().map(c => c.hasAttribute('data-on'))).toEqual([false, false, true]);
	});

	test('選んでいないときは何にも data-on を付けない', () => {
		const view = mount({ selecting: false, focus: 1 });
		expect(view.chips().some(c => c.hasAttribute('data-on'))).toBe(false);
	});

	test('armed でないとき押しても pick しない', async () => {
		const view = mount({ armed: false });
		view.chips()[1].click();
		expect(view.onPick).not.toHaveBeenCalled();
		view.props.armed = true;
		await nextTick();
		view.chips()[1].click();
		expect(view.onPick).toHaveBeenCalledWith(1);
	});

	test('選んだ候補が一覧の外なら scrollTop を送る', async () => {
		const spy = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
		const view = mount({ selecting: true, focus: 0 });
		view.props.focus = 2;
		await nextTick();
		await nextTick();
		expect(spy).toHaveBeenLastCalledWith({ block: 'nearest', inline: 'nearest' });
		expect(spy.mock.contexts.at(-1)).toBe(view.chips()[2]);
	});

	test('touch では置き換わる言葉の表示を出さず、× を出す', () => {
		const view = mount({ density: 'touch' });
		expect(view.el()!.querySelector('[data-word]')).toBeNull();
		expect(view.el()!.querySelector('[data-close]')).not.toBeNull();
		const pc = mount();
		expect(pc.el()!.querySelector('[data-word]')!.textContent).toContain('ねむい');
	});

	test('touch の長押し（380ms）で拡大を出し、そのあと指を離しても pick しない', async () => {
		const view = mount({ density: 'touch' });
		const chip = view.chips()[0];
		chip.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }));
		await vi.advanceTimersByTimeAsync(380);
		expect(window.document.body.querySelector('[data-peek]')).not.toBeNull();
		chip.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', bubbles: true }));
		chip.click();
		await nextTick();
		expect(view.onPick).not.toHaveBeenCalled();
		expect(window.document.body.querySelector('[data-peek]')).toBeNull();
	});

	test('× の長押し（600ms）で mute、短く押すと close', async () => {
		const view = mount({ density: 'touch' });
		const close = () => view.el()!.querySelector<HTMLButtonElement>('[data-close]')!;
		close().dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }));
		await vi.advanceTimersByTimeAsync(600);
		close().click();
		expect(view.onMute).toHaveBeenCalledOnce();
		expect(view.onClose).not.toHaveBeenCalled();
		close().dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }));
		await vi.advanceTimersByTimeAsync(100);
		close().dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', bubbles: true }));
		close().click();
		expect(view.onClose).toHaveBeenCalledOnce();
	});

	// 2026-11-29 利用者の報告：選んで名前が太字になると候補が広がり、1行に入る数が変わっていた
	describe('選ぶ・選び直すで幅が変わらない（1行に入る数が変わらない）', () => {
		test('名前は太字の幅を常に確保する（data-text に同じ名前を持ち、::after で太字ぶんを取る）', async () => {
			const view = mount({ selecting: false });
			const names = () => view.chips().map(c => c.querySelector<HTMLElement>('[data-name]'));
			expect(names().map(n => n?.getAttribute('data-text'))).toEqual(['nemui', 'nemui_neko', 'suyaa']);
			expect(names().map(n => n?.textContent)).toEqual(['nemui', 'nemui_neko', 'suyaa']);
			view.props.selecting = true;
			await nextTick();
			expect(names().map(n => n?.getAttribute('data-text'))).toEqual(['nemui', 'nemui_neko', 'suyaa']);
		});

		test('帯の案内は、選ぶ前・選んでいる最中の両方の文言を重ねて置き、見せる方だけを切り替える', async () => {
			const view = mount({ selecting: false });
			const rows = () => [...view.el()!.querySelectorAll<HTMLElement>('[data-hint-row]')];
			const visible = () => rows().filter(r => !r.hasAttribute('data-hidden')).map(r => r.dataset.hintRow);
			expect(rows().map(r => r.dataset.hintRow)).toEqual(['selecting', 'idle']);
			expect(visible()).toEqual(['idle']);
			view.props.selecting = true;
			await nextTick();
			expect(rows().map(r => r.dataset.hintRow)).toEqual(['selecting', 'idle']);
			expect(visible()).toEqual(['selecting']);
		});

		test('置き換わる言葉が候補ごとに違っても、全部を重ねて置き、選んだ候補の言葉だけ見せる', async () => {
			const mixed = [{ name: 'neko', word: 'ねこ', length: 2 }, { name: 'koneko', word: 'こねこ', length: 3 }];
			const view = mount({ items: mixed, selecting: true, focus: 0 });
			const words = () => [...view.el()!.querySelectorAll<HTMLElement>('[data-word] b')];
			const shown = () => words().filter(w => !w.hasAttribute('data-hidden')).map(w => w.textContent);
			expect(words().map(w => w.textContent)).toEqual(['ねこ', 'こねこ']);
			expect(shown()).toEqual(['ねこ']);
			view.props.focus = 1;
			await nextTick();
			expect(words().map(w => w.textContent)).toEqual(['ねこ', 'こねこ']);
			expect(shown()).toEqual(['こねこ']);
		});

		test('細い帯の :名前: は全候補ぶんを重ねて置き、選んだ候補だけ見せる', async () => {
			const view = mount({ density: 'compact', selecting: true, focus: 0 });
			const codes = () => [...view.el()!.querySelectorAll<HTMLElement>('[data-word] small > span')];
			const shown = () => codes().filter(c => !c.hasAttribute('data-hidden')).map(c => c.textContent);
			expect(codes().map(c => c.textContent)).toEqual([':nemui:', ':nemui_neko:', ':suyaa:']);
			expect(shown()).toEqual([':nemui:']);
			view.props.focus = 1;
			await nextTick();
			expect(shown()).toEqual([':nemui_neko:']);
		});
	});

	test('ボタンの mousedown は preventDefault（入力欄のフォーカスを奪わない）', () => {
		const view = mount();
		const ev = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
		view.chips()[0].dispatchEvent(ev);
		expect(ev.defaultPrevented).toBe(true);
	});
});

describe('MkEmojiWordSuggestUnderline', () => {
	test('範囲に下線、選んでいる最中は実線、光る範囲は data-flash', async () => {
		const ta = window.document.createElement('textarea');
		ta.value = '今日はねむい';
		const props = reactive({ textarea: ta, range: { start: 3, end: 6 } as { start: number; end: number } | null, solid: false, flash: null as { start: number; end: number } | null });
		const app = createApp(defineComponent({ render: () => h(MkEmojiWordSuggestUnderline, props) }));
		const root = window.document.createElement('div');
		root.append(ta);
		window.document.body.append(root);
		const host = window.document.createElement('div');
		root.append(host);
		app.mount(host);
		cleanup.push(() => { app.unmount(); root.remove(); });
		const mark = () => root.querySelector('mark');
		expect(mark()!.textContent).toBe('ねむい');
		expect(mark()!.hasAttribute('data-on')).toBe(false);
		props.solid = true;
		await nextTick();
		expect(mark()!.hasAttribute('data-on')).toBe(true);
		props.range = null;
		props.flash = { start: 3, end: 10 };
		ta.value = '今日は:nemui:';
		await nextTick();
		expect(mark()!.hasAttribute('data-flash')).toBe(true);
		expect(mark()!.textContent).toBe(':nemui:');
	});
});
