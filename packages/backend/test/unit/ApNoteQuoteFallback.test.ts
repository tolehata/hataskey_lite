/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';
import { ApNoteService } from '@/core/activitypub/models/ApNoteService.js';
import { ApMfmService } from '@/core/activitypub/ApMfmService.js';
import { MfmService } from '@/core/MfmService.js';
import type { MiNote } from '@/models/Note.js';
import type { MiRemoteUser } from '@/models/User.js';
import type { Resolver } from '@/core/activitypub/ApResolverService.js';
import type { IPost } from '@/core/activitypub/type.js';

vi.mock('@/core/NoteCreateService.js', () => ({ NoteCreateService: class {} }));
vi.mock('@/core/NoteUpdateService.js', () => ({ NoteUpdateService: class {} }));
vi.mock('@/core/PollService.js', () => ({ PollService: class {} }));
vi.mock('@/core/activitypub/ApResolverService.js', () => ({ ApResolverService: class {} }));
vi.mock('@/core/activitypub/ApDbResolverService.js', () => ({ ApDbResolverService: class {} }));
vi.mock('@/core/activitypub/ApAudienceService.js', () => ({ ApAudienceService: class {} }));
vi.mock('@/core/activitypub/models/ApPersonService.js', () => ({ ApPersonService: class {} }));
vi.mock('@/core/activitypub/models/ApMentionService.js', () => ({ ApMentionService: class {} }));
vi.mock('@/core/activitypub/models/ApImageService.js', () => ({ ApImageService: class {} }));
vi.mock('@/core/activitypub/models/ApQuestionService.js', () => ({ ApQuestionService: class {} }));
vi.mock('@/core/activitypub/models/ApEventService.js', () => ({ ApEventService: class {} }));

const quoteUri = 'https://remote.test/notes/quoted';
const quoteUrl = 'https://remote.test/@author/quoted';
const quote = { id: 'quoted', userId: 'author', uri: quoteUri, url: quoteUrl } as MiNote;
const actor = { id: 'author', username: 'author', host: 'remote.test', uri: 'https://remote.test/users/author', isSuspended: false } as MiRemoteUser;
const fallback = (url: string) => `<p class="quote-inline">RE: <a href="${url}">${url}</a></p><p>body</p>`;

function fixture() {
	const create = vi.fn(async (_actor: unknown, data: unknown) => data as MiNote);
	const update = vi.fn(async (_actor: unknown, data: unknown) => data as MiNote);
	const resolveNote = vi.fn(async (_uri: string): Promise<MiNote | null> => quote);
	const findOneBy = vi.fn(async (): Promise<MiNote | null> => quote);
	const checkProhibitedWordsContain = vi.fn(() => false);
	const resolvePerson = vi.fn(async () => actor);
	const resolveImage = vi.fn();
	const isMediaSilencedHost = vi.fn(() => false);
	const extractEmojis = vi.fn(async () => [{ name: 'cat' }]);
	const service = Object.assign(Object.create(ApNoteService.prototype), {
		config: { url: 'https://local.test' },
		meta: { mediaSilencedHosts: [] },
		utilityService: { isMediaSilencedHost },
		logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
		notesRepository: { findOneBy },
		apMfmService: new ApMfmService(new MfmService({} as never)),
		apMentionService: { extractApMentionObjects: () => [], extractApMentions: async () => [] },
		apQuestionService: { extractPollFromQuestion: async () => undefined },
		apEventService: { extractEventFromNote: async () => undefined },
		apPersonService: { resolvePerson, fetchPerson: async () => undefined },
		apImageService: { resolveImage },
		apAudienceService: { parseAudience: async () => ({ visibility: 'public', visibleUsers: [] }) },
		noteCreateService: { create, checkProhibitedWordsContain },
		noteUpdateService: { update },
	}) as ApNoteService;
	// Validate only conversion/resolution ordering here; these fixtures do not exercise AP authentication.
	Object.defineProperties(service, {
		validateNote: { value: () => null },
		resolveNote: { value: resolveNote },
		extractEmojis: { value: extractEmojis },
	});
	const resolver = { resolve: async (value: IPost) => value } as unknown as Resolver;
	const note = { id: 'https://remote.test/notes/source', type: 'Note', attributedTo: actor.uri, content: fallback(quoteUrl), quoteUrl: quoteUri } as IPost;
	return { service, create, update, resolveNote, findOneBy, checkProhibitedWordsContain, resolvePerson, resolveImage, resolver, note, isMediaSilencedHost, extractEmojis };
}

