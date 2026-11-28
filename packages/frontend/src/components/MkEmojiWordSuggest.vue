<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: 言葉から絵文字を提案する：候補の帯・吹き出し（emoji-suggest/DESIGN.md §3〜4。見た目の正本は emoji-suggest-mock.html）。
⚠️候補は必ず入力中の行より上に出す（下には OS の予測変換・IME の変換候補窓が出る）。
body へ Teleport して position: fixed で置く（投稿ダイアログ・デッキのカラム・Hatask のカードは overflow で切るため）。
-->
<template>
<Teleport to="body">
	<div
		v-if="items.length > 0 && anchorRect != null"
		ref="rootEl"
		data-emoji-word-suggest
		:class="[$style.root, variant === 'bubble' ? $style.bubble : $style.strip, density === 'compact' ? $style.compact : density === 'touch' ? $style.touch : null]"
		:style="rootStyle"
		:data-side="side"
		:data-own-theme="theme['--sg-bg'] ? 'true' : undefined"
		:data-arming="armed ? undefined : 'true'"
		role="listbox"
		:aria-label="copy.candidates.replace('{word}', currentWord)"
	>
		<div v-if="variant === 'bubble'" :class="$style.head">
			<span><b>{{ copy.replace.replace('{word}', currentWord) }}</b></span>
			<span v-if="items.length > 1">{{ items.length }}</span>
		</div>
		<span v-else-if="density !== 'touch'" data-word :class="$style.word" :data-on="selecting ? 'true' : undefined">
			<b>{{ currentWord }}</b>
			<small v-if="density === 'compact'">:{{ items[focus]?.name }}:</small>
		</span>
		<div ref="listEl" data-list data-wrap="true" :class="$style.list" :style="{ maxHeight: `${listMaxHeight}px` }">
			<button
				v-for="(item, i) in items"
				:key="item.name"
				type="button"
				:data-index="i"
				:data-on="selecting && i === focus ? 'true' : undefined"
				:class="$style.chip"
				:aria-label="`:${item.name}:`"
				:aria-selected="selecting && i === focus"
				role="option"
				@mousedown.prevent
				@pointerdown="onChipPointerDown(i, $event)"
				@pointerup="cancelPress"
				@pointerleave="cancelPress"
				@pointercancel="cancelPress"
				@click.capture.stop="onChipClick(i)"
			><!-- 捕捉段階で受ける：中の絵文字の部品（MkCustomEmoji）は自分のクリックで伝播を止めるので、通常の @click だと絵を押したときに届かない -->
				<MkCustomEmoji :name="`:${item.name}:`" :normal="true" :fallbackToImage="true" :class="$style.emoji"/>
				<span :class="$style.name">{{ item.name }}</span>
			</button>
		</div>
		<span v-if="variant === 'strip' && density === 'normal'" :class="$style.hint">
			<template v-if="selecting"><kbd>Tab</kbd>{{ copy.next }} <kbd>Enter</kbd>{{ copy.insert }} <kbd>Esc</kbd></template>
			<template v-else><kbd>Tab</kbd>{{ copy.choose }} <kbd>Esc</kbd></template>
		</span>
		<button
			v-if="variant === 'strip' && density !== 'normal'"
			type="button"
			data-close
			:class="$style.close"
			:aria-label="copy.close"
			@mousedown.prevent
			@pointerdown="onClosePointerDown"
			@pointerup="cancelPress"
			@pointerleave="cancelPress"
			@pointercancel="cancelPress"
			@click="onCloseClick"
		><i class="ti ti-x"></i></button>
		<div v-if="variant === 'bubble' && density !== 'touch'" :class="$style.foot">
			<template v-if="selecting">
				<span><kbd>Tab</kbd> {{ copy.next }}</span><span><kbd>Shift</kbd>+<kbd>Tab</kbd> {{ copy.prev }}</span><span><kbd>Enter</kbd> {{ copy.insert }}</span><span><kbd>Esc</kbd> {{ copy.stop }}</span>
			</template>
			<template v-else>
				<span><kbd>Tab</kbd> {{ copy.choose }}</span><span>{{ copy.enterKeepsNewline }}</span><span><kbd>Esc</kbd> {{ copy.close }}</span>
			</template>
		</div>
	</div>
	<div v-if="peek != null" data-peek :data-own-theme="theme['--sg-bg'] ? 'true' : undefined" :class="$style.peek" :style="{ ...theme, left: `${peek.x}px`, bottom: `${peek.bottom}px`, zIndex }">
		<MkCustomEmoji :name="`:${peek.name}:`" :normal="true" :fallbackToImage="true" :class="$style.peekEmoji"/>
		<b>:{{ peek.name }}:</b>
	</div>
