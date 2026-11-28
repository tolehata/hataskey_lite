/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { autocompletePosition, splitAutocompleteHighlight } from '@/utility/autocomplete-position.js';

const sfc = readFileSync(resolve(process.cwd(), 'src/components/MkAutocomplete.vue'), 'utf8');
const emojiBranch = sfc.match(/<ol v-else-if="type === 'emoji'[\s\S]*?<\/ol>/)![0];

const base = { x: 100, width: 300, height: 180, innerWidth: 1280, innerHeight: 800 };

describe('「:」で探す絵文字の一覧', () => {
	test('絵文字の一覧はカーソルの上に出る（上に場所が無いときだけ下）', () => {
		expect(autocompletePosition({ ...base, type: 'emoji', y: 400 })).toEqual({ left: 100, top: 400 - 180 - 8, below: false });
		expect(autocompletePosition({ ...base, type: 'emojiComplete', y: 400 })).toEqual({ left: 100, top: 212, below: false });
		// 上に 180 + 8 が入らないときは今までどおり下
		expect(autocompletePosition({ ...base, type: 'emoji', y: 120 })).toEqual({ left: 100, top: 120, below: true });
	});

	test('ユーザー名・ハッシュタグの一覧は今までどおり下', () => {
		expect(autocompletePosition({ ...base, type: 'user', y: 400 })).toEqual({ left: 100, top: 400, below: true });
		expect(autocompletePosition({ ...base, type: 'hashtag', y: 400 })).toEqual({ left: 100, top: 400, below: true });
		// 下にはみ出すときは上（これまでの動き）
		expect(autocompletePosition({ ...base, type: 'user', y: 700 })).toEqual({ left: 100, top: 700 - 180, below: false });
		// 右にはみ出すときは右端へ寄せる
		expect(autocompletePosition({ ...base, type: 'user', x: 1100, y: 400 }).left).toBe(1280 - 300);
	});

	test('別名で当たった行は別名を右に出し、名前の一致部分を強調する', () => {
		expect(splitAutocompleteHighlight('nemui_neko', 'neko')).toEqual({ before: 'nemui_', match: 'neko', after: '' });
		expect(splitAutocompleteHighlight('nemui', 'xyz')).toEqual({ before: 'nemui', match: '', after: '' });
		expect(splitAutocompleteHighlight('nemui', null)).toEqual({ before: 'nemui', match: '', after: '' });
		// 一覧の行：左に絵文字、名前（一致を <b>）、右に別名。v-html は使わない
		expect(emojiBranch).not.toContain('v-html');
		expect(emojiBranch).toContain('splitAutocompleteHighlight(');
		expect(emojiBranch).toMatch(/\$style\.emojiAlias/);
		expect(emojiBranch).toMatch(/emoji\.aliasOf/);
	});
});
