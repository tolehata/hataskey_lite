/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: 起動直後に出る案内ダイアログを1つずつ順番に出すための待ち行列。
 *
 * ⚠️これが無いと、更新ダイアログ・機能の告知が同時に開いて重なる。
 * ⚠️「出した」の記録は**実際に閉じられたときだけ**付けること。
 *   途中で再読み込みが挟まっても、次回の起動で残りが出る。
 *
 * Hataskey fork(2026-11-30 利用者の指示): 新しい版を検知したら、案内を出す**前に**キャッシュを消して再読み込みする
 * （utility/hata-apply-update.ts）。以前は今回の更新内容が先に開き（または開きかけ）、
 * 更新のダイアログを閉じてキャッシュを消すと再読み込みでもう一度出ていた。
 * → 起動の間は待ち行列を止めておき（holdHataDialogs）、起動が決めた順（優先度）で出す。
 *   新しい版を適用するときは止めたまま再読み込みするので、どの案内も開きかけない。
 */

type DialogOpener = () => Promise<void>;

type Entry = { open: DialogOpener; priority: number };

const queue: Entry[] = [];
let running = false;
let held = false;

async function drain(): Promise<void> {
	if (running || held) return;
	running = true;
	try {
		while (queue.length > 0 && !held) {
			const { open } = queue.shift()!;
			try {
				await open();
			} catch (err) {
				// ⚠️1つ転んでも残りは出す（案内が丸ごと消える方が損）。
				console.error('[hata] dialog queue: failed to show a dialog', err);
			}
		}
	} finally {
		running = false;
	}
}

/**
 * ダイアログを待ち行列に積む。`open` は「閉じられたら解決する Promise」を返すこと。
 * priority が大きいものほど先に出す（同じなら積んだ順）。すでに開いているものは閉じるまで待つ。
 * ⚠️解決しない Promise を渡すと以降のダイアログが永久に出なくなる。
 */
export function enqueueHataDialog(open: DialogOpener, priority = 0): void {
	const at = queue.findIndex(entry => entry.priority < priority);
	if (at === -1) queue.push({ open, priority });
	else queue.splice(at, 0, { open, priority });
	void drain();
}

/** 起動の間、待ち行列を止める（積むことはできる。出すのは releaseHataDialogs のあと） */
export function holdHataDialogs(): void {
	held = true;
}

/** 止めていた待ち行列を、優先度の順に出し始める */
export function releaseHataDialogs(): void {
	held = false;
	void drain();
}

/** テスト用：待ち行列を空にして止めていない状態へ戻す */
export function resetHataDialogQueueForTest(): void {
	queue.splice(0);
	running = false;
	held = false;
}