</Teleport>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue';
import type { EmojiWordMatch } from '@/utility/emoji-word-suggest.js';
import { claimZIndex } from '@/os.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	items: readonly EmojiWordMatch[];
	focus: number;
	selecting: boolean;
	armed: boolean;
	variant: 'bubble' | 'strip';
	density: 'normal' | 'compact' | 'touch';
	/** 帯なら投稿欄の矩形、吹き出しなら置き換わる言葉の矩形（画面座標） */
	anchorRect: DOMRect | null;
	/** 入力中の行（置き換わる言葉）の矩形。上に入らず下へ出すときは、この行の下に置く */
	lineRect?: DOMRect | null;
	/** --sg-bg / --sg-fg / --sg-accent / --sg-line */
	theme: Record<string, string>;
}>();

const emit = defineEmits<{
	(ev: 'pick', index: number): void;
	(ev: 'close'): void;
	(ev: 'mute'): void;
}>();

const copy = i18n.ts._hata._emojiWordSuggest;
const zIndex = claimZIndex('high');

const STRIP_GAP = 8;
const BUBBLE_GAP = 10;
const TOP_MARGIN = 6;
const STRIP_INSET = 6;
const LONG_PRESS_PEEK_MS = 380;
const LONG_PRESS_MUTE_MS = 600;
/** 一覧の外側（余白・枠・見出し・案内）の高さ。上に伸ばせる高さから引く */
const CHROME = { strip: 14, bubble: 68 } as const;
/** 4段ぶん（emoji-suggest/DESIGN.md §4-1） */
const MAX_LIST = { normal: 184, compact: 176, touch: 240 } as const;
/** 1段ぶん（候補の高さ＋一覧の余白）。これより低くすると候補1件でも一覧がスクロールになる */
const MIN_LIST = { normal: 48, compact: 48, touch: 60 } as const;

const rootEl = useTemplateRef('rootEl');
const listEl = useTemplateRef('listEl');
const bubbleWidth = ref(0);

const currentWord = computed(() => props.items[props.focus]?.word ?? props.items[0]?.word ?? '');
const gap = computed(() => props.variant === 'bubble' ? BUBBLE_GAP : STRIP_GAP);

/** 上に置いたときに一覧へ使える高さ */
const roomAbove = computed(() => props.anchorRect == null ? 0 : props.anchorRect.top - gap.value - TOP_MARGIN - CHROME[props.variant]);
/** 入力中の行の下端（下に出すときの基準） */
const lineBottom = computed(() => props.lineRect?.bottom ?? props.anchorRect?.bottom ?? 0);

// 2026-11-28 利用者の指示：入力中の文字に被さらないよう、上に1段ぶんも入らないときは行の下に出す（口の向きも入れ替える）
const side = computed<'above' | 'below'>(() => roomAbove.value >= MIN_LIST[props.density] ? 'above' : 'below');

const listMaxHeight = computed(() => {
	const base = MAX_LIST[props.density];
	if (props.anchorRect == null) return base;
	const room = side.value === 'above'
		? roomAbove.value
		: window.innerHeight - (lineBottom.value + gap.value) - TOP_MARGIN - CHROME[props.variant];
	return Math.max(MIN_LIST[props.density], Math.min(base, Math.floor(room)));
});

