<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<component :is="prefer.s.enablePullToRefresh && pullToRefresh ? MkPullToRefresh : 'div'" ref="shellEl" :refresher="reload">
	<MkLoading v-if="paginator.fetching.value"/>

	<MkError v-else-if="paginator.error.value" @retry="paginator.init()"/>

	<div v-else-if="displayNotifications.length === 0" key="_empty_">
		<slot name="empty"><MkResult type="empty" :text="i18n.ts.noNotifications"/></slot>
	</div>

	<div v-else ref="rootEl">
		<component
			:is="prefer.s.animation ? TransitionGroup : 'div'" :class="[$style.notifications]"
			:enterActiveClass="$style.transition_x_enterActive"
			:leaveActiveClass="$style.transition_x_leaveActive"
			:enterFromClass="$style.transition_x_enterFrom"
			:leaveToClass="$style.transition_x_leaveTo"
			:moveClass="$style.transition_x_move"
			tag="div"
		>
			<div v-for="(notification, i) in displayNotifications" :key="notification.id" :data-scroll-anchor="notification.id" :class="$style.item">
				<div v-if="i > 0 && isSeparatorNeeded(displayNotifications[i - 1].createdAt, notification.createdAt)" :class="$style.date" data-notification-date-separator>
					<span><i class="ti ti-chevron-up"></i> {{ getSeparatorInfo(displayNotifications[i - 1].createdAt, notification.createdAt)?.prevText }}</span>
					<span style="height: 1em; width: 1px; background: var(--MI_THEME-divider);"></span>
					<span>{{ getSeparatorInfo(displayNotifications[i - 1].createdAt, notification.createdAt)?.nextText }} <i class="ti ti-chevron-down"></i></span>
				</div>
				<MkNote v-if="['reply', 'quote', 'mention'].includes(notification.type) && 'note' in notification" :class="$style.content" :note="notification.note" :withHardMute="true" :notification="true"/>
				<XNotification v-else :class="$style.content" :notification="notification" :withTime="true" :full="true"/>
			</div>
		</component>
		<button v-show="paginator.canFetchOlder.value" key="_more_" v-appear="prefer.s.enableInfiniteScroll ? paginator.fetchOlder : null" :disabled="paginator.fetchingOlder.value" class="_button" :class="$style.more" @click="paginator.fetchOlder">
			<div v-if="!paginator.fetchingOlder.value">{{ i18n.ts.loadMore }}</div>
			<MkLoading v-else/>
		</button>
	</div>
</component>
</template>

<script lang="ts" setup>
import { onUnmounted, onMounted, computed, ref, useTemplateRef, TransitionGroup, markRaw, watch } from 'vue';
import * as Misskey from 'cherrypick-js';
import { notificationTypes } from 'cherrypick-js';
import { useInterval } from '@@/js/use-interval.js';
import { useDocumentVisibility } from '@@/js/use-document-visibility.js';
import { getScrollContainer, scrollToTop } from '@@/js/scroll.js';
import XNotification from '@/components/MkNotification.vue';
import MkNote from '@/components/MkNote.vue';
import { useStream } from '@/stream.js';
import { i18n } from '@/i18n.js';
import MkPullToRefresh from '@/components/MkPullToRefresh.vue';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { isSeparatorNeeded, getSeparatorInfo } from '@/utility/timeline-date-separate.js';
import { Paginator } from '@/utility/paginator.js';
import { globalEvents } from '@/events.js';
import { $i } from '@/i.js';
import { miLocalStorage } from '@/local-storage.js';
import { isNotificationFromBot, NOTIFICATION_FILTER_POLICY_NOTICE } from '@/utility/notification-filter.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { refreshNotificationUnreadState } from '@/utility/notification-unread-sync.js';

const props = withDefaults(defineProps<{
	excludeTypes?: typeof notificationTypes[number][] | null;
	excludeBots?: boolean;
	active?: boolean;
	notUseGrouped?: boolean;
	showFilterPolicyNotice?: boolean;
	pullToRefresh?: boolean;
}>(), {
	// 旗鯖fork: ウィジェットとデッキのカラムは active を渡さない。省略された真偽値の props を
	// Vue は false にするので、既定値がないと「非アクティブ」として既読にしなくなる。
	active: true,
	pullToRefresh: true,
});

