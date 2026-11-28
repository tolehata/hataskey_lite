/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';
import { AvatarDecorationService } from '@/core/AvatarDecorationService.js';
import { resolveRemoteDecorationUrl } from '@/core/remote-avatar-decoration.js';
import { DI } from '@/di-symbols.js';
import type { MiAvatarDecoration, MiUser } from '@/models/_.js';
import CopyDecoration from '@/server/api/endpoints/admin/avatar-decorations/copy.js';

const local = 'https://flag.test';
const mediaProxy = 'https://media.flag.test/p';
const host = 'remote.test';
const original = 'https://cdn.test/flower.webp?sig=f%2Ba&url=thumb&z=2';
const wrap = (base: string, image: string) => `${base}/avatar.webp?url=${encodeURIComponent(image)}&avatar=1`;
const remoteImage = wrap(`https://${host}/proxy`, original);
const pose = { angle: 0.2, flipH: true, offsetX: -0.3, offsetY: 0.1, scale: 0.8, opacity: 0.7 };
const remote = { id: 'decoA', remoteId: 'sourceA', host, name: 'Flower', description: '', rawUrl: null, url: wrap(mediaProxy, remoteImage) } as MiAvatarDecoration;
const localDecoration = { ...remote, id: 'decoB', host: null, url: '/files/local.png' };
const user = { id: 'userA', username: 'a', host, avatarDecorations: [{ id: remote.id, ...pose }] } as MiUser;
const equipment = [{ id: remote.remoteId, url: remoteImage, ...pose }];
const catalog = [{ id: remote.remoteId, url: original, name: 'Flower', description: '' }];

function fixture(profile: unknown = { avatarDecorations: equipment }, items: unknown = catalog) {
	const rows = [structuredClone(remote), structuredClone(localDecoration)];
	const findOneBy = async (where: Partial<MiAvatarDecoration>) => rows.find(row => Object.entries(where).every(([key, value]) => row[key as keyof MiAvatarDecoration] === value)) ?? null;
	const repo = {
		find: vi.fn(async (options?: { where: { host?: unknown; remoteId?: string } }) => {
			if (options?.where.remoteId) return rows.filter(row => row.host === options.where.host && row.remoteId === options.where.remoteId);
			return options ? rows.filter(row => row.host != null) : rows;
		}),
		findOneBy, findOneByOrFail: findOneBy,
		update: vi.fn(async (criteria: string | { id: string; rawUrl: unknown; url: string }, patch: Partial<MiAvatarDecoration>) => {
			const row = rows.find(candidate => candidate.id === (typeof criteria === 'string' ? criteria : criteria.id));
			if (!row || (typeof criteria !== 'string' && (row.url !== criteria.url || row.rawUrl !== (typeof criteria.rawUrl === 'string' ? criteria.rawUrl : null)))) {
				return { affected: 0 };
			}
			Object.assign(row, patch);
			return { affected: 1 };
		}),
		save: vi.fn(async (row: MiAvatarDecoration) => { rows.push(row); return row; }),
		exists: vi.fn(async () => false),
	};
	const send = vi.fn(async (url: string) => {
		const body = url.endsWith('/users/show') ? profile : items;
		if (body instanceof Error) throw body;
		return { json: async () => body };
	});
	const equipmentByUser = new Map([[user.id, user.avatarDecorations]]);
	const updateUser = vi.fn(async (_: unknown, id: string, values: Pick<MiUser, 'avatarDecorations'>) => {
		equipmentByUser.set(id, values.avatarDecorations);
		return { affected: 1 };
	});
	let previous = Promise.resolve();
	const lock = vi.fn();
	const transaction = async <T>(work: (manager: unknown) => Promise<T>) => {
		let release: (() => void) | undefined;
		try {
			return await work({
				query: async (sql: string, args: string[]) => {
					lock(sql, args);
					const pending = previous;
					previous = new Promise<void>(resolve => { release = resolve; });
					await pending;
				},
				findOne: async (_: unknown, options: { where: { id: string } }) => {
					const avatarDecorations = equipmentByUser.get(options.where.id);
					return avatarDecorations && { avatarDecorations };
				},
				getRepository: () => repo,
				update: updateUser,
			});
		} finally {
			release?.();
		}
	};
	let serial = 0;
	const publishInternalEvent = vi.fn();
	const redis = { on: vi.fn() };
	const markers = new Map<string, string>();
	const commands = {
		set: vi.fn(async (key: string, value: string) => { markers.set(key, value); return 'OK'; }),
		get: vi.fn(async (key: string) => markers.get(key) ?? null),
	};
	const moduleRef = { get: (key: symbol) => {
		if (key !== DI.redis) throw new Error('Expected the ordinary Redis connection');
		return commands;
	} };
	const service = new AvatarDecorationService({ url: local, mediaProxy } as never, redis as never, { ...repo, insertOne: repo.save, manager: { transaction } } as never,
		{ findOneBy: async () => ({ host, softwareName: 'misskey' }) } as never, { update: updateUser } as never,
		{ gen: () => 'new' + serial++ } as never, { log: vi.fn() } as never, { publishInternalEvent } as never, { send } as never, moduleRef as never);
	return { service, repo, rows, send, updateUser, lock, publishInternalEvent, equipmentByUser, redis, commands };
}

