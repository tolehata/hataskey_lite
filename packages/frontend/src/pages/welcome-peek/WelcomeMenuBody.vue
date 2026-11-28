<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<div ref="viewport" class="peek-menu-body" :inert="!open" :aria-hidden="!open">
	<div ref="content" class="peek-menu-content"><slot></slot></div>
</div>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps<{ open: boolean; panel: string; motion: boolean }>();
const viewport = ref<HTMLElement>(), content = ref<HTMLElement>();
let animations: Animation[] = [];
let revision = 0;
let destroyed = false;
let observer: ResizeObserver | undefined;
let naturalHeight = 0;

function cancelAnimations() {
	for (const animation of animations) animation.cancel();
	animations = [];
}

function settle() {
	if (viewport.value) viewport.value.style.height = props.open ? `${naturalHeight}px` : '0px';
	if (content.value) {
		content.value.style.opacity = props.open ? '1' : '0';
		content.value.style.transform = 'none';
	}
}

async function update(changedPanel = false) {
	const stage = viewport.value, body = content.value;
	if (!stage || !body || destroyed) return;
	const current = ++revision;
	// Read the displayed frame before cancelling so rapid reversals do not jump.
	const height = stage.getBoundingClientRect().height;
	const rendered = getComputedStyle(body);
	const opacity = rendered.opacity || (props.open ? '0' : '1');
	const transform = rendered.transform || 'none';
	cancelAnimations();
	stage.style.height = `${height}px`;
	await nextTick();
	if (destroyed || current !== revision) return;
	naturalHeight = body.getBoundingClientRect().height;
	const target = props.open ? naturalHeight : 0;
	stage.style.height = `${target}px`;
	body.style.opacity = props.open ? '1' : '0';
	body.style.transform = 'none';
	if (!props.motion || typeof stage.animate !== 'function' || typeof body.animate !== 'function' || (height === 0 && target === 0)) {
		settle();
		return;
	}
	const options = { duration: props.open ? 220 : 180, easing: 'cubic-bezier(.2,.8,.2,1)' };
	try {
		animations.push(stage.animate([{ height: `${height}px` }, { height: `${target}px` }], options));
		animations.push(body.animate([
			{ opacity: changedPanel ? '0' : opacity, transform: changedPanel || height === 0 ? 'translateY(-4px)' : transform },
			{ opacity: props.open ? '1' : '0', transform: props.open ? 'none' : 'translateY(-4px)' },
		], options));
		await Promise.allSettled(animations.map(animation => animation.finished));
	} catch {
		// Fall back to the final layout if this webview cannot animate the panel.
	} finally {
		if (!destroyed && current === revision) {
			cancelAnimations();
			settle();
		}
	}
}

watch([() => props.open, () => props.panel, () => props.motion], (values, previous) => {
	void update(values[0] && previous[0] && values[1] !== previous[1]);
});

onMounted(() => {
	naturalHeight = content.value?.getBoundingClientRect().height ?? 0;
	settle();
	observer = new ResizeObserver(() => {
		const height = content.value?.getBoundingClientRect().height ?? 0;
		if (Math.abs(height - naturalHeight) > 0.5) void update();
	});
	if (content.value) observer.observe(content.value);
});

onBeforeUnmount(() => {
	destroyed = true; revision++;
	observer?.disconnect();
	cancelAnimations();
});
</script>

<style scoped>
.peek-menu-body { height: 0; overflow: hidden; }
.peek-menu-content { display: flow-root; opacity: 0; }
</style>