const rootStyle = computed(() => {
	const rect = props.anchorRect;
	if (rect == null) return {};
	const style: Record<string, string | number> = { ...props.theme, zIndex };
	if (side.value === 'above') style.bottom = `${window.innerHeight - (rect.top - gap.value)}px`;
	else style.top = `${lineBottom.value + gap.value}px`;
	if (props.variant === 'strip') {
		style.left = `${rect.left + STRIP_INSET}px`;
		style.width = `${Math.max(0, rect.width - STRIP_INSET * 2)}px`;
	} else {
		const width = bubbleWidth.value;
		const left = Math.max(4, Math.min(rect.left - 14, window.innerWidth - width - 4));
		style.left = `${left}px`;
		style['--tip'] = `${Math.max(10, Math.min(rect.left - left + 4, Math.max(10, width - 24)))}px`;
	}
	return style;
});

// 吹き出しは描いてから幅を測り、画面の右端からはみ出さないよう置き直す
watch(() => [props.items, props.variant, props.anchorRect], () => {
	void nextTick(() => { if (props.variant === 'bubble' && rootEl.value) bubbleWidth.value = rootEl.value.offsetWidth; });
}, { immediate: true });

// 選んだ候補が帯の中で隠れていたら、見える位置まで送る
watch(() => [props.focus, props.selecting], () => {
	if (!props.selecting) return;
	void nextTick(() => {
		const chip = listEl.value?.querySelector<HTMLElement>(`[data-index="${props.focus}"]`);
		chip?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	});
});

// 長押し：候補は拡大して見る（指を離しても入らない）、× はこの言葉では出さない
let pressTimer: number | null = null;
let suppressClick = false;
const peek = ref<{ name: string; x: number; bottom: number } | null>(null);

function cancelPress() {
	if (pressTimer != null) { window.clearTimeout(pressTimer); pressTimer = null; }
	peek.value = null;
}

function onChipPointerDown(index: number, ev: PointerEvent) {
	suppressClick = false;
	if (ev.pointerType === 'mouse') return;
	const target = ev.currentTarget as HTMLElement;
	cancelPress();
	pressTimer = window.setTimeout(() => {
		pressTimer = null;
		suppressClick = true;
		const r = target.getBoundingClientRect();
		peek.value = { name: props.items[index]?.name ?? '', x: Math.max(4, r.left + r.width / 2 - 50), bottom: window.innerHeight - r.top + 8 };
	}, LONG_PRESS_PEEK_MS);
}

function onChipClick(index: number) {
	if (suppressClick) { suppressClick = false; return; }
	if (!props.armed) return;
	emit('pick', index);
}

function onClosePointerDown() {
	suppressClick = false;
	cancelPress();
	pressTimer = window.setTimeout(() => {
		pressTimer = null;
		suppressClick = true;
		emit('mute');
	}, LONG_PRESS_MUTE_MS);
}

function onCloseClick() {
	if (suppressClick) { suppressClick = false; return; }
	emit('close');
}

onBeforeUnmount(cancelPress);
</script>

<style lang="scss" module>
.root {
	/* 色はテーマの変数をそのまま使う（ライト・ダークにその場で追従）。UI S の中だけ --sg-* で上書きされる */
	--sgc-bg: var(--sg-bg, var(--MI_THEME-popup, var(--MI_THEME-panel)));
	--sgc-fg: var(--sg-fg, var(--MI_THEME-fg));
	--sgc-accent: var(--sg-accent, var(--MI_THEME-accent));
	--sgc-line: var(--sg-line, var(--MI_THEME-divider));
	position: fixed;
	box-sizing: border-box;
	color: var(--sgc-fg);
	background: var(--sgc-bg);
	border: 1px solid var(--sgc-line);
	font-size: 12px;
	animation: sgIn 140ms ease-out;
}

/* 帯：候補が多いと折り返して上に伸びる（下端は投稿欄の上に固定） */
.strip {
	display: flex;
	align-items: flex-start;
	gap: 10px;
	padding: 6px 8px 6px 12px;
	border-radius: 14px;
	box-shadow: 0 8px 22px rgb(0 0 0 / 10%), 0 1px 3px rgb(0 0 0 / 6%);
	backdrop-filter: blur(22px) saturate(1.15);
}

.word {
	flex: none;
	min-height: 44px;
	display: flex;
	align-items: center;
	gap: 4px;
	white-space: nowrap;
	color: color-mix(in srgb, var(--sgc-fg) 62%, transparent);

	b {
		font-weight: 600;
		color: var(--sgc-fg);
		border-bottom: 2px dotted var(--sgc-accent);
		padding: 0 1px;
	}

	&[data-on] b { border-bottom-style: solid; }
}

