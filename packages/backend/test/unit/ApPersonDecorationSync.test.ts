/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';
import { QueryFailedError } from 'typeorm';
import { ApPersonService } from '@/core/activitypub/models/ApPersonService.js';
import { UtilityService } from '@/core/UtilityService.js';
import { FetchInstanceMetadataService } from '@/core/FetchInstanceMetadataService.js';
import { FederatedInstanceService } from '@/core/FederatedInstanceService.js';
import type { MiInstance } from '@/models/Instance.js';
import type { MiRemoteUser } from '@/models/User.js';

const user = { id: 'alice', host: 'remote.test', uri: 'https://remote.test/users/alice' } as MiRemoteUser;

function setup(stats: boolean) {
	const fetchOrRegister = vi.fn(async () => ({ id: 'instance', host: user.host }));
	const fetchInstanceMetadata = vi.fn(async () => {});
	const remoteUserUpdate = vi.fn<() => Promise<unknown>>().mockResolvedValue(undefined);
	const publishInternalEvent = vi.fn();
	const invalidatePerson = vi.fn();
	const service: ApPersonService = Object.assign(Object.create(ApPersonService.prototype), {
		meta: { enableStatsForFederatedInstances: stats },
		utilityService: new UtilityService({} as never, {} as never),
		instancesRepository: { increment: vi.fn(async () => {}) },
		federatedInstanceService: { fetchOrRegister },
		fetchInstanceMetadataService: { fetchInstanceMetadata },
		avatarDecorationService: { remoteUserUpdate },
		cacheService: { uriPersonCache: { delete: invalidatePerson } },
		globalEventService: { publishInternalEvent },
		logger: { warn: vi.fn() },
	});
	return { sync: (remote = user) => service['registerInstanceAndSyncDecorations'](remote), fetchOrRegister, fetchInstanceMetadata, remoteUserUpdate, invalidatePerson, publishInternalEvent };
}

describe('decoration sync on first contact', () => {
	test('waits for the existing NodeInfo lookup, then refreshes user caches when the equipment changes', async () => {
		const { sync, fetchInstanceMetadata, remoteUserUpdate, invalidatePerson, publishInternalEvent } = setup(true);
		const discovery = Promise.withResolvers<void>();
		fetchInstanceMetadata.mockReturnValue(discovery.promise);
		remoteUserUpdate.mockResolvedValue([{ id: 'flower' }]);
		const done = sync();
		await Promise.resolve();
		expect(fetchInstanceMetadata).toHaveBeenCalledWith(expect.objectContaining({ host: user.host }), false, true);
		expect(remoteUserUpdate).not.toHaveBeenCalled();
		discovery.resolve();
		await done;
		expect(remoteUserUpdate).toHaveBeenCalledWith(user);
		expect(invalidatePerson).toHaveBeenCalledWith(user.uri);
		expect(publishInternalEvent).toHaveBeenCalledWith('remoteUserUpdated', { id: user.id });
	});

	test('keeps discovery disabled when instance statistics are disabled', async () => {
		const { sync, fetchOrRegister, fetchInstanceMetadata, remoteUserUpdate, publishInternalEvent } = setup(false);
		await sync();
		expect(fetchOrRegister).not.toHaveBeenCalled();
		expect(fetchInstanceMetadata).not.toHaveBeenCalled();
		expect(remoteUserUpdate).toHaveBeenCalledWith(user);
		expect(publishInternalEvent).not.toHaveBeenCalled();
	});

	test('does not register an empty metadata host for an actor on a nonstandard port', async () => {
		const { sync, fetchOrRegister, fetchInstanceMetadata, remoteUserUpdate } = setup(true);
		const remote = { ...user, host: 'remote.test:8443' };
		await sync(remote);
		expect(fetchOrRegister).not.toHaveBeenCalled();
		expect(fetchInstanceMetadata).not.toHaveBeenCalled();
		expect(remoteUserUpdate).toHaveBeenCalledWith(remote);
	});
});

