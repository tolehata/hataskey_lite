<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork(2026-11-26 キャンバス PwaSuggestPC / PwaSuggestMobile・版 190): PWA で使うことをすすめるお知らせ。
見出しの名前（PC）とアイコンはサーバーごとに差し込む。「既にPWAをご利用中ですか？」はお礼に変わってから閉じる。
-->
<template>
<HataNoticeFrame ref="frame" :layout="layout" :label="layout === 'sheet' ? 'ホーム画面に追加' : 'アプリとして使う'" :width="546" @dismiss="choose('later')" @closed="emit('closed')">
	<div :class="$style.head" :data-layout="layout">
		<span :class="$style.icon" data-pwa-server-icon>
			<img v-if="!iconFailed" :src="serverIconUrl" alt="" :class="$style.iconImg" @error="iconFailed = true">
			<span v-else aria-hidden="true" :class="$style.initial">{{ initial }}</span>
		</span>
		<h2 :class="$style.title" :data-layout="layout">{{ title }}</h2>
	</div>

	<ul :class="$style.benefits">
		<li v-for="item in benefits" :key="item.title" :class="$style.benefit">
			<span :class="$style.benefitIcon"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="item.icon"/></svg></span>
			<span :class="$style.benefitText"><b>{{ item.title }}</b><span>{{ item.sub }}</span></span>
		</li>
	</ul>

	<div :class="$style.fold" :style="{ gridTemplateRows: showSteps ? '1fr' : '0fr' }" data-pwa-steps :data-open="showSteps || undefined">
		<div :class="$style.foldInner" :inert="!showSteps || undefined">
			<span :class="$style.platformNote" :data-layout="layout">{{ platformNote }}</span>
			<ol :class="$style.steps">
				<li v-for="step in steps" :key="step.n" :class="$style.step">
					<span :class="$style.stepNumber">{{ step.n }}</span>
					<span :class="$style.stepText">{{ step.text }}</span>
					<span :class="$style.stepIcon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="step.icon"/></svg></span>
				</li>
			</ol>
		</div>
	</div>

	<button v-if="stepsToggle" type="button" class="hn-press" :class="$style.toggle" :aria-expanded="stepsOpen" @click="stepsOpen = !stepsOpen">
		{{ stepsOpen ? '手順を閉じる' : '手順を見る' }}
		<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" :class="$style.chevron" :data-open="stepsOpen || undefined"><path d="M6 9l6 6 6-6"/></svg>
	</button>

	<!-- 旗鯖fork(2026-11-26 利用者のキャンバスの手直し): 「あとで」のボタンは外した（PC の ×・幕・Esc は「あとで」のまま） -->
	<div :class="$style.actions">
		<button type="button" class="hn-press" :class="$style.primary" @click="choose('install')">
			<svg v-if="canInstall" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M8 11l4 4l4-4M5 21h14"/></svg>
			{{ canInstall ? 'インストールする' : 'わかった' }}
		</button>
	</div>

	<div :class="$style.minor">
		<button type="button" class="hn-press" :class="$style.soft" @click="choose('already')">既にPWAをご利用中ですか？</button>
		<button type="button" class="hn-press" :class="$style.soft" @click="choose('never')">今後この案内を表示しない</button>
	</div>

	<template #cover>
		<div v-if="thanks" role="status" :class="$style.thanks" data-pwa-thanks>
			<span :class="$style.badge"><svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :class="$style.check" d="M7.5 12.5l3 3l6-6"/></svg></span>
			<b :class="$style.thanksText">PWAでご利用いただきありがとうございます</b>
		</div>
	</template>
</HataNoticeFrame>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref } from 'vue';
import HataNoticeFrame from '@/components/hata-notice/HataNoticeFrame.vue';
import { HATA_NOTICE_MOTION } from '@/utility/hata-notice.js';
import type { HataPwaChoice, HataPwaPlatform } from '@/utility/hata-pwa-suggest.js';

const props = defineProps<{
	platform: HataPwaPlatform;
	canInstall: boolean;
	serverName: string;
	serverIconUrl: string;
}>();

const emit = defineEmits<{
	(ev: 'choose', choice: HataPwaChoice): void;
	(ev: 'closed'): void;
}>();