.list {
	position: relative;
	flex: 1;
	min-width: 0;
	display: flex;
	flex-wrap: wrap;
	gap: 4px 6px;
	padding: 2px;
	overflow-x: hidden;
	overflow-y: auto;
	overscroll-behavior: contain;
	scrollbar-width: thin;
}

.chip {
	flex: none;
	display: flex;
	align-items: center;
	gap: 6px;
	min-height: 40px;
	padding: 4px 9px 4px 5px;
	border: 1px solid transparent;
	border-radius: 10px;
	background: none;
	color: inherit;
	font: inherit;
	cursor: pointer;
	transition: opacity 260ms linear, background-color 120ms, border-color 120ms;

	&:hover { background: color-mix(in srgb, var(--sgc-fg) 6%, transparent); }

	&[data-on] {
		background: color-mix(in srgb, var(--sgc-accent) 13%, transparent);
		border-color: color-mix(in srgb, var(--sgc-accent) 55%, transparent);

		.emoji { transform: scale(1.18); }
		.name { color: var(--sgc-fg); font-weight: 600; }
	}
}

/* 出た直後は押せない（打鍵の勢いで指が乗るのを防ぐ）。薄い状態から濃くなったら押せる */
.root[data-arming] .chip {
	opacity: .45;
	pointer-events: none;
}

.emoji {
	width: 28px;
	height: 28px;
	font-size: 28px;
	transition: transform 140ms ease-out;
	/* 絵はクリックの的にしない（押したら必ずボタンが受ける） */
	pointer-events: none;
}

.name {
	font-size: 12px;
	white-space: nowrap;
	color: color-mix(in srgb, var(--sgc-fg) 72%, transparent);
}

.hint {
	flex: none;
	min-height: 44px;
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 11px;
	white-space: nowrap;
	color: color-mix(in srgb, var(--sgc-fg) 55%, transparent);
}

kbd {
	font-family: inherit;
	font-size: 10.5px;
	padding: 0 4px;
	border: 1px solid color-mix(in srgb, var(--sgc-fg) 25%, transparent);
	border-bottom-width: 2px;
	border-radius: 4px;
	background: color-mix(in srgb, var(--sgc-fg) 6%, transparent);
	color: var(--sgc-fg);
}

.close {
	flex: none;
	width: 32px;
	height: 32px;
	margin-top: 6px;
	border: 0;
	border-radius: 8px;
	background: none;
	color: color-mix(in srgb, var(--sgc-fg) 55%, transparent);
	font-size: 16px;
	cursor: pointer;

	&:hover { background: color-mix(in srgb, var(--sgc-fg) 7%, transparent); }
}

/* 細い帯（デッキ）：名前は選んでいる1つだけ左に出す */
.compact {
	gap: 6px;
	padding: 4px 4px 4px 8px;

	.chip { min-width: 38px; padding: 4px; justify-content: center; }
	.name { display: none; }

	.word {
		min-height: 40px;
		max-width: 96px;
		overflow: hidden;
		flex-direction: column;
		align-items: flex-start;
		justify-content: center;
		gap: 0;
		line-height: 1.25;

		small {
			max-width: 96px;
			overflow: hidden;
			text-overflow: ellipsis;
			font-size: 10.5px;
			font-weight: 600;
			color: var(--sgc-fg);
		}
	}
}

/* 指向け（スマホ）：52px 角・間 10px。置き換わる言葉の表示は省く */
.touch {
	gap: 6px;
	padding: 6px 6px 6px 10px;

	.list { gap: 8px 10px; }

	.chip {
		flex-direction: column;
		justify-content: center;
		gap: 2px;
		min-width: 52px;
		min-height: 52px;
		padding: 4px 8px;

		&[data-on] .emoji { transform: none; }
	}

	.emoji { width: 30px; height: 30px; font-size: 30px; }
	.name { max-width: 64px; overflow: hidden; text-overflow: ellipsis; font-size: 10px; }
	.close { margin-top: 10px; }
}