const rootEl = useTemplateRef('rootEl');
const paginator = prefer.s.useGroupedNotifications && !props.notUseGrouped ? markRaw(new Paginator('i/notifications-grouped', {
	limit: 20,
	computedParams: computed(() => ({
		markAsRead: false,
		excludeTypes: props.excludeTypes ?? undefined,
		excludeBots: props.excludeBots || undefined,
	})),
})) : markRaw(new Paginator('i/notifications', {
	limit: 20,
	computedParams: computed(() => ({
		markAsRead: false,
		excludeTypes: props.excludeTypes ?? undefined,
		excludeBots: props.excludeBots || undefined,
	})),
}));

const filterPolicyNotice = ref<Misskey.entities.Notification | null>(null);
const invalidatedIds = ref(new Set<string>());

function invalidated(notification: Misskey.entities.Notification): boolean {
	if (invalidatedIds.value.has(notification.id)) return true;
	return 'notificationIds' in notification && Array.isArray(notification.notificationIds) && notification.notificationIds.some(id => invalidatedIds.value.has(id));
}

const displayNotifications = computed(() => {
	const sourceNotifications = (paginator.items.value as Misskey.entities.Notification[])
		.filter(notification => !invalidated(notification) && matchesView(notification));
	return filterPolicyNotice.value == null ? sourceNotifications : [filterPolicyNotice.value, ...sourceNotifications];
});

type RemovedPosition = { queue: boolean; index: number; beforeId?: string; afterId?: string };
const removedPositions = new Map<string, RemovedPosition>();
const changeGenerations = new Map<string, number>();
const pendingListReconcileIds = new Set<string>();
let listGeneration = 0;

// 旗鯖fork: 一覧が画面に出ているあいだは、届いている通知をすべて既読にする（本家と同じ）。
// 以前は画面に映った行だけを1件ずつ既読にしていたため、スクロールしなかった通知や、
// タブ・種類フィルタ・Bot除外で隠れた通知が「すべて既読」以外では既読にならず、
// サイドメニューと下部ナビの未読バッジが増え続けていた。
const shellEl = useTemplateRef('shellEl');
let shellObserver: IntersectionObserver | null = null;
// IntersectionObserver が使えない環境では、表示中として扱う。
const shellOnScreen = ref(typeof IntersectionObserver === 'undefined');
let markAllReadRunning = false;
let markAllReadRequests = 0;

function shellElement(): Element | null {
	const shell: unknown = shellEl.value;
	if (shell instanceof Element) return shell;
	const el = (shell as { $el?: unknown } | null)?.$el;
	return el instanceof Element ? el : null;
}

function hasUnreadNotifications(): boolean {
	return $i != null && ($i.hasUnreadNotification || $i.unreadNotificationsCount > 0);
}

/** 読み込めた一覧が、いま実際に見えているか（デッキの裏のタブ・非表示のページ・非アクティブを除く）。 */
function isListShown(): boolean {
	return !disposed && props.active !== false && window.document.visibilityState === 'visible' && shellOnScreen.value
		&& shellElement()?.isConnected === true && !paginator.fetching.value && !paginator.error.value;
}

async function markAllReadWhileShown() {
	// 送信中に届いた通知は、送信が終わってからもう一度まとめて既読にする。
	markAllReadRequests++;
	if (markAllReadRunning) return;
	markAllReadRunning = true;
	try {
		let handled = 0;
		while (handled !== markAllReadRequests) {
			handled = markAllReadRequests;
			const ownerId = $i?.id;
			if (ownerId == null || !hasUnreadNotifications() || !isListShown()) return;
			try {
				await misskeyApi('notifications/mark-all-as-read', {});
			} catch {
				// 失敗したら既読にしない。次に表示されたときか、次の通知で取り直す。
				return;
			}
			await refreshNotificationUnreadState(ownerId);
		}
	} finally {
		markAllReadRunning = false;
	}
}