describe('remote note emoji on Create and Update', () => {
	test.each([true, false])('applies the same media silence policy to both activities (silenced: %s)', async silenced => {
		const f = fixture();
		f.isMediaSilencedHost.mockReturnValue(silenced);
		await f.service.createNote(f.note, actor, f.resolver);
		await f.service.updateNote(f.note, quote, f.resolver);
		const expected = { apEmojis: silenced ? [] : ['cat'] };
		expect(f.create).toHaveBeenCalledWith(actor, expect.objectContaining(expected), false);
		expect(f.update).toHaveBeenCalledWith(actor, expect.objectContaining(expected), quote, false);
		expect(f.extractEmojis).toHaveBeenCalledTimes(silenced ? 0 : 2);
	});

	test('leaves the note untouched when the emoji repository fails', async () => {
		const f = fixture();
		f.extractEmojis.mockRejectedValue(new Error('database unavailable'));
		await expect(f.service.createNote(f.note, actor, f.resolver)).rejects.toThrow('database unavailable');
		await expect(f.service.updateNote(f.note, quote, f.resolver)).rejects.toThrow('database unavailable');
		expect(f.create).not.toHaveBeenCalled();
		expect(f.update).not.toHaveBeenCalled();
	});

	test('requires the saved note author before processing files or emoji tags', async () => {
		const f = fixture();
		await expect(f.service.updateNote(f.note, { ...quote, userId: 'different-user' }, f.resolver)).rejects.toThrow('stored author');
		expect(f.resolveImage).not.toHaveBeenCalled();
		expect(f.extractEmojis).not.toHaveBeenCalled();
		expect(f.update).not.toHaveBeenCalled();
	});
});

describe('ActivityPub quote conversion preserves retained relationships', () => {
	test('strips a resolved quote URL alias only after the original content gate', async () => {
		const f = fixture();
		await f.service.createNote(f.note, actor, f.resolver);
		expect(f.checkProhibitedWordsContain).toHaveBeenCalledWith(expect.objectContaining({ text: `RE: ${quoteUrl}\n\nbody` }));
		expect(f.create).toHaveBeenCalledWith(actor, expect.objectContaining({ renote: quote, text: 'body' }), false);
	});

	test('keeps the fallback if the quote cannot be resolved permanently', async () => {
		const f = fixture();
		f.resolveNote.mockResolvedValue(null);
		await f.service.createNote(f.note, actor, f.resolver);
		expect(f.create).toHaveBeenCalledWith(actor, expect.objectContaining({ text: `RE: ${quoteUrl}\n\nbody` }), false);
	});

	test('retries temporary failures without creating a note with a lost link', async () => {
		const f = fixture();
		f.resolveNote.mockRejectedValue(new Error('temporary resolution failure'));
		await expect(f.service.createNote(f.note, actor, f.resolver)).rejects.toThrow('quote resolve failed');
		expect(f.create).not.toHaveBeenCalled();
	});

	test('does not strip a fallback for a different successfully resolved quote', async () => {
		const f = fixture();
		const otherUri = 'https://remote.test/notes/other';
		f.note._misskey_quote = otherUri;
		f.resolveNote.mockImplementation(async uri => uri === otherUri ? { id: 'other', uri: otherUri, url: null } as MiNote : quote);
		await f.service.createNote(f.note, actor, f.resolver);
		expect(f.create).toHaveBeenCalledWith(actor, expect.objectContaining({ renote: expect.objectContaining({ id: 'other' }), text: `RE: ${quoteUrl}\n\nbody` }), false);
	});

	test('rejects prohibited original content before resolving the author, files, or quote', async () => {
		const f = fixture();
		f.checkProhibitedWordsContain.mockReturnValue(true);
		await expect(f.service.createNote(f.note, undefined, f.resolver)).rejects.toThrow('Note contains prohibited words');
		expect(f.resolvePerson).not.toHaveBeenCalled();
		expect(f.resolveImage).not.toHaveBeenCalled();
		expect(f.resolveNote).not.toHaveBeenCalled();
	});

	test.each([
		{ renoteId: 'quoted', incomingUri: quoteUri, available: true, expected: 'body' },
		{ renoteId: null, incomingUri: quoteUri, available: true, expected: `RE: ${quoteUrl}\n\nbody` },
		{ renoteId: 'quoted', incomingUri: 'https://remote.test/notes/other', available: true, expected: `RE: ${quoteUrl}\n\nbody` },
		{ renoteId: 'quoted', incomingUri: quoteUri, available: false, expected: `RE: ${quoteUrl}\n\nbody` },
	])('Update retains links unless the saved quote agrees: $renoteId / $incomingUri / $available', async ({ renoteId, incomingUri, available, expected }) => {
		const f = fixture();
		f.note.quoteUrl = incomingUri;
		f.findOneBy.mockResolvedValue(available ? quote : null);
		await f.service.updateNote(f.note, { id: 'target', userId: actor.id, renoteId } as MiNote, f.resolver);
		expect(f.update).toHaveBeenCalledWith(actor, expect.objectContaining({ text: expected }), expect.objectContaining({ id: 'target' }), false);
		expect(f.resolveNote).not.toHaveBeenCalled();
	});

	test('keeps native MFM source unchanged', async () => {
		const f = fixture();
		f.note.source = { mediaType: 'text/x.misskeymarkdown', content: `RE: ${quoteUrl}\nbody` };
		await f.service.createNote(f.note, actor, f.resolver);
		expect(f.create).toHaveBeenCalledWith(actor, expect.objectContaining({ text: `RE: ${quoteUrl}\nbody` }), false);
	});
});
