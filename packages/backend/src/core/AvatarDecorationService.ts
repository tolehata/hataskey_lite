/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import * as Redis from 'ioredis';
import { IsNull, Not } from 'typeorm';
import type { AvatarDecorationsRepository, InstancesRepository, UsersRepository } from '@/models/_.js';
import { MiAvatarDecoration } from '@/models/AvatarDecoration.js';
import { MiUser } from '@/models/User.js';
import { IdService } from '@/core/IdService.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import { MemorySingleCache } from '@/misc/cache.js';
import type { GlobalEvents } from '@/core/GlobalEventService.js';
import { ModerationLogService } from '@/core/ModerationLogService.js';
import { HttpRequestService } from '@/core/HttpRequestService.js';
import { appendQuery, query } from '@/misc/prelude/url.js';
import type { Config } from '@/config.js';
import type { Packed } from '@/misc/json-schema.js';
import { isRemoteDecorationSetting, isRemoteDecorationText, resolveRemoteDecorationUrl } from '@/core/remote-avatar-decoration.js';

// Do not hold a database connection waiting for Redis to reconnect during a profile refresh.
async function tryDecorationMarkerCommand(command: Promise<string | null>): Promise<string | null> {
	let timer: NodeJS.Timeout | undefined;
	try {
		return await Promise.race([command, new Promise<null>(resolve => { timer = setTimeout(resolve, 2000, null); })]);
	} catch {
		return null;
	} finally {
		clearTimeout(timer);
	}
}


