/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(2026-11-29): 投稿ボタンに「投稿」の文字を出す設定（prefer: hataPostButtonLabel）
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { computed, createApp, h, nextTick, ref } from 'vue';

vi.mock('@/i18n.js', () => ({
	i18n: { ts: { _hata: { _postFormMotion: { sending: '送信中', success: '送信完了', failure: '送信失敗' }, _postDelay: { sendNow: '今すぐ投稿' } } } },
}));
vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: false } } }));

const sfc = readFileSync(resolve(process.cwd(), 'src/components/MkPostForm.vue'), 'utf8');
const script = sfc.match(/<script[^>]*>([\s\S]*?)<\/script>/)![1];
const ast = ts.createSourceFile('MkPostForm.ts', script, ts.ScriptTarget.Latest, true);
const names = ['submitLabeled', 'submitLabelText', 'submitButtonText'];
const statements = ast.statements.filter(node => ts.isVariableStatement(node) && node.declarationList.declarations.some(declaration => names.includes(declaration.name.getText(ast)))).map(node => node.getText(ast)).join('\n');

const i18n = { ts: { note: 'ノート', reply: '返信', quote: '引用', schedule: '予約', draft: '下書き', nya: 'にゃん！', _hata: { _postButtonLabel: { post: '投稿' } } } };

function evaluate(enabled: boolean, submitText: string) {
	const context = { computed, prefer: { r: { hataPostButtonLabel: ref(enabled) } }, i18n, submitText: ref(submitText), output: undefined as unknown };
	const compiled = ts.transpileModule(`${statements}\noutput = { submitLabeled, submitLabelText, submitButtonText };`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
	runInNewContext(compiled, context);
	return context.output as Record<'submitLabeled' | 'submitLabelText' | 'submitButtonText', { value: unknown }>;
}

describe('the post button text label', () => {
	it('is wired to the synced preference and the submit visual in the template', () => {
		expect(statements.split('\n').filter(line => line.startsWith('const '))).toHaveLength(3);
		expect(sfc).toContain(':iconOnly="!submitLabeled"');
		expect(sfc).toContain(':idleText="submitButtonText"');
		expect(sfc).toContain(':aria-label="postDelay.active.value ? i18n.ts._hata._postDelay.sendNow : submitButtonText"');
		expect(sfc).toContain('[$style.submitInnerLabeled]: submitLabeled');
	});

	it('stays icon-only with the original name when the setting is off', () => {
		const result = evaluate(false, 'ノート');
		expect(result.submitLabeled.value).toBe(false);
		expect(result.submitButtonText.value).toBe('ノート');
	});

	it('says 投稿 instead of ノート for a plain post, and keeps the other actions’ names', () => {
		expect(evaluate(true, 'ノート').submitButtonText.value).toBe('投稿');
		for (const name of ['返信', '引用', '予約', '下書き', 'にゃん！']) expect(evaluate(true, name).submitButtonText.value).toBe(name);
	});

	it('shows the label next to the icon in the submit visual', async () => {
		const { default: MkHataPostSubmitVisual } = await import('./MkHataPostSubmitVisual.vue');
		const host = window.document.createElement('div');
		const iconOnly = ref(true);
		const root = createApp({ render: () => h(MkHataPostSubmitVisual, { state: 'idle', idleText: '投稿', idleIcon: 'ti ti-arrow-up', iconOnly: iconOnly.value }) });
		root.mount(host);
		await nextTick();
		// 文字なし: 文字は読み上げ用だけ
		expect(host.querySelector('i.ti-arrow-up')).not.toBeNull();
		expect(host.textContent).toContain('投稿');
		const leaves = () => [...host.querySelectorAll('span')].filter(span => span.children.length === 0 && span.textContent === '投稿');
		const hiddenOnly = leaves();
		expect(hiddenOnly).toHaveLength(1);
		const srClass = hiddenOnly[0].className;
		iconOnly.value = false;
		await nextTick();
		const visible = leaves();
		expect(visible).toHaveLength(1);
		expect(visible[0].className).not.toBe(srClass);
		expect(host.querySelector('i.ti-arrow-up')).not.toBeNull();
		root.unmount();
	});

	it('is listed on the post form settings page and in settings transfer', () => {
		// i18n をモックしているので目録は読み込まず、置き場所の宣言を確かめる
		const catalog = readFileSync(resolve(process.cwd(), 'src/pages/settings-redesign/settings-preferences-catalog.ts'), 'utf8');
		expect(catalog).toContain("hataPostButtonLabel: { destinationId: 'timeline-post-form' }");
		expect(catalog).toContain('hataPostButtonLabel: i18n.ts._hata._postButtonLabel.setting');
		expect(readFileSync(resolve(process.cwd(), 'src/pages/settings-redesign/settings-preferences-models.ts'), 'utf8')).toContain("hataPostButtonLabel: unknownRef(prefer.model('hataPostButtonLabel'))");
		expect(readFileSync(resolve(process.cwd(), 'src/utility/hata-settings-transfer.ts'), 'utf8')).toContain("'hataPostButtonLabel',");
		expect(readFileSync(resolve(process.cwd(), 'src/pages/settings/hata-custom.vue'), 'utf8')).toContain("prefer.model('hataPostButtonLabel')");
	});
});
