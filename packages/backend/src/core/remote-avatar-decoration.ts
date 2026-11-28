/* SPDX-License-Identifier: AGPL-3.0-only */

/** Only unwrap image requests in the format emitted by a known Misskey-compatible proxy. */
export function resolveRemoteDecorationUrl(value: unknown, host: string, mediaProxy: string, localUrl: string): string | null {
	if (typeof value !== 'string' || !value.trim()) return null;
	const remoteOrigin = `https://${host}`;
	const proxies = [`${remoteOrigin}/proxy`, mediaProxy, `${localUrl}/proxy`];
	let source = value;
	for (let depth = 0; depth <= 4; depth++) {
		if (!source.trim() || source.includes('\0') || source.includes('\\') || /^[?#]/.test(source.trim())) return null;
		const url = URL.parse(source, remoteOrigin);
		if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
		const endpoint = url.origin + url.pathname;
		const suffix = /\/(avatar|image|static|preview)\.webp$/.exec(endpoint);
		if (!suffix || !proxies.includes(endpoint.slice(0, -suffix[0].length))) return url.href;
		// Extra parameters can make a signed URL a different resource. Preserve the complete URL.
		const params = url.searchParams;
		if ([...params].some(([key, param]) => key !== 'url' && (!['avatar', 'static', 'fallback', 'preview'].includes(key) || param !== '1'))) return url.href;
		const targets = params.getAll('url');
		if (targets.length !== 1) return null;
		source = targets[0];
	}
	return null;
}

type RemoteDecorationSetting = {
	id: string;
	url?: unknown;
	angle?: number;
	flipH?: boolean;
	offsetX?: number;
	offsetY?: number;
	scale?: number;
	opacity?: number;
};

export function isRemoteDecorationText(value: unknown, limit: number): value is string {
	return typeof value === 'string' && !value.includes('\0')
		&& (value.length <= limit || (value.length <= 2 * limit && Array.from(value).length <= limit));
}

export function isRemoteDecorationSetting(value: unknown): value is RemoteDecorationSetting {
	if (!value || typeof value !== 'object') return false;
	const setting = value as Record<string, unknown>;
	return isRemoteDecorationText(setting.id, 32) && setting.id.length > 0
		&& (setting.flipH == null || typeof setting.flipH === 'boolean')
		&& ['angle', 'offsetX', 'offsetY', 'scale', 'opacity'].every(key => setting[key] == null || Number.isFinite(setting[key]));
}
