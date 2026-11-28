<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: 言葉から絵文字を提案する：置き換わる言葉の下線（emoji-suggest/DESIGN.md §4-2）。
入力欄の「上」に、同じ字体・余白・幅の透明な写しを重ね、範囲だけ下線を描く（入力欄の背景には触れない）。
textarea の直後（同じ親）に置くこと。位置は textarea の offsetLeft/Top に合わせる。
-->
<template>
<div v-if="shown" ref="mirrorEl" aria-hidden="true" :class="$style.mirror" :style="mirrorStyle">{{ before }}<mark :class="$style.mark" :data-on="range != null && solid ? 'true' : undefined" :data-flash="range == null && flash != null ? 'true' : undefined">{{ marked }}</mark>{{ after }}&#8203;</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue';
import type { EmojiWordRange } from '@/composables/use-emoji-word-suggest.js';

const props = defineProps<{
	textarea: HTMLTextAreaElement;
	range: EmojiWordRange | null;
	solid: boolean;
	flash: EmojiWordRange | null;
}>();

const mirrorEl = useTemplateRef('mirrorEl');
const value = ref('');
const mirrorStyle = ref<Record<string, string>>({});

const shown = computed(() => props.range != null || props.flash != null);
const span = computed(() => props.range ?? props.flash);
const before = computed(() => span.value == null ? '' : value.value.slice(0, span.value.start));
const marked = computed(() => span.value == null ? '' : value.value.slice(span.value.start, span.value.end));
const after = computed(() => span.value == null ? '' : value.value.slice(span.value.end));

const COPIED = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'textIndent', 'tabSize', 'wordSpacing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'boxSizing', 'wordBreak'] as const;

function sync() {
	const ta = props.textarea;
	value.value = ta.value;
	const cs = window.getComputedStyle(ta);
	const style: Record<string, string> = {
		left: `${ta.offsetLeft}px`,
		top: `${ta.offsetTop}px`,
		width: `${ta.offsetWidth}px`,
		height: `${ta.offsetHeight}px`,
	};
	for (const key of COPIED) style[key] = cs[key];
	mirrorStyle.value = style;
	requestAnimationFrame(() => { if (mirrorEl.value) mirrorEl.value.scrollTop = ta.scrollTop; });
}

function onScroll() {
	if (mirrorEl.value) mirrorEl.value.scrollTop = props.textarea.scrollTop;
}

watch(() => [props.range, props.flash, props.textarea], () => { if (shown.value) sync(); }, { immediate: true });
watch(() => props.textarea, (ta, old) => {
	old?.removeEventListener('scroll', onScroll);
	ta.addEventListener('scroll', onScroll, { passive: true });
}, { immediate: true });
onBeforeUnmount(() => props.textarea.removeEventListener('scroll', onScroll));

/** 範囲の最初の行の矩形（画面座標）。吹き出しの位置合わせに使う */
function rangeRect(): DOMRect | null {
	const mark = mirrorEl.value?.querySelector('mark');
	if (mark == null) return null;
	return mark.getClientRects()[0] ?? mark.getBoundingClientRect();
}

defineExpose({ rangeRect });
</script>

<style lang="scss" module>
.mirror {
	position: absolute;
	z-index: 1;
	margin: 0;
	border-style: solid;
	border-color: transparent;
	color: transparent;
	white-space: pre-wrap;
	overflow-wrap: break-word;
	overflow: hidden;
	pointer-events: none;
}

/* かな漢字変換と同じ下線。見つけただけ＝点線、選んでいる最中＝実線 */
.mark {
	color: transparent;
	background: none;
	border-bottom: 2px dotted var(--sg-accent, var(--MI_THEME-accent));

	&[data-on] {
		border-bottom-style: solid;
		background: color-mix(in srgb, var(--sg-accent, var(--MI_THEME-accent)) 14%, transparent);
		border-radius: 3px 3px 0 0;
	}

	&[data-flash] {
		border-bottom: 0;
		border-radius: 4px;
		background: color-mix(in srgb, var(--sg-accent, var(--MI_THEME-accent)) 26%, transparent);
		animation: sgFlash 900ms ease-out forwards;
	}
}

@keyframes sgFlash {
	to { background: transparent; }
}

@media (prefers-reduced-motion: reduce) {
	.mark[data-flash] { animation: none; background: transparent; }
}
</style>