test('a profile refresh cannot put superseded equipment back into the actor cache', async () => {
	const config = { url: 'https://local.test', host: 'local.test' };
	const snapshot = { ...user, username: 'alice', avatarDecorations: [{ id: 'old' }] };
	const committed = { ...snapshot, avatarDecorations: [] };
	const cache = new Map([[user.uri, snapshot]]);
	const findOneBy = vi.fn().mockResolvedValue(committed);
	const service: ApPersonService = Object.assign(Object.create(ApPersonService.prototype), {
		config, utilityService: new UtilityService(config as never, {} as never),
		cacheService: { uriPersonCache: cache },
		logger: { info: vi.fn(), error: vi.fn() }, apNoteService: { extractEmojis: async () => [] },
		usersRepository: { findOneByOrFail: async () => snapshot, update: async () => ({ affected: 1 }), findOneBy },
		userProfilesRepository: { update: vi.fn() }, userEntityService: { isRemoteUser: () => true },
		followingsRepository: { update: vi.fn() }, hashtagService: { updateUsertags: vi.fn() },
		avatarDecorationService: { remoteUserUpdate: async () => undefined },
		globalEventService: { publishInternalEvent: vi.fn() },
	});
	const actor = { id: user.uri, type: 'Person', preferredUsername: 'alice', inbox: user.uri + '/inbox' };
	await service.updatePerson(user.uri, {} as never, actor);
	expect((await service.fetchPerson(user.uri))?.avatarDecorations).toEqual([]);
	expect(findOneBy).toHaveBeenCalledWith({ uri: user.uri });
});

const instance = { host: 'remote.test', softwareName: null, infoUpdatedAt: null } as MiInstance;

test.each(['registered', 'missing', 'unavailable'])('handles concurrent instance registration (%s)', async scenario => {
	const error = new QueryFailedError('INSERT', [], Object.assign(new Error('database error'), {
		code: scenario === 'unavailable' ? '08006' : '23505',
	}));
	const findOneBy = vi.fn().mockResolvedValueOnce(null).mockResolvedValue(scenario === 'registered' ? instance : null);
	const cache = { get: vi.fn(), set: vi.fn() };
	const service: FederatedInstanceService = Object.assign(Object.create(FederatedInstanceService.prototype), {
		federatedInstanceCache: cache, utilityService: new UtilityService({} as never, {} as never),
		instancesRepository: { findOneBy, insertOne: vi.fn().mockRejectedValue(error) }, idService: { gen: () => 'new' },
	});
	const registration = service.fetchOrRegister(instance.host);
	if (scenario === 'registered') {
		await expect(registration).resolves.toBe(instance);
		expect(cache.set).toHaveBeenCalledWith(instance.host, instance);
	} else {
		await expect(registration).rejects.toBe(error);
		expect(cache.set).not.toHaveBeenCalled();
	}
	expect(findOneBy).toHaveBeenCalledTimes(scenario === 'unavailable' ? 1 : 2);
});

function busyDiscovery() {
	const redis = { set: vi.fn().mockResolvedValue('1'), del: vi.fn().mockResolvedValue(0), exists: vi.fn().mockResolvedValue(1) };
	const service = new FetchInstanceMetadataService({} as never, { getLogger: () => ({}) } as never, {} as never, redis as never);
	return { service, redis };
}

describe('metadata discovery already running on another worker', () => {
	test('new users share the wait and resume after the lock owner finishes', async () => {
		vi.useFakeTimers();
		try {
			const { service, redis } = busyDiscovery();
			redis.exists.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
			const ready = vi.fn();
			const done = Promise.all([1, 2].map(() => service.fetchInstanceMetadata(instance, false, true).then(ready)));
			await vi.advanceTimersByTimeAsync(1000);
			expect(redis.exists).toHaveBeenCalledTimes(1);
			expect(ready).not.toHaveBeenCalled();
			await vi.advanceTimersByTimeAsync(1000);
			await done;
			expect(redis.exists).toHaveBeenCalledTimes(2);
			expect(ready).toHaveBeenCalledTimes(2);
			expect(redis.del).not.toHaveBeenCalledWith('fetchInstanceMetadata:mutex:v2:remote.test');
		} finally {
			vi.useRealTimers();
		}
	});

	test('bounds a wait for an unresponsive owner and otherwise preserves the immediate return', async () => {
		vi.useFakeTimers();
		try {
			const { service, redis } = busyDiscovery();
			await service.fetchInstanceMetadata(instance);
			await service.fetchInstanceMetadata({ ...instance, softwareName: 'misskey' }, false, true);
			expect(redis.exists).not.toHaveBeenCalled();
			const done = service.fetchInstanceMetadata(instance, false, true);
			await vi.advanceTimersByTimeAsync(30000);
			await done;
			expect(redis.exists).toHaveBeenCalledTimes(30);
			expect(redis.del).not.toHaveBeenCalledWith('fetchInstanceMetadata:mutex:v2:remote.test');
		} finally {
			vi.useRealTimers();
		}
	});
});
