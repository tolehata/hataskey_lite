/* SPDX-License-Identifier: AGPL-3.0-only */

/** An emoji is identified by the same host (including port) as its remote actor. */
export function normalizeEmojiHost(value: string | null | undefined): string | null {
	if (!value || value === '.' || value.endsWith(':') || /[/\\?#@%\s\p{Cc}]/u.test(value)) return null;
	const address = URL.parse(`https://${value}`);
	if (!address || address.hostname === '.') return null;
	// The actor's URI can use HTTP or HTTPS. Keep a port explicit in its stored host
	// even when that port would be the default of the scheme used above for parsing.
	const port = /:(\d+)$/.exec(value)?.[1];
	const host = port == null ? address.hostname : `${address.hostname}:${Number(port)}`;
	return host.length <= 128 ? host : null;
}
