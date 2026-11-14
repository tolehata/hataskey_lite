/* SPDX-License-Identifier: AGPL-3.0-only */
import { inject } from 'vue';
import type { InjectionKey, Ref } from 'vue';
import type * as os from '@/os.js';

export const SCOPED_POPUP_THEME: InjectionKey<{
	dark: Readonly<Ref<boolean>>;
	launch: typeof os.popup;
}> = Symbol('ScopedPopupTheme');

/** Read the local mode without changing the global theme or CAPTCHA answers. */
export function useScopedPopupDark() {
	return inject(SCOPED_POPUP_THEME, null)?.dark;
}
