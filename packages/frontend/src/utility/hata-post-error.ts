/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-19 利用者の指示): 投稿に失敗したときの文言。
// 前は投稿フォームが「サーバーの英語の文＋エラーのID（UUID）」だけで、
// 何が起きて、どうすればいいかが分からなかった。見出し（何が起きたか）＋本文（どうすればいいか）＋小さくエラーコード、にする。
// 簡潔かつ丁寧に。見れば分かることは書かない。hataskey Lite: 報告先は HataFeed ではなくサーバー管理者にする。
// 日本語の文言だけを用意したので、日本語以外の表示のときはサーバーの文（英語）＋エラーコードを出す。

import { lang as clientLang } from '@@/js/config.js';

export type HataPostErrorDialog = {
	title: string;
	text: string;
	/** 小さく出すエラーコードの1行（MkDialog の caption。Mfm で描かれるので plain で囲む） */
	caption: string | null;
};

type Copy = readonly [title: string, text: string];

/** サーバーのエラーコード → [見出し, 本文] */
export const HATA_POST_ERROR_COPY: Readonly<Record<string, Copy>> = {
	// 投稿そのもののエラー（notes/create）
	CONTAINS_PROHIBITED_WORDS: ['投稿できない言葉が含まれています', '言葉を変えてから投稿してください。'],
	CONTAINS_TOO_MANY_MENTIONS: ['メンションが多すぎます', '@ の数を減らしてから投稿してください。'],
	NO_SUCH_REPLY_TARGET: ['返信先のノートが見つかりません', '削除されたか、見られなくなった可能性があります。'],
	CANNOT_REPLY_TO_AN_INVISIBLE_NOTE: ['このノートには返信できません', '返信先のノートを見る権限がありません。'],
	CANNOT_REPLY_TO_A_PURE_RENOTE: ['リノートには返信できません', '元のノートに返信してください。'],
	CANNOT_REPLY_TO_SPECIFIED_VISIBILITY_NOTE_WITH_EXTENDED_VISIBILITY: ['公開範囲を広げて返信することはできません', '公開範囲を「指名」にしてから返信してください。'],
	NO_SUCH_RENOTE_TARGET: ['引用するノートが見つかりません', '削除されたか、見られなくなった可能性があります。'],
	CANNOT_RENOTE_TO_A_PURE_RENOTE: ['リノートは引用できません', '元のノートを引用してください。'],
	CANNOT_RENOTE_DUE_TO_VISIBILITY: ['このノートは引用できません', '引用できるのは、公開・ホームのノートだけです。'],
	CANNOT_RENOTE_OUTSIDE_OF_CHANNEL: ['チャンネルの外へは引用できません', '同じチャンネルの中で引用してください。'],
	NO_SUCH_CHANNEL: ['チャンネルが見つかりません', '削除されたか、投稿できなくなった可能性があります。'],
	INVALID_CHANNEL_VISIBILITY: ['チャンネルには「公開」でのみ投稿できます', '公開範囲を「公開」にしてから投稿してください。'],
	YOU_HAVE_BEEN_BLOCKED: ['この相手には返信・引用できません', '相手の設定により制限されています。'],
	NO_SUCH_FILE: ['添付ファイルが見つかりません', '添付し直してから投稿してください。'],
	CANNOT_CREATE_ALREADY_EXPIRED_POLL: ['アンケートの締め切りが過ぎています', '締め切りを今より後にしてください。'],
	CANNOT_CREATE_ALREADY_EXPIRED_EVENT: ['イベントの日時が過ぎています', '日時を今より後にしてください。'],
	CANNOT_SCHEDULE_DELETE_EARLIER_THAN_NOW: ['自動削除の日時が過ぎています', '日時を今より後にしてください。'],
	// どの操作でも起きるエラー
	RATE_LIMIT_EXCEEDED: ['短時間に投稿しすぎています', '少し時間をおいてから投稿してください。'],
	ROLE_PERMISSION_DENIED: ['現在このアカウントでは投稿できません', 'ロールにより制限されています。詳しくは管理者にお問い合わせください。'],
	PERMISSION_DENIED: ['この操作をする権限がありません', 'ログインし直すと解決することがあります。'],
	CREDENTIAL_REQUIRED: ['ログインの有効期限が切れました', 'もう一度ログインしてください。'],
	AUTHENTICATION_FAILED: ['ログインの有効期限が切れました', 'もう一度ログインしてください。'],
	YOUR_ACCOUNT_SUSPENDED: ['アカウントが凍結されています', '凍結中は投稿できません。'],
	YOUR_ACCOUNT_MOVED: ['このアカウントは引っ越し済みです', '引っ越し先のアカウントから投稿してください。'],
	ACCESS_DENIED: ['投稿を受け付けられませんでした', '続く場合は サーバー管理者にお問い合わせください。'],
	INVALID_PARAM: ['送信できない内容が含まれています', '文字数やアンケートの選択肢などを確認してください。'],
	INTERNAL_ERROR: ['サーバーでエラーが発生しました', '少し時間をおいてから投稿してください。'],
};

