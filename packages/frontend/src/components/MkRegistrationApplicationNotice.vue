<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: 参加申請の送信直前に、審査中・承認・見送り・そのあとの情報の扱いを示す -->
<template>
<section :class="$style.root" :aria-labelledby="headingId">
	<h3 :id="headingId" :class="$style.title"><i class="ti ti-shield-lock" aria-hidden="true"></i>{{ flow.noticeTitle }}</h3>
	<p :class="$style.lead">{{ flow.noticeLead }}</p>
	<div v-for="item in cases" :key="item.id" :class="$style.case" :data-case="item.id">
		<span :class="$style.icon" aria-hidden="true"><i :class="['ti', item.icon]"></i></span>
		<strong :class="$style.caseTitle">{{ item.title }}</strong>
		<ul :class="$style.lines">
			<li v-for="(line, index) in item.lines" :key="index">{{ line }}</li>
		</ul>
	</div>
</section>
</template>

<script lang="ts" setup>
import { useId } from 'vue';
import { i18n } from '@/i18n.js';

const flow = i18n.ts._hata._registrationApplications._flow;
const headingId = useId();

const cases = [
	{ id: 'pending', icon: 'ti-hourglass', title: flow.noticePendingTitle, lines: [flow.noticePending1, flow.noticePending2, flow.noticePending3, flow.noticePending4] },
	{ id: 'approved', icon: 'ti-circle-check', title: flow.noticeApprovedTitle, lines: [flow.noticeApproved1, flow.noticeApproved2, flow.noticeApproved3, flow.noticeApproved4] },
	{ id: 'rejected', icon: 'ti-circle-x', title: flow.noticeRejectedTitle, lines: [flow.noticeRejected1, flow.noticeRejected2, flow.noticeRejected3] },
	{ id: 'after', icon: 'ti-arrow-forward-up', title: flow.noticeAfterTitle, lines: [flow.noticeAfter1, flow.noticeAfter2] },
];
</script>

<style lang="scss" module>
.root {
	--notice-accent: var(--MI_THEME-accent);
	--notice-text: var(--MI_THEME-fg);
	padding: 16px;
	border-radius: 18px;
	background: color-mix(in srgb, var(--notice-accent) 7%, transparent);
	border: 1px solid color-mix(in srgb, var(--notice-accent) 22%, transparent);
}

.title {
	display: flex;
	align-items: center;
	gap: 8px;
	margin: 0 0 4px;
	font-size: 1em;

	> i {
		color: var(--notice-accent);
		font-size: 1.25em;
	}
}

.lead {
	margin: 0 0 8px;
	font-size: 0.85em;
	opacity: 0.75;
}

.case {
	display: grid;
	grid-template-columns: 30px 1fr;
	column-gap: 10px;
	padding: 10px 0;

	& + & {
		border-top: 1px dashed color-mix(in srgb, var(--notice-text) 14%, transparent);
	}
}

.icon {
	display: grid;
	place-items: center;
	width: 30px;
	height: 30px;
	border-radius: 10px;
	font-size: 17px;
	background: color-mix(in srgb, var(--MI_THEME-panel) 70%, transparent);
}

.case[data-case="pending"] .icon { color: var(--MI_THEME-warn); }
.case[data-case="approved"] .icon { color: var(--MI_THEME-success); }
.case[data-case="rejected"] .icon { color: var(--MI_THEME-error); }
.case[data-case="after"] .icon { color: var(--notice-accent); }

.caseTitle {
	font-size: 0.95em;
	line-height: 30px;
}

.lines {
	grid-column: 2;
	margin: 2px 0 0;
	padding-left: 1.1em;
	font-size: 0.87em;
	line-height: 1.75;

	> li + li {
		margin-top: 2px;
	}
}
</style>
