/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, it, vi } from 'vitest';
import { LocaleInliner } from '../../frontend-builder/locale-inliner.js';
import { collectModifications } from '../../frontend-builder/locale-inliner/collect-modifications.js';
import { blankLogger } from '../../frontend-builder/logger.js';

function fixture() {
	const logger = { ...blankLogger, error: vi.fn() };
	const inliner = new LocaleInliner({
		outputDir: '.', scriptsDir: 'scripts', i18nFile: 'src/i18n.ts', logger,
		manifest: { 'src/i18n.ts': { file: 'scripts/i18n.js' } },
	});
	return { logger, inliner };
}

describe('locale inliner parser compatibility', () => {
	it.each(['', ', { cache: "default" }'])('recognizes locale fetch and chunk literals with options %s', options => {
		const { logger, inliner } = fixture();
		const source = 'export const chunk = "scripts/child.js"; export const locale = await window.fetch(`/assets/locales/${lang}.${version}.json`' + options + ').then(res => res.json());';
		const modifications = collectModifications(source, 'entry.js', logger, inliner);
		const chunk = modifications.find(item => item.type === 'locale-name');
		const locale = modifications.find(item => item.type === 'locale-json');
		expect(chunk).toBeDefined();
		expect(source.slice(chunk!.begin, chunk!.end)).toBe('scripts');
		expect(locale).toBeDefined();
		expect(source.slice(locale!.begin, locale!.end)).toBe('await window.fetch(`/assets/locales/${lang}.${version}.json`' + options + ').then(res => res.json())');
		expect(logger.error).not.toHaveBeenCalled();
	});

	it('inlines the new preference label and removes its i18n import', () => {
		const { logger, inliner } = fixture();
		const source = 'import { i18n } from "./i18n.js"; export const label = i18n.ts._settings.autoplayEmbededPlayerOfUrlPreview;';
		const modifications = collectModifications(source, 'entry.js', logger, inliner);
		expect(modifications).toEqual(expect.arrayContaining([
			expect.objectContaining({ type: 'localized', localizationKey: ['_settings', 'autoplayEmbededPlayerOfUrlPreview'] }),
			expect.objectContaining({ type: 'delete', begin: 0 }),
		]));
		expect(logger.error).not.toHaveBeenCalled();
	});

	it('reports invalid JavaScript instead of treating it as a successfully parsed chunk', () => {
		const { logger, inliner } = fixture();
		expect(collectModifications('export const = ;', 'entry.js', logger, inliner)).toEqual([]);
		expect(logger.error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('Failed to parse source code'));
	});
});