const NETWORK_COPY: Copy = ['サーバーに接続できませんでした', '通信状況を確認してから投稿してください。'];
const OTHER_COPY: Copy = ['投稿できませんでした', '続く場合は、エラーコードを添えて サーバー管理者にお問い合わせください。'];

/** サーバーの返事が来なかった（回線が切れた・タイムアウト）ときのコード。サーバーのコードとは別に、こちらで付ける */
export const HATA_POST_NETWORK_ERROR_CODE = 'NETWORK_ERROR';
/** 返事は来たが読めなかった（ゲートウェイのエラーの HTML など）ときのコード */
export const HATA_POST_BAD_RESPONSE_CODE = 'BAD_RESPONSE';
/** 何も分からないときのコード */
export const HATA_POST_UNKNOWN_CODE = 'UNKNOWN';

// Mfm の plain に入れるので、英大文字・数字・_ だけにする（それ以外が来たら UNKNOWN）
function safeCode(code: unknown): string | null {
	return typeof code === 'string' && /^[A-Z0-9_]{1,80}$/.test(code) ? code : null;
}

function codeCaption(code: string, ja: boolean): string {
	return ja ? `エラーコード：<plain>${code}</plain>` : `Error code: <plain>${code}</plain>`;
}

function readCode(err: unknown): string | null {
	if (err == null || typeof err !== 'object') return null;
	return safeCode((err as { code?: unknown }).code);
}

function readMessage(err: unknown): string | null {
	if (err == null || typeof err !== 'object') return null;
	const message = (err as { message?: unknown }).message;
	return typeof message === 'string' && message.trim() !== '' ? message : null;
}

/** 投稿の失敗（misskeyApi が投げたもの）を、ダイアログの見出し・本文・エラーコードにする */
export function hataPostErrorDialog(err: unknown, lang: string = clientLang): HataPostErrorDialog {
	const serverCode = readCode(err);
	// fetch が失敗した（回線が切れた・タイムアウト）＝ TypeError。返事が JSON でなかった＝ SyntaxError
	const name = err != null && typeof err === 'object' ? (err as { name?: unknown }).name : undefined;
	const code = serverCode
		?? (name === 'TypeError' ? HATA_POST_NETWORK_ERROR_CODE : name === 'SyntaxError' ? HATA_POST_BAD_RESPONSE_CODE : HATA_POST_UNKNOWN_CODE);

	if (!lang.startsWith('ja')) {
		// 日本語以外：前と同じくサーバーの文（英語）を出し、UUID の代わりにエラーコードを小さく
		return { title: '', text: readMessage(err) ?? 'Failed to post.', caption: codeCaption(code, false) };
	}

	const copy = serverCode != null
		? HATA_POST_ERROR_COPY[serverCode] ?? OTHER_COPY
		: code === HATA_POST_NETWORK_ERROR_CODE ? NETWORK_COPY
		: code === HATA_POST_BAD_RESPONSE_CODE ? HATA_POST_ERROR_COPY.INTERNAL_ERROR
		: OTHER_COPY;
	return { title: copy[0], text: copy[1], caption: codeCaption(code, true) };
}
