<!--
SPDX-FileCopyrightText: tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<button ref="button" @focus="focusItem" @blur="focused = false">
	<slot v-if="seen" :visible="visible || focused"/>
</button>
</template>

<script lang="ts">
import { inject, onBeforeUnmount, onMounted, provide, ref, useTemplateRef } from 'vue';
import type { InjectionKey, Ref } from 'vue';

type ShowImage = (visible: boolean) => void;
const observeItem: InjectionKey<(el: Element, show: ShowImage) => () => void> = Symbol('observeEmojiPickerItem');

export function provideEmojiPickerViewport(root: Readonly<Ref<HTMLElement | null>>) {
	const items = new Map<Element, ShowImage>();
	let observer: IntersectionObserver | undefined;
	let mounted = false;

	onMounted(() => {
		mounted = true;
		if (root.value && typeof IntersectionObserver === 'function') {
			observer = new IntersectionObserver(entries => {
				for (const entry of entries) items.get(entry.target)?.(entry.isIntersecting);
			}, { root: root.value, rootMargin: '60px 0px' });
			for (const el of items.keys()) observer.observe(el);
		} else {
			for (const show of items.values()) show(true);
		}
	});
	onBeforeUnmount(() => observer?.disconnect());
	provide(observeItem, (el, show) => {
		items.set(el, show);
		if (observer) observer.observe(el);
		else if (mounted) show(true);
		return () => {
			observer?.unobserve(el);
			items.delete(el);
		};
	});
}
</script>

<script lang="ts" setup>
const observe = inject(observeItem, null);
const button = useTemplateRef('button');
const visible = ref(!observe);
const focused = ref(false);
const seen = ref(visible.value);

function focusItem() {
	focused.value = true;
	seen.value = true;
}

let stopObserving: (() => void) | undefined;
onMounted(() => {
	if (button.value) stopObserving = observe?.(button.value, shown => {
		visible.value = shown;
		if (shown) seen.value = true;
	});
});
onBeforeUnmount(() => stopObserving?.());
</script>
