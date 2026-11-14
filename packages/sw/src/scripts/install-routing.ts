/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export function registerStaticRoutes(event: Pick<ExtendableEvent, 'waitUntil'>): void {
	if (!('addRoutes' in event) || typeof event.addRoutes !== 'function' || typeof URLPattern === 'undefined') return;
	const addRoutes = (rules: unknown) => (event.addRoutes as (rules: unknown) => Promise<void>).call(event, rules);
	const anyUrl = new URLPattern({});

	// A registered rule opts out of ServiceWorkerAutoPreload. Keep non-asset
	// requests in the existing handler, including fetch() with Accept: text/html.
	// https://issues.chromium.org/issues/466790291
	event.waitUntil(Promise.resolve().then(() => addRoutes([
		{ condition: { requestMode: 'navigate' }, source: 'fetch-event' },
		{ condition: { urlPattern: new URLPattern({ pathname: '*/', search: '' }) }, source: 'fetch-event' },
		{
			condition: {
				or: ['script', 'style', 'image', 'font', 'audio', 'video', 'track'].map(requestDestination => ({ requestDestination })),
			},
			source: 'network',
		},
		{ condition: { urlPattern: anyUrl }, source: 'fetch-event' },
	])).catch(() => addRoutes({
		condition: { urlPattern: anyUrl },
		source: 'fetch-event',
	})).catch(() => {
		// Static routing is optional; registration failure must not prevent install.
	}));
}