// TODO:
// 1. checkDuplicateする => done
// 3. AvatarDecorationsEntityServiceを作ってpackする
// 4. リモートユーザーのデコレーションを適宜fetchできる関数とAPIを作る
// 5. remoteUserUpdateの処理をAPIfetchの部分とアップデートの部分に分ける => 4をやるためには必要
// 6. するか迷う: MiAvatarDecorationのカラムにdescriptionの他にライセンス欄を追加する
// 7. するか迷う: APubでデコレーションを配信する? => Misskey自体は今のところやることなさそうだからやるならnsを作る必要がある
// 8. avatar-decorationのjson-schemaを作る => packするためには必要
@Injectable()
export class AvatarDecorationService implements OnApplicationShutdown {
	public cache = new MemorySingleCache<MiAvatarDecoration[]>(1000 * 60 * 30);
	public cacheWithRemote = new MemorySingleCache<MiAvatarDecoration[]>(1000 * 60 * 30);

	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.redisForSub)
		private redisForSub: Redis.Redis,

		@Inject(DI.avatarDecorationsRepository)
		private avatarDecorationsRepository: AvatarDecorationsRepository,

		@Inject(DI.instancesRepository)
		private instancesRepository: InstancesRepository,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		private idService: IdService,
		private moderationLogService: ModerationLogService,
		private globalEventService: GlobalEventService,
		private httpRequestService: HttpRequestService,
		private moduleRef: ModuleRef,
	) {
		this.redisForSub.on('message', this.onMessage);
		this.redisForSub.on('ready', this.invalidateCaches);
	}

	@bindThis
	private invalidateCaches() {
		// A read started before invalidation can finish later. It may only populate the old cache.
		this.cache = new MemorySingleCache<MiAvatarDecoration[]>(1000 * 60 * 30);
		this.cacheWithRemote = new MemorySingleCache<MiAvatarDecoration[]>(1000 * 60 * 30);
	}

	@bindThis
	private async onMessage(_: string, data: string): Promise<void> {
		const obj = JSON.parse(data);

		if (obj.channel === 'internal') {
			const { type, body } = obj.message as GlobalEvents['internal']['payload'];
			switch (type) {
				case 'avatarDecorationCreated':
				case 'avatarDecorationUpdated':
				case 'avatarDecorationDeleted': {
					this.invalidateCaches();
					break;
				}
				default:
					break;
			}
		}
	}

	@bindThis
	public async create(options: Partial<MiAvatarDecoration>, moderator?: MiUser): Promise<MiAvatarDecoration> {
		const created = await this.avatarDecorationsRepository.insertOne({
			id: this.idService.gen(),
			...options,
		});
		this.invalidateCaches();

		this.globalEventService.publishInternalEvent('avatarDecorationCreated', created);

		if (moderator) {
			this.moderationLogService.log(moderator, 'createAvatarDecoration', {
				avatarDecorationId: created.id,
				avatarDecoration: created,
			});
		}

		return created;
	}

	@bindThis
	public async update(id: MiAvatarDecoration['id'], params: Partial<MiAvatarDecoration>, moderator?: MiUser): Promise<void> {
		const avatarDecoration = await this.avatarDecorationsRepository.findOneByOrFail({ id });

		const date = new Date();
		await this.avatarDecorationsRepository.update(avatarDecoration.id, {
			updatedAt: date,
			...params,
		});

		const updated = await this.avatarDecorationsRepository.findOneByOrFail({ id: avatarDecoration.id });
		this.publishUpdatedDecoration(avatarDecoration, updated, moderator);
	}

	@bindThis
	private publishUpdatedDecoration(before: MiAvatarDecoration, updated: MiAvatarDecoration, moderator?: MiUser): void {
		this.invalidateCaches();
		this.globalEventService.publishInternalEvent('avatarDecorationUpdated', updated);

		if (moderator) {
			this.moderationLogService.log(moderator, 'updateAvatarDecoration', {
				avatarDecorationId: before.id,
				before,
				after: updated,
			});
		}
	}

	/**
	 * ユーザーが着けているデコを返す。リモートのデコは保存した元のURLからプロキシのURLを組み立て直す。
	 * hataskey Lite: 上流の packUserDecorations から、Hatask の報酬の利用可否と公開期間を除いたもの。
	 */
	@bindThis
	public async packUserDecorations(user: Pick<MiUser, 'id' | 'host' | 'avatarDecorations'>): Promise<Packed<'UserLite'>['avatarDecorations']> {
		if (user.avatarDecorations.length === 0) return [];
		const decorations = await this.getAll(false, true);
		return user.avatarDecorations.flatMap(setting => {
			const decoration = decorations.find(d => d.id === setting.id);
			const url = decoration == null ? null : this.getDisplayUrl(decoration);
			return url ? [{
				id: setting.id,
				angle: setting.angle || undefined,
				flipH: setting.flipH || undefined,
				offsetX: setting.offsetX || undefined,
				offsetY: setting.offsetY || undefined,
				scale: setting.scale || undefined,
				opacity: setting.opacity || undefined,
				url,
			}] : [];
		});
	}

	@bindThis
	private getProxiedUrl(url: string, mode?: 'static' | 'avatar'): string {
		return appendQuery(
			`${this.config.mediaProxy}/${mode ?? 'image'}.webp`,
			query({
				url,
				...(mode ? { [mode]: '1' } : {}),
			}),
		);
	}

	@bindThis
	private getStoredRemoteSource(decoration: MiAvatarDecoration): string | null {
		if (!decoration.host) return null;
		return resolveRemoteDecorationUrl(decoration.rawUrl, decoration.host, this.config.mediaProxy, this.config.url)
			?? resolveRemoteDecorationUrl(decoration.url, decoration.host, this.config.mediaProxy, this.config.url);
	}

	@bindThis
	public getDisplayUrl(decoration: MiAvatarDecoration): string | null {
		if (decoration.host == null) return decoration.url;
		const source = this.getStoredRemoteSource(decoration);
		return source == null ? null : this.getProxiedUrl(source, 'avatar');
	}

	@bindThis
	private async fetchDecorationData(host: string, endpoint: 'users/show' | 'get-avatar-decorations', body: object): Promise<unknown> {
		try {
			const response = await this.httpRequestService.send(`https://${host}/api/${endpoint}`, {
				method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
			});
			return await response.json();
		} catch {
			// Decorations are optional on a remote profile. Keep the previous equipment on a transient failure.
			return null;
		}
	}

	@bindThis
	public async remoteUserUpdate(user: MiUser): Promise<MiUser['avatarDecorations'] | 'skip' | undefined> {
		const userHost = user.host;
		if (!userHost) return;
		const instance = await this.instancesRepository.findOneBy({ host: userHost });
		if (!['misskey', 'cherrypick', 'sharkey'].includes(<string>instance?.softwareName)) return;

		const redis = this.moduleRef.get<Redis.Redis>(DI.redis, { strict: false });
		const markerKey = `remote-avatar-decoration-request:${user.id}`;
		const marker = randomUUID();
		// Workers may fetch concurrently. Only the most recently started request may apply.
		if (await tryDecorationMarkerCommand(redis.set(markerKey, marker, 'PX', 5 * 60 * 1000)) !== 'OK') return;
		const profile = await this.fetchDecorationData(userHost, 'users/show', { username: user.username });
		if (!profile || typeof profile !== 'object' || !('avatarDecorations' in profile)) return;
		if ('username' in profile && (typeof profile.username !== 'string' || profile.username.toLowerCase() !== user.username.toLowerCase())) return;
		if ('host' in profile && profile.host !== null && (typeof profile.host !== 'string' || profile.host.toLowerCase() !== userHost.toLowerCase())) return;
		const equipment = profile.avatarDecorations;
		if (!Array.isArray(equipment) || !equipment.every(isRemoteDecorationSetting)) return;
		const catalog = equipment.length > 0 ? await this.fetchDecorationData(userHost, 'get-avatar-decorations', {}) : [];
		if (!Array.isArray(catalog)) return;

		// Validate the full response before replacing any previously usable images.
		const pending: {
			avatarDecoration: (typeof equipment)[number];
			data: Pick<MiAvatarDecoration, 'host' | 'remoteId' | 'rawUrl' | 'url' | 'name' | 'description'>;
		}[] = [];
		const wanted = new Set(equipment.map(setting => setting.id));
		const catalogById = new Map<string, (typeof catalog)[number]>();
		for (const item of catalog) {
			if (wanted.delete(item?.id)) catalogById.set(item.id, item);
			if (wanted.size === 0) break;
		}
		for (const avatarDecoration of equipment) {
			const item = catalogById.get(avatarDecoration.id);
			if (!item || !isRemoteDecorationText(item.name, 256) || !isRemoteDecorationText(item.description, 2048)) return;
			const rawUrl = resolveRemoteDecorationUrl(item.url, userHost, this.config.mediaProxy, this.config.url)
				?? resolveRemoteDecorationUrl(avatarDecoration.url, userHost, this.config.mediaProxy, this.config.url);
			if (rawUrl == null) return;
			const url = this.getProxiedUrl(rawUrl, 'avatar');
			// rawUrl is text. Rebuild long signed URLs on read rather than truncate them to the varchar(1024) display column.
			pending.push({ avatarDecoration, data: {
				host: userHost, remoteId: avatarDecoration.id, rawUrl, url: url.length <= 1024 ? url : '',
				name: item.name, description: item.description,
			} });
		}
		const result = await this.avatarDecorationsRepository.manager.transaction(async manager => {
			// Serialize first sightings from different users/workers on this host. HTTP is already complete.
			await manager.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', ['remote-avatar-decoration', userHost]);
			if (await tryDecorationMarkerCommand(redis.get(markerKey)) !== marker) return { changes: [], equipment: undefined };
			const current = await manager.findOne(MiUser, {
				where: { id: user.id, isDeleted: false }, select: { avatarDecorations: true }, lock: { mode: 'pessimistic_write' },
			});
			if (!current) return null;
			const repo = manager.getRepository(MiAvatarDecoration);
			const changes: { type: 'avatarDecorationCreated' | 'avatarDecorationUpdated'; decoration: MiAvatarDecoration }[] = [];
			const avatarDecorations: MiUser['avatarDecorations'] = [];
			for (const { avatarDecoration, data } of pending) {
				const existing = await repo.find({ where: { host: userHost, remoteId: avatarDecoration.id }, order: { id: 'ASC' } });
				// Older concurrent imports may have left several local IDs in use for the same decoration.
				for (const row of existing) {
					if (row.name === data.name && row.description === data.description && row.rawUrl === data.rawUrl && row.url === data.url) continue;
					const updated = { ...data, updatedAt: new Date() };
					await repo.update(row.id, updated);
					changes.push({ type: 'avatarDecorationUpdated', decoration: { ...row, ...updated } });
				}
				const prior = current.avatarDecorations.at(avatarDecorations.length);
				let decoration = existing.find(row => row.id === prior?.id)
					?? existing.find(row => current.avatarDecorations.some(setting => setting.id === row.id)) ?? existing.at(0);
				if (!decoration) {
					decoration = await repo.save({ ...data, id: this.idService.gen() });
					changes.push({ type: 'avatarDecorationCreated', decoration });
				}
				avatarDecorations.push({
					id: decoration.id,
					angle: avatarDecoration.angle ?? 0,
					flipH: avatarDecoration.flipH ?? false,
					offsetX: avatarDecoration.offsetX ?? 0,
					offsetY: avatarDecoration.offsetY ?? 0,
					scale: avatarDecoration.scale ?? 1,
					opacity: avatarDecoration.opacity ?? 1,
				});
			}
			if (isDeepStrictEqual(current.avatarDecorations, avatarDecorations)) return { changes, equipment: undefined };
			const saved = await manager.update(MiUser, user.id, { avatarDecorations });
			return { changes, equipment: saved.affected ? avatarDecorations : 'skip' as const };
		});
		if (!result) return 'skip';
		if (result.changes.length > 0) {
			this.invalidateCaches();
			for (const { type, decoration } of result.changes) this.globalEventService.publishInternalEvent(type, decoration);
		}

		return result.equipment;
	}

	@bindThis
	public async delete(id: MiAvatarDecoration['id'], moderator?: MiUser): Promise<void> {
		const avatarDecoration = await this.avatarDecorationsRepository.findOneByOrFail({ id });

		await this.avatarDecorationsRepository.delete({ id: avatarDecoration.id });
		this.invalidateCaches();
		this.globalEventService.publishInternalEvent('avatarDecorationDeleted', avatarDecoration);

		if (moderator) {
			this.moderationLogService.log(moderator, 'deleteAvatarDecoration', {
				avatarDecorationId: avatarDecoration.id,
				avatarDecoration: avatarDecoration,
			});
		}
	}

	@bindThis
	public async getAll(noCache = false, withRemote = false, remoteOnly = false): Promise<MiAvatarDecoration[]> {
		if (remoteOnly) {
			return this.avatarDecorationsRepository.find({ where: { host: Not(IsNull()) } });
		}
		if (noCache) {
			this.invalidateCaches();
		}

		if (withRemote) {
			return this.cacheWithRemote.fetch(() => this.avatarDecorationsRepository.find());
		} else {
			return this.cache.fetch(() => this.avatarDecorationsRepository.find({
				where: {
					host: IsNull(),
				},
			}));
		}
	}

	@bindThis
	private async fetchRemoteDecorations(id: string): Promise<string | null> {
		const decoration = await this.avatarDecorationsRepository.findOneBy({ id });
		if (decoration == null) return null;
		if (!decoration.host) return null;

		const instance = await this.instancesRepository.findOneBy({ host: decoration.host });
		if (!instance) return null;

		if (!['misskey', 'cherrypick', 'sharkey'].includes(<string>instance.softwareName)) {
			return null;
		}

		const catalog = await this.fetchDecorationData(instance.host, 'get-avatar-decorations', {});
		if (!Array.isArray(catalog)) return null;
		const remoteDecoration = catalog.find(entry => entry?.id === decoration.remoteId);
		return resolveRemoteDecorationUrl(remoteDecoration?.url, instance.host, this.config.mediaProxy, this.config.url);
	}

	@bindThis
	public async getRawUrl(decoration: MiAvatarDecoration): Promise<string | null> {
		if (decoration.host == null) return decoration.rawUrl;
		const stored = this.getStoredRemoteSource(decoration);
		if (stored != null) return stored;

		const remoteUrl = await this.fetchRemoteDecorations(decoration.id);
		if (!remoteUrl) return null;
		// An ordinary profile update may have received a newer signed URL during the catalog request.
		const patch = { rawUrl: remoteUrl, updatedAt: new Date() };
		const saved = await this.avatarDecorationsRepository.update({
			id: decoration.id, rawUrl: decoration.rawUrl ?? IsNull(), url: decoration.url,
		}, patch);
		if (saved.affected) {
			this.publishUpdatedDecoration(decoration, { ...decoration, ...patch });
			return remoteUrl;
		}
		const latest = await this.avatarDecorationsRepository.findOneBy({ id: decoration.id });
		return latest && this.getStoredRemoteSource(latest);
	}

	@bindThis
	public checkDuplicate(url: string, name: string): Promise<boolean> {
		return this.avatarDecorationsRepository.exists({ where: { url, name, host: IsNull() } });
	}

	@bindThis
	public dispose(): void {
		this.redisForSub.off('message', this.onMessage);
		this.redisForSub.off('ready', this.invalidateCaches);
	}

	@bindThis
	public onApplicationShutdown(signal?: string | undefined): void {
		this.dispose();
	}
}
