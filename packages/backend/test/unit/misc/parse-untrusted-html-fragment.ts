/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: parse5 用の上限つきパース（MfmService.fromHtml が使う）のテスト

import * as parse5 from 'parse5';
import { describe, expect, test } from 'vitest';
import { parseUntrustedHtmlFragment } from '@/misc/parse-untrusted-html-fragment.js';
import { UNTRUSTED_HTML_MAX_DEPTH, UNTRUSTED_HTML_MAX_LENGTH, UntrustedHtmlLimitError } from '@/misc/parse-untrusted-html.js';
import type { DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];

function textOf(node: Node): string {
	if (parse5.defaultTreeAdapter.isTextNode(node)) return node.value;
	if ('childNodes' in node) return node.childNodes.map(textOf).join('');
	return '';
}

/** 実際の木の要素の最大の深さを数える（検証用・再帰なし） */
function maxElementDepth(root: Node): number {
	let max = 0;
	const stack: [Node, number][] = [[root, 0]];
	for (let item = stack.pop(); item != null; item = stack.pop()) {
		const [node, depth] = item;
		max = Math.max(max, depth);
		const children = 'childNodes' in node ? node.childNodes : [];
		for (const child of children) {
			if (parse5.defaultTreeAdapter.isElementNode(child)) stack.push([child, depth + 1]);
		}
		if (parse5.defaultTreeAdapter.isElementNode(node) && node.nodeName === 'template') {
			stack.push([(node as DefaultTreeAdapterMap['template']).content, depth]);
		}
	}
	return max;
}

describe(parseUntrustedHtmlFragment, () => {
	test('普通のノートのHTMLは parse5.parseFragment と同じ木になる', () => {
		const html = '<p>こんにちは <a href="https://example.com/@a" class="u-url mention">@<span>a</span></a><br>2行目 <a href="https://example.com/tags/tag" rel="tag">#<span>tag</span></a></p><p>次の段落</p>';
		const guarded = parseUntrustedHtmlFragment(html);
		const plain = parse5.parseFragment(html);
		expect(parse5.serialize(guarded)).toBe(parse5.serialize(plain));
		expect(textOf(guarded)).toBe('こんにちは @a2行目 #tag次の段落');
	});

	test('上限ちょうどの深さまでは受け付ける', () => {
		const html = '<div>'.repeat(UNTRUSTED_HTML_MAX_DEPTH) + 'x' + '</div>'.repeat(UNTRUSTED_HTML_MAX_DEPTH);
		expect(textOf(parseUntrustedHtmlFragment(html))).toBe('x');
	});

	test('上限を超える深さは拒否する', () => {
		const html = '<div>'.repeat(UNTRUSTED_HTML_MAX_DEPTH + 1) + 'x';
		expect(() => parseUntrustedHtmlFragment(html)).toThrow(UntrustedHtmlLimitError);
	});

	test('長すぎる入力は拒否する', () => {
		expect(() => parseUntrustedHtmlFragment('a'.repeat(UNTRUSTED_HTML_MAX_LENGTH + 1))).toThrow(UntrustedHtmlLimitError);
	});

	test('閉じタグの無い入れ子が続いても線形時間で打ち切る', () => {
		// 上限なしの parse5 では 256KB で十数秒、1MB では 30 秒以上かかる入力
		const html = '<div>'.repeat(Math.floor(UNTRUSTED_HTML_MAX_LENGTH / 5));
		const start = performance.now();
		expect(() => parseUntrustedHtmlFragment(html)).toThrow(UntrustedHtmlLimitError);
		expect(performance.now() - start).toBeLessThan(2000);
	});

	test('一致しない閉じタグを挟んでも深さを数え違えない', () => {
		// </b> は開いている要素に一致しないので無視され、div の入れ子は深くなり続ける
		const html = '<div></b>'.repeat(UNTRUSTED_HTML_MAX_DEPTH + 1);
		expect(() => parseUntrustedHtmlFragment(html)).toThrow(UntrustedHtmlLimitError);
	});

	test('template を重ねても深さが 0 に戻らない', () => {
		const html = '<template><div>'.repeat(UNTRUSTED_HTML_MAX_DEPTH);
		expect(() => parseUntrustedHtmlFragment(html)).toThrow(UntrustedHtmlLimitError);
	});

	test('書式要素の入れ子の誤り訂正（養子縁組）があっても、受け付けた木は上限を超えない', () => {
		const patterns = [
			'<b><div>'.repeat(400) + '</b>'.repeat(400),
			'<a><p>'.repeat(400) + '</a>'.repeat(400),
			'<i><b><u><div></i>'.repeat(200),
			'<table><div>'.repeat(300),
		];
		for (const html of patterns) {
			let root: Node | null = null;
			try {
				root = parseUntrustedHtmlFragment(html);
			} catch (e) {
				expect(e).toBeInstanceOf(UntrustedHtmlLimitError);
			}
			if (root != null) expect(maxElementDepth(root)).toBeLessThanOrEqual(UNTRUSTED_HTML_MAX_DEPTH);
		}
	});
});
