/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(2026-11-28 利用者の指示): 「にゃん」の投稿ボタンのネコは Tabler Icons の ti-cat。送るあいだはノート（ti-note）を飛ばす。

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp, h } from 'vue';
import { afterEach, expect, test } from 'vitest';
import MkHataPostCat from './MkHataPostCat.vue';

const cleanups: (() => void)[] = [];
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); });

function mount(props: { kicking?: boolean; motion?: boolean }) {
	const el = window.document.createElement('div');
	window.document.body.append(el);
	const app = createApp({ render: () => h(MkHataPostCat, props) });
	app.mount(el);
	cleanups.push(() => { app.unmount(); el.remove(); });
	return el;
}

test('待っているあいだは Tabler のネコだけ（自前の SVG は描かない）', () => {
	const el = mount({});
	expect(el.querySelector('svg')).toBeNull();
	expect(el.querySelector('i.ti.ti-cat')).not.toBeNull();
	expect(el.querySelector('[data-cat-note]')).toBeNull();
	expect(el.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
});

test('送るあいだはノートも出す。動かすかどうかは data-motion で決まる', () => {
	const moving = mount({ kicking: true });
	expect(moving.querySelector('i.ti.ti-note[data-cat-note]')).not.toBeNull();
	expect([moving.firstElementChild?.hasAttribute('data-kicking'), moving.firstElementChild?.getAttribute('data-motion')]).toEqual([true, 'true']);
	const still = mount({ kicking: true, motion: false });
	expect(still.querySelector('i.ti.ti-cat')).not.toBeNull();
	expect(still.firstElementChild?.getAttribute('data-motion')).toBe('false');
});

// アイコンの webfont は使っているクラスだけに間引いて配る（packages/icons-subsetter/src/generator.ts）。
// 間引きは「ソースに書かれた ti-… のうち、同梱の Tabler に実在するもの」を残すので、同じ条件を確かめる。
test('使うアイコンは同梱の Tabler に実在し、間引きの走査（ソースの文字列）に掛かる', () => {
	const css = readFileSync(resolve(process.cwd(), 'node_modules/@tabler/icons-webfont/dist/tabler-icons.min.css'), 'utf8');
	const known = new Set([...css.matchAll(/\.(ti-[a-z0-9-]+)::?before\s*{\n?\s*content:\s*["']\\([a-fA-F0-9]+)["'];?\n?\s*}/g)].map(match => match[1]));
	expect(known.size).toBeGreaterThan(1000);
	expect(known.has('ti-smiling-cat-that-does-not-exist')).toBe(false); // 陽性対照：無い名前は無いと分かる
	const source = readFileSync(resolve(process.cwd(), 'src/components/MkHataPostCat.vue'), 'utf8');
	const used = new Set((source.match(/ti-[a-z0-9-]+/g) ?? []).filter(name => known.has(name)));
	expect([...used].sort()).toEqual(['ti-cat', 'ti-note']);
});
