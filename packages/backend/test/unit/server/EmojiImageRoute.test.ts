/* SPDX-License-Identifier: AGPL-3.0-only */
import Fastify from 'fastify';
import { IsNull } from 'typeorm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { registerEmojiImageRoute } from '@/server/emoji-image-route.js';
import type { MiEmoji } from '@/models/_.js';
import type { FastifyInstance } from 'fastify';

describe('emoji image route', () => {
	let app: FastifyInstance;
	const mediaProxy = 'https://media.test/p';
	const originalUrl = 'https://cdn.test/first.png?q=x%2By';
	const publicUrl = 'https://cdn.test/second.png';
	const findOneBy = vi.fn<() => Promise<MiEmoji | null>>();

	beforeEach(() => {
		findOneBy.mockReset();
		app = Fastify();
		registerEmojiImageRoute(app, { findOneBy }, mediaProxy);
	});
	afterEach(async () => { await app.close(); });

	test.each(['+1', '%2B1'])('retains a plus in %s and resolves the current image on each request', async name => {
		findOneBy.mockResolvedValueOnce({ originalUrl, publicUrl: '' } as MiEmoji)
			.mockResolvedValueOnce({ originalUrl, publicUrl } as MiEmoji);
		for (const expected of [originalUrl, publicUrl]) {
			const response = await app.inject({ url: `/emoji/${name}.webp` });
			expect(findOneBy).toHaveBeenLastCalledWith({ name: '+1', host: IsNull() });
			expect(response.statusCode).toBe(302);
			expect(response.headers['cache-control']).toBe('public, no-cache');
			const target = new URL(String(response.headers.location));
			expect(target.origin + target.pathname).toBe(mediaProxy + '/emoji.webp');
			expect(Object.fromEntries(target.searchParams)).toEqual({ url: expected, emoji: '1' });
		}
	});

	test('missing names and fallback images can be retried after an emoji is registered', async () => {
		findOneBy.mockResolvedValue(null);
		const missing = await app.inject({ url: '/emoji/late.webp' });
		expect(missing.statusCode).toBe(404);
		expect(missing.headers['cache-control']).toBe('no-store');
		const fallback = await app.inject({ url: '/emoji/late.webp?fallback=1' });
		expect(fallback.statusCode).toBe(302);
		expect(fallback.headers.location).toBe('/static-assets/emoji-unknown.png');
		expect(fallback.headers['cache-control']).toBe('no-store');
		findOneBy.mockResolvedValue({ originalUrl, publicUrl } as MiEmoji);
		const added = await app.inject({ url: '/emoji/late.webp' });
		expect(added.statusCode).toBe(302);
		expect(new URL(String(added.headers.location)).searchParams.get('url')).toBe(publicUrl);
	});

	test('remote static images and badges preserve their proxy transforms', async () => {
		findOneBy.mockResolvedValue({ originalUrl, publicUrl } as MiEmoji);
		const image = await app.inject({ url: '/emoji/wave@remote.test.webp?static=1' });
		expect(findOneBy).toHaveBeenLastCalledWith({ name: 'wave', host: 'remote.test' });
		const still = new URL(String(image.headers.location));
		expect(still.pathname).toBe('/p/emoji.webp');
		expect(Object.fromEntries(still.searchParams)).toEqual({ url: publicUrl, emoji: '1', static: '1' });
		const response = await app.inject({ url: '/emoji/wave@..webp?badge=1&static=1' });
		expect(findOneBy).toHaveBeenLastCalledWith({ name: 'wave', host: IsNull() });
		const badge = new URL(String(response.headers.location));
		expect(badge.pathname).toBe('/p/emoji.png');
		expect(Object.fromEntries(badge.searchParams)).toEqual({ url: publicUrl, badge: '1' });
	});

	test.each([
		['Remote.TEST%3A8443', 'remote.test:8443'],
		['Remote.TEST%3A9443', 'remote.test:9443'],
		['%5B2001%3Adb8%3A%3A1%5D%3A8443', '[2001:db8::1]:8443'],
		[encodeURIComponent('例.example'), 'xn--fsq.example'],
	])('looks up the exact authority for %s', async (path, host) => {
		findOneBy.mockResolvedValue({ originalUrl, publicUrl } as MiEmoji);
		const image = await app.inject({ url: `/emoji/wave@${path}.webp` });
		expect(image.statusCode).toBe(302);
		expect(findOneBy).toHaveBeenCalledWith({ name: 'wave', host });
	});

	test.each(['wave@', '@remote.test', 'wave@remote.test%3Ainvalid', 'wave@remote.test%2Felse'])('rejects invalid %s before looking up images', async path => {
		const image = await app.inject({ url: `/emoji/${path}.webp?fallback=1` });
		expect(image.statusCode).toBe(404);
		expect(findOneBy).not.toHaveBeenCalled();
	});
});