const ICON = {
	bell: 'M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3H4a4 4 0 0 0 2-3v-3a7 7 0 0 1 4-6M9 17v1a3 3 0 0 0 6 0v-1',
	wide: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4',
	bolt: 'M13 3L4 14h7l-1 7l9-11h-7z',
	install: 'M12 3v12M8 11l4 4l4-4M5 21h14',
	tray: 'M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M7 11l5 5l5-5M12 4v12',
	share: 'M8 9H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-2M12 3v12M8 7l4-4l4 4',
	add: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM9 12h6M12 9v6',
} as const;

const STEPS: Record<HataPwaPlatform, { n: number; text: string; icon: string }[]> = {
	desktop: [
		{ n: 1, text: 'アドレスバーの右にある「インストール」のマークを押す', icon: ICON.install },
		{ n: 2, text: '出てきた窓で「インストール」を押す', icon: ICON.tray },
		{ n: 3, text: 'デスクトップやスタートメニューから開けます', icon: ICON.bolt },
	],
	ios: [
		{ n: 1, text: '画面の下の「共有」ボタンを押す', icon: ICON.share },
		{ n: 2, text: '「ホーム画面に追加」を選ぶ', icon: ICON.add },
		{ n: 3, text: '右上の「追加」を押すと、ホーム画面にアイコンが出ます', icon: ICON.bolt },
	],
	android: [
		{ n: 1, text: '「インストールする」を押す', icon: ICON.install },
		{ n: 2, text: '出てきた案内で「インストール」を押す', icon: ICON.tray },
		{ n: 3, text: 'ホーム画面のアイコンから開けます', icon: ICON.bolt },
	],
};

const frame = ref<InstanceType<typeof HataNoticeFrame> | null>(null);
const layout = computed(() => props.platform === 'desktop' ? 'dialog' : 'sheet');
const title = computed(() => props.platform === 'desktop' ? `${props.serverName} をアプリとして使いませんか？` : 'ホーム画面に追加しませんか？');
const initial = computed(() => Array.from(props.serverName.trim())[0] ?? '?');
const iconFailed = ref(false);
const benefits = computed(() => [
	{ icon: ICON.bell, title: '通知が届く', sub: 'ブラウザを閉じていても、返信やリアクションが分かります' },
	{ icon: ICON.wide, title: '画面を広く使える', sub: 'アドレスバーが無くなり、タイムラインが広くなります' },
	{ icon: ICON.bolt, title: 'すぐ開ける', sub: props.platform === 'desktop' ? 'タスクバーやスタートメニューから1回で' : 'ホーム画面のアイコンから1回で' },
]);
const steps = computed(() => STEPS[props.platform]);
const platformNote = computed(() => props.platform === 'ios' ? 'iPhone・iPad の Safari の場合' : props.platform === 'android' ? 'Android の Chrome の場合' : 'Chrome・Edge の場合');
const stepsOpen = ref(false);
// iPhone・iPad と、インストールを出せないブラウザは、手順をはじめから見せる（キャンバスのメモ「出せないときは手順だけ」）
const showSteps = computed(() => props.platform === 'ios' || !props.canInstall || stepsOpen.value);
const stepsToggle = computed(() => props.canInstall && props.platform !== 'ios');
const thanks = ref(false);
let chosen = false;

function choose(choice: HataPwaChoice): void {
	if (chosen) return;
	chosen = true;
	// ⚠️「インストールする」はブラウザの窓を押した操作の中で出すので、先に知らせる（同期）
	emit('choose', choice);
	if (choice !== 'already') {
		void frame.value?.leave();
		return;
	}
	frame.value?.toTop();
	thanks.value = true;
	void nextTick(() => {
		window.setTimeout(() => { void frame.value?.leave(); }, HATA_NOTICE_MOTION.thanksHoldMs);
	});
}
</script>

<style lang="scss" module>
.head {
	display: flex;
	align-items: center;
	gap: 14px;
}

/* 長いサーバー名でも右上の × に重ならない */
.head[data-layout='dialog'] {
	padding-right: 36px;
}

.icon {
	flex: none;
	width: 56px;
	height: 56px;
	border-radius: 16px;
	overflow: hidden;
	background: var(--hl-accent-soft);
	border: 1px solid var(--hl-line2);
	color: var(--hl-accent);
	display: flex;
	align-items: center;
	justify-content: center;
	box-shadow: 0 8px 18px rgba(0, 0, 0, .18);
}

.iconImg {
	width: 100%;
	height: 100%;
	object-fit: cover;
	display: block;
}

.initial {
	font-size: 24px;
	font-weight: 700;
	line-height: 1;
}

.title {
	margin: 0;
	min-width: 0;
	font-size: 20px;
	font-weight: 700;
	line-height: 1.4;
}