const MIN_POLLING_INTERVAL = 1000 * 10;
const POLLING_INTERVAL =
	prefer.s.pollingInterval === 1 ? MIN_POLLING_INTERVAL * 1.5 * 1.5 :
	prefer.s.pollingInterval === 2 ? MIN_POLLING_INTERVAL * 1.5 :
	prefer.s.pollingInterval === 3 ? MIN_POLLING_INTERVAL :
	MIN_POLLING_INTERVAL;

if (!store.s.realtimeMode) {
	useInterval(async () => {
		paginator.fetchNewer({
			toQueue: false,
		});
	}, POLLING_INTERVAL, {
		immediate: false,
		afterMounted: true,
	});
}

function isTop() {
	if (scrollContainer == null) return true;
	if (rootEl.value == null) return true;
	const scrollTop = scrollContainer.scrollTop;
	const tlTop = rootEl.value.offsetTop - scrollContainer.offsetTop;
	return scrollTop <= tlTop;
}

function releaseQueue() {
	paginator.releaseQueue();
	if (rootEl.value != null) scrollToTop(rootEl.value);
}

let scrollContainer: HTMLElement | null = null;

function onScrollContainerScroll() {
	if (isTop()) {
		paginator.releaseQueue();
	}
}

watch(rootEl, (el) => {
	if (el && scrollContainer == null) {
		scrollContainer = getScrollContainer(el);
		if (scrollContainer == null) return;
		scrollContainer.addEventListener('scroll', onScrollContainerScroll, { passive: true }); // ほんとはscrollendにしたいけどiosが非対応
	}
}, { immediate: true });

const visibility = useDocumentVisibility();
let isPausingUpdate = false;

watch(visibility, () => {
	if (visibility.value === 'hidden') {
		isPausingUpdate = true;
	} else { // 'visible'
		isPausingUpdate = false;
		if (isTop()) {
			releaseQueue();
		}
	}
});

function matchesView(notification: Misskey.entities.Notification): boolean {
	if (props.excludeTypes?.includes(notification.type as typeof notificationTypes[number])) return false;
	return !props.excludeBots || !isNotificationFromBot(notification);
}

function onNotification(notification: Misskey.entities.Notification) {
	if (matchesView(notification)) {
		if (isTop() && !isPausingUpdate) {
			paginator.prepend(notification);
		} else {
			paginator.enqueue(notification);
		}
	}
}

function withinLoadedBoundary(notification: Misskey.entities.Notification): boolean {
	const loaded = paginator.items.value as Misskey.entities.Notification[];
	if (loaded.length === 0) return false;
	const times = loaded.map(item => Date.parse(item.createdAt));
	const stamp = Date.parse(notification.createdAt);
	return stamp <= Math.max(...times) && stamp >= Math.min(...times);
}

function rememberRemoval(id: string) {
	const loaded = paginator.items.value as Misskey.entities.Notification[];
	const queued = paginator.queuedAheadItems.value;
	const queueIndex = queued.findIndex(item => item.id === id);
	const queue = queueIndex >= 0;
	const items = queue ? queued : loaded;
	const index = queue ? queueIndex : loaded.findIndex(item => item.id === id);
	if (index < 0) return;
	removedPositions.delete(id);
	removedPositions.set(id, { queue, index, beforeId: items[index - 1]?.id, afterId: items[index + 1]?.id });
	if (removedPositions.size > 256) removedPositions.delete(removedPositions.keys().next().value!);
}

function restorePosition(notification: Misskey.entities.Notification, position: RemovedPosition) {
	const items = position.queue ? paginator.queuedAheadItems.value : paginator.items.value;
	const before = items.findIndex(item => item.id === position.beforeId);
	const after = items.findIndex(item => item.id === position.afterId);
	const index = before >= 0 ? before + 1 : after >= 0 ? after : position.index;
	paginator.insertItemAt(notification as never, index, position.queue);
}

