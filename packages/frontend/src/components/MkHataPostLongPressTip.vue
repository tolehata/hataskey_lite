<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-19 利用者の指示): 投稿ボタンの長押しの案内（吹き出し）。スマホで投稿のメニュー（▼）を出さなくなったので、初めの1回だけ出す。
投稿フォームの見出し・枠は中身を切る（overflow: clip）ので、吹き出しは body に出して、ボタンの位置から fixed で置く（スクロール・画面の大きさの変化に合わせて動く）。
ボタンが見えていないあいだ（畳んだ投稿欄の中＝inert・透明・画面の外）は出さない。投稿欄が開いたことは resize・scroll では分からないので、短い間隔でも見直す。
-->
<template>
<Teleport to="body">
	<div v-if="position" ref="rootEl" :class="$style.root" role="note" :data-placement="placement" :style="position" data-post-long-press-tip>
		<p :class="$style.text"><b>投稿に関する操作が必要ですか？</b><span>Hataskey Lite では、このボタンを長押しすると投稿のメニュー（{{ examples }}）を開けます。</span></p>
		<button type="button" :class="$style.close" @click="emit('dismiss')">わかった</button>
	</div>
</Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';

// placement: 吹き出しをボタンの下に出す（below・三角は上）か、上に出す（above・三角は下）か
// examples: メニューで何ができるかの例（呼び出し元の投稿フォームで中身がちがう）
const props = withDefaults(defineProps<{ anchor: HTMLElement | null; placement?: 'below' | 'above'; examples?: string }>(), { placement: 'below', examples: '下書き・予約投稿など' });
const emit = defineEmits<{ dismiss: [] }>();

/** モーダルや窓の外（タイムラインの上の投稿欄・UI S の投稿欄）にあるときの z-index。今までの値 */
const BASE_Z_INDEX = 30000;

const rootEl = shallowRef<HTMLElement | null>(null);
const position = ref<Record<string, string> | null>(null);
let frame: number | undefined;
let poll: number | undefined;

// ボタンが本当に見えているか（畳んだ投稿欄の中・透明・画面の外なら見えていない）
function anchorVisible(anchor: HTMLElement, rect: DOMRect): boolean {
	if (rect.width === 0 && rect.height === 0) return false;
	if (anchor.closest('[inert]')) return false;
	// checkVisibility は iOS Safari 17.4 より前には無い
	if ('checkVisibility' in anchor && !anchor.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
	return rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
}

function place(): void {
	frame = undefined;
	const anchor = props.anchor;
	if (!anchor || !anchor.isConnected) { position.value = null; return; }
	const rect = anchor.getBoundingClientRect();
	if (!anchorVisible(anchor, rect)) { position.value = null; return; }
	// 右端はボタンの右端にそろえる（三角がボタンの真ん中あたりに来る）。画面の端から 12px は空ける
	const right = Math.max(12, window.innerWidth - rect.right);
	const zIndex = String(layerAbove(anchor));
	// モーダルのフォーカストラップは、body の直下にあるほかの要素を inert にする（あとから開いたメニューを閉じたときなど）。
	// ボタンが押せる状態（上で inert の中でないことを見ている）なのに吹き出しだけ押せない、を残さない
	if (rootEl.value?.inert) rootEl.value.inert = false;
	position.value = props.placement === 'above'
		? { right: `${right}px`, bottom: `${window.innerHeight - rect.top + 10}px`, zIndex }
		: { right: `${right}px`, top: `${rect.bottom + 10}px`, zIndex };
}

/**
 * 旗鯖fork(2026-11-28 利用者の報告): 吹き出しは body に出すので、投稿フォームがモーダルの中（スマホの投稿ダイアログ。MkModal の z-index は 100万台）に
 * あると、決め打ちの z-index ではモーダルの下に潜って「わかった」を押せなかった。ボタンが乗っている層のすぐ上に置く。
 * （層は 100 刻みで取られるので +1 なら、あとから開くメニューや絵文字ピッカーの下には入る）
 */
function layerAbove(anchor: HTMLElement): number {
	let layer = BASE_Z_INDEX - 1;
	for (let el: HTMLElement | null = anchor; el; el = el.parentElement) {
		const z = Number.parseInt(window.getComputedStyle(el).zIndex, 10);
		if (Number.isFinite(z) && z > layer) layer = z;
	}
	return layer + 1;
}

function schedule(): void {
	frame ??= window.requestAnimationFrame(place);
}

watch(() => [props.anchor, props.placement], schedule);

onMounted(() => {
	place();
	window.addEventListener('resize', schedule);
	window.addEventListener('scroll', schedule, true);
	poll = window.setInterval(schedule, 250);
});

onBeforeUnmount(() => {
	if (frame !== undefined) window.cancelAnimationFrame(frame);
	if (poll !== undefined) window.clearInterval(poll);
	window.removeEventListener('resize', schedule);
	window.removeEventListener('scroll', schedule, true);
});
</script>

<style lang="scss" module>
.root {
	position: fixed;
	z-index: 30000;
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	gap: 8px;
	width: min(268px, calc(100vw - 24px));
	padding: 12px 14px;
	border-radius: 14px;
	background: var(--MI_THEME-accent, var(--hl-accent, #c2416a));
	color: var(--MI_THEME-fgOnAccent, var(--hl-on-accent, #fff));
	box-shadow: 0 10px 28px -12px rgba(0, 0, 0, 0.45);
	font-size: 12.5px;
	line-height: 1.6;
	text-align: left;
	animation: tipIn 0.32s cubic-bezier(0.22, 1, 0.36, 1) both;

	// 吹き出しの三角（ボタンの真下・真上から出る）
	&::before {
		content: '';
		position: absolute;
		top: -6px;
		right: 20px;
		width: 12px;
		height: 12px;
		border-radius: 2px;
		background: inherit;
		transform: rotate(45deg);
	}

	&[data-placement='above']::before { top: auto; bottom: -6px; }
}

.text {
	display: flex;
	flex-direction: column;
	gap: 2px;
	margin: 0;

	b { font-size: 13px; }
}

.close {
	align-self: flex-end;
	min-height: 32px;
	padding: 0 14px;
	border: 0;
	border-radius: 999px;
	background: color-mix(in srgb, currentColor 18%, transparent);
	color: inherit;
	font: inherit;
	font-weight: 700;
	cursor: pointer;
}

@keyframes tipIn {
	from { opacity: 0; transform: translateY(-4px); }
	to { opacity: 1; transform: none; }
}

@media (prefers-reduced-motion: reduce) {
	.root { animation: none; }
}
</style>