describe('remote avatar decoration URLs', () => {
	test('unwraps only known local and remote image routes and preserves signed CDN query strings', () => {
		for (const input of [original, remoteImage, wrap(mediaProxy, remoteImage), wrap(`${local}/proxy`, '/files/flower.png')]) {
			const output = resolveRemoteDecorationUrl(input, host, mediaProxy, local);
			expect(output).toBe(input.includes('flower.png') ? `https://${host}/files/flower.png` : original);
		}
		for (const signed of [wrap('https://vendor.test/proxy', original), remoteImage + '&signature=preserve', `https://${host}/not-proxy/avatar.webp?url=other`]) {
			expect(resolveRemoteDecorationUrl(signed, host, mediaProxy, local)).toBe(signed);
		}
	});

	test('rejects unsupported schemes, ambiguous targets and excessive recursion', () => {
		let nested = original;
		for (let i = 0; i < 5; i++) nested = wrap(mediaProxy, nested);
		for (const value of [null, '', '?q', 'data:text/plain,hi', 'https://name:pass@remote.test/a', remoteImage + '&url=another', nested]) {
			expect(resolveRemoteDecorationUrl(value, host, mediaProxy, local)).toBeNull();
		}
	});

	test('packing legacy records regenerates one protected URL, keeping ID and pose without fetching or writing', async () => {
		const f = fixture();
		expect(await f.service.packUserDecorations(user)).toMatchObject([{ id: remote.id, ...pose, url: wrap(mediaProxy, original) }]);
		for (const rawUrl of ['/files/flower.png', null]) {
			Object.assign(f.rows[0], { rawUrl, url: wrap(mediaProxy, '/files/flower.png') });
			expect((await f.service.packUserDecorations(user))[0].url).toBe(wrap(mediaProxy, `https://${host}/files/flower.png`));
		}
		expect(f.send).not.toHaveBeenCalled();
		expect(f.repo.update).not.toHaveBeenCalled();
		expect(f.updateUser).not.toHaveBeenCalled();
	});

	test('remote-only admin reads cannot poison the mixed cache, and local URLs keep their original spelling', async () => {
		const f = fixture();
		expect((await f.service.getAll(true, false, true)).map(row => row.id)).toEqual([remote.id]);
		const localUser = { id: 'local', host: null, avatarDecorations: [{ id: localDecoration.id }] };
		expect(await f.service.packUserDecorations(localUser)).toMatchObject([{ id: localDecoration.id, url: '/files/local.png' }]);
		expect((await f.service.getAll(true, false, true)).map(row => row.id)).toEqual([remote.id]);
		expect((await f.service.getAll(false, true)).map(row => row.id)).toEqual([remote.id, localDecoration.id]);
	});

	test.each([original, remoteImage, '/files/flower.png', original + 'a'.repeat(1100)])('remote catalog synchronization preserves the local row and worn settings (%#)', async url => {
		const f = fixture({ avatarDecorations: equipment }, [{ ...catalog[0], url }]);
		await expect(f.service.remoteUserUpdate(user)).resolves.toBeUndefined();
		const source = url === remoteImage ? original : new URL(url, 'https://' + host).href;
		expect(f.rows[0].rawUrl).toBe(source);
		expect(f.rows[0].url.length).toBeLessThanOrEqual(1024);
		expect(f.repo.save).not.toHaveBeenCalled();
		expect(f.updateUser).not.toHaveBeenCalled();
		expect((await f.service.packUserDecorations(user))[0].url).toBe(wrap(mediaProxy, source));
	});

	test('valid worn URL is used when the matching catalog has no URL', async () => {
		const f = fixture({ avatarDecorations: equipment }, [{ ...catalog[0], url: undefined }]);
		await f.service.remoteUserUpdate(user);
		expect(f.rows[0].rawUrl).toBe(original);
	});

	test('keeps worn order and repeated placements, using the first matching catalog entry', async () => {
		const f = fixture({ avatarDecorations: [equipment[0], { ...equipment[0], offsetX: 0.8 }] }, [
			{ id: 'unrelated' }, ...catalog, { ...catalog[0], url: 'https://cdn.test/duplicate.png' },
		]);
		const updated = await f.service.remoteUserUpdate(user);
		expect(updated).toEqual([user.avatarDecorations[0], { ...user.avatarDecorations[0], offsetX: 0.8 }]);
		expect(f.rows[0].rawUrl).toBe(original);
	});

	test('accepts the database character limits for supplementary Unicode characters', async () => {
		const item = { ...catalog[0], id: '🌷'.repeat(32), name: '🌷'.repeat(256), description: '🌷'.repeat(2048) };
		const f = fixture({ avatarDecorations: [{ id: item.id }] }, [item]);
		await f.service.remoteUserUpdate(user);
		expect(f.repo.save).toHaveBeenCalledWith(expect.objectContaining({ remoteId: item.id, name: item.name, description: item.description }));
	});

	test.each([
		{ id: 'id\0' }, { name: 'name\0' }, { description: '\0description' }, { url: 'https://cdn.test/\0.png' },
		{ name: '🌷'.repeat(257) }, { description: '🌷'.repeat(2049) },
	])('invalid PostgreSQL field preserves the current equipment (%#)', async patch => {
		const item = { ...catalog[0], ...patch };
		const f = fixture({ avatarDecorations: [{ id: item.id }] }, [item]);
		await f.service.remoteUserUpdate(user);
		expect(f.lock).not.toHaveBeenCalled();
		expect(f.equipmentByUser.get(user.id)).toEqual(user.avatarDecorations);
	});

	test('concurrent first imports share one local ID and a repeated import performs no writes', async () => {
		const f = fixture();
		f.rows.splice(0, 1);
		const other = { ...user, id: 'userB' };
		f.equipmentByUser.set(other.id, []);
		const results = await Promise.all([f.service.remoteUserUpdate(user), f.service.remoteUserUpdate(other)]);
		expect(f.lock).toHaveBeenCalledWith(expect.stringContaining('pg_advisory_xact_lock'), ['remote-avatar-decoration', host]);
		expect(f.repo.save).toHaveBeenCalledOnce();
		expect(f.equipmentByUser.get(user.id)).toEqual(f.equipmentByUser.get(other.id));
		expect(results).toEqual([f.equipmentByUser.get(user.id), f.equipmentByUser.get(other.id)]);
		expect(f.publishInternalEvent).toHaveBeenCalledTimes(1);
		expect(f.updateUser).toHaveBeenCalledTimes(2);
		await expect(f.service.remoteUserUpdate(user)).resolves.toBeUndefined();
		expect(f.repo.update).not.toHaveBeenCalled();
		expect(f.updateUser).toHaveBeenCalledTimes(2);
		expect(f.publishInternalEvent).toHaveBeenCalledTimes(1);
	});

	test('a delayed old profile cannot re-equip decorations after a newer clear', async () => {
		const f = fixture();
		const started = Promise.withResolvers<void>();
		const oldProfile = Promise.withResolvers<{ json: () => Promise<unknown> }>();
		f.send.mockImplementationOnce(() => { started.resolve(); return oldProfile.promise; });
		const first = f.service.remoteUserUpdate(user);
		await started.promise;
		expect(f.lock).not.toHaveBeenCalled();
		f.send.mockResolvedValueOnce({ json: async () => ({ avatarDecorations: [] }) });
		await expect(f.service.remoteUserUpdate(user)).resolves.toEqual([]);
		oldProfile.resolve({ json: async () => ({ avatarDecorations: equipment }) });
		await first;
		expect(f.equipmentByUser.get(user.id)).toEqual([]);
		expect(f.updateUser).toHaveBeenCalledTimes(1);
		expect(f.repo.update).not.toHaveBeenCalled();
	});

	test('another user on the same host can fetch and apply equipment during a delayed request', async () => {
		const f = fixture();
		const started = Promise.withResolvers<void>();
		const oldProfile = Promise.withResolvers<{ json: () => Promise<unknown> }>();
		f.send.mockImplementationOnce(() => { started.resolve(); return oldProfile.promise; });
		const first = f.service.remoteUserUpdate(user);
		await started.promise;
		const other = { ...user, id: 'userB' };
		f.equipmentByUser.set(other.id, []);
		await f.service.remoteUserUpdate(other);
		expect(f.equipmentByUser.get(other.id)).toEqual(user.avatarDecorations);
		oldProfile.resolve({ json: async () => ({ avatarDecorations: [] }) });
		await first;
		expect(f.equipmentByUser.get(user.id)).toEqual([]);
	});

	test('an expired or lost marker cannot authorize a stale write', async () => {
		const f = fixture({ avatarDecorations: [] });
		f.commands.get.mockResolvedValueOnce(null);
		await expect(f.service.remoteUserUpdate(user)).resolves.toBeUndefined();
		expect(f.commands.set).toHaveBeenCalledWith(expect.any(String), expect.any(String), 'PX', expect.any(Number));
		expect(f.updateUser).not.toHaveBeenCalled();
		expect(f.equipmentByUser.get(user.id)).toEqual(user.avatarDecorations);
	});

	test.each(['set', 'get'] as const)('an unavailable request marker during %s keeps the prior profile', async operation => {
		const f = fixture({ avatarDecorations: [] });
		f.commands[operation].mockRejectedValueOnce(new Error('Redis unavailable'));
		await expect(f.service.remoteUserUpdate(user)).resolves.toBeUndefined();
		expect(f.updateUser).not.toHaveBeenCalled();
		expect(f.equipmentByUser.get(user.id)).toEqual(user.avatarDecorations);
	});

	test('a stalled Redis check releases the host transaction without changing equipment', async () => {
		const f = fixture({ avatarDecorations: [] });
		const checking = Promise.withResolvers<void>();
		f.commands.get.mockImplementationOnce(() => {
			checking.resolve();
			return new Promise<string | null>(() => {});
		});
		vi.useFakeTimers();
		try {
			const refresh = f.service.remoteUserUpdate(user);
			await checking.promise;
			await vi.advanceTimersByTimeAsync(2000);
			await expect(refresh).resolves.toBeUndefined();
			expect(f.updateUser).not.toHaveBeenCalled();
			await expect(f.service.remoteUserUpdate(user)).resolves.toEqual([]);
		} finally {
			vi.useRealTimers();
		}
	});

	test('refreshes all old duplicate rows without changing the ID already worn', async () => {
		const f = fixture();
		f.rows.push({ ...f.rows[0], id: 'second' });
		f.equipmentByUser.set(user.id, [{ id: 'second', ...pose }]);
		await f.service.remoteUserUpdate(user);
		expect(f.rows.filter(row => row.host === host).map(row => row.rawUrl)).toEqual([original, original]);
		expect(f.repo.update).toHaveBeenCalledTimes(2);
		expect(f.updateUser).not.toHaveBeenCalled();
		expect(f.equipmentByUser.get(user.id)?.[0].id).toBe('second');
	});

	test('a read started before an invalidation cannot restore the previous catalog', async () => {
		const f = fixture();
		let finish!: (rows: MiAvatarDecoration[]) => void;
		f.repo.find.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
		const old = f.service.getAll(false, true);
		const onMessage = f.redis.on.mock.calls.find(([event]) => event === 'message')?.[1];
		await onMessage('', JSON.stringify({ channel: 'internal', message: { type: 'avatarDecorationUpdated' } }));
		finish([localDecoration]);
		expect(await old).toEqual([localDecoration]);
		expect(await f.service.getAll(false, true)).toEqual(f.rows);
	});

	test('only an explicit empty equipment array clears decorations', async () => {
		const f = fixture({ avatarDecorations: [] });
		await expect(f.service.remoteUserUpdate(user)).resolves.toEqual([]);
		expect(f.equipmentByUser.get(user.id)).toEqual([]);
		expect(f.updateUser).toHaveBeenCalledOnce();
		expect(f.send).toHaveBeenCalledOnce();
		await expect(f.service.remoteUserUpdate(user)).resolves.toBeUndefined();
		expect(f.updateUser).toHaveBeenCalledOnce();
	});

	test.each([
		{ username: 'another', host: null }, { username: 'a', host: 'other.test' },
		{ username: null }, { host: 123 },
	])('a profile that identifies another account or has malformed identity cannot clear equipment (%#)', async identity => {
		const f = fixture({ ...identity, avatarDecorations: [] });
		await f.service.remoteUserUpdate(user);
		expect(f.equipmentByUser.get(user.id)).toEqual(user.avatarDecorations);
		expect(f.updateUser).not.toHaveBeenCalled();
	});

	test.each([null, 'REMOTE.TEST'])('accepts a matching username case-insensitively and a local or matching origin (%#)', async origin => {
		const f = fixture({ username: 'A', host: origin, avatarDecorations: [] });
		await expect(f.service.remoteUserUpdate(user)).resolves.toEqual([]);
	});

	test('a missing account keeps the skip result and does not import decorations', async () => {
		const f = fixture();
		f.equipmentByUser.delete(user.id);
		await expect(f.service.remoteUserUpdate(user)).resolves.toBe('skip');
		expect(f.repo.update).not.toHaveBeenCalled();
		expect(f.updateUser).not.toHaveBeenCalled();
	});

	test.each([
		[{}, catalog], [{ avatarDecorations: null }, catalog], [{ avatarDecorations: 'bad' }, catalog],
		[{ avatarDecorations: [...equipment, null] }, catalog], [{ avatarDecorations: equipment }, []],
		[{ avatarDecorations: equipment }, new Error('unavailable')], [new Error('timeout'), catalog],
	])('missing, malformed or failed optional metadata preserves existing equipment (%#)', async (profile, items) => {
		const f = fixture(profile, items);
		await f.service.remoteUserUpdate(user);
		expect(f.updateUser).not.toHaveBeenCalled();
		expect(f.repo.update).not.toHaveBeenCalled();
		expect(f.repo.save).not.toHaveBeenCalled();
	});

	test('admin copy sends a recovered legacy source through the existing Drive importer', async () => {
		const f = fixture();
		f.rows[0].rawUrl = remoteImage;
		const drive = { uploadFromUrl: vi.fn().mockResolvedValue({ url: '/files/imported' }) };
		const copy = new CopyDecoration(f.repo as never, f.service, drive as never, {} as never);
		await copy.exec({ decorationId: remote.id }, { id: 'admin' } as never, null, null);
		expect(drive.uploadFromUrl).toHaveBeenCalledWith({ url: original, user: null, force: true });
		expect(f.send).not.toHaveBeenCalled();
	});

	test.each([false, true])('catalog recovery keeps a newer signed URL received during the request (%s)', async refreshed => {
		const f = fixture();
		f.rows[0].url = '';
		const before = structuredClone(f.rows[0]);
		const fresh = 'https://cdn.test/image?sig=new%2Bsignature';
		f.send.mockImplementationOnce(async () => {
			if (refreshed) f.rows[0].rawUrl = fresh;
			return { json: async () => catalog };
		});
		expect(await f.service.getRawUrl(before)).toBe(refreshed ? fresh : original);
		expect(f.rows[0].rawUrl).toBe(refreshed ? fresh : original);
		expect(f.publishInternalEvent).toHaveBeenCalledTimes(refreshed ? 0 : 1);
	});
});
