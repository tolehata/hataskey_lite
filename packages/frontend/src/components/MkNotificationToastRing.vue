<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<Teleport v-if="target" :to="target">
	<svg v-if="ready" :class="$style.ring" :data-integrated="integrated" :viewBox="`0 0 ${size.width} ${size.height}`" :style="{ width: `${size.width}px`, height: `${size.height}px` }" aria-hidden="true">
		<path v-for="(path, index) in paths" :key="index" :d="path" pathLength="1" :stroke-dashoffset="integrated ? 1 - progress : -progress"/>
	</svg>
</Teleport>
</template>

<script setup lang="ts">
import { computed, onUnmounted, shallowRef, watch } from 'vue';
import { NOTIFICATION_TOAST_DURATION, notificationOutlinePaths } from '@/utility/hataskey-notification-toast.js';

const props = withDefaults(defineProps<{ target: HTMLElement | null; elapsed: number; integrated: boolean; motion: boolean; duration?: number }>(), { duration: NOTIFICATION_TOAST_DURATION });
const size = shallowRef({ width: 0, height: 0, radius: 24 });
const measuredTarget = shallowRef<HTMLElement | null>(null);
const ready = computed(() => measuredTarget.value === props.target && size.value.width > 4 && size.value.height > 4);
const paths = computed(() => notificationOutlinePaths(size.value.width, size.value.height, size.value.radius, props.integrated));
const progress = computed(() => (props.motion ? props.elapsed : Math.floor(props.elapsed / 1000) * 1000) / props.duration);
const observer = new ResizeObserver(() => measure());

// 旗鯖fork(2026-11-27 利用者の指摘「モーダルが出ているときに通知が来ると、枠だけ出る・別の場所に出る・枠に沿わない」):
// ・大きさはレイアウトの大きさ（offsetWidth/offsetHeight）で測る。getBoundingClientRect は窓が拡大しながら開く途中だと縮んだ大きさを返し、
//   開き終わってもレイアウトの大きさは変わらないので ResizeObserver が知らせず、枠が小さいまま残っていた（輪は置き場の中にあるので、置き場の拡大縮小には一緒に付いていく）
// ・輪は置き場の中に position: absolute で描く。置き場に位置の指定が無い（HyDialog の .notice など）と、別の祖先を基準に画面の左上などへ出ていたので、
//   輪を出している間だけ position: relative にして、終わったら元に戻す
let anchored: { element: HTMLElement; previous: string } | null = null;

function anchor(target: HTMLElement | null) {
	if (anchored) {
		anchored.element.style.position = anchored.previous;
		anchored = null;
	}
	if (!target) return;
	const position = getComputedStyle(target).position;
	if (position && position !== 'static') return;
	anchored = { element: target, previous: target.style.position };
	target.style.position = 'relative';
}

function measure() {
	if (!props.target) return;
	const rect = props.target.getBoundingClientRect();
	size.value = { width: props.target.offsetWidth || rect.width, height: props.target.offsetHeight || rect.height, radius: parseFloat(getComputedStyle(props.target).borderTopLeftRadius) || 0 };
	measuredTarget.value = props.target;
}

watch(() => props.target, (target) => {
	observer.disconnect();
	measuredTarget.value = null;
	anchor(target);
	if (target) observer.observe(target);
	measure();
}, { immediate: true, flush: 'post' });
onUnmounted(() => {
	observer.disconnect();
	anchor(null);
});
</script>

<style module lang="scss">
.ring {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	color: var(--MI_THEME-accent);
	pointer-events: none;
	z-index: 2;
	fill: none;
	stroke: currentColor;
	stroke-width: 2;
	stroke-dasharray: 1 1;
	stroke-linecap: butt;
	path { vector-effect: non-scaling-stroke; }
}
</style>
