/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 上流 2026.11.1 の parseUntrustedHtml（node-html-parser 用）に相当する、parse5 用の上限つきパース。
// MfmService.fromHtml は parse5 の木をそのまま読むため、パーサを差し替えずに上限だけを掛ける。
//
// parse5 は開始タグのたびに「開いている要素のスタック」を走査するため、閉じタグの無い入れ子が続くと
// 処理時間が入力長の二乗で伸びる（実測: 64KB で約0.9秒、256KB で約12秒）。
// パース後に深さを数えるのでは間に合わないので、要素を木に差し込むたびに祖先をたどって深さを数え、
// 上限を超えた時点で例外を投げてパースそのものを打ち切る。
// 祖先をたどる手間は上限で頭打ちになるため、全体の手間は「入力長 × 上限」に収まる。
// 深さは毎回たどり直すので、養子縁組アルゴリズム（入れ子の誤り訂正）で部分木が移動しても数え違えない。

import * as parse5 from 'parse5';
import { UNTRUSTED_HTML_MAX_DEPTH, UNTRUSTED_HTML_MAX_LENGTH, UntrustedHtmlLimitError } from '@/misc/parse-untrusted-html.js';
import type { DefaultTreeAdapterMap, TreeAdapter } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];
type ParentNode = DefaultTreeAdapterMap['parentNode'];
type Element = DefaultTreeAdapterMap['element'];
type DocumentFragment = DefaultTreeAdapterMap['documentFragment'];
type Template = DefaultTreeAdapterMap['template'];

const defaultAdapter = parse5.defaultTreeAdapter;

/** parse5.parseFragment が内部で使う仮の文書（documentmock）か、その直下の擬似ルート <html> か */
function isFragmentScaffold(element: Element): boolean {
	const isDocumentMock = (e: Element | null): boolean => e != null && e.nodeName === 'documentmock' && e.parentNode == null;
	if (isDocumentMock(element)) return true;
	const parent = element.parentNode;
	return element.nodeName === 'html' && parent != null && defaultAdapter.isElementNode(parent) && isDocumentMock(parent as Element);
}

function createGuardedTreeAdapter(maxDepth: number): TreeAdapter<DefaultTreeAdapterMap> {
	// <template> の中身は別の DocumentFragment になり、親へのリンクが無い。
	// たどれないと template を重ねるだけで深さが 0 に戻ってしまうので、中身 → template の対応を覚えておく。
	const templateOfContent = new WeakMap<DocumentFragment, Template>();

	function assertDepth(parent: ParentNode): void {
		// 差し込まれる要素自身の深さ = 親までの要素の数 + 1
		let depth = 1;
		let node: Node | null | undefined = parent;
		while (node != null) {
			if (defaultAdapter.isElementNode(node)) {
				const element = node as Element;
				// parse5.parseFragment はパース中、仮の文書（親の無い要素 documentmock）の下に擬似ルートの <html> を置き、
				// その下に要素を積む（最後に DocumentFragment へ付け替える）。どちらも返す木には残らないので数えない
				if (isFragmentScaffold(element)) break;
				depth++;
				if (depth > maxDepth) {
					throw new UntrustedHtmlLimitError(`HTML is nested too deeply: > ${maxDepth}`);
				}
				node = element.parentNode;
			} else if (node.nodeName === '#document-fragment') {
				node = templateOfContent.get(node as DocumentFragment);
			} else {
				node = null;
			}
		}
	}

	return {
		...defaultAdapter,
		appendChild(parentNode, newNode) {
			if (defaultAdapter.isElementNode(newNode)) assertDepth(parentNode);
			defaultAdapter.appendChild(parentNode, newNode);
		},
		insertBefore(parentNode, newNode, referenceNode) {
			if (defaultAdapter.isElementNode(newNode)) assertDepth(parentNode);
			defaultAdapter.insertBefore(parentNode, newNode, referenceNode);
		},
		setTemplateContent(templateElement, contentElement) {
			templateOfContent.set(contentElement, templateElement);
			defaultAdapter.setTemplateContent(templateElement, contentElement);
		},
	};
}

/**
 * 外部 (リモートサーバー等) から受け取った信頼できない HTML 断片を parse5 でパースする
 *
 * 長さが上限を超える場合や、要素の入れ子が上限より深くなる場合は UntrustedHtmlLimitError を投げる。
 * 返す木は parse5.parseFragment と同じ形（既定のツリーアダプタ）。
 */
export function parseUntrustedHtmlFragment(
	html: string,
	options: {
		maxLength?: number;
		maxDepth?: number;
	} = {},
): DocumentFragment {
	const maxLength = options.maxLength ?? UNTRUSTED_HTML_MAX_LENGTH;
	const maxDepth = options.maxDepth ?? UNTRUSTED_HTML_MAX_DEPTH;

	if (html.length > maxLength) {
		throw new UntrustedHtmlLimitError(`HTML is too large: ${html.length} > ${maxLength}`);
	}

	return parse5.parseFragment(html, { treeAdapter: createGuardedTreeAdapter(maxDepth) });
}
