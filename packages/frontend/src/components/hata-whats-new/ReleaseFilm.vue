<!-- SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: Hataskey Lite のリリースフィルム（30秒で継ぎ目なくループ）。描画は film/ に任せ、ここは時計と表示の条件だけを持つ。
⚠️毎フレームの描画は Vue の再描画を通さない（時計から直接 canvas に描く）。 -->
<template>
<div ref="root" :class="$style.film" :data-orientation="orientation" data-release-film>
	<canvas :key="canvasKey" ref="canvas" :class="$style.canvas"></canvas>
</div>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { createReleaseFilm, orientationFor } from './film/film.js';
import { FILM_DURATION } from './film/timeline.js';
import { createFilmClock } from './film/clock.js';
import type { ReleaseFilm } from './film/film.js';
import type { Orientation } from './film/layout.js';

const props = defineProps<{
	/** そのページを見ているあいだだけ true（ページ移動・閉じるで false） */
	active: boolean;
	/** false なら静止画（タブが裏）。アニメーション設定・動きを減らす設定では止めない（lite-14.0b） */
	motion: boolean;
}>();

const root = useTemplateRef('root');
const canvas = useTemplateRef('canvas');
const orientation = ref<Orientation>('landscape');
const canvasKey = ref(0);
let film: ReleaseFilm | null = null;
let preferGl = true;
let observer: ResizeObserver | null = null;
let disposed = false;
const clock = createFilmClock({ duration: FILM_DURATION, onFrame: t => film?.renderFrame(t) });

// ⚠️動かすのは WebGL のときだけ。2D（WebGL2 が無い・失った）は古く遅い端末なので静止画にする。
const animatable = () => film?.mode === 'gl' && props.motion && !disposed;
const playing = () => animatable() && props.active;

/** 今のコマを描き直す。止める前のコマを保つ（静止画へ跳ばない）。動かせないときだけ静止画 */
function redraw(): void {
	if (!film) return;
	if (animatable()) film.renderFrame(clock.time);
	else film.renderPoster();
}

function resize(): void {
	const el = root.value;
	if (!el || !film) return;
	const w = el.clientWidth, h = el.clientHeight;
	orientation.value = orientationFor(w, h);
	film.resize(w, h, window.devicePixelRatio || 1);
	clock.setVisible(!window.document.hidden && w > 0 && h > 0);
	// 大きさが変わると canvas は消えるので、次のフレームを待たずに描き直す（黒いコマを出さない）
	redraw();
}

function apply(): void {
	if (!film) return;
	if (playing()) clock.play();
	else { clock.pause(); redraw(); }
}

function build(): void {
	film?.dispose();
	film = canvas.value ? createReleaseFilm(canvas.value, { preferGl, onLost }) : null;
	resize();
	apply();
}

/** WebGL のコンテキストを失ったら、canvas を作り直して 2D の静止画にする */
function onLost(): void {
	if (disposed) return;
	preferGl = false;
	clock.pause();
	canvasKey.value++;
	void nextTick(build);
}

function onVisibility(): void {
	const el = root.value;
	clock.setVisible(!window.document.hidden && (el?.clientWidth ?? 0) > 0);
}

watch(() => [props.active, props.motion], apply);

onMounted(() => {
	observer = new ResizeObserver(resize);
	if (root.value) observer.observe(root.value);
	window.document.addEventListener('visibilitychange', onVisibility);
	build();
});

onBeforeUnmount(() => {
	disposed = true;
	observer?.disconnect();
	window.document.removeEventListener('visibilitychange', onVisibility);
	clock.destroy();
	film?.dispose();
	film = null;
});
</script>

<style module>
.film { position: relative; width: 100%; height: 100%; overflow: hidden; background: #0b1424; }
.canvas { display: block; width: 100%; height: 100%; }
</style>
