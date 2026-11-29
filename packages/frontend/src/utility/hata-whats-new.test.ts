/* SPDX-License-Identifier: AGPL-3.0-only */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { getHataWhatsNewDisplayVersion, getHataWhatsNewStories, HATA_WHATS_NEW } from './hata-whats-new.js';
import { FILM_RELEASE } from '@/components/hata-whats-new/film/scenes/login.js';

const root = path.resolve(process.cwd(), '../..');
const ids = ['release-film', 'release-notes'];
describe('approved release stories', () => {
	test('the displayed-version gate stays aligned with the package and release metadata', () => {
		const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
		expect(HATA_WHATS_NEW.version).toBe(pkg.version);
		expect(HATA_WHATS_NEW.version).toBe('2026.11.0-lite.14.0b');
		const version = getHataWhatsNewDisplayVersion(pkg.version);
		expect(version).toBe('lite-14.0b');
		const changelog = fs.readFileSync(path.join(root, 'HATA-CHANGELOG.md'), 'utf8');
		expect(changelog.indexOf('## lite-14.0b\n')).toBeGreaterThan(0);
		expect(changelog.indexOf('## lite-14.0b\n')).toBeLessThan(changelog.indexOf('## lite-13.2b\n'));
		expect(changelog.indexOf('## lite-13.2b\n')).toBeLessThan(changelog.indexOf('## hata-13.0\n'));
		// The release notes link opens this version's heading (GitHub drops the dots from the anchor), and the film shows the same number.
		const notes = HATA_WHATS_NEW.groups.flatMap(group => group.cards).find(card => card.id === 'release-notes');
		expect(notes?.link?.url).toBe(`https://github.com/tolehata/hataskey_lite/blob/master/HATA-CHANGELOG.md#${version.replaceAll('.', '')}`);
		expect(`lite-${FILM_RELEASE}`).toBe(version);
		expect(changelog.indexOf('## hata-13.0\n')).toBeGreaterThan(0);
		// hataskey Lite keeps only its own releases; the history before Lite lives in the original repository.
		expect(changelog).toContain('https://github.com/tolehata/hataskey/blob/master/HATA-CHANGELOG.md');
		expect(changelog).not.toContain('（未リリース）');
		expect(/^## ((?:hata|lite)-[\d.]+[a-z]?)$/mu.exec(changelog)?.[1]).toBe(version);
		expect(getHataWhatsNewDisplayVersion('development')).toBe('development');
		expect(getHataWhatsNewDisplayVersion('2026.10.1-hata.13.0')).toBe('hata-13.0');
		expect(getHataWhatsNewDisplayVersion('2026.10.1-lite.13.3')).toBe('lite-13.3');
	});
	test('the notice opens on the release film and ends on the release notes', () => {
		const stories = getHataWhatsNewStories();
		expect(stories).toHaveLength(2);
		expect(stories.map(story => story.id)).toEqual(ids);
		expect(stories.map(story => story.cards.length)).toEqual([1, 1]);
		expect(stories[0].feature).toBe('release-film');
		// 映像のページには小見出し（ラベル）を出さない。版の数字は映像の中だけで、モーダルの文字には出さない
		expect(stories[0].label).toBe('');
		const release = /\d+\.\d+/u;
		expect(release.test('14.0b')).toBe(true);
		expect(release.test(JSON.stringify(HATA_WHATS_NEW.groups))).toBe(false);
		expect(stories[0].title).toBe('Hataskey Liteで');
		expect(stories[0].rotating).toEqual(['ノートを書く', '話題の流れを追う', '絵文字で伝える', 'あなたらしく過ごす']);
		expect(stories[1].feature).toBeUndefined();
		expect(stories[1].title).toBe('詳しくはリリースノートをご確認ください');
	});

	test('the film page describes only what Hataskey Lite has', () => {
		const removed = /Hatask(?!ey)|HataFeed|Hatady|HataGoes|読書|作業を記録|毎日を見守る/u;
		expect(removed.test('Hatask')).toBe(true);
		expect(removed.test(JSON.stringify(HATA_WHATS_NEW.groups))).toBe(false);
	});

	test('the final page links to this fork’s release notes', () => {
		const cards = HATA_WHATS_NEW.groups.flatMap(group => group.cards);
		expect(cards.map(card => card.id)).toEqual(ids);
		expect(cards[1].link).toEqual({ label: 'リリースノートを開く', url: 'https://github.com/tolehata/hataskey_lite/blob/master/HATA-CHANGELOG.md#lite-140b' });
	});

	test('release copy contains no implementation paths or internal storage and API terminology', () => {
		const implementationTerms = /Registry|API|localStorage|packages\/|マイグレーション|\/home\//u;
		expect(implementationTerms.test('packages/frontend/API')).toBe(true);
		expect(implementationTerms.test(JSON.stringify(HATA_WHATS_NEW.groups))).toBe(false);
	});
});
