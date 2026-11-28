<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="tab" :actions="headerActions" :tabs="[]" :swipable="true" :notification="notification">
	<!-- 旗鯖fork: 画面中央上部のピル型タブ (Hataskey UI 統一デザイン) -->
	<div :class="$style.htkPillTabs">
		<div :class="$style.htkPillCapsule" data-notification-capsule :data-pull-phase="pullPhase" :data-pull-motion="pullRefresh.motion.value ? true : undefined" :style="pullPhase ? pullRefresh.style.value : undefined">
			<nav :class="$style.htkPillTabsInner" :aria-label="i18n.ts.notifications" :inert="pullRefresh.state.value.height > 8">
				<button v-for="t in headerTabs" :key="t.key" type="button" :class="[$style.htkPillTab, { [$style.htkPillTabActive]: tab === t.key }]" :aria-label="t.title" :aria-current="tab === t.key ? 'page' : undefined" @click="tab = t.key">
					<i v-if="t.icon" :class="t.icon" aria-hidden="true"></i>
					<span v-if="tab === t.key">{{ t.title }}</span>
				</button>
			</nav>
			<div v-if="useCapsulePull" :class="$style.pullPrompt" role="status" aria-atomic="true">
				<i v-if="pullPhase" class="ti ti-refresh" :class="$style.pullIcon" aria-hidden="true"></i>
				<span>{{ pullPrompt }}</span>
			</div>
		</div>
	</div>
	<div ref="pullTarget" :class="{['_spacer']: !notification }" style="--MI_SPACER-w: 800px;">
		<div v-if="tab === 'all'">
			<MkStreamingNotificationsTimeline ref="notificationTimeline" data-notification-surface :class="[$style.notifications, { [$style.noRadius]: notification }]" :excludeTypes="excludeTypes" :excludeBots="excludeBots" :pullToRefresh="!useCapsulePull"/>
		</div>
		<div v-else-if="tab === 'mentions'">
			<MkNotesTimeline :paginator="mentionsPaginator" :notification="notification" :pullToRefresh="!useCapsulePull"/>
		</div>
		<div v-else-if="tab === 'directNotes'">
			<MkNotesTimeline :paginator="directNotesPaginator" :notification="true" :pullToRefresh="!useCapsulePull"/>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, inject, markRaw, onActivated, onBeforeUnmount, onDeactivated, provide, ref, useTemplateRef, watch } from 'vue';
import { notificationTypes } from 'cherrypick-js';
import { getScrollContainer } from '@@/js/scroll.js';
import MkStreamingNotificationsTimeline from '@/components/MkStreamingNotificationsTimeline.vue';
import MkNotesTimeline from '@/components/MkNotesTimeline.vue';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { prefer } from '@/preferences.js';
import { miLocalStorage } from '@/local-storage.js';
import { hataNotificationView, setHataNotificationView } from '@/utility/hatasaba-device-prefs.js';
import { Paginator } from '@/utility/paginator.js';
import { deviceKind } from '@/utility/device-kind.js';
import { globalEvents } from '@/events.js';
import { attachNavbarPullGesture, createNavbarPullRefresh, navbarPullRefreshKey, notificationNavbarPullKey } from '@/utility/navbar-pull-refresh.js';
import { $i } from '@/i.js';
import { refreshNotificationUnreadState } from '@/utility/notification-unread-sync.js';

// The notification page owns its gesture independently of the timeline navbar.
provide(navbarPullRefreshKey, null);

const tab = ref('all');
// 旗鯖fork: 通知の種類フィルタとBot除外は端末ごとに保存する。初回だけ同期設定のBot除外を引き継ぐ。
if (miLocalStorage.getItem('hataNotificationView') == null) {
	setHataNotificationView({ excludeBots: prefer.r.notificationExcludeBots.value });
}
const includeTypes = computed(() => hataNotificationView.value.includeTypes);
const excludeBots = computed(() => hataNotificationView.value.excludeBots);
const excludeTypes = computed(() => includeTypes.value ? notificationTypes.filter(t => !includeTypes.value!.includes(t)) : null);
const showBots = computed({
	get: () => !excludeBots.value,
	set: value => setHataNotificationView({ excludeBots: !value }),
});

