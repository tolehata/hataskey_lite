<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<span v-if="parts.length" :style="nowrap ? 'white-space: pre; word-wrap: normal; overflow: hidden; text-overflow: ellipsis;' : 'white-space: pre-wrap;'">
	<Mfm v-for="(part, index) in parts" :key="index" :text="part.text" :author="part.note.user" :emojiUrls="'emojis' in part.note ? part.note.emojis : undefined" :plain="true" :nowrap="nowrap" :nyaize="nyaize" :punctuationWrap="punctuationWrap"/>
</span>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import type { entities } from 'cherrypick-js';
import Mfm from '@/components/global/MkMfm.js';
import { getNoteSummaryParts } from '@/utility/get-note-summary.js';

const props = withDefaults(defineProps<{
	note?: entities.Note | null;
	nowrap?: boolean;
	nyaize?: 'respect' | boolean;
	punctuationWrap?: boolean;
	hideReferencesUnderCw?: boolean;
}>(), { nowrap: true });
const parts = computed(() => getNoteSummaryParts(props.note, { hideReferencesUnderCw: props.hideReferencesUnderCw }));
</script>

