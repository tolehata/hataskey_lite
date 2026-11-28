<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: 言葉から絵文字を提案する：投稿欄へ組み込む部品（emoji-suggest/DESIGN.md §3・§6）。
textarea の直後（同じ親）に置く。帯か吹き出しか・太さ・色はここで決める。
- スマホ（isTouchUsing）は placement に関係なく指向けの帯
- 帯の基準（stripAnchor）の幅が 360px 以下（デッキの投稿カラム）なら細い帯
- それ以外は placement どおり（標準の投稿フォームは吹き出し、UI S は帯）
-->
<template>
<MkEmojiWordSuggestUnderline
	v-if="textarea != null && (suggest.range.value != null || suggest.flash.value != null)"
	ref="underlineEl"
	:textarea="textarea"
	:range="suggest.items.value.length > 0 ? suggest.range.value : null"
	:solid="suggest.selecting.value"
	:flash="suggest.flash.value"
	:style="theme"
/>
<MkEmojiWordSuggest
	:items="suggest.items.value"
	:focus="suggest.focus.value"
	:selecting="suggest.selecting.value"
	:armed="suggest.armed.value"
	:variant="variant"
	:density="density"
	:anchorRect="anchorRect"
	:lineRect="lineRect"
	:theme="theme"
	@pick="i => suggest.pick(i, 'pointer')"
	@close="suggest.close()"
	@mute="suggest.muteCurrentWord()"
/>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, toRef, useTemplateRef, watch } from 'vue';
import MkEmojiWordSuggest from './MkEmojiWordSuggest.vue';
import MkEmojiWordSuggestUnderline from './MkEmojiWordSuggestUnderline.vue';
import { useEmojiWordSuggest } from '@/composables/use-emoji-word-suggest.js';
import { prefer } from '@/preferences.js';
import { emojiWordSuggestTouchEnabled } from '@/utility/hatasaba-device-prefs.js';
import { readEmojiWordSuggestTheme } from '@/utility/emoji-word-suggest-theme.js';
import { isTouchUsing } from '@/utility/touch.js';

const COMPACT_MAX_WIDTH = 360;

const props = defineProps<{
	textarea: HTMLTextAreaElement | null;
	placement: 'bubble' | 'strip';
	stripAnchor: HTMLElement | null;
}>();

const text = defineModel<string>('text', { required: true });

const touch = isTouchUsing;
const enabled = computed(() => prefer.r['emojiWordSuggest.enabled'].value && (!touch || emojiWordSuggestTouchEnabled.value));
const suggest = useEmojiWordSuggest({ textarea: toRef(props, 'textarea'), text, enabled });

const underlineEl = useTemplateRef('underlineEl');
const anchorWidth = ref(Number.POSITIVE_INFINITY);
const anchorRect = ref<DOMRect | null>(null);
/** 入力中の行（下線の範囲）。上に入らないとき、候補はこの行の下に出る（文字に被さらない） */
const lineRect = ref<DOMRect | null>(null);
const theme = ref<Record<string, string>>({});

const density = computed<'normal' | 'compact' | 'touch'>(() => touch ? 'touch' : anchorWidth.value <= COMPACT_MAX_WIDTH ? 'compact' : 'normal');
const variant = computed<'bubble' | 'strip'>(() => density.value !== 'normal' ? 'strip' : props.placement);

function stripElement(): HTMLElement | null {
	return props.stripAnchor ?? props.textarea;
}

function updateAnchor() {
	const strip = stripElement();
	if (strip == null) { anchorRect.value = null; return; }
	const stripRect = strip.getBoundingClientRect();
	anchorWidth.value = stripRect.width > 0 ? stripRect.width : Number.POSITIVE_INFINITY;
	if (suggest.items.value.length === 0) return;
	theme.value = readEmojiWordSuggestTheme(strip);
	lineRect.value = underlineEl.value?.rangeRect() ?? null;
	anchorRect.value = variant.value === 'bubble' ? (lineRect.value ?? stripRect) : stripRect;
}

// 候補が変わるたび、下線が描かれてから位置を取り直す
watch(() => [suggest.items.value, suggest.focus.value, variant.value], () => { void nextTick(updateAnchor); }, { flush: 'post', immediate: true });

let frame = 0;

function scheduleUpdate() {
	if (suggest.items.value.length === 0) return;
	cancelAnimationFrame(frame);
	frame = requestAnimationFrame(updateAnchor);
}

onMounted(() => {
	updateAnchor();
	window.addEventListener('resize', scheduleUpdate, { passive: true });
	window.addEventListener('scroll', scheduleUpdate, { passive: true, capture: true });
	window.visualViewport?.addEventListener('resize', scheduleUpdate, { passive: true });
	window.visualViewport?.addEventListener('scroll', scheduleUpdate, { passive: true });
});

onBeforeUnmount(() => {
	cancelAnimationFrame(frame);
	window.removeEventListener('resize', scheduleUpdate);
	window.removeEventListener('scroll', scheduleUpdate, { capture: true });
	window.visualViewport?.removeEventListener('resize', scheduleUpdate);
	window.visualViewport?.removeEventListener('scroll', scheduleUpdate);
});
</script>
