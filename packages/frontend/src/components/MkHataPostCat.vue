<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-19 利用者の指示): 投稿ボタンの名前を「にゃん」にする設定のときの、投稿ボタンのネコ。
「↑」と同じくらい簡単な輪郭だけの絵（線は currentColor なので、ライト・ダークどちらでもボタンの文字色で見える）。
送るとき（kicking）は、ネコが後ろ足でノートを蹴り上げて、ノートが上へ飛んでいく。「視差効果を減らす」のときは動かさない。
-->
<template>
<span :class="$style.root" :data-kicking="kicking || undefined" :data-motion="String(motion)" aria-hidden="true">
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
		<!-- ノート（蹴られて飛ぶ） -->
		<g :class="$style.note">
			<rect x="15.2" y="3.2" width="6.2" height="7" rx="1.2"/>
			<path d="M16.9 5.6h2.8M16.9 7.8h2"/>
		</g>
		<!-- ネコ（頭と耳・からだ・しっぽ） -->
		<g :class="$style.cat">
			<path d="M4.2 12.6 3.6 8.8l2.6 1.6M10.4 12.6l.6-3.8-2.6 1.6"/>
			<path d="M3.8 13.4c0-2 1.6-3.2 3.5-3.2s3.5 1.2 3.5 3.2"/>
			<path d="M3.9 13.2c-.4 3.2 1.1 6.4 3.4 6.8h3.6c1.8 0 3-1.3 3.2-3"/>
			<path :class="$style.tail" d="M14.1 17c1.6 0 2.6-1 2.6-2.4"/>
			<path :class="$style.leg" d="M11.5 19.6l2.8-2.2"/>
			<circle cx="6" cy="13.6" r=".55" fill="currentColor" stroke="none"/>
			<circle cx="8.6" cy="13.6" r=".55" fill="currentColor" stroke="none"/>
		</g>
	</svg>
</span>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ kicking?: boolean; motion?: boolean }>(), { kicking: false, motion: true });
</script>

<style lang="scss" module>
.root {
	display: inline-flex;
	width: 1.35em;
	height: 1.35em;
	line-height: 0;

	svg { width: 100%; height: 100%; overflow: visible; }
}

.note, .cat, .tail, .leg { transform-box: fill-box; }
.leg { transform-origin: 0% 100%; }
.tail { transform-origin: 0% 100%; }
.note { transform-origin: 50% 100%; }

// 待っているあいだ：しっぽだけゆっくり
.root[data-motion='true'] .tail { animation: catTail 1.6s ease-in-out infinite alternate; }

// 送るとき：後ろ足で蹴る → ノートが上へ飛ぶ（くり返す）
.root[data-motion='true'][data-kicking] .leg { animation: catKick 0.9s cubic-bezier(0.3, 0, 0.2, 1) infinite; }
.root[data-motion='true'][data-kicking] .cat { animation: catHop 0.9s cubic-bezier(0.3, 0, 0.2, 1) infinite; }
.root[data-motion='true'][data-kicking] .note { animation: noteFly 0.9s cubic-bezier(0.3, 0, 0.2, 1) infinite; }

@keyframes catTail {
	from { transform: rotate(-8deg); }
	to { transform: rotate(10deg); }
}

@keyframes catKick {
	0%, 20% { transform: rotate(0deg); }
	38% { transform: rotate(-52deg); }
	60%, 100% { transform: rotate(0deg); }
}

@keyframes catHop {
	0%, 24% { transform: translateY(0); }
	36% { transform: translateY(-1.2px); }
	52%, 100% { transform: translateY(0); }
}

@keyframes noteFly {
	0%, 30% { transform: translate(0, 0) rotate(0deg); opacity: 1; }
	70% { transform: translate(3px, -10px) rotate(18deg); opacity: 0; }
	71% { transform: translate(0, 4px) rotate(0deg); opacity: 0; }
	100% { transform: translate(0, 0) rotate(0deg); opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
	.root .tail, .root .leg, .root .cat, .root .note { animation: none !important; }
}
</style>
