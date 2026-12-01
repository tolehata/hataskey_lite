/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test } from 'vitest';
import { enqueueHataDialog, holdHataDialogs, releaseHataDialogs, resetHataDialogQueueForTest } from './hata-dialog-queue.js';

afterEach(() => { resetHataDialogQueueForTest(); });

const settle = () => new Promise(resolve => window.setTimeout(resolve, 0));

/** 開いたら記録し、close() で閉じる案内 */
function dialog(name: string, log: string[], closers: Map<string, () => void>) {
	return () => new Promise<void>(resolve => {
		log.push(name);
		closers.set(name, resolve);
	});
}

describe('hata-dialog-queue', () => {
	test('止めている間は出さず、再開したら優先度の大きい順に1つずつ出す（同じなら積んだ順）', async () => {
		const log: string[] = [];
		const closers = new Map<string, () => void>();
		holdHataDialogs();
		enqueueHataDialog(dialog('login', log, closers));
		enqueueHataDialog(dialog('whatsnew', log, closers), 20);
		enqueueHataDialog(dialog('updated', log, closers), 30);
		enqueueHataDialog(dialog('pwa', log, closers));
		await settle();
		expect(log).toEqual([]);
		releaseHataDialogs();
		await settle();
		expect(log).toEqual(['updated']);
		closers.get('updated')!();
		await settle();
		expect(log).toEqual(['updated', 'whatsnew']);
		closers.get('whatsnew')!();
		await settle();
		closers.get('login')!();
		await settle();
		expect(log).toEqual(['updated', 'whatsnew', 'login', 'pwa']);
	});

	test('止めていなければ、積んだらすぐ出す', async () => {
		const log: string[] = [];
		const closers = new Map<string, () => void>();
		enqueueHataDialog(dialog('a', log, closers));
		await settle();
		expect(log).toEqual(['a']);
	});

	test('止めたままなら（新しい版を適用して再読み込みするとき）何も出さない', async () => {
		const log: string[] = [];
		const closers = new Map<string, () => void>();
		holdHataDialogs();
		enqueueHataDialog(dialog('login', log, closers));
		enqueueHataDialog(dialog('updated', log, closers), 30);
		await settle();
		expect(log).toEqual([]);
	});
});
