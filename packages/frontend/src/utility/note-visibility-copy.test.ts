/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { describe, expect, test } from 'vitest';
import { ref } from 'vue';
import { buildVisibilityCopyRequest, createVisibilityCopySession, isPostFormShown, isVisibilityCopyRequest } from './note-visibility-copy.js';
import type * as Misskey from 'cherrypick-js';

type Visibility = (typeof Misskey.noteVisibilities)[number];

function note(visibility: Visibility, localOnly: boolean | undefined, extra: Partial<Misskey.entities.Note> = {}): Misskey.entities.Note {
	return { id: 'n1', visibility, localOnly, visibleUserIds: undefined, ...extra } as unknown as Misskey.entities.Note;
}

function target(visibility: Visibility, localOnly: boolean) {
	return { visibility: ref<Visibility>(visibility), localOnly: ref(localOnly) };
}

describe('buildVisibilityCopyRequest', () => {
	test('copies visibility and localOnly and marks the request', () => {
		expect(buildVisibilityCopyRequest(note('followers', true))).toEqual({ initialVisibility: 'followers', initialLocalOnly: true, visibilityCopy: true });
	});

	test('does not carry the recipients of a direct note', () => {
		const request = buildVisibilityCopyRequest(note('specified', false, { visibleUserIds: ['u1', 'u2'] }));
		expect(request.initialVisibility).toBe('specified');
		expect(request).not.toHaveProperty('initialVisibleUsers');
	});

	test('treats a missing localOnly as federated', () => {
		expect(buildVisibilityCopyRequest(note('home', undefined)).initialLocalOnly).toBe(false);
	});
});

describe('isVisibilityCopyRequest', () => {
	test('accepts only marked requests', () => {
		expect(isVisibilityCopyRequest({ initialVisibility: 'home' })).toBe(false);
		expect(isVisibilityCopyRequest({})).toBe(false);
		expect(isVisibilityCopyRequest(buildVisibilityCopyRequest(note('public', false)))).toBe(true);
	});
});

describe('isPostFormShown', () => {
	const rects = (count: number) => ({ length: count }) as DOMRectList;

	test('rejects a missing, detached or hidden form', () => {
		expect(isPostFormShown(null)).toBe(false);
		expect(isPostFormShown(undefined)).toBe(false);
		expect(isPostFormShown({ isConnected: false, getClientRects: () => rects(1) } as unknown as Element)).toBe(false);
		expect(isPostFormShown({ isConnected: true, getClientRects: () => rects(0) } as unknown as Element)).toBe(false);
	});

	test('accepts a connected form that has a layout box', () => {
		expect(isPostFormShown({ isConnected: true, getClientRects: () => rects(1) } as unknown as Element)).toBe(true);
	});
});

describe('createVisibilityCopySession', () => {
	test('applies the copy and restores the previous state after one post', () => {
		const form = target('home', false);
		const session = createVisibilityCopySession(form);
		session.apply(buildVisibilityCopyRequest(note('public', true)));
		expect(form.visibility.value).toBe('public');
		expect(form.localOnly.value).toBe(true);
		expect(session.isUntouched()).toBe(true);
		expect(session.restoreAfterPost()).toBe(true);
		expect(form.visibility.value).toBe('home');
		expect(form.localOnly.value).toBe(false);
	});

	test('keeps a visibility the user changed after copying', () => {
		const form = target('home', false);
		const session = createVisibilityCopySession(form);
		session.apply(buildVisibilityCopyRequest(note('public', false)));
		form.visibility.value = 'followers';
		expect(session.isUntouched()).toBe(false);
		expect(session.restoreAfterPost()).toBe(false);
		expect(form.visibility.value).toBe('followers');
	});

	test('keeps a federation setting the user changed after copying', () => {
		const form = target('home', false);
		const session = createVisibilityCopySession(form);
		session.apply(buildVisibilityCopyRequest(note('public', false)));
		form.localOnly.value = true;
		expect(session.restoreAfterPost()).toBe(false);
		expect(form.visibility.value).toBe('public');
		expect(form.localOnly.value).toBe(true);
	});

	test('restores the state from before the first of two copies', () => {
		const form = target('home', false);
		const session = createVisibilityCopySession(form);
		session.apply(buildVisibilityCopyRequest(note('public', false)));
		session.apply(buildVisibilityCopyRequest(note('followers', true)));
		expect(form.visibility.value).toBe('followers');
		expect(session.restoreAfterPost()).toBe(true);
		expect(form.visibility.value).toBe('home');
		expect(form.localOnly.value).toBe(false);
	});

	test('restores only once', () => {
		const form = target('home', false);
		const session = createVisibilityCopySession(form);
		session.apply(buildVisibilityCopyRequest(note('public', true)));
		expect(session.restoreAfterPost()).toBe(true);
		form.visibility.value = 'followers';
		expect(session.restoreAfterPost()).toBe(false);
		expect(form.visibility.value).toBe('followers');
	});

	test('is not untouched before any copy and after forget', () => {
		const form = target('home', false);
		const session = createVisibilityCopySession(form);
		expect(session.isUntouched()).toBe(false);
		session.apply(buildVisibilityCopyRequest(note('public', false)));
		session.forget();
		expect(session.isUntouched()).toBe(false);
		expect(session.restoreAfterPost()).toBe(false);
		expect(form.visibility.value).toBe('public');
	});
});
