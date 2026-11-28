/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test } from 'vitest';
import { MfmService } from '@/core/MfmService.js';
import { ApMfmService } from '@/core/activitypub/ApMfmService.js';
import { getQuoteUrls } from '@/misc/ap-quote.js';

const mfmService = new MfmService({} as never);
const apMfmService = new ApMfmService(mfmService);
const url = 'https://example.com/notes/quoted';
const fallback = `<p class="quote-inline">RE: <a href="${url}">${url}</a></p>`;

describe('outgoing ActivityPub HTML with upstream MFM', () => {
	test('retains a custom shortcode, including +, next to Japanese text', () => {
		const note = { text: '旗:+1:旗', mentionedRemoteUsers: '[]' };
		const { content, noMisskeyContent } = apMfmService.getNoteHtml(note);
		expect(noMisskeyContent).toBe(true);
		expect(content).toBe('<p>旗\u200B:+1:\u200B旗</p>');
	});

	test.each(['検索', 'search'])('serializes the %s search node with its source text', marker => {
		const { content, noMisskeyContent } = apMfmService.getNoteHtml({ text: `宴 ${marker}`, mentionedRemoteUsers: '[]' });
		expect(noMisskeyContent).toBe(false);
		expect(content).toContain(`>宴 ${marker}</a>`);
	});

	test('transmits the former Korean marker as ordinary text', () => {
		expect(apMfmService.getNoteHtml({ text: '宴 [검색]', mentionedRemoteUsers: '[]' })).toEqual({
			content: '<p>宴 [검색]</p>',
			noMisskeyContent: true,
		});
	});
});

describe('retained ActivityPub quote fallbacks', () => {
	test('removes only a redundant fallback whose href matches the retained quote', () => {
		expect(mfmService.fromHtml(`${fallback}<p>body</p>`, { quoteUrls: [url] })).toBe('body');
	});

	test.each([
		{ quoteUrls: undefined },
		{ quoteUrls: [] },
		{ quoteUrls: ['https://example.com/notes/other'] },
	])('preserves unresolved or mismatched fallbacks: $quoteUrls', ({ quoteUrls }) => {
		expect(mfmService.fromHtml(`${fallback}<p>body</p>`, { quoteUrls })).toBe(`RE: ${url}\n\nbody`);
	});

	test('recognizes Mastodon links with invisible and ellipsis spans', () => {
		const quoted = 'https://mstdn.virtecam.net/@YTJVDCM/117512985585506708';
		const html = '<p class="quote-inline">RE: <a href="https://mstdn.virtecam.net/@YTJVDCM/117512985585506708" target="_blank" rel="nofollow noopener" translate="no"><span class="invisible">https://</span><span class="ellipsis">mstdn.virtecam.net/@YTJVDCM/11</span><span class="invisible">7512985585506708</span></a></p><p>body</p>';
		expect(mfmService.fromHtml(html, { quoteUrls: [quoted] })).toBe('body');
	});

	test.each([
		`<p class="quote-inline">RE: <a href="${url}">a meaningful title</a></p>`,
		`<p class="quote-inline">RE: <a href="${url}">${url}</a> extra text</p>`,
		`<p class="quote-inline">RE: <a href="https://example.com/other">${url}</a></p>`,
		`<p class="quote-inline">RE: <a href="${url}">${url}</a><a href="${url}">${url}</a></p>`,
		`<p class="quote-inline">RE: <a href="${url}">${url}</a><img src="https://example.com/image" alt="image"></p>`,
		`<p class="quote-inline">RE: <a href="${url}"><strong>${url}</strong></a></p>`,
		`<p class="quote-inline">RE: <a href="${url}"></a></p>`,
		`<blockquote>${fallback}</blockquote>`,
		`<p class="not-quote-inline">RE: <a href="${url}">${url}</a></p>`,
	])('keeps additional, nested, or mismatched content: %s', html => {
		expect(mfmService.fromHtml(html, { quoteUrls: [url] })).toBe(mfmService.fromHtml(html));
	});

	test('removes at most one redundant block', () => {
		expect(mfmService.fromHtml(`${fallback}${fallback}<p>body</p>`, { quoteUrls: [url] })).toBe(`RE: ${url}\n\nbody`);
	});

	test('keeps hashtags, ruby, and profile/chat links when only tag metadata is supplied', () => {
		const html = `${fallback}<p><a href="https://example.com/tags/tag">#tag</a> <ruby>旗<rt>はた</rt></ruby></p>`;
		expect(apMfmService.htmlToMfm(html, { tag: [{ type: 'Hashtag', name: '#tag' }] })).toBe(`RE: ${url}\n\n#tag $[ruby 旗 はた]`);
	});

	test('derives aliases from the retained note without inventing a local alias for a remote note', () => {
		expect(getQuoteUrls({ id: 'quoted', uri: null, url: null }, 'https://local.test')).toEqual(['https://local.test/notes/quoted']);
		expect(getQuoteUrls({ id: 'remote', uri: url, url: 'https://example.com/@author/quoted' }, 'https://local.test')).toEqual([url, 'https://example.com/@author/quoted']);
	});
});
