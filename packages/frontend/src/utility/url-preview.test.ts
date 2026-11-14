/* SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { transformPlayerUrl } from './url-preview.js';

const state = vi.hoisted(() => ({ autoplayEmbededPlayerOfUrlPreview: true }));
vi.mock('@/preferences.js', () => ({ prefer: { s: state, r: {} } }));
vi.mock('@/instance.js', () => ({ instance: { enableUrlPreview: true } }));
vi.mock('@@/js/config.js', () => ({ hostname: 'hataskey.example' }));

beforeEach(() => { state.autoplayEmbededPlayerOfUrlPreview = true; });

describe('embedded player autoplay preference', () => {
	test.each([true, false])('applies autoplay=%s while preserving other player parameters', (enabled) => {
		state.autoplayEmbededPlayerOfUrlPreview = enabled;
		const result = new URL(transformPlayerUrl('https://www.youtube.com/embed/example?start=30&autoplay=1#chapter'));
		expect(result.searchParams.get('autoplay')).toBe(enabled ? '1' : '0');
		expect(result.searchParams.get('auto_play')).toBe(enabled ? '1' : 'false');
		expect(result.searchParams.get('start')).toBe('30');
		expect(result.hash).toBe('#chapter');
	});

	test.each(['player.twitch.tv', 'clips.twitch.tv'])('preserves the required parent for %s when autoplay is disabled', (host) => {
		state.autoplayEmbededPlayerOfUrlPreview = false;
		const result = new URL(transformPlayerUrl(`https://${host}/?video=123&parent=old.example`));
		expect(result.searchParams.get('autoplay')).toBe('false');
		expect(result.searchParams.get('parent')).toBe('hataskey.example');
		expect(result.searchParams.has('allowfullscreen')).toBe(true);
		expect(result.searchParams.get('video')).toBe('123');
	});

	test('uses the latest saved preference when another player is opened', () => {
		const player = 'https://example.test/embed';
		expect(new URL(transformPlayerUrl(player)).searchParams.get('autoplay')).toBe('1');
		state.autoplayEmbededPlayerOfUrlPreview = false;
		expect(new URL(transformPlayerUrl(player)).searchParams.get('autoplay')).toBe('0');
	});

	test.each(['javascript:alert(1)', 'data:text/html,example'])('rejects unsupported player protocol: %s', (url) => {
		expect(() => transformPlayerUrl(url)).toThrow('Invalid protocol');
	});
});
