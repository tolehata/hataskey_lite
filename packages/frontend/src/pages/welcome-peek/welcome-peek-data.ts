/* SPDX-License-Identifier: AGPL-3.0-only */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Ref } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { WelcomePublicNote } from '@/utility/welcome-public-notes.js';
import { normalizeWelcomeNotes } from '@/utility/welcome-public-notes.js';
import { parseServerMembers, summarizeServerActivity } from '@/utility/welcome-server-activity.js';
import { instance } from '@/instance.js';
import { misskeyApi, misskeyApiGet } from '@/utility/misskey-api.js';

export const PEEK_WINDOW = 6 * 60 * 60 * 1000;
export type WelcomePeekNote = WelcomePublicNote & { repliesCount: number };
export type WelcomePeekMode = 'recent' | 'featured';
type PreviewBatch = { notes: WelcomePeekNote[]; mode: WelcomePeekMode };

function normalizePeekNotes(rows: unknown): WelcomePeekNote[] {
	const normalized = normalizeWelcomeNotes(rows);
	const counts = new Map<string, number>();
	// Match the first accepted row, as the shared normalizer does. An excluded
	// remote/private duplicate must not supply metadata for a public local note.
	for (const raw of rows as unknown[]) {
		if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
		const row = raw as Record<string, unknown>;
		if (typeof row.id !== 'string' || counts.has(row.id) || !normalizeWelcomeNotes([row]).length) continue;
		counts.set(row.id, typeof row.repliesCount === 'number' && Number.isSafeInteger(row.repliesCount) && row.repliesCount >= 0 ? row.repliesCount : 0);
	}
	return normalized.map(note => ({ ...note, repliesCount: counts.get(note.id) ?? 0 }));
}

