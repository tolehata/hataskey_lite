<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-19 利用者の指示): 投稿ボタンの名前を「にゃん」にする設定のときの、投稿ボタンのネコ。
旗鯖fork(2026-11-28 利用者の指示): 自前の SVG をやめて、Tabler Icons のネコ（ti-cat）にする（ほかのアイコンと同じ字体なので、ボタンの文字色で見える）。
送るとき（kicking）は、ネコが跳ねて、横のノート（ti-note）が上へ飛んでいく。フォントのアイコンは足やしっぽだけを動かせないので、待っているあいだは動かさない。
「視差効果を減らす」・アニメーション OFF のときは動かさず、送るあいだはノートを横に出すだけ。
-->
<template>
<span :class="$style.root" :data-kicking="kicking || undefined" :data-motion="String(motion)" aria-hidden="true">
	<!-- ノート（蹴られて飛ぶ）。送るあいだだけ -->
	<i v-if="kicking" class="ti ti-note" :class="$style.note" data-cat-note></i>
	<i class="ti ti-cat" :class="$style.cat"></i>
</span>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ kicking?: boolean; motion?: boolean }>(), { kicking: false, motion: true });
</script>

<style lang="scss" module>
.root {
	position: relative;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 1.35em;
	height: 1.35em;
	line-height: 0;
}

// 変形を効かせるため inline-block。本体の .ti は絵を字の 128% で描くので、今までの絵（1.35em）とほぼ同じ大きさになる
.cat {
	display: inline-block;
	font-size: 1.05em;
	vertical-align: 0;
	transform-origin: 50% 100%;
}

.note {
	position: absolute;
	top: -0.3em;
	right: -0.42em;
	display: inline-block;
	font-size: 0.5em;
	vertical-align: 0;
	transform-origin: 50% 100%;
}

// 送るとき：ネコが跳ねる → ノートが上へ飛ぶ（くり返す）
.root[data-motion='true'][data-kicking] .cat { animation: catHop 0.9s cubic-bezier(0.3, 0, 0.2, 1) infinite; }
.root[data-motion='true'][data-kicking] .note { animation: noteFly 0.9s cubic-bezier(0.3, 0, 0.2, 1) infinite; }

@keyframes catHop {
	0%, 20% { transform: translateY(0) rotate(0deg); }
	36% { transform: translateY(-0.14em) rotate(-10deg); }
	56%, 100% { transform: translateY(0) rotate(0deg); }
}

@keyframes noteFly {
	0%, 30% { transform: translate(0, 0) rotate(0deg); opacity: 1; }
	70% { transform: translate(0.5em, -1.6em) rotate(18deg); opacity: 0; }
	71% { transform: translate(0, 0.6em) rotate(0deg); opacity: 0; }
	100% { transform: translate(0, 0) rotate(0deg); opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
	.root .cat, .root .note { animation: none !important; }
}
</style>
