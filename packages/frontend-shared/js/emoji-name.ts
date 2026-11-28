/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * リアクション文字列から絵文字名を取り出す
 * (例: `:name@.:` → `name`、`:name@host:` → `name@host`、Unicode絵文字はそのまま)
 */
export function getEmojiNameFromReaction(reaction: string): string {
	return normalizeCustomEmojiName(reaction);
}

/**
 * カスタム絵文字のname (`:name:` 形式または素の `name`) から、前後のコロンとローカルホストマーク (`@.`) を除いた名前を取り出す
 * (例: `:name@.:` → `name`、`name@host` → `name@host`)
 */
export function normalizeCustomEmojiName(name: string): string {
	const value = name.startsWith(':') && name.endsWith(':') ? name.slice(1, -1) : name;
	return value.endsWith('@.') ? value.slice(0, -2) : value;
}

/**
 * ローカル (自ホスト) のカスタム絵文字かどうかを判定する
 * (`name` には `normalizeCustomEmojiName` で正規化した名前を渡すこと。
 * リアクション文字列に対しては `isLocalCustomEmojiReaction` を使うこと)
 */
export function isLocalCustomEmojiName(name: string, host: string | null | undefined): boolean {
	return !host && (name.endsWith('@.') || !name.includes('@'));
}

/**
 * リアクション文字列がローカル (自ホスト) のカスタム絵文字かどうかを判定する
 * (`:name@.:` のようにローカルホストマークを保持している場合のみtrue。Unicode絵文字はfalse)
 */
export function isLocalCustomEmojiReaction(reaction: string): boolean {
	return reaction.startsWith(':') && reaction.endsWith('@.:');
}

/**
 * カスタム絵文字の画像パスを組み立てる
 * (例: (`name`, `host`) → `/emoji/name@host.webp`、(`name`, null) → `/emoji/name.webp`)
 */
export function getCustomEmojiImagePath(name: string, host: string | null | undefined): string {
	return host ? `/emoji/${name}@${host}.webp` : `/emoji/${name}.webp`;
}

// 上流 2026.11.1: パストラバーサルを受け付けないようにする
const customEmojiImagePathRegex = /^\/emoji\/[\w+\-.@]+\.webp$/;

/**
 * `getCustomEmojiImagePath` が生成する形式の (自サーバーの `/emoji/` エンドポイントを指す) パスかどうかを判定する
 */
export function isCustomEmojiImagePath(url: string): boolean {
	return customEmojiImagePathRegex.test(url);
}
