<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<div ref="frame" :class="$style.frame" :style="{ aspectRatio: `${width} / ${height}` }" aria-hidden="true" data-settings-illustration>
	<div :class="$style.canvas" :style="{ width: `${width}px`, height: `${height}px`, transform: `scale(${scale})` }"><slot/></div>
</div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';

const props = defineProps<{ width: number; height: number }>();
const frame = useTemplateRef('frame');
const scale = ref(1);
let observer: ResizeObserver | undefined;

onMounted(() => {
	if (!frame.value) return;
	const fit = (width: number) => { scale.value = Math.max(0, width) / props.width; };
	fit(frame.value.clientWidth);
	observer = new ResizeObserver(([entry]) => { if (entry) fit(entry.contentRect.width); });
	observer.observe(frame.value);
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<style module>
.frame { position: relative; min-width: 0; overflow: hidden; contain: layout paint; }
.canvas { position: absolute; inset: 0 auto auto 0; transform-origin: top left; }
</style>