const props = defineProps<{
	disableRefreshButton?: boolean;
	notification?: boolean;
}>();

const mentionsPaginator = markRaw(new Paginator('notes/mentions', {
	limit: 10,
}));

const pullContext = inject(notificationNavbarPullKey, null);
const useCapsulePull = computed(() => pullContext?.mobile.value === true && !props.notification);
const pageActive = ref(true);
const pullTarget = useTemplateRef<HTMLElement>('pullTarget');
const notificationTimeline = useTemplateRef<InstanceType<typeof MkStreamingNotificationsTimeline>>('notificationTimeline');
const pullRefresh = createNavbarPullRefresh(computed(() => pageActive.value && useCapsulePull.value && prefer.r.enablePullToRefresh.value), pullContext?.motion ?? ref(false));
const pullPhase = computed(() => pullRefresh.active.value ? pullRefresh.state.value.phase : undefined);
const pullPrompt = computed(() => {
	if (pullPhase.value === 'refreshing') return i18n.ts.refreshing;
	if (pullPhase.value === 'ready') return i18n.ts.releaseToRefresh;
	return pullPhase.value ? i18n.ts.pullDownToRefresh : '';
});

async function refreshActiveTab() {
	switch (tab.value) {
		case 'mentions': await mentionsPaginator.reload(); break;
		case 'directNotes': await directNotesPaginator.reload(); break;
		default: await notificationTimeline.value?.reload(); break;
	}
}

watch([pullTarget, pullRefresh.enabled, tab], ([target, enabled], _previous, onCleanup) => {
	if (!target || !enabled) return;
	const scrollContainer = getScrollContainer(target);
	if (!scrollContainer) return;
	const gesture = attachNavbarPullGesture(scrollContainer, scrollContainer, pullRefresh, refreshActiveTab);
	onCleanup(gesture.dispose);
}, { flush: 'post' });
onActivated(() => { pageActive.value = true; });
onDeactivated(() => { pageActive.value = false; });
onBeforeUnmount(pullRefresh.dispose);

const directNotesPaginator = markRaw(new Paginator('notes/mentions', {
	limit: 10,
	params: {
		visibility: 'specified',
	},
}));

function setFilter(ev) {
	const typeItems = notificationTypes.map(t => ({
		text: i18n.ts._notification._types[t],
		active: (includeTypes.value && includeTypes.value.includes(t)) ?? false,
		action: () => {
			setHataNotificationView({ includeTypes: [t] });
		},
	}));
	const filterItems = [{
		type: 'switch' as const,
		text: i18n.ts._hata._notificationFilter.botNotifications,
		ref: showBots,
	}, {
		type: 'divider' as const,
	}, ...typeItems];
	const items = includeTypes.value != null || excludeBots.value ? [{
		icon: 'ti ti-x',
		text: i18n.ts.clear,
		action: () => {
			setHataNotificationView({ includeTypes: null, excludeBots: false });
		},
	}, { type: 'divider' as const }, ...filterItems] : filterItems;
	os.popupMenu(items, ev.currentTarget ?? ev.target);
}

const headerActions = computed(() => [deviceKind === 'desktop' && !props.disableRefreshButton ? {
	icon: 'ti ti-refresh',
	text: i18n.ts.reload,
	handler: (ev: Event) => {
		globalEvents.emit('reloadNotification');
	},
} : undefined, tab.value === 'all' ? {
	text: i18n.ts.filter,
	icon: 'ti ti-filter',
	highlighted: includeTypes.value != null || excludeBots.value,
	handler: setFilter,
} : undefined, tab.value === 'all' ? {
	text: i18n.ts.markAllAsRead,
	icon: 'ti ti-check',
	handler: async () => {
		const ownerId = $i?.id;
		try {
			await os.apiWithDialog('notifications/mark-all-as-read', {});
			await refreshNotificationUnreadState(ownerId);
		} catch {
			// apiWithDialog reports the failed read request.
		}
	},
} : undefined].filter(x => x !== undefined));

