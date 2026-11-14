/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test } from 'vitest';
import { validateJobConcurrency } from '@/misc/validate-job-concurrency.js';

describe('job concurrency configuration', () => {
	test.each([null, undefined])('keeps the worker default for %s', value => {
		expect(validateJobConcurrency('inboxJobConcurrency', value)).toBeUndefined();
	});

	test.each([1, 1.5, 64])('accepts BullMQ concurrency %s', value => {
		expect(validateJobConcurrency('inboxJobConcurrency', value)).toBe(value);
	});

	test.each([0, -1, 0.5, Infinity, -Infinity, NaN, '4', true, {}])('rejects invalid concurrency %s with the setting name', value => {
		expect(() => validateJobConcurrency('deliverJobConcurrency', value)).toThrow('deliverJobConcurrency=');
	});
});
