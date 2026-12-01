<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only

Hataskey fork(2026-11-30 利用者の指示「動作を軽く。表現は全部そのまま」): ナビバーの通知の輪。
通知が出ている間（5秒）、経過時間は毎フレーム変わる。それを ui/simple.vue のテンプレートが直接読むと、
4千行ある simple.vue 全体が毎フレーム描き直されていた。経過時間は Ref のまま受け取り、ここ（輪だけ）で読む。
渡る値は前と同じなので、輪の動きは変わらない。
-->
<template>
<MkNotificationToastRing :target="target" :elapsed="motion ? source.elapsed.value : source.duration.value" :duration="source.duration.value" integrated :motion="motion"/>
</template>

<script lang="ts" setup>
import type { Ref } from 'vue';
import MkNotificationToastRing from '@/components/MkNotificationToastRing.vue';

defineProps<{
	target: HTMLElement | null;
	motion: boolean;
	/** 経過時間と長さ。Ref のまま渡す（親のテンプレートで .value を読まない） */
	source: { elapsed: Readonly<Ref<number>>; duration: Readonly<Ref<number>> };
}>();
</script>