const headerTabs = computed(() => [{
	key: 'all',
	title: i18n.ts.all,
	icon: 'ti ti-point',
}, {
	key: 'mentions',
	title: i18n.ts.mentions,
	icon: 'ti ti-at',
}, {
	key: 'directNotes',
	title: i18n.ts.directNotes,
	icon: 'ti ti-mail',
}]);

definePage(() => !props.notification ? {
	title: i18n.ts.notifications,
	icon: 'ti ti-bell',
} : {
	title: '',
	icon: 'ti ti-bell',
});

</script>

<style lang="scss" module>
.notifications {
	border-radius: var(--MI-radius);
	overflow: clip;

	&.noRadius {
		border-radius: 0;
	}
}

// Keep rows, date separators and the load-more button on one glass surface.
:global(html.hataGlassUi) .notifications {
	background: color-mix(in srgb,
		color-mix(in srgb, var(--MI_THEME-accent) 18%, var(--MI_THEME-panel))
		var(--htk-glass-card-opacity, 55%), transparent);
	-webkit-backdrop-filter: var(--MI-blur, blur(22px) saturate(1.6));
	backdrop-filter: var(--MI-blur, blur(22px) saturate(1.6));
}

:global(html[data-color-scheme=light].hataGlassUi) .notifications {
	background: color-mix(in srgb,
		color-mix(in srgb, var(--MI_THEME-accent) 8%, var(--MI_THEME-panel))
		var(--htk-glass-card-opacity, 55%), transparent);
}

/* 旗鯖fork: ピル型タブ (中央上部配置、Hataskey UI 統一デザイン) */
.htkPillTabs {
	position: sticky;
	top: 0;
	z-index: 50;
	display: flex;
	justify-content: center;
	padding: 12px 16px;
	background: var(--MI-page-controls-background, color-mix(in srgb, var(--MI_THEME-bg) 80%, transparent));
	backdrop-filter: blur(12px);
	-webkit-backdrop-filter: blur(12px);
	margin-bottom: 8px;
}

.htkPillCapsule {
	position: relative;
	min-width: 0;
	max-width: 100%;
	box-sizing: border-box;
	padding-bottom: var(--navbar-pull-height, 0px);
	background: var(--MI-page-tabs-background, var(--MI_THEME-panel));
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 999px;
	overflow: clip;
}

.htkPillTabsInner {
	display: flex;
	gap: 4px;
	padding: 4px;
	overflow-x: auto;
	-webkit-overflow-scrolling: touch;
	scrollbar-width: none;

	&::-webkit-scrollbar {
		display: none;
	}
}

.htkPillCapsule[data-pull-phase] .htkPillTabsInner {
	opacity: var(--navbar-pull-nav-opacity, 1);
	transform: translateY(var(--navbar-pull-shift, 0px));
}

.pullPrompt {
	position: absolute;
	inset: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 10px;
	padding: 0 16px;
	color: var(--MI_THEME-accent);
	font-size: 13px;
	font-weight: 700;
	line-height: 1.5;
	opacity: var(--navbar-pull-prompt-opacity, 0);
	pointer-events: none;
}

.pullIcon {
	font-size: 19px;
	transform: rotate(var(--navbar-pull-turn, 0deg));
}

.htkPillCapsule[data-pull-phase='refreshing'][data-pull-motion='true'] .pullIcon {
	animation: pullSpin 1.6s linear infinite;
}

@keyframes pullSpin {
	to { transform: rotate(calc(var(--navbar-pull-turn, 0deg) + 360deg)); }
}

.htkPillTab {
	display: inline-flex;
	flex: 0 0 auto;
	align-items: center;
	gap: 6px;
	padding: 6px 16px;
	border: none;
	background: transparent;
	color: var(--MI_THEME-fg);
	font-size: 0.9em;
	font-weight: 500;
	border-radius: 999px;
	cursor: pointer;
	white-space: nowrap;
	transition: background 0.15s, color 0.15s;

	&:hover {
		background: var(--MI_THEME-accentedBg);
	}

	&.htkPillTabActive {
		background: var(--MI_THEME-accent);
		color: var(--MI_THEME-fgOnAccent);
	}

	i {
		font-size: 1em;
		line-height: 1;
	}
}
</style>