async function onNotificationChanged(event: { ids: string[] }) {
	const ids = [...new Set(event.ids)];
	invalidatedIds.value = new Set([...invalidatedIds.value, ...ids]);
	const generation = listGeneration;
	const versions = new Map(ids.map(id => {
		const next = (changeGenerations.get(id) ?? 0) + 1;
		changeGenerations.set(id, next);
		return [id, next];
	}));
	if (paginator.fetching.value || paginator.fetchingOlder.value || paginator.fetchingNewer.value) {
		for (const id of ids) pendingListReconcileIds.add(id);
	}
	for (let index = 0; index < ids.length; index += 100) {
		const batch = ids.slice(index, index + 100);
		let fetched: Misskey.entities.Notification[];
		try { fetched = await misskeyApi('notifications/show', { notificationIds: batch }); } catch {
			window.setTimeout(() => { if (!disposed) void onNotificationChanged({ ids: batch }); }, 1000);
			continue;
		}
		const byId = new Map(fetched.map(item => [item.id, item]));
		for (const id of batch) {
			if (generation !== listGeneration || versions.get(id) !== changeGenerations.get(id)) continue;
			const current = byId.get(id);
			const wasLoaded = (paginator.items.value as Misskey.entities.Notification[]).some(item => item.id === id)
				|| paginator.queuedAheadItems.value.some(item => item.id === id);
			if (current == null || !matchesView(current)) {
				rememberRemoval(id);
				paginator.removeItem(id);
				if (!pendingListReconcileIds.has(id)) {
					const next = new Set(invalidatedIds.value); next.delete(id); invalidatedIds.value = next;
				}
				continue;
			}
			if (wasLoaded) {
				paginator.updateItem(id, () => current as never);
				if (!pendingListReconcileIds.has(id)) {
					const next = new Set(invalidatedIds.value); next.delete(id); invalidatedIds.value = next;
				}
				continue;
			}
			const removed = removedPositions.get(id);
			if (removed != null) {
				restorePosition(current, removed);
				removedPositions.delete(id);
				if (!pendingListReconcileIds.has(id)) {
					const next = new Set(invalidatedIds.value); next.delete(id); invalidatedIds.value = next;
				}
				continue;
			}
			if (!withinLoadedBoundary(current)) {
				if (!pendingListReconcileIds.has(id)) { const next = new Set(invalidatedIds.value); next.delete(id); invalidatedIds.value = next; }
				continue;
			}
			const loaded = paginator.items.value as Misskey.entities.Notification[];
			const index = loaded.findIndex(item => Date.parse(item.createdAt) < Date.parse(current.createdAt));
			paginator.insertItemAt(current as never, index < 0 ? loaded.length : index);
			if (!pendingListReconcileIds.has(id)) { const next = new Set(invalidatedIds.value); next.delete(id); invalidatedIds.value = next; }
		}
	}
}

function reload() {
	listGeneration++;
	removedPositions.clear();
	pendingListReconcileIds.clear();
	invalidatedIds.value = new Set();
	return paginator.reload();
}

function reconcileAfterListFetch() {
	if (paginator.fetching.value || paginator.fetchingOlder.value || paginator.fetchingNewer.value || pendingListReconcileIds.size === 0) return;
	const ids = [...pendingListReconcileIds];
	pendingListReconcileIds.clear();
	void onNotificationChanged({ ids });
}

let connection: Misskey.IChannelConnection<Misskey.Channels['main']> | null = null;
let stream: ReturnType<typeof useStream> | null = null;
let disposed = false;

function onReconnected() {
	// The connection may have missed edits or deletions while offline. A fresh
	// authorized page also replaces queued rows without turning them into reads.
	void reload();
}

