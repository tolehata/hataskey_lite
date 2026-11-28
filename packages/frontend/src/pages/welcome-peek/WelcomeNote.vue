<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<article class="peek-note" :data-compact="compact" :data-note-id="note.id">
	<div class="body">
		<a class="avatar" :href="`${serverUrl}/@${encodeURIComponent(note.user.username)}`" :aria-label="note.user.name" target="_blank" rel="noopener noreferrer"><img v-if="note.user.avatarUrl && !avatarFailed" :src="note.user.avatarUrl" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="avatarFailed = true"><span v-else>{{ note.user.name.slice(0, 1) }}</span></a>
		<div class="content">
			<header><div class="identity"><b><Mfm :plain="true" :text="note.user.name"/></b><span>@{{ note.user.username }}</span></div><a class="time" :href="noteUrl" target="_blank" rel="noopener noreferrer"><time :datetime="note.createdAt" :title="note.createdAt">{{ dateLabel }}</time></a></header>
			<details v-if="note.cw !== null" :open="contentOpen" @toggle="contentOpen = ($event.target as HTMLDetailsElement).open"><summary>{{ note.cw || (lang === 'ja' ? '内容の注意書き' : 'Content warning') }}</summary><div v-if="contentOpen" class="text"><Mfm :plain="true" :text="note.text"/></div></details>
			<div v-else-if="note.text" class="text"><Mfm :plain="true" :text="note.text"/></div>
			<div v-if="note.files.length && (note.cw === null || contentOpen)" class="files">
				<template v-for="file in note.files" :key="file.id">
					<details v-if="file.isSensitive" :open="visibleFiles[file.id] === true" @toggle="visibleFiles[file.id] = ($event.target as HTMLDetailsElement).open"><summary><i class="ti ti-eye-off" aria-hidden="true"></i>{{ lang === 'ja' ? '閲覧注意のファイル' : 'Sensitive file' }}</summary><a v-if="visibleFiles[file.id]" :href="file.url" target="_blank" rel="noopener noreferrer"><img v-if="file.type.startsWith('image/')" :src="file.thumbnailUrl || file.url" :alt="file.comment || file.name" loading="lazy" decoding="async" referrerpolicy="no-referrer"><span v-else>{{ file.name }}</span></a></details>
					<a v-else :href="file.url" target="_blank" rel="noopener noreferrer"><img v-if="file.type.startsWith('image/') && !failedFiles[file.id]" :src="file.thumbnailUrl || file.url" :alt="file.comment || file.name" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="failedFiles[file.id] = true"><span v-else><i :class="file.type.startsWith('video/') ? 'ti ti-movie' : file.type.startsWith('audio/') ? 'ti ti-music' : 'ti ti-file'" aria-hidden="true"></i>{{ file.name }}</span></a>
				</template>
			</div>
		</div>
	</div>
	<div v-if="note.reactions.length" class="reactions" :aria-label="lang === 'ja' ? 'リアクション' : 'Reactions'">
		<button v-for="reaction in note.reactions" :key="reaction.name" type="button" :aria-label="`${reaction.name} ${reaction.count}`" :title="reaction.name" @click="emit('signin')"><img v-if="reaction.image && !failedReactions[reaction.name]" :src="reaction.image" :alt="reaction.name" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="failedReactions[reaction.name] = true"><span v-else>{{ reaction.name }}</span><span>{{ reaction.count }}</span></button>
	</div>
	<footer>
		<button type="button" :aria-label="lang === 'ja' ? '返信するにはログイン' : 'Log in to reply'" @click="emit('signin')"><i class="ti ti-arrow-back-up" aria-hidden="true"></i><span v-if="note.repliesCount" class="reply-count">{{ note.repliesCount }}</span></button>
		<button type="button" :aria-label="lang === 'ja' ? 'リノートするにはログイン' : 'Log in to renote'" @click="emit('signin')"><i class="ti ti-repeat" aria-hidden="true"></i></button>
		<button type="button" :aria-label="lang === 'ja' ? 'リアクションするにはログイン' : 'Log in to react'" @click="emit('signin')"><i class="ti ti-mood-plus" aria-hidden="true"></i></button>
		<a :href="noteUrl" :aria-label="lang === 'ja' ? 'ノートを開く' : 'Open note'" target="_blank" rel="noopener noreferrer"><i class="ti ti-dots" aria-hidden="true"></i></a>
	</footer>
