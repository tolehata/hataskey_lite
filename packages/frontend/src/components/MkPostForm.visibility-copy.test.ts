/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { PostFormProps } from '@/types/post-form.js';
import { buildVisibilityCopyRequest, createVisibilityCopySession, isVisibilityCopyRequest } from '@/utility/note-visibility-copy.js';

// 旗鯖fork(2026-11-26): 公開範囲のコピーは、書きかけの下書きの公開範囲より優先する。
const source = readFileSync(resolve(process.cwd(), 'src/components/MkPostForm.vue'), 'utf8').match(/<script[^>]*>([\s\S]*?)<\/script>/)![1];
const ast = ts.createSourceFile('MkPostForm.ts', source, ts.ScriptTarget.Latest, true);
let restore = '';

function visit(node: ts.Node) {
	if (ts.isIfStatement(node) && node.expression.getText(ast).startsWith('props.restoreDraft !== false')) restore = node.getText(ast);
	ts.forEachChild(node, visit);
}

visit(ast);
const interceptSource = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'interceptVisibilityCopy')?.getText(ast) ?? '';

function intercept(options: { shown?: boolean; reply?: boolean; countdown?: boolean; accept?: boolean } = {}) {
	const visibility = ref<'public' | 'home' | 'followers' | 'specified'>('home');
	const localOnly = ref(false);
	const focus = vi.fn();
	const context = {
		props: { fixed: true, acceptVisibilityCopy: options.accept ?? true, mock: false, updateMode: false },
		isVisibilityCopyRequest, isPostFormShown: () => options.shown ?? true,
		targetChannel: ref(null), replyTargetNote: ref(options.reply ? { id: 'r' } : null), renoteTargetNote: ref(null),
		rootEl: ref({}), visibility, localOnly, visibilityCopySession: createVisibilityCopySession({ visibility, localOnly }),
		postDelay: { active: ref(options.countdown ?? false) },
		showVisibilityFlash: vi.fn(), focus, output: undefined as unknown,
		request: buildVisibilityCopyRequest({ id: 'n', visibility: 'followers', localOnly: true } as unknown as Misskey.entities.Note),
	};
	expect(interceptSource).not.toBe('');
	runInNewContext(ts.transpileModule(`${interceptSource}\noutput = interceptVisibilityCopy(request);`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, context);
	return { accepted: context.output, visibility, localOnly, focus };
}

function restoreWithDraft(props: PostFormProps) {
	const values: Record<string, { value: unknown }> = {};
	for (const key of ['text', 'useCw', 'cw', 'disableRightClick', 'saveToDraft', 'visibility', 'localOnly', 'files', 'poll', 'event', 'quoteId', 'reactionAcceptance', 'scheduledAt', 'autoRenote', 'scheduledNoteDelete', 'deliveryTargets']) values[key] = ref(null);
	values.visibility.value = props.initialVisibility ?? 'home';
	values.localOnly.value = props.initialLocalOnly ?? false;
	const draft = { data: { text: 'draft text', visibility: 'public', localOnly: false, files: [] } };
	const context = {
		props, ...values, draftKey: ref('note'),
		miLocalStorage: { getItem: () => JSON.stringify({ note: draft }) },
		visibleRecipients: { load: () => undefined },
		parseAutoRenoteOptions: () => null, normalizeDeliveryTargets: () => [],
	};
	expect(restore).not.toBe('');
	runInNewContext(ts.transpileModule(restore, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, context);
	return values;
}

const followersLocal = { id: 'n', visibility: 'followers', localOnly: true } as unknown as Misskey.entities.Note;

describe('post form visibility copy', () => {
	it('keeps the copied visibility over a saved draft while restoring the draft text', () => {
		const result = restoreWithDraft(buildVisibilityCopyRequest(followersLocal));
		expect(result.text.value).toBe('draft text');
		expect(result.visibility.value).toBe('followers');
		expect(result.localOnly.value).toBe(true);
	});

	it('still lets a saved draft decide the visibility for ordinary requests', () => {
		const result = restoreWithDraft({ initialVisibility: 'followers', initialLocalOnly: true });
		expect(result.visibility.value).toBe('public');
		expect(result.localOnly.value).toBe(false);
	});

	it('applies the copy in a shown timeline form and focuses it', () => {
		const result = intercept();
		expect(result.accepted).toBe(true);
		expect(result.visibility.value).toBe('followers');
		expect(result.localOnly.value).toBe(true);
		expect(result.focus).toHaveBeenCalledOnce();
	});

	it('leaves hidden, reply and opted-out forms to the standard post form', () => {
		for (const options of [{ shown: false }, { reply: true }, { accept: false }]) {
			const result = intercept(options);
			expect(result.accepted, JSON.stringify(options)).toBe(false);
			expect(result.visibility.value).toBe('home');
		}
	});

	// 送信内容はカウントダウンの前に固まるため、カウントダウン中に当てると写した公開範囲が使われずに戻されて消える
	it('does not take a copy while a send countdown is running', () => {
		const result = intercept({ countdown: true });
		expect(result.accepted).toBe(false);
		expect(result.visibility.value).toBe('home');
	});
});