/** Public preview window, independent of the authenticated visitor's token. */
export function recentWelcomeNotes(rows: unknown, now: number): WelcomePeekNote[] {
	return normalizePeekNotes(rows).filter(note => {
		const created = Date.parse(note.createdAt);
		return Number.isFinite(created) && created >= now - PEEK_WINDOW && created <= now;
	})
		.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/** The original welcome timeline uses notes/featured's reaction/renote ranking. */
export function featuredWelcomeNotes(rows: unknown, now: number): WelcomePeekNote[] {
	return normalizePeekNotes(rows).filter(note => {
		const created = Date.parse(note.createdAt);
		return Number.isFinite(created) && created <= now;
	});
}

export function useWelcomePeekData(flowing: Readonly<Ref<boolean>>) {
	const notes = ref<WelcomePeekNote[]>([]);
	const previewMode = ref<WelcomePeekMode>('recent');
	const pending = ref<PreviewBatch | null>(null);
	const status = ref<'loading' | 'ready' | 'empty' | 'error' | 'disabled'>('loading');
	const enabled = computed(() => instance.policies?.ltlAvailable === true && instance.clientOptions?.showTimelineForVisitor !== false);
	const statsEnabled = computed(() => instance.clientOptions?.showActivitiesForVisitor !== false);
	const activity = ref<ReturnType<typeof summarizeServerActivity>>(null);
	const members = ref<number | null>(null);
	const federation = ref<Misskey.entities.FederationInstance[]>([]);
	let request: AbortController | null = null;
	let disposed = false;
	let timer: number | undefined;

	function publish(batch: PreviewBatch, clearPending = true) {
		const now = Date.now();
		const fresh = batch.notes.filter(note => {
			const created = Date.parse(note.createdAt);
			return Number.isFinite(created) && created <= now && (batch.mode === 'featured' || created >= now - PEEK_WINDOW);
		});
		notes.value = fresh;
		previewMode.value = batch.mode;
		if (clearPending) pending.value = null;
		status.value = fresh.length ? 'ready' : 'empty';
	}

	async function refresh() {
		if (!enabled.value || request || disposed) return;
		const controller = new AbortController();
		request = controller;
		let onAbort: () => void = () => {};
		const aborted = new Promise<never>((_resolve, reject) => {
			onAbort = () => reject(new Error('Preview request aborted'));
			controller.signal.addEventListener('abort', onAbort, { once: true });
		});
		const timeout = window.setTimeout(() => controller.abort(), 20_000);
		try {
			const now = Date.now();
			const response = await Promise.race([
				misskeyApi('notes/local-timeline', { limit: 100, withRenotes: false, sinceDate: now - PEEK_WINDOW }, null, controller.signal),
				aborted,
			]);
			if (disposed || !enabled.value || controller.signal.aborted) return;
			let batch: PreviewBatch = { notes: recentWelcomeNotes(response, Date.now()), mode: 'recent' };
			// Only a successful, empty local timeline may use the legacy welcome
			// feed. Both APIs apply visitor visibility rules; no token is supplied.
			if (!batch.notes.length) {
				const featured = await Promise.race([
					misskeyApi('notes/featured', { limit: 40 }, null, controller.signal),
					aborted,
				]);
				batch = { notes: featuredWelcomeNotes(featured, Date.now()), mode: 'featured' };
			}
			if (disposed || !enabled.value || controller.signal.aborted) return;
			if (flowing.value || !notes.value.length) publish(batch);
			else pending.value = batch;
		} catch {
			if (!disposed && enabled.value && !controller.signal.aborted && !notes.value.length) status.value = 'error';
			// An expired request must leave the loading state too.
			if (!disposed && enabled.value && request === controller && !notes.value.length) status.value = 'error';
		} finally {
			window.clearTimeout(timeout);
			controller.signal.removeEventListener('abort', onAbort);
			if (request === controller) request = null;
		}
	}

	watch(enabled, available => {
		request?.abort(); request = null; pending.value = null; notes.value = [];
		previewMode.value = 'recent';
		status.value = available ? 'loading' : 'disabled';
		if (available) void refresh();
	}, { immediate: true, flush: 'sync' });
	watch(flowing, flowingNow => {
		if (flowingNow && pending.value) { publish(pending.value); pending.value = null; }
	});
	watch(statsEnabled, async (available, _previous, onCleanup) => {
		const controller = new AbortController();
		onCleanup(() => controller.abort());
		activity.value = null; members.value = null;
		if (!available) return;
		await Promise.allSettled([
			misskeyApi('stats', {}, null, controller.signal).then(value => { if (!controller.signal.aborted) members.value = parseServerMembers(value); }),
			misskeyApi('charts/active-users', { span: 'day', limit: 8 }, null, controller.signal).then(value => { if (!controller.signal.aborted) activity.value = summarizeServerActivity(value); }),
		]);
	}, { immediate: true, flush: 'sync' });
	watch(() => instance.federation, async (mode, _previous, onCleanup) => {
		let active = true;
		onCleanup(() => { active = false; });
		federation.value = [];
		if (mode !== 'all') return;
		try {
			const response = await misskeyApiGet('federation/instances', { sort: '+pubSub', limit: 20, blocked: false });
			if (active) federation.value = response;
		} catch { /* The belt is supplementary; login remains available. */ }
	}, { immediate: true, flush: 'sync' });
	onMounted(() => {
		timer = window.setInterval(() => {
			const cutoff = Date.now() - PEEK_WINDOW;
			const expiredRecent = previewMode.value === 'recent' && notes.value.some(note => Date.parse(note.createdAt) < cutoff);
			if (expiredRecent) publish({ notes: notes.value.filter(note => Date.parse(note.createdAt) >= cutoff), mode: 'recent' }, false);
			if (pending.value?.mode === 'recent') pending.value.notes = pending.value.notes.filter(note => Date.parse(note.createdAt) >= cutoff);
			// Expiry may empty a paused preview. Recheck the recent API before
			// requesting featured notes, without replacing a visible paused batch.
			if (!window.document.hidden && (flowing.value || (expiredRecent && !notes.value.length && !pending.value?.notes.length))) void refresh();
		}, 30_000);
	});
	onBeforeUnmount(() => { disposed = true; request?.abort(); window.clearInterval(timer); });
	return { notes, previewMode, status, enabled, statsEnabled, activity, members, federation, refresh };
}
