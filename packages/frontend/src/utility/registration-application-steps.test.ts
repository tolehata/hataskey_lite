/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { applicationSteps, firstInvalidStep, stepError, stepForSubmitError } from './registration-application-steps.js';
import type { ApplicationDraft } from './registration-application-steps.js';

const ok: ApplicationDraft = {
	relation: 'new', reason: '交流したい', additionalContacts: '', username: 'aoi_hata', usernameState: 'ok',
	password: 'sample-pass', retypedPassword: 'sample-pass', email: 'aoi@example.test',
};

describe('参加申請の段の並び', () => {
	test('関係で3段目が理由か連絡先に分かれ、未選択は理由側', () => {
		expect(applicationSteps('new')).toEqual(['agreements', 'relation', 'reason', 'username', 'password', 'email', 'review']);
		expect(applicationSteps('known')).toEqual(['agreements', 'relation', 'contacts', 'username', 'password', 'email', 'review']);
		expect(applicationSteps(null)[2]).toBe('reason');
	});
});

describe('参加申請の段ごとの入力検査', () => {
	test.each([
		['relation', { relation: null }, 'relation'],
		['reason', { reason: ' \n ' }, 'reason'],
		['reason', { reason: 'a'.repeat(1025) }, 'reason'],
		['reason', { additionalContacts: 'a'.repeat(1025) }, 'contactsTooLong'],
		['contacts', { relation: 'known', additionalContacts: ' ' }, 'contacts'],
		['contacts', { relation: 'known', additionalContacts: 'a'.repeat(1025) }, 'contactsTooLong'],
		['username', { username: 'bad!' }, 'usernameFormat'],
		['username', { username: 'a'.repeat(21) }, 'usernameFormat'],
		['username', { usernameState: 'wait' }, 'usernameChecking'],
		['username', { usernameState: 'unavailable' }, 'usernameUnavailable'],
		['username', { usernameState: 'error' }, 'usernameUnavailable'],
		['password', { password: 'a'.repeat(7), retypedPassword: 'a'.repeat(7) }, 'passwordLength'],
		['password', { password: 'a'.repeat(65), retypedPassword: 'a'.repeat(65) }, 'passwordLength'],
		['password', { retypedPassword: 'other-pass' }, 'passwordMismatch'],
		['email', { email: 'no-at-mark' }, 'email'],
		['email', { email: `${'a'.repeat(250)}@x.test` }, 'email'],
	] as const)('%s段は %o で %s を返す', (step, patch, error) => {
		const contactsOk = step === 'contacts' ? { relation: 'known' as const, additionalContacts: '@aoi@example.test' } : {};
		expect(stepError(step, { ...ok, ...contactsOk })).toBeNull();
		expect(stepError(step, { ...ok, ...patch })).toBe(error);
	});

	test('1024文字ちょうどの理由と連絡先は通す', () => {
		expect(stepError('reason', { ...ok, reason: 'a'.repeat(1024), additionalContacts: 'b'.repeat(1024) })).toBeNull();
		expect(stepError('contacts', { ...ok, relation: 'known', additionalContacts: 'b'.repeat(1024) })).toBeNull();
	});

	test('最初に直すべき段を関係に沿って返す', () => {
		expect(firstInvalidStep(ok)).toBeNull();
		expect(firstInvalidStep({ ...ok, relation: 'known' })).toBe('contacts');
		expect(firstInvalidStep({ ...ok, relation: 'known', reason: '', additionalContacts: '@a@b.test' })).toBeNull();
		expect(firstInvalidStep({ ...ok, username: '', email: 'x' })).toBe('username');
		expect(firstInvalidStep({ ...ok, relation: null })).toBe('relation');
	});
});

describe('送信エラーの戻り先', () => {
	test.each([
		['USERNAME_ALREADY_EXISTS', 'username'], ['EMAIL_ALREADY_EXISTS', 'email'], ['INVALID_EMAIL', 'email'],
		['ADDITIONAL_CONTACTS_REQUIRED', 'contacts'], ['CAPTCHA_FAILED', 'review'], ['RATE_LIMIT_EXCEEDED', 'review'], [undefined, 'review'],
	] as const)('送信エラー %s は %s へ戻す', (code, step) => {
		expect(stepForSubmitError(code)).toBe(step);
	});
});
