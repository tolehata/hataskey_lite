/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import type { MiUser } from '@/models/User.js';
import type { FindOperator } from 'typeorm';

function fixture() {
	const profiles = { findBy: vi.fn(async () => []) };
	const memos = { findBy: vi.fn(async (_query: { userId: string; targetUserId: FindOperator<string[]> }) => []) };
	const query = { where: vi.fn().mockReturnThis(), innerJoinAndSelect: vi.fn().mockReturnThis(), getMany: vi.fn(async () => []) };
	const pins = { createQueryBuilder: vi.fn(() => query) };
	const charms = new Map([['target', { id: 'charm' }]]);
	const flowers = new Map([['target', true]]);
	const service = Object.assign(Object.create(UserEntityService.prototype), {
		userProfilesRepository: profiles,
		userMemosRepository: memos,
		userNotePiningsRepository: pins,
		avatarDecorationService: { getHataskFlowerCompletions: vi.fn(async () => flowers) },
	}) as UserEntityService;
	const pack = vi.fn(async (user: MiUser, _me: unknown, options: unknown) => ({ id: user.id, options }));
	const relations = vi.fn(async () => new Map());
	Object.defineProperties(service, {
		pack: { value: pack },
		packNoteCharms: { value: vi.fn(async () => charms) },
		getRelations: { value: relations },
	});
	return { service, profiles, memos, pins, pack, relations, charms, flowers };
}

const user = { id: 'target' } as MiUser;

describe('UserEntityService.packMany lookups', () => {
	test.each([undefined, { schema: 'UserLite' as const }])('avoids detailed lookups for a lite result: %s', async options => {
		const f = fixture();
		await f.service.packMany([user], { id: 'viewer' }, options);
		expect(f.profiles.findBy).not.toHaveBeenCalled();
		expect(f.memos.findBy).not.toHaveBeenCalled();
		expect(f.relations).not.toHaveBeenCalled();
		expect(f.pins.createQueryBuilder).not.toHaveBeenCalled();
		expect(f.pack).toHaveBeenCalledWith(user, { id: 'viewer' }, expect.objectContaining({
			schema: 'UserLite', noteCharms: f.charms, hataskFlowerCompletions: f.flowers,
		}));
	});

	test('loads only memos for the users in this result', async () => {
		const f = fixture();
		await f.service.packMany([user], { id: 'viewer' }, { schema: 'UserDetailedNotMe' });
		expect(f.memos.findBy).toHaveBeenCalledOnce();
		expect(f.memos.findBy.mock.calls[0][0].userId).toBe('viewer');
		expect(f.memos.findBy.mock.calls[0][0].targetUserId.value).toEqual(['target']);
		expect(f.pack).toHaveBeenCalledWith(user, { id: 'viewer' }, expect.objectContaining({ schema: 'UserDetailedNotMe' }));
	});

	test('does not load all memos for an empty detailed result', async () => {
		const f = fixture();
		expect(await f.service.packMany([], { id: 'viewer' }, { schema: 'UserDetailedNotMe' })).toEqual([]);
		expect(f.memos.findBy).not.toHaveBeenCalled();
		expect(f.relations).not.toHaveBeenCalled();
	});
});
