/* SPDX-License-Identifier: AGPL-3.0-only */
import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { QueryFailedError } from 'typeorm';
import { ApNoteService } from '@/core/activitypub/models/ApNoteService.js';
import { CustomEmojiService } from '@/core/CustomEmojiService.js';
import { UtilityService } from '@/core/UtilityService.js';
import type { IObject } from '@/core/activitypub/type.js';
import type { MiEmoji } from '@/models/Emoji.js';

vi.mock('@/core/NoteCreateService.js', () => ({ NoteCreateService: class {} }));
vi.mock('@/core/NoteUpdateService.js', () => ({ NoteUpdateService: class {} }));
vi.mock('@/core/PollService.js', () => ({ PollService: class {} }));
vi.mock('@/core/activitypub/models/ApPersonService.js', () => ({ ApPersonService: class {} }));

const host = 'remote.test';
const image = (name: string) => `https://remote.test/${name}.png`;
const tag = (name: string, url = image(name)) => ({ type: 'Emoji', name: `:${name}:`, icon: { url } });
const services: CustomEmojiService[] = [];
afterEach(() => { for (const service of services.splice(0)) service.dispose(); });

function fixture() {
	const rows = new Map<string, MiEmoji>();

	function findRow(name: string, origin: string) {
		const row = rows.get(`${name}@${origin}`);
		if (!row) throw new Error('row not found');
		return row;
	}

	const repo = {
		findBy: vi.fn(async (where: { host: string }) => [...rows.values()].filter(row => row.host === where.host)),
		findOneBy: vi.fn(async ({ name, host }: { name: string; host: string }) => rows.get(`${name}@${host}`) ?? null),
		findOneByOrFail: vi.fn(async ({ name, host }: { name: string; host: string }) => findRow(name, host)),
		insertOne: vi.fn(async (data: MiEmoji) => {
			const key = `${data.name}@${data.host}`;
			if (rows.has(key)) throw new QueryFailedError('INSERT', [], Object.assign(new Error('duplicate'), { code: '23505' }));
			rows.set(key, data);
			return data;
		}),
		update: vi.fn(async ({ name, host, originalUrl }: { name: string; host: string; originalUrl: string }, data: Partial<MiEmoji>) => {
			const row = findRow(name, host);
			if (row.originalUrl !== originalUrl) return { affected: 0 };
			rows.set(`${name}@${host}`, { ...row, ...data });
			return { affected: 1 };
		}),
	};
	const events = new EventEmitter();
	const publishInternalEvent = vi.fn((type, body) => events.emit('message', host, JSON.stringify({ channel: 'internal', message: { type, body } })));
	const worker = () => {
		const service = new CustomEmojiService(
			{} as never, {} as never, repo as never, {} as never, {} as never, {} as never,
			{} as never, {} as never, {} as never,
			{ publishInternalEvent } as never, {} as never, { getLogger: () => ({}) } as never,
			{} as never, { host: 'local.test:8443' } as never, events as never,
		);
		services.push(service);
		return service;
	};
	const customEmojiService = worker();
	const ap: ApNoteService = Object.assign(Object.create(ApNoteService.prototype), {
		utilityService: new UtilityService({} as never, {} as never), idService: { gen: () => 'id' },
		emojisRepository: repo, customEmojiService,
	});
	return { ap, rows, repo, worker, customEmojiService, publishInternalEvent, events };
}

