/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
// 旗鯖fork(2026-11-27 利用者の指示): 設定「公開範囲のコピー」をオンにすると、ノートのボタン列の右端にコピーボタンを出す。
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import { describe, expect, test, vi } from 'vitest';
import { buildVisibilityCopyRequest } from '@/utility/note-visibility-copy.js';

type TemplateNode = { type: number; tag?: string; children?: TemplateNode[]; props?: TemplateProp[] };
type TemplateProp = { type: number; name: string; value?: { content: string }; exp?: { content: string }; arg?: { content: string } };

const ELEMENT = 1;
const DIRECTIVE = 7;
// [ファイル, 表示中のノートの変数, 見本表示用の mock プロップがあるか]（MkNoteDetailed には mock が無い）
const callers = [['MkNote.vue', 'appearNote', true], ['MkNoteDetailed.vue', 'appearNote', false], ['MkSubNoteContent.vue', 'note', true]] as const;

function load(caller: string) {
	const { descriptor } = parse(readFileSync(`${process.cwd()}/src/components/${caller}`, 'utf8'));
	return descriptor;
}

function findFooter(node: TemplateNode): TemplateNode | null {
	if (node.type === ELEMENT && node.tag === 'footer') return node;
	for (const child of node.children ?? []) {
		const found = findFooter(child);
		if (found) return found;
	}
	return null;
}

function directive(node: TemplateNode, name: string, arg?: string) {
	return node.props?.find(prop => prop.type === DIRECTIVE && prop.name === name && (arg == null || prop.arg?.content === arg));
}

describe.each(callers)('%s footer copy-visibility button', (caller, noteBinding, hasMock) => {
	test('is the rightmost footer button, shown only for signed-in viewers with the setting on', () => {
		const footer = findFooter(load(caller).template!.ast as unknown as TemplateNode);
		expect(footer).not.toBeNull();
		const buttons = (footer!.children ?? []).filter(child => child.type === ELEMENT);
		const last = buttons[buttons.length - 1];
		expect(last.tag).toBe('button');
		expect(directive(last, 'if')?.exp?.content).toBe('$i && prefer.s.showCopyVisibilityButtonInNoteFooter');
		expect(directive(last, 'tooltip')?.exp?.content).toBe('i18n.ts._hata._copyVisibility.title');
		expect(directive(last, 'on', 'click')?.exp?.content).toBe('copyVisibility()');
		const icon = (last.children ?? []).find(child => child.type === ELEMENT && child.tag === 'i');
		expect(icon?.props?.find(prop => prop.name === 'class')?.value?.content).toBe('ti ti-copy');
	});

	test.each(hasMock ? [false, true] : [false])('posts the copy request for the displayed note (mock=%s)', mock => {
		const script = load(caller).scriptSetup!.content;
		const ast = ts.createSourceFile(caller, script, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
		const fn = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'copyVisibility');
		expect(fn).toBeDefined();
		const post = vi.fn();
		const shown = { id: 'shown', visibility: 'followers', localOnly: true };
		const context = { haptic: vi.fn(), props: { mock }, os: { post }, buildVisibilityCopyRequest, [noteBinding]: shown, output: undefined };
		runInNewContext(ts.transpileModule(`${fn!.getText(ast)}\ncopyVisibility();`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, context);
		if (mock) expect(post).not.toHaveBeenCalled();
		else expect(post).toHaveBeenCalledExactlyOnceWith({ initialVisibility: 'followers', initialLocalOnly: true, visibilityCopy: true });
	});
});
