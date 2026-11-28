/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { IsNull } from 'typeorm';
import { normalizeEmojiHost } from '@/misc/normalize-emoji-host.js';
import type { EmojisRepository } from '@/models/_.js';
import type { FastifyInstance } from 'fastify';

export function registerEmojiImageRoute(fastify: FastifyInstance, emojisRepository: Pick<EmojisRepository, 'findOneBy'>, mediaProxy: string): void {
	fastify.get<{ Params: { path: string }; Querystring: { static?: string; badge?: string; fallback?: string; }; }>('/emoji/:path(.*)', async (request, reply) => {
		const path = request.params.path;

		reply.header('Cache-Control', 'no-store');

		if (!path.endsWith('.webp')) {
			reply.code(404);
			return;
		}

		const [name, rawHost, extra] = path.slice(0, -'.webp'.length).split('@');
		if (extra !== undefined) {
			reply.code(400);
			return;
		}

		const local = rawHost === undefined || rawHost === '.';
		const host = local ? null : normalizeEmojiHost(rawHost);
		if (!/^[a-zA-Z0-9+_.-]+$/.test(name) || (!local && host === null)) {
			reply.code(404);
			return;
		}

		const emoji = await emojisRepository.findOneBy({
			// `@.` is the spec of ReactionService.decodeReaction
			host: host ?? IsNull(),
			name,
		});

		reply.header('Content-Security-Policy', 'default-src \'none\'; style-src \'unsafe-inline\'');

		if (emoji == null) {
			if ('fallback' in request.query) {
				return await reply.redirect('/static-assets/emoji-unknown.png');
			} else {
				reply.code(404);
				return;
			}
		}

		let url: URL;
		if ('badge' in request.query) {
			url = new URL(`${mediaProxy}/emoji.png`);
			// || emoji.originalUrl してるのは後方互換性のため（publicUrlはstringなので??はだめ）
			url.searchParams.set('url', emoji.publicUrl || emoji.originalUrl);
			url.searchParams.set('badge', '1');
		} else {
			url = new URL(`${mediaProxy}/emoji.webp`);
			// || emoji.originalUrl してるのは後方互換性のため（publicUrlはstringなので??はだめ）
			url.searchParams.set('url', emoji.publicUrl || emoji.originalUrl);
			url.searchParams.set('emoji', '1');
			if ('static' in request.query) url.searchParams.set('static', '1');
		}

		// An emoji name may be reassigned to another image at any time.
		reply.header('Cache-Control', 'public, no-cache');
		return await reply.redirect(url.toString(), 302);
	});
}
