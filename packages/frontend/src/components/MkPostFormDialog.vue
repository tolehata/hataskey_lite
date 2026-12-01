<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModal
	ref="modal"
	:preferType="'dialog'"
	@click="onBgClick()"
	@closed="onModalClosed()"
	@esc="onEsc"
>
	<div :class="$style.shell">
		<MkPostForm
			ref="form"
			:class="$style.form"
			v-bind="props"
			autofocus
			freezeAfterPosted
			@posted="onPosted"
			@cancel="_close()"
			@esc="_close()"
		/>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue';
import type { PostFormProps } from '@/types/post-form.js';
import MkModal from '@/components/MkModal.vue';
import MkPostForm from '@/components/MkPostForm.vue';
import { attachKeyboardPanGuard } from '@/utility/keyboard-pan-guard.js';

const props = withDefaults(defineProps<PostFormProps & {
	instant?: boolean;
	fixed?: boolean;
	autofocus?: boolean;
	updateMode?: boolean;
}>(), {
	initialLocalOnly: undefined,
	restoreDraft: true,
});

const emit = defineEmits<{
	(ev: 'closed'): void;
	(ev: 'posted'): void;
}>();

const modal = useTemplateRef('modal');
const form = useTemplateRef('form');

// Hataskey fork(2026-11-29 利用者の報告): iPhone・Android でキーボードが出ている間、スクロールしない所をなぞると
// 文書ごとキーボードの高さ分ずれてフォームが上下に粗ぶる。開いている間だけ、その抜けを止める
// 2026-11-30: 見る範囲はこのダイアログ（背景を含む）だけ。閉じると決まった時点で外す（閉じる動きの間も残さない）
let detachPanGuard: (() => void) | null = null;

function releasePanGuard() { detachPanGuard?.(); detachPanGuard = null; }

onMounted(() => {
	detachPanGuard = attachKeyboardPanGuard(() => {
		const el: unknown = modal.value?.$el;
		return el instanceof Element ? el : null;
	});
});
onBeforeUnmount(releasePanGuard);

function onPosted() {
	emit('posted');
	releasePanGuard();
	modal.value?.close({
		useSendAnimation: true,
	});
}

async function _close() {
	const canClose = await form.value?.canClose();
	if (!canClose) return;
	form.value?.abortUploader();
	releasePanGuard();
	modal.value?.close();
}

function onEsc() {
	_close();
}

function onBgClick() {
	_close();
}

function onModalClosed() {
	emit('closed');
}
</script>

<style lang="scss" module>
.shell {
	display: flex;
	flex-direction: column;
	width: 100%;
	max-width: 640px;
	max-height: calc(100% - env(safe-area-inset-bottom));
	min-height: 0;
	margin: 0 auto auto auto;
}

.form {
	flex: 1 1 auto;
	min-height: 0;
	margin: 0;
	overflow: auto;

  &::-webkit-scrollbar {
    display: none;
  }
}
</style>
