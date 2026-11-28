/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-FileCopyrightText: noridev and cherrypick-project
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { BasicTimelineType } from '@/timelines.js';

const icons = {
	home: 'ti ti-home',
	local: 'ti ti-planet',
	social: 'ti ti-universe',
	global: 'ti ti-whirl',
	media: 'ti ti-photo',
	bubble: 'ti ti-droplet',
} satisfies Record<BasicTimelineType, string>;

export function basicTimelineIconClass(timeline: BasicTimelineType): string {
	return icons[timeline];
}

/** Hataskey の旧既定アイコンだけを読み替え、保存済みの順序・表示状態・個別アイコンを保つ。 */
export function normalizeTopNavIcons<T extends { id: string; icon?: string }>(items: readonly T[]): T[] {
	return items.map(item => {
		if (item.id === 'social' && (!item.icon || item.icon === 'ti ti-users')) return { ...item, icon: icons.social };
		if (item.id === 'mixed' && (!item.icon || item.icon === 'ti ti-universe')) return { ...item, icon: icons.global };
		return item;
	});
}
