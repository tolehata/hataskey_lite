<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork(2026-11-26): お知らせの窓の枠（キャンバス PwaSuggest*・版 191）。
PC は真ん中の窓（ぼかした幕・0.5秒で浮かぶ）、スマホは下から出るシート（0.55秒）。
閉じるときは PC は薄れて少し沈む（0.42秒）、スマホはシートが下へ（0.46秒）。動きを減らす設定では動かさない。
⚠️出る動きは transform を使わない（真ん中に寄せる transform とぶつかり、動きのあとに窓がずれる）。translate / scale を使う。
旗鯖fork(lite-14.0b): Hataskey Lite には HataLook が無いので、配色は今のテーマ（--MI_THEME-*）から取る。
本家との差分を小さく保つため、中で使う変数の名前（--hl-*）はそのままにして、.root で --MI_THEME-* に結び付ける。
-->
<template>
<div ref="rootEl" :class="$style.root" :style="rootStyle" :data-layout="layout" :data-leaving="leaving || undefined">
	<div :class="$style.backdrop" aria-hidden="true" @click="dismiss"></div>
	<section ref="sectionEl" role="dialog" aria-modal="true" :aria-label="label" tabindex="-1" :class="layout === 'sheet' ? $style.sheet : $style.dialog" :style="layout === 'dialog' ? { '--hn-width': `${width}px` } : undefined" @keydown.esc.stop="dismiss">
		<span v-if="layout === 'sheet'" :class="$style.handle" aria-hidden="true"></span>
		<button v-else type="button" class="hn-press" :class="$style.close" :aria-label="closeLabel" @click="dismiss"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
		<slot/>
		<slot name="cover"/>
	</section>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { claimZIndex } from '@/os.js';
import { focusTrap } from '@/utility/focus-trap.js';
import { HATA_NOTICE_MOTION, hataNoticeReducedMotion } from '@/utility/hata-notice.js';
import './hata-notice.css';

const props = withDefaults(defineProps<{
	layout: 'dialog' | 'sheet';
	label: string;
	width?: number;
	closeLabel?: string;
}>(), { width: 460, closeLabel: '閉じる（あとで）' });

const emit = defineEmits<{
	(ev: 'dismiss'): void;
	(ev: 'closed'): void;
}>();

const zIndex = claimZIndex('high');
const rootStyle = computed(() => ({ zIndex }));
const leaving = ref(false);
const rootEl = ref<HTMLElement | null>(null);
const sectionEl = ref<HTMLElement | null>(null);
let leavePromise: Promise<void> | null = null;
/*
旗鯖fork(2026-11-26 利用者の指摘): 開いている間は MkModal と同じく focusTrap で背景を inert にする。
キーボードの移動も窓の中に閉じ込められる。
*/
let trap: { release: () => void } | null = null;

function releaseTrap(): void {
	trap?.release();
	trap = null;
}

/** 閉じる動きのあとに closed を出す。2回呼んでも1回だけ。 */
function leave(): Promise<void> {
	if (leavePromise) return leavePromise;
	leaving.value = true;
	const ms = hataNoticeReducedMotion() ? 0 : props.layout === 'sheet' ? HATA_NOTICE_MOTION.leaveSheetMs : HATA_NOTICE_MOTION.leaveDialogMs;
	leavePromise = new Promise(resolve => {
		window.setTimeout(() => {
			// 背景を戻してから閉じる（閉じたあとに開く設定の窓が、こちらの inert を引き継がないように）
			releaseTrap();
			emit('closed');
			resolve();
		}, ms);
	});
	return leavePromise;
}

/** 幕・×・Esc。どうするか（あとで扱い）は中身が決める。 */
function dismiss(): void {
	if (leaving.value) return;
	emit('dismiss');
}

/** 中身の上に重ねる表示（お礼など）の前に、窓の上端へ戻す */
function toTop(): void {
	if (sectionEl.value) sectionEl.value.scrollTop = 0;
}

onMounted(() => {
	if (rootEl.value) trap = focusTrap(rootEl.value);
	sectionEl.value?.focus({ preventScroll: true });
});

onBeforeUnmount(releaseTrap);

defineExpose({ leave, toTop });
</script>