</article>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { url as serverUrl } from '@@/js/config.js';
import type { WelcomePublicNote } from '@/utility/welcome-public-notes.js';
import Mfm from '@/components/global/MkMfm.js';
const props = withDefaults(defineProps<{ note: WelcomePublicNote & { repliesCount?: number }; compact?: boolean; lang: 'ja' | 'en' }>(), { compact: false });
const emit = defineEmits<{ signin: [] }>();
const contentOpen = ref(false), avatarFailed = ref(false);
const visibleFiles = reactive<Record<string, boolean>>({}), failedFiles = reactive<Record<string, boolean>>({}), failedReactions = reactive<Record<string, boolean>>({});
watch(() => [props.note.id, props.note.cw], () => {
	contentOpen.value = false;
	for (const key of Object.keys(visibleFiles)) delete visibleFiles[key];
});
watch(() => props.note.id, () => {
	avatarFailed.value = false;
	for (const state of [failedFiles, failedReactions]) for (const key of Object.keys(state)) delete state[key];
});
const noteUrl = computed(() => `${serverUrl}/notes/${props.note.id}`);
const now = ref(Date.now());
let timer: number | undefined;
onMounted(() => { timer = window.setInterval(() => { now.value = Date.now(); }, 60_000); });
onBeforeUnmount(() => window.clearInterval(timer));
const dateLabel = computed(() => {
	const minutes = Math.max(0, Math.floor((now.value - Date.parse(props.note.createdAt)) / 60_000));
	if (minutes < 1) return props.lang === 'ja' ? 'いま' : 'now';
	if (minutes < 60) return `${minutes}${props.lang === 'ja' ? '分' : 'm'}`;
	return `${Math.floor(minutes / 60)}${props.lang === 'ja' ? '時間' : 'h'}`;
});
</script>
<style scoped>
.peek-note { position: relative; padding: 10px 10px 6px; font-size: 15.75px; color: var(--hk-fgStrong); min-width: 0; }
.body { display: flex; padding-bottom: 10px; }
.avatar { display: grid; place-items: center; flex: none; align-self: flex-start; width: 58px; height: 58px; margin: 16px 14px 0 0; border-radius: 50%; overflow: hidden; background: var(--hk-accentBg); color: var(--hk-fgStrong); font-weight: 700; font-size: 1.05em; }
.avatar img { width: 100%; height: 100%; object-fit: cover; }
.content { flex: 1; min-width: 0; }
header { display: flex; }
.identity { display: flex; align-items: baseline; white-space: nowrap; overflow: hidden; min-width: 0; }
.identity b { flex-shrink: 1; margin: 0 .5em 0 0; overflow: hidden; text-overflow: ellipsis; max-width: 300px; color: var(--hk-fgStrong); }
.identity > span { flex-shrink: 9999999; margin: 0 .5em 0 0; overflow: hidden; text-overflow: ellipsis; font-size: .95em; color: var(--hk-fg); }
.time { flex-shrink: 0; margin-left: auto; padding-left: 10px; font-size: .9em; color: var(--hk-fg); }
.text { margin-top: 4px; overflow-wrap: anywhere; line-height: 1.6; text-wrap: pretty; white-space: pre-wrap; }
.files { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.files > * { min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
.files img { max-width: 100%; max-height: 220px; border-radius: 12px; object-fit: contain; }
summary { cursor: pointer; overflow-wrap: anywhere; }
.reactions { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
.reactions button { display: inline-flex; align-items: center; justify-content: center; min-height: 30px; padding: 0 12px; border-radius: 12px; background: var(--hk-tabActiveBg); }
.reactions img { height: 1.4em; max-width: 6em; object-fit: contain; }
.reactions button > :last-child { margin-left: 5px; font-size: .9em; line-height: 22px; }
.reply-count { margin-left: 8px; }
footer { display: flex; margin: 4px 0 -2px; }
button, footer a { border: 0; font: inherit; color: inherit; cursor: pointer; }
footer button, footer a { display: inline-flex; align-items: center; justify-content: center; min-width: 36px; min-height: 36px; padding: 8px; margin-right: 10px; border-radius: 11px; background: transparent; }
a { color: inherit; text-decoration: none; }
button:hover, footer a:hover { background: var(--hk-accentBg); }
.peek-note :is(a, button, summary):focus-visible { outline: 2px solid var(--hk-fgStrong); outline-offset: 2px; }
[data-compact="true"] { font-size: 13.5px; }
[data-compact="true"] .avatar { width: 46px; height: 46px; margin: 6px 10px 0 0; }
</style>
