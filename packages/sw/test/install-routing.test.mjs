/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerStaticRoutes } from '../src/scripts/install-routing.ts';

test('unsupported browsers keep the existing fetch handler', () => {
	registerStaticRoutes({ waitUntil: () => assert.fail('no static routing work expected') });
});

test('navigation and non-asset HTML fetches retain the handler; assets bypass it', async () => {
	let rules;
	let work;
	const event = {
		addRoutes(value) { assert.equal(this, event); rules = value; return Promise.resolve(); },
		waitUntil(value) { work = value; },
	};
	registerStaticRoutes(event);
	await work;
	const matches = (condition, request) => {
		if (condition.or) return condition.or.some(item => matches(item, request));
		if (condition.requestMode) return condition.requestMode === request.mode;
		if (condition.requestDestination) return condition.requestDestination === request.destination;
		return condition.urlPattern.test(request.url);
	};
	const source = (path, mode, destination) => rules.find(rule => matches(rule.condition, {
		url: `https://example.test${path}`, mode, destination,
	})).source;
	assert.equal(source('/settings?a=1', 'navigate', 'document'), 'fetch-event');
	assert.equal(source('/page', 'cors', ''), 'fetch-event');
	assert.equal(source('/api/notes', 'cors', ''), 'fetch-event');
	assert.equal(source('/assets/main.js', 'cors', 'script'), 'network');
	assert.equal(source('/assets/main.css?v=1', 'cors', 'style'), 'network');
	assert.equal(source('/image.png', 'no-cors', 'image'), 'network');
	assert.equal(source('/image/', 'no-cors', 'image'), 'fetch-event');
});

test('a rejected rule set falls back to fetch-event routing', async () => {
	const calls = [];
	let work;
	registerStaticRoutes({
		addRoutes(rules) {
			calls.push(rules);
			return calls.length === 1 ? Promise.reject(new Error('unsupported rules')) : Promise.resolve();
		},
		waitUntil(value) { work = value; },
	});
	await work;
	assert.equal(calls.length, 2);
	assert.equal(calls[1].source, 'fetch-event');
	assert.equal(calls[1].condition.urlPattern.test('https://example.test/anything?x=1'), true);
});

test('registration errors, including synchronous throws, do not reject install', async () => {
	let work;
	let calls = 0;
	registerStaticRoutes({
		addRoutes() { calls++; throw new Error('unavailable'); },
		waitUntil(value) { work = value; },
	});
	await work;
	assert.equal(calls, 2);
});