describe('remote note emoji', () => {
	test('retains valid names and selects the first usable icon without altering received tags', async () => {
		const { ap, repo, customEmojiService } = fixture();
		const tags = [
			tag('cat'),
			{ ...tag('+1'), icon: [null, { url: 'data:,invalid' }, { url: image('plus') }] },
			null,
			{ type: 'Emoji', name: ':bad:' },
			{ ...tag('bad'), icon: { url: {} } },
			{ ...tag('invalid'), name: 1 },
			{ ...tag('cat'), icon: { url: image('other') } },
		] as unknown as IObject[];
		const before = structuredClone(tags);
		expect((await ap.extractEmojis(tags, host)).map(emoji => emoji.name)).toEqual(['cat', '+1']);
		expect(repo.insertOne).toHaveBeenCalledTimes(2);
		expect(tags).toEqual(before);
		expect(await customEmojiService.populateEmojis(['cat', '+1'], host)).toEqual({ cat: image('cat'), '+1': image('plus') });
	});

	test('two concurrent first deliveries retain all names and propagate unrelated database errors', async () => {
		const { ap, repo, publishInternalEvent } = fixture();
		const tags = [tag('new'), tag('second')];
		const results = await Promise.all([ap.extractEmojis(tags, host), ap.extractEmojis(tags, host)]);
		expect(results.map(result => result.map(emoji => emoji.name))).toEqual([['new', 'second'], ['new', 'second']]);
		expect(publishInternalEvent).toHaveBeenCalledTimes(2);
		repo.insertOne.mockRejectedValueOnce(new Error('database unavailable'));
		await expect(ap.extractEmojis([tag('other')], host)).rejects.toThrow('database unavailable');
	});

	test('serializes emoji names that also exist on Object.prototype', async () => {
		const { ap, customEmojiService } = fixture();
		await ap.extractEmojis([tag('__proto__'), tag('constructor')], host);
		const result = await customEmojiService.populateEmojis(['__proto__', 'constructor', 'toString'], host);
		expect(JSON.parse(JSON.stringify(result))).toEqual({ ['__proto__']: image('__proto__'), constructor: image('constructor') });
		expect(result.toString).toBeUndefined();
	});

	test('keeps the published copy during metadata refresh and switches images when the source changes', async () => {
		const { ap, rows, customEmojiService } = fixture();
		const [emoji] = await ap.extractEmojis(tag('cat'), host);
		const localCopy = { ...emoji, host: null, originalUrl: image('local-copy') };
		rows.set('cat@null', localCopy);
		rows.set('cat@' + host, { ...emoji, publicUrl: image('cached-cat') });
		const [updated] = await ap.extractEmojis({ ...tag('cat'), id: image('tag-id') }, host);
		expect(updated.uri).toBe(image('tag-id'));
		expect(await customEmojiService.populateEmoji('cat', host)).toBe(image('cached-cat'));
		await ap.extractEmojis(tag('cat', image('new-cat')), host);
		expect(await customEmojiService.populateEmoji('cat', host)).toBe(image('new-cat'));
		expect(rows.get('cat@null')).toBe(localCopy);
	});

	test('a refresh based on an old source cannot overwrite a competing committed image', async () => {
		const { ap, repo, rows, publishInternalEvent } = fixture();
		const [old] = await ap.extractEmojis(tag('cat'), host);
		const competing = image('committed');
		rows.set('cat@' + host, { ...old, originalUrl: competing, publicUrl: competing });
		repo.findBy.mockResolvedValueOnce([old]);
		publishInternalEvent.mockClear();
		const [result] = await ap.extractEmojis(tag('cat', image('other')), host);
		expect(result.publicUrl).toBe(competing);
		expect(publishInternalEvent).not.toHaveBeenCalled();
	});

	test('counts Unicode characters in source URLs, IDs and licenses using database limits', async () => {
		const { ap } = fixture();
		const prefix = 'https://remote.test/';
		const url = prefix + '🌷'.repeat(512 - prefix.length);
		const license = '🌷'.repeat(1024);
		const valid = { ...tag('cat', url), id: url, _misskey_license: { freeText: license } };
		expect(await ap.extractEmojis([valid, tag('too-long', url + 'a')], host)).toMatchObject([{ originalUrl: url, uri: url, license }]);
	});

	test('keeps the actor port throughout registration, note packing and explicit reaction names', async () => {
		const { ap, rows, customEmojiService, repo } = fixture();
		const utility = new UtilityService({} as never, {} as never);
		const origins = ['https://例.test:8443', 'https://例.test:9443', 'https://[2001:db8::1]:8443', 'http://remote.test:443'];
		for (const origin of origins) {
			const actorUri = origin + '/users/alice';
			const objectId = origin + '/notes/one';
			expect(ap.validateNote({ type: 'Note', id: objectId, attributedTo: actorUri }, objectId)).toBeNull();
			const actorHost = utility.punyHost(actorUri);
			const [row] = await ap.extractEmojis(tag('cat', image(actorHost)), actorHost);
			expect(row.host).toBe(actorHost);
			expect(await customEmojiService.populateEmoji('cat', actorHost)).toBe(image(actorHost));
			expect(await customEmojiService.populateEmoji('cat@' + actorHost, null)).toBe(image(actorHost));
		}
		const noteId = 'https://remote.test:8443/notes/one';
		expect(ap.validateNote({ type: 'Note', id: noteId, attributedTo: 'https://remote.test:9443/users/alice' }, noteId)).toBeInstanceOf(Error);
		const legacy = { name: 'cat', host: '', publicUrl: image('wrong') } as MiEmoji;
		rows.set('cat@', legacy);
		repo.findOneBy.mockClear();
		await expect(ap.extractEmojis(tag('cat'), '')).resolves.toEqual([]);
		for (const name of ['cat', 'cat@.', 'cat@local.test:8443', 'cat@invalid:port', 'cat@invalid.example/path']) {
			expect(await customEmojiService.populateEmoji(name, '')).toBeNull();
		}
		expect(repo.findOneBy).not.toHaveBeenCalled();
		expect(rows.get('cat@')).toBe(legacy);
	});

	test('new and updated URLs invalidate every worker, including cached misses and reads crossing the event', async () => {
		const { ap, repo, worker, events } = fixture();
		const reader = worker();
		expect(await reader.populateEmoji('cat', host)).toBeNull();
		await ap.extractEmojis(tag('cat'), host);
		expect(await reader.populateEmoji('cat', host)).toBe(image('cat'));
		const old = await repo.findOneBy({ name: 'cat', host });
		events.emit('ready');
		let finish!: (value: MiEmoji | null) => void;
		repo.findOneBy.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
		const pending = reader.populateEmoji('cat', host);
		await ap.extractEmojis(tag('cat', image('new-cat')), host);
		finish(old);
		await pending;
		expect(await reader.populateEmoji('cat', host)).toBe(image('new-cat'));
	});
});
