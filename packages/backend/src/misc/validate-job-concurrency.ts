/* SPDX-License-Identifier: AGPL-3.0-only */

export function validateJobConcurrency(key: string, value: unknown): number | undefined {
	if (value == null) return undefined;
	// BullMQ rejects concurrency below 1; report the config key before starting workers.
	if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) {
		throw new Error(`${key}=${JSON.stringify(value)} is invalid. It must be a finite number greater than or equal to 1.`);
	}
	return value;
}
