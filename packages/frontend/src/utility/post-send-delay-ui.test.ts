/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('post send delay UI wiring', () => {
	for (const component of ['src/components/MkPostForm.vue', 'src/components/MkPostFormSimple.vue']) {
		test(`${component} は既存の notes/create の直前で端末内カウントを行う`, () => {
			const vue = source(component);
			expect(vue).toContain("from '@/utility/post-send-delay.js'");
			expect(vue).toContain('await postDelay.begin(postSendDelaySeconds.value)');
			expect(vue.indexOf('await postDelay.begin(postSendDelaySeconds.value)')).toBeLessThan(vue.indexOf('const request: Promise<Misskey.entities.Note | null>'));
		});

		// 2026-11-20 利用者の指示: 待機のカプセルをやめ、投稿ボタンが数字で数える。押すとすぐ投稿、取り消しは右の ✕
		test(`${component} は投稿ボタンで数え、押すとすぐ投稿、右の ✕ で取り消す`, () => {
			const vue = source(component);
			expect(vue).not.toContain('MkHataPostDelayStatus');
			expect(vue).not.toContain('postDelayStatusTarget');
			expect(vue).toContain(':countdownSeconds="postDelay.remainingSeconds.value"');
			expect(vue).toContain('function onSubmitClick(ev: MouseEvent) {');
			expect(vue).toContain('\tif (postDelay.active.value) {\n\t\tpostDelay.sendNow();\n\t\treturn;\n\t}');
			expect(vue).toContain('@click="onSubmitClick"');
			expect(vue).toContain('!canPost && !postDelay.active.value');
			expect(vue).toMatch(/<button v-if="postDelay\.active\.value"[^>]*data-hata-post-delay-cancel @click="postDelay\.cancel\(\)">/u);
			expect(vue.indexOf('data-cy-open-post-form-submit')).toBeLessThan(vue.indexOf('data-hata-post-delay-cancel'));
			expect(vue).toContain(':aria-label="i18n.ts._hata._postDelay.cancel"');
		});

		test(`${component} はカウント中もフォームを触れないようにし、投稿ボタンと ✕ だけ押せる`, () => {
			const vue = source(component);
			expect(vue).toContain('.postDelayActive > * {\n\tpointer-events: none;\n}');
			expect(vue).toContain('.postDelayActive .submit {\n\tpointer-events: auto;\n}');
			expect(vue).not.toContain('.postDelayStatus');
		});
	}

	test('公開範囲別の枠色はカウント中に描画しない', () => {
		const vue = source('src/components/MkPostForm.vue');
		expect(vue).toContain('if (postDelay.active.value) return undefined;');
		expect(vue).toContain('boxShadow: `inset 0 0 0 ${w}px ${color}`');
		expect(vue).not.toContain('.postDelayFrame');
	});

	test('投稿ボタンの数字は 5→4→3→2→1 と1秒ごとに入れ替わり、押すとすぐ投稿することを読み上げる', () => {
		const submitVisual = source('src/components/MkHataPostSubmitVisual.vue');
		expect(submitVisual).toContain('data-send-count');
		expect(submitVisual).toContain(':key="countdownSeconds"');
		expect(submitVisual).toContain('{{ sendNowText }}');
		expect(submitVisual).toContain('const sendNowText = i18n.ts._hata._postDelay.sendNow;');
		expect(submitVisual).toContain(':global(.hata-submit-digit-enter-from){opacity:0;transform:scale(1.9)}');
		expect(submitVisual).toContain(':global(.hata-submit-digit-leave-to){opacity:0;transform:scale(.4)}');
		expect(submitVisual).toMatch(/prefers-reduced-motion:reduce[^\n]*hata-submit-digit-enter-active/u);
	});

	test('通常投稿ダイアログは待機カプセルの置き場を持たない', () => {
		const dialog = source('src/components/MkPostFormDialog.vue');
		expect(dialog).not.toContain('postDelayStatusTarget');
	});

	test('各投稿UIは通常投稿の上部トーストだけを省き、文脈付き通知と成功表示を保つ', () => {
		for (const component of ['src/components/MkPostForm.vue', 'src/components/MkPostFormSimple.vue']) {
			const vue = source(component);
			expect(vue).not.toContain('os.toast(i18n.ts.posted, \'posted\')');
			expect(vue).toContain('if (props.updateMode) os.toast(i18n.ts.noteEdited, \'edited\');');
			expect(vue).toContain('else if (replyTargetNote.value) os.toast(i18n.ts.replied, \'reply\');');
			expect(vue).toContain('else if (renoteTargetNote.value) os.toast(i18n.ts.quoted, \'quote\');');
			expect(vue).toContain('submitMotionState.value = \'success\';');
		}
	});


	test('投稿前カウントダウンは正式機能: 新旧の設定画面の投稿フォーム欄に置き、ベータ一覧から外す', () => {
		const legacy = source('src/pages/settings/hata-custom.vue');
		const surface = source('src/pages/settings-redesign/SettingsPreferencesSurface.vue');
		const search = source('src/pages/settings-redesign/settings-preferences-search-index.ts');
		// 旧画面（hata-custom）: 「しない・3秒・5秒・10秒」の1つの選択肢
		expect(legacy).toContain('<MkRadios v-model="postDelayChoiceModel">');
		for (const seconds of [0, 3, 5, 10]) expect(legacy).toContain(`<option :value="${seconds}">`);
		expect(legacy.indexOf('{{ generalCopy.postFormBorder }}')).toBeLessThan(legacy.indexOf('postDelayChoiceModel'));
		// 新しい設定画面: 投稿と絵文字 > 投稿フォーム（post.section0）に、端末ごとの設定として置く
		expect(surface).toContain('<MkRadios :modelValue="postSendDelayChoice" @update:modelValue="setPostSendDelayChoice($event)">');
		expect(surface).toContain(':data-settings-search-id="postSendDelaySearchId"');
		expect(surface).toContain("return props.categoryId == null ? destination.value?.id === 'timeline-post-form' : sectionId === 'post.section0';");
		for (const seconds of [0, 3, 5, 10]) expect(surface).toContain(`<option :value="${seconds}">`);
		expect(search).toContain("storageRefs: [{ kind: 'local', key: 'hataPostDelayEnabled' }, { kind: 'local', key: 'hataPostDelaySeconds' }],");
		expect(search).toContain("persistence: 'device',");
	});

	test('待機は端末ローカル設定で、設定の持ち運びにも2項目を含める', () => {
		const storage = source('src/local-storage.ts');
		const transfer = source('src/utility/hata-settings-transfer.ts');
		expect(storage).toContain('\'hataPostDelayEnabled\'');
		expect(storage).toContain('\'hataPostDelaySeconds\'');
		expect(transfer).toContain('localKeys: [\'hataHideMutedReactions\', \'hataPostDelayEnabled\', \'hataPostDelaySeconds\']');
	});
});