<style lang="scss" module>
.root {
	--hl-panel: var(--MI_THEME-panel);
	--hl-panel2: var(--MI_THEME-buttonBg);
	--hl-line: var(--MI_THEME-divider);
	--hl-line2: var(--MI_THEME-divider);
	--hl-text: var(--MI_THEME-fg);
	--hl-sub: var(--MI_THEME-fgTransparentWeak);
	--hl-muted: var(--MI_THEME-fgTransparent);
	--hl-accent: var(--MI_THEME-accent);
	--hl-on-accent: var(--MI_THEME-fgOnAccent);
	--hl-accent-soft: var(--MI_THEME-accentedBg);
	position: fixed;
	inset: 0;
	color: var(--hl-text);
	font-size: 14px;
	line-height: 1.6;
	word-break: auto-phrase;
	line-break: strict;
	--hn-ease: cubic-bezier(.2, .75, .2, 1);
}

.backdrop {
	position: absolute;
	inset: 0;
	background: rgba(6, 8, 12, .46);
	backdrop-filter: blur(3px);
	-webkit-backdrop-filter: blur(3px);
	animation: hnFadeIn .35s var(--hn-ease) both;
}

.root[data-layout='sheet'] .backdrop {
	background: rgba(6, 8, 12, .5);
	backdrop-filter: none;
	-webkit-backdrop-filter: none;
}

.root[data-leaving] .backdrop {
	animation: hnFadeOut .42s cubic-bezier(.4, 0, .2, 1) both;
}

.dialog {
	position: absolute;
	left: 50%;
	top: 50%;
	transform: translate(-50%, -50%);
	width: min(var(--hn-width, 460px), calc(100vw - 32px));
	box-sizing: border-box;
	max-height: calc(100% - 48px);
	overflow-y: auto;
	scrollbar-width: none;
	padding: 24px 24px 14px;
	border-radius: 26px;
	background: var(--hl-panel);
	border: 1px solid var(--hl-line2);
	box-shadow: 0 30px 70px rgba(0, 0, 0, .4);
	display: flex;
	flex-direction: column;
	gap: 14px;
	outline: none;
	animation: hnPop .5s var(--hn-ease) both;
}

.root[data-leaving] .dialog {
	animation: hnPop .5s var(--hn-ease) both, hnLeave .42s cubic-bezier(.4, 0, .2, 1) both;
}

.sheet {
	position: absolute;
	left: 0;
	right: 0;
	bottom: 0;
	width: min(100%, 560px);
	margin-inline: auto;
	box-sizing: border-box;
	max-height: 92%;
	overflow-y: auto;
	scrollbar-width: none;
	padding: 10px 18px calc(22px + env(safe-area-inset-bottom));
	border-radius: 28px 28px 0 0;
	background: var(--hl-panel);
	border-top: 1px solid var(--hl-line2);
	box-shadow: 0 -20px 50px rgba(0, 0, 0, .35);
	display: flex;
	flex-direction: column;
	gap: 12px;
	outline: none;
	animation: hnSheetIn .55s var(--hn-ease) both;
}

.root[data-leaving] .sheet {
	animation: hnSheetIn .55s var(--hn-ease) both, hnSheetOut .46s cubic-bezier(.4, 0, 1, 1) both;
}

.handle {
	flex: none;
	align-self: center;
	width: 44px;
	height: 5px;
	border-radius: 999px;
	background: var(--hl-line2);
}

.close {
	position: absolute;
	top: 14px;
	right: 14px;
	z-index: 1;
	width: 40px;
	height: 40px;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
}

@keyframes hnPop {
	from { opacity: 0; translate: 0 14px; scale: .98; }
	to { opacity: 1; translate: none; scale: none; }
}

@keyframes hnLeave {
	to { opacity: 0; translate: 0 10px; scale: .97; }
}

@keyframes hnSheetIn {
	from { translate: 0 100%; }
	to { translate: none; }
}

@keyframes hnSheetOut {
	to { translate: 0 100%; }
}

@keyframes hnFadeIn {
	from { opacity: 0; }
}

@keyframes hnFadeOut {
	to { opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
	.backdrop,
	.dialog,
	.sheet,
	.root[data-leaving] .backdrop,
	.root[data-leaving] .dialog,
	.root[data-leaving] .sheet {
		animation: none;
	}
}
</style>
