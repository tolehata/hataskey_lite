/* SPDX-License-Identifier: AGPL-3.0-only */

// @vitest-environment node

import { describe, expect, test } from 'vitest';
import { resolveHighlightSource, resolveHighlightTab } from './timeline-highlight-tabs.js';

describe('resolveHighlightSource', () => {
	test.each([
		['following', 'home'], ['local', 'local'], ['social', 'social'], ['mixed', 'global'],
	])('maps native tab %s to %s', (tab, source) => {
		expect(resolveHighlightSource(tab)).toBe(source);
	});

	test.each(['home', 'global', 'external', 'ohtl', 'oltl', 'ctl', 'trending', 'list', 'antenna', '', 'unknown'])('does not substitute home for %s', tab => {
		expect(resolveHighlightSource(tab)).toBeNull();
	});
});

test('only uses sources still offered by the navigation, in preference order', () => {
	const visible = ['social', 'following', 'trending', 'hatady'];
	expect(resolveHighlightTab('following', 'social', visible)).toBe('following');
	expect(resolveHighlightTab('trending', 'following', visible)).toBe('following');
	expect(resolveHighlightTab('trending', 'local', visible)).toBe('social');
	expect(resolveHighlightTab('local', 'local', ['hatady', 'ohtl'])).toBeNull();
});