onMounted(() => {
	if (props.showFilterPolicyNotice && $i != null) {
		const noticeKey = `hataNotificationFilterPolicyNoticeShown:${$i.id}` as const;
		if (miLocalStorage.getItem(noticeKey) == null) {
			filterPolicyNotice.value = {
				id: NOTIFICATION_FILTER_POLICY_NOTICE.id,
				createdAt: new Date().toISOString(),
				type: 'app',
				header: NOTIFICATION_FILTER_POLICY_NOTICE.header,
				body: NOTIFICATION_FILTER_POLICY_NOTICE.body,
				icon: null,
				link: null,
			} as Misskey.entities.Notification;
			miLocalStorage.setItem(noticeKey, '1');
		}
	}

	paginator.init();
	if (typeof IntersectionObserver !== 'undefined') {
		// v-show で隠れたデッキのタブや、KeepAlive で外れたページは画面に交わらない。
		shellObserver = new IntersectionObserver(entries => {
			for (const entry of entries) shellOnScreen.value = entry.isIntersecting;
		});
		watch(shellElement, (el, previous) => {
			if (previous != null) shellObserver?.unobserve(previous);
			if (el != null) shellObserver?.observe(el);
		}, { immediate: true, flush: 'post' });
	}
	watch(() => [
		$i?.unreadNotificationsCount, $i?.hasUnreadNotification, props.active, visibility.value, shellOnScreen.value,
		paginator.fetching.value, paginator.error.value,
	], () => { void markAllReadWhileShown(); }, { immediate: true, flush: 'post' });
	watch(() => [paginator.fetching.value, paginator.fetchingOlder.value, paginator.fetchingNewer.value], reconcileAfterListFetch, { flush: 'post' });

	if (paginator.computedParams) {
		watch(paginator.computedParams, () => {
			void reload();
		}, { immediate: false, deep: true });
	}

	stream = useStream();
	connection = stream.useChannel('main');
	if (store.s.realtimeMode) {
		connection.on('notification', onNotification);
		stream.on('_connected_', onReconnected);
	}
	connection.on('notificationFlushed', reload);
	connection.on('notificationChanged', event => { void onNotificationChanged(event); });
	globalEvents.on('reloadNotification', reload);
});

onUnmounted(() => {
	disposed = true;
	if (connection) connection.dispose();
	if (stream && store.s.realtimeMode) stream.off('_connected_', onReconnected);
	globalEvents.off('reloadNotification', reload);
	shellObserver?.disconnect();
	if (scrollContainer != null) {
		scrollContainer.removeEventListener('scroll', onScrollContainerScroll);
	}
});

defineExpose({
	reload,
});
</script>

<style lang="scss" module>
.transition_x_move {
	transition: transform 0.7s cubic-bezier(0.23, 1, 0.32, 1);
}

.transition_x_enterActive {
	transition: transform 0.7s cubic-bezier(0.23, 1, 0.32, 1), opacity 0.7s cubic-bezier(0.23, 1, 0.32, 1);

	&.content,
	.content {
		/* Skip Note Rendering有効時、TransitionGroupで通知を追加するときに一瞬がくっとなる問題を抑制する */
		content-visibility: visible !important;
	}
}

.transition_x_leaveActive {
	transition: height 0.2s cubic-bezier(0,.5,.5,1), opacity 0.2s cubic-bezier(0,.5,.5,1);
}

.transition_x_enterFrom {
	opacity: 0;
	transform: translateY(max(-64px, -100%));
}

@supports (interpolate-size: allow-keywords) {
	.transition_x_enterFrom {
		interpolate-size: allow-keywords; // heightのtransitionを動作させるために必要
		height: 0;
	}
}

.transition_x_leaveTo {
	opacity: 0;
}

.notifications {
	container-type: inline-size;
	background: var(--MI_THEME-panel);
}

.item {
	border-bottom: solid 0.5px var(--MI_THEME-divider);
}

.date {
	display: flex;
	font-size: 85%;
	align-items: center;
	justify-content: center;
	gap: 1em;
	padding: 8px 8px;
	margin: 0 auto;
	border-bottom: solid 0.5px var(--MI_THEME-divider);
}

.more {
	display: block;
	width: 100%;
	box-sizing: border-box;
	padding: 16px;
	background: var(--MI_THEME-panel);
	border-top: solid 0.5px var(--MI_THEME-divider);
}

:global(html.hataGlassUi [data-notification-surface]) .notifications,
:global(html.hataGlassUi [data-notification-surface]) .more {
	background: transparent;
	-webkit-backdrop-filter: none;
	backdrop-filter: none;
}
</style>