.title[data-layout='sheet'] {
	font-size: 18px;
}

.benefits {
	margin: 0;
	padding: 0;
	list-style: none;
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.benefit {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 10px 12px;
	border-radius: 16px;
	background: var(--hl-panel2);
}

.benefitIcon {
	flex: none;
	width: 36px;
	height: 36px;
	border-radius: 12px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	display: flex;
	align-items: center;
	justify-content: center;
}

.benefitText {
	display: flex;
	flex-direction: column;

	> b {
		font-size: 14px;
	}

	> span {
		font-size: 12px;
		color: var(--hl-sub);
	}
}

.fold {
	display: grid;
	transition: grid-template-rows .45s cubic-bezier(.2, .75, .2, 1);
}

.foldInner {
	min-height: 0;
	overflow: hidden;
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.platformNote {
	font-size: 12px;
	font-weight: 700;
	color: var(--hl-muted);
}

.platformNote[data-layout='sheet'] {
	text-align: center;
}

.steps {
	margin: 0;
	padding: 12px 14px;
	border-radius: 16px;
	border: 1px dashed var(--hl-line2);
	list-style: none;
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.step {
	display: flex;
	align-items: center;
	gap: 10px;
	font-size: 13px;
}

.stepNumber {
	flex: none;
	width: 24px;
	height: 24px;
	border-radius: 999px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font-family: 'Righteous', sans-serif;
	font-size: 13px;
	display: flex;
	align-items: center;
	justify-content: center;
}

.stepText {
	flex: 1;
}

.stepIcon {
	flex: none;
	color: var(--hl-accent);
	display: flex;
}

.toggle {
	align-self: center;
	height: 36px;
	padding: 0 10px 0 14px;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-text);
	font: inherit;
	font-size: 13px;
	display: flex;
	align-items: center;
	gap: 4px;
	cursor: pointer;
}

.chevron {
	flex: none;
	transition: transform .45s cubic-bezier(.2, .75, .2, 1);
}

.chevron[data-open] {
	transform: rotate(180deg);
}

.actions {
	display: flex;
	gap: 8px;
	margin-top: 2px;
}

.primary {
	flex: 1;
	height: 48px;
	border-radius: 999px;
	font: inherit;
	font-size: 15px;
	cursor: pointer;
}

.primary {
	border: 0;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font-weight: 700;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 7px;

	> svg {
		flex: none;
	}
}

.minor {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}

.soft {
	flex: 1 1 auto;
	height: 40px;
	padding: 0 14px;
	border: 0;
	border-radius: 999px;
	background: var(--hl-panel2);
	color: var(--hl-sub);
	font: inherit;
	font-size: 13px;
	font-weight: 500;
	white-space: nowrap;
	cursor: pointer;
}

.thanks {
	position: absolute;
	inset: 0;
	z-index: 2;
	border-radius: inherit;
	background: var(--hl-panel);
	box-sizing: border-box;
	padding: 24px 18px;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 16px;
	text-align: center;
	animation: pwaFade .35s cubic-bezier(.2, .75, .2, 1) both;
}

.badge {
	flex: none;
	width: 68px;
	height: 68px;
	border-radius: 999px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	display: flex;
	align-items: center;
	justify-content: center;
	animation: pwaBadge .5s .05s cubic-bezier(.2, .9, .25, 1.25) both;
}

.check {
	stroke-dasharray: 24;
	stroke-dashoffset: 24;
	animation: pwaDraw .45s .3s cubic-bezier(.2, .75, .2, 1) forwards;
}

.thanksText {
	font-size: 18px;
	font-weight: 700;
	line-height: 1.5;
	animation: pwaRise .45s .18s cubic-bezier(.2, .75, .2, 1) both;
}

@keyframes pwaFade {
	from { opacity: 0; }
	to { opacity: 1; }
}

@keyframes pwaBadge {
	from { opacity: 0; scale: .6; }
	to { opacity: 1; scale: 1; }
}

@keyframes pwaDraw {
	to { stroke-dashoffset: 0; }
}

@keyframes pwaRise {
	from { opacity: 0; translate: 0 8px; }
	to { opacity: 1; translate: none; }
}

@media (prefers-reduced-motion: reduce) {
	.fold,
	.chevron {
		transition: none;
	}

	.thanks,
	.badge,
	.thanksText {
		animation: none;
	}

	.check {
		animation: none;
		stroke-dashoffset: 0;
	}
}
</style>