/* 吹き出し：置き換わる言葉の真上。しっぽは下向き */
.bubble {
	min-width: 220px;
	max-width: min(420px, calc(100vw - 8px));
	padding: 6px;
	border-radius: 12px;
	box-shadow: 0 10px 28px rgb(0 0 0 / 14%), 0 1px 3px rgb(0 0 0 / 7%);

	&::before {
		content: "";
		position: absolute;
		bottom: -6px;
		left: var(--tip, 18px);
		width: 10px;
		height: 10px;
		background: var(--sgc-bg);
		border-right: 1px solid var(--sgc-line);
		border-bottom: 1px solid var(--sgc-line);
		transform: rotate(45deg);
	}

	/* 行の下に出したときは口を上向きに */
	&[data-side="below"]::before {
		top: -6px;
		bottom: auto;
		border: 0;
		border-left: 1px solid var(--sgc-line);
		border-top: 1px solid var(--sgc-line);
	}
}

/* 行の下に出したときは、下から伸びてくる動きに */
.root[data-side="below"] {
	animation-name: sgInBelow;
}

@keyframes sgInBelow {
	from { opacity: 0; transform: translateY(-3px); }
}

.head {
	display: flex;
	justify-content: space-between;
	gap: 12px;
	padding: 2px 6px 6px;
	font-size: 11.5px;
	color: color-mix(in srgb, var(--sgc-fg) 60%, transparent);

	b { font-weight: 600; color: var(--sgc-fg); }
}

.foot {
	display: flex;
	flex-wrap: wrap;
	gap: 10px;
	margin-top: 6px;
	padding: 6px 6px 2px;
	border-top: 1px solid var(--sgc-line);
	font-size: 11px;
	color: color-mix(in srgb, var(--sgc-fg) 55%, transparent);
}

.peek {
	/* 色はテーマの変数をそのまま使う（ライト・ダークにその場で追従）。UI S の中だけ --sg-* で上書きされる */
	--sgc-bg: var(--sg-bg, var(--MI_THEME-popup, var(--MI_THEME-panel)));
	--sgc-fg: var(--sg-fg, var(--MI_THEME-fg));
	--sgc-accent: var(--sg-accent, var(--MI_THEME-accent));
	--sgc-line: var(--sg-line, var(--MI_THEME-divider));
	position: fixed;
	width: 100px;
	box-sizing: border-box;
	padding: 10px 8px 8px;
	border: 1px solid var(--sgc-line);
	border-radius: 14px;
	background: var(--sgc-bg);
	color: var(--sgc-fg);
	box-shadow: 0 12px 30px rgb(0 0 0 / 18%);
	text-align: center;
	pointer-events: none;

	b { display: block; overflow: hidden; text-overflow: ellipsis; font-size: 12px; }
}

.peekEmoji {
	display: block;
	width: 72px;
	height: 72px;
	margin: 0 auto 4px;
	font-size: 72px;
}

/* 旗鯖fork: Hataskey UI のすりガラスが有効なら、上下のナビと同じ式で透過率（simpleUi.glassUiCardOpacity →
   --htk-glass-card-opacity）を反映する。UI S の中（自前の色を持つとき）は UI S の色のまま */
:global(html.hataGlassUi) .root:not([data-own-theme]),
:global(html.hataGlassUi) .peek:not([data-own-theme]) {
	background: color-mix(in srgb, color-mix(in srgb, var(--MI_THEME-accent) 12%, var(--MI_THEME-panel)) var(--htk-glass-card-opacity, 55%), transparent);
	-webkit-backdrop-filter: blur(22px) saturate(1.5);
	backdrop-filter: blur(22px) saturate(1.5);
}

/* 吹き出しの口もガラス面と同じ色にする（ぼかしは本体に任せる） */
:global(html.hataGlassUi) .bubble:not([data-own-theme])::before {
	background: color-mix(in srgb, color-mix(in srgb, var(--MI_THEME-accent) 12%, var(--MI_THEME-panel)) var(--htk-glass-card-opacity, 55%), transparent);
}

@keyframes sgIn {
	from { opacity: 0; transform: translateY(3px); }
}

@media (prefers-reduced-motion: reduce) {
	.root, .root[data-side="below"] { animation: none; }
	.chip, .emoji { transition: none; }
}
</style>
