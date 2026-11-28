<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<main ref="root" class="welcome-peek" data-welcome-peek :data-motion="motion" :data-dark="dark" :data-mobile="mobile" :data-auth-dialog-open="dialogOpen" :inert="dialogOpen" :style="tokens" :lang="language" @focusin="onFocusIn">
	<div v-if="!mobile" data-screen-label="PC" class="peek-scene">
		<canvas ref="cvD" width="1280" height="800" style="position:absolute;inset:0;width:100%;height:100%" aria-hidden="true"></canvas>

		<div ref="vpD" class="peek-timeline" :inert="!!page" tabindex="0" :aria-label="language === 'ja' ? '公開ノート' : 'Public notes'" :style="`opacity:${v.hx.op};transform:${v.hx.down};transition:transform 560ms cubic-bezier(.22,1,.36,1),opacity 380ms ease;position:absolute;left:var(--peek-feed-left);top:0;bottom:0;width:var(--peek-feed-width);overflow-y:auto;scrollbar-width:none;padding:92px 0 230px`" @scroll.passive="v.onDeskScroll">
			<div ref="listD" class="peek-feed">
				<p v-if="feedStatus !== 'ready'" class="peek-feed-status" role="status">{{ feedMessage }}</p>
				<WelcomeNote v-for="note in v.notes" :key="note.id" class="peek-note-card" data-flow-item="1" :note="note" :lang="language" @signin="signin"/>
				<div v-if="feedEnabled && previewMode === 'recent'" class="peek-age-gate" data-flow-item="1" style="transform-origin:50% 100%;display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:20px;background:var(--hk-glass);backdrop-filter:blur(22px) saturate(1.6);-webkit-backdrop-filter:blur(22px) saturate(1.6);box-shadow:0 0 0 1px var(--hk-divider) inset">
					<i class="ti ti-lock" style="display:grid;place-items:center;flex:none;width:40px;height:40px;border-radius:999px;background:var(--hk-accentBg);color:var(--hk-accentInk);font-size:20px"></i>
					<span style="flex:1;min-width:0;font-size:.88rem;color:var(--hk-fgStrong)">{{ v.L.gate }}</span>
					<button type="button" style="flex:none;min-height:40px;padding:6px 16px;border:0;border-radius:999px;background:var(--hk-accentFill);color:var(--hk-onAccent);font:inherit;font-weight:700;cursor:pointer" @click="v.openDLogin">{{ v.L.login }}</button>
				</div>
			</div>
		</div>

		<footer class="peek-desktop-footer" :inert="!!page" :style="{ opacity: v.hx.op, transform: v.hx.bottom }">
			<div v-if="federation.length" style="flex:1;min-width:0;height:48px;display:flex;align-items:center;gap:8px;padding:0 8px 0 6px;border-radius:999px;background:var(--hk-glass);backdrop-filter:blur(24px) saturate(1.4);-webkit-backdrop-filter:blur(24px) saturate(1.4);box-shadow:0 0 0 1px var(--hk-divider) inset,0 16px 32px -20px var(--hk-shadow)">
				<i class="ti ti-world-share" :title="v.L.federated" style="display:grid;place-items:center;flex:none;width:36px;height:36px;border-radius:999px;background:var(--hk-accentBg);color:var(--hk-accentInk);font-size:19px"></i>
				<div style="flex:1;min-width:0;overflow:hidden;border-radius:999px;-webkit-mask-image:linear-gradient(90deg,transparent,#000 24px,#000 calc(100% - 24px),transparent);mask-image:linear-gradient(90deg,transparent,#000 24px,#000 calc(100% - 24px),transparent)">
					<div ref="fedTrack" style="display:flex;gap:8px;width:max-content;padding-right:8px;will-change:transform">
						<template v-for="(s, sIndex) in v.fedLoop" :key="s.id ?? sIndex">
							<span :aria-hidden="sIndex >= federation.length" style="flex:none;display:inline-flex;align-items:center;gap:7px;min-height:32px;padding:0 13px 0 7px;border-radius:999px;background:var(--hk-panel);box-shadow:0 0 0 1px var(--hk-divider) inset;font-size:11.5px;font-weight:600;color:var(--hk-fgStrong);white-space:nowrap"><span :style="`display:grid;place-items:center;width:20px;height:20px;border-radius:6px;background:${s.color};color:#1d1b1f;font-size:11px;font-weight:700`">{{ s.initial }}</span>{{ s.name }}<span style="font-weight:400;color:var(--hk-muted)">{{ s.host }}</span></span>
						</template>
					</div>
				</div>
			</div>
		</footer>
		<footer ref="based" class="peek-credit" :inert="!!page" :aria-hidden="!!page" :style="{ color: v.basedInit, opacity: v.hx.op, transform: v.hx.bottom }"><span>Based on</span><strong>Hataskey Lite</strong></footer>

		<div class="peek-desktop-sidebar" :inert="!!page" :style="{ transform: v.hx.left, opacity: v.hx.op }">
			<div class="peek-desktop-sidebar-content">
				<aside class="peek-server-card" style="display:flex;flex-direction:column;gap:16px;padding:24px;border-radius:22px;background:var(--hk-glass);backdrop-filter:blur(24px) saturate(1.4);-webkit-backdrop-filter:blur(24px) saturate(1.4);box-shadow:0 0 0 1px var(--hk-divider) inset,0 24px 48px -24px var(--hk-shadow)">
					<div class="peek-server-heading">
						<span style="display:grid;place-items:center;flex:none;width:64px;height:64px;border-radius:18px;background:var(--hk-accentFill);color:var(--hk-onAccent);font-weight:700;font-size:1.5rem"><img v-if="serverIcon && !iconFailed" :src="serverIcon" alt="" class="peek-server-icon" @error="iconFailed = true"><span v-else>{{ v.serverInitial }}</span></span>
						<div style="min-width:0">
							<h2 style="margin:0;font-family:&#x27;HkBrand&#x27;,&#x27;HkHead&#x27;,sans-serif;font-weight:400;font-size:2rem;line-height:.95;letter-spacing:-.025em;color:var(--hk-fgStrong);overflow-wrap:anywhere;text-wrap:balance">{{ v.serverName }}</h2>
						</div>
					</div>
					<p style="margin:0;font-size:.92rem;line-height:1.75;text-align:center;text-wrap:pretty;overflow-wrap:anywhere">{{ descriptionText }}</p>
					<p v-if="registrationNotice" id="peek-registration-notice" class="peek-registration-notice" role="status"><span>{{ registrationNotice }}</span></p>
					<div v-if="statsEnabled" class="peek-stats">
						<div class="peek-stat">
							<span style="display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;letter-spacing:.04em;color:var(--hk-muted)"><i class="ti ti-activity" style="font-size:15px"></i>{{ v.L.active }}</span>
							<div style="display:flex;justify-content:center;gap:14px">
								<span style="display:flex;flex-direction:column;align-items:center"><strong style="font-size:24px;line-height:1.2;font-variant-numeric:tabular-nums;color:var(--hk-fgStrong)">{{ v.activeAvg }}<small style="margin-left:2px;font-size:11px;font-weight:400">{{ v.L.unit }}</small></strong></span>
							</div>
						</div>
						<div class="peek-stat">
							<span style="display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;letter-spacing:.04em;color:var(--hk-muted)"><i class="ti ti-users" style="font-size:15px"></i>{{ v.L.members }}</span>
							<strong style="margin-top:auto;font-size:24px;line-height:1.2;font-variant-numeric:tabular-nums;color:var(--hk-fgStrong)">{{ v.members }}<small style="margin-left:2px;font-size:11px;font-weight:400">{{ v.L.unit }}</small></strong>
						</div>
					</div>
					<div style="display:flex;gap:6px">
						<button type="button" style="flex:1;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:8px 12px;border:0;border-radius:999px;background:var(--hk-accentFill);color:var(--hk-onAccent);font:inherit;font-weight:700;cursor:pointer;transition:transform 120ms ease" class="peek-state-0" data-auth-action="login" @click="v.openDLogin"><i class="ti ti-login-2" style="font-size:18px"></i>{{ v.L.login }}</button>
						<button type="button" :disabled="instance.registrationClosed" :title="registrationNotice || undefined" :aria-describedby="registrationNotice ? 'peek-registration-notice' : undefined" style="flex:1;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:8px 12px;border:0;border-radius:999px;background:var(--hk-tabActiveBg);box-shadow:0 0 0 1px var(--hk-divider) inset;color:var(--hk-fgStrong);font:inherit;font-weight:700;cursor:pointer;transition:transform 120ms ease" class="peek-state-1" data-auth-action="signup" @click="v.openDJoin"><i class="ti ti-user-plus" style="font-size:18px"></i>{{ v.L.join }}</button>
					</div>
				</aside>
			</div>
		</div>

		<button type="button" :tabindex="scrolled > 240 && !page ? 0 : -1" :aria-hidden="scrolled <= 240 || !!page" :aria-label="v.L.toTop" :title="v.L.toTop" :style="`position:absolute;left:calc(var(--peek-feed-left) + var(--peek-feed-width) - 52px);bottom:82px;z-index:5;display:grid;place-items:center;width:48px;height:48px;padding:0;border:0;border-radius:999px;background:var(--hk-glass);backdrop-filter:blur(24px) saturate(1.4);-webkit-backdrop-filter:blur(24px) saturate(1.4);box-shadow:0 0 0 1px var(--hk-divider) inset,0 14px 30px -14px var(--hk-shadow);color:var(--hk-fgStrong);font-size:21px;cursor:pointer;opacity:${v.topD.op};transform:${v.topD.tf};pointer-events:${v.topD.pe};transition:opacity 320ms ease,transform 460ms cubic-bezier(.22,1,.36,1),bottom 420ms cubic-bezier(.22,1,.36,1),background-color 160ms ease`" class="peek-state-2" @click="v.jumpTopD"><i class="ti ti-arrow-up"></i></button>

		<div ref="pillD" class="peek-desktop-menu" :inert="!!page" :style="`position:absolute;right:var(--peek-credit-right);top:20px;z-index:6;width:228px;padding:4px;border-radius:26px;background:${v.popD.bg};backdrop-filter:blur(24px) saturate(1.4);-webkit-backdrop-filter:blur(24px) saturate(1.4);box-shadow:0 0 0 1px var(--hk-divider) inset,0 18px 40px -22px var(--hk-shadow);transition:background-color 300ms ease`">
			<div style="display:flex;align-items:center">
				<button type="button" :aria-label="v.L.about" :title="v.L.about" style="flex:none;width:44px;height:44px;border:0;border-radius:999px;display:grid;place-items:center;background:transparent;color:var(--hk-fgStrong);font-size:20px;cursor:pointer;transition:background .16s,transform .12s" class="peek-state-3 peek-state-4" @click="v.openDFedi"><i class="ti ti-help"></i></button>
				<a :href="repositoryUrl" target="_blank" rel="noopener noreferrer" :aria-label="v.L.github" :title="v.L.github" style="flex:none;width:44px;height:44px;border-radius:999px;display:grid;place-items:center;color:var(--hk-fgStrong);font-size:20px;text-decoration:none;transition:background .16s,transform .12s" class="peek-state-5 peek-state-6"><i class="ti ti-brand-github"></i></a>
				<button type="button" data-language-trigger :aria-expanded="popup === 'lang'" :aria-label="v.L.chooseLang" :title="v.L.chooseLang" style="flex:none;width:44px;height:44px;border:0;border-radius:999px;display:grid;place-items:center;background:transparent;color:var(--hk-fgStrong);font-size:20px;cursor:pointer;transition:background .16s,transform .12s" class="peek-state-7 peek-state-8" @click="v.toggleLangD"><i class="ti ti-world"></i></button>
				<button type="button" :aria-label="v.animLabel" :title="v.animLabel" style="flex:none;width:44px;height:44px;border:0;border-radius:999px;display:grid;place-items:center;background:transparent;color:var(--hk-fgStrong);font-size:20px;cursor:pointer;transition:background .16s,transform .12s" class="peek-state-9 peek-state-10" @click="v.toggleAnim"><i :class="v.animIcon"></i></button>
				<button type="button" data-menu-trigger :aria-expanded="!!popup" :aria-label="v.L.serverMenu" :title="v.L.serverMenu" style="flex:none;width:44px;height:44px;border:0;border-radius:999px;display:grid;place-items:center;background:transparent;color:var(--hk-fgStrong);font-size:20px;cursor:pointer;transition:background .16s,transform .12s" class="peek-state-11 peek-state-12" @click="v.toggleMenuD"><i class="ti ti-dots"></i></button>
			</div>
			<WelcomeMenuBody :open="!!popup" :panel="lastPopup" :motion="motion">
				<div style="padding:4px 2px 2px">
					<template v-if="v.popD.lang">
						<div>
							<div style="padding:7px 9px 6px;font-size:10.5px;font-weight:700;color:var(--hk-fgStrong)">{{ v.L.language }}</div>
							<template v-for="(l, lIndex) in v.langs" :key="l.id ?? lIndex"><button type="button" :aria-pressed="l.on" style="width:100%;min-height:36px;padding:5px 8px;border:0;border-radius:9px;display:flex;align-items:center;gap:9px;background:transparent;color:var(--hk-fgStrong);font:inherit;font-size:12.5px;text-align:left;cursor:pointer;transition:background .14s,color .14s" class="peek-state-13" @click="l.pick"><span style="width:20px;flex:0 0 20px;text-align:center;font-size:16px;font-weight:700;line-height:1">{{ l.symbol }}</span><span>{{ l.label }}</span><template v-if="l.on"><i class="ti ti-check" style="margin-left:auto;color:var(--hk-accentInk)"></i></template></button></template>
						</div>
					</template>
					<template v-if="v.popD.menu">
						<div>
							<template v-for="(m, mIndex) in v.menuD" :key="m.id ?? mIndex">
								<template v-if="m.isDivider"><div style="height:1px;margin:4px 6px;background:var(--hk-divider)"></div></template>
								<template v-if="m.isItem"><button type="button" :data-menu-item="m.id" style="width:100%;min-height:36px;padding:5px 8px;border:0;border-radius:9px;display:flex;align-items:center;gap:9px;background:transparent;color:var(--hk-fgStrong);font:inherit;font-size:12.5px;text-align:left;cursor:pointer;transition:background .14s,color .14s" class="peek-state-14" @click="m.act"><i :class="m.icon" style="width:20px;flex:0 0 20px;text-align:center;font-size:16px"></i><span style="flex:1;min-width:0">{{ m.label }}</span><template v-if="m.more"><i class="ti ti-chevron-right" style="color:var(--hk-muted)"></i></template></button></template>
							</template>
						</div>
					</template>
				</div>
			</WelcomeMenuBody>
		</div>

		<div ref="detail" class="peek-detail" :inert="!page" :aria-hidden="!page" tabindex="-1" :style="`position:absolute;inset:0;z-index:20;overflow-y:auto;background:var(--hk-pageBg);backdrop-filter:blur(36px) saturate(1.3);-webkit-backdrop-filter:blur(36px) saturate(1.3);opacity:${v.pgD.op};clip-path:${v.pgD.clip};pointer-events:${v.pgD.pe};transition:${v.pgD.tr}`">
			<template v-if="v.pgD.fedi"><WelcomeFediPage :lang="v.lang" :active="v.pgD.fediOn" :motion="motion" @back="v.closePgD"></WelcomeFediPage></template>
		</div>
	</div>

	<div v-else data-screen-label="Mobile" class="peek-scene">
		<canvas ref="cvM" width="390" height="844" style="position:absolute;inset:0;width:100%;height:100%" aria-hidden="true"></canvas>

		<div ref="vpM" class="peek-timeline" :inert="!!page" tabindex="0" :aria-label="language === 'ja' ? '公開ノート' : 'Public notes'" :style="`opacity:${v.hxM.op};transform:${v.hxM.down};transition:transform 560ms cubic-bezier(.22,1,.36,1),opacity 380ms ease;position:absolute;inset:0;overflow-y:auto;scrollbar-width:none;padding:calc(88px + env(safe-area-inset-top)) 12px calc(308px + var(--peek-mobile-rail-bottom))`" @scroll.passive="v.onMobScroll">
			<div ref="listM" class="peek-feed peek-mobile-feed">
				<p v-if="feedStatus !== 'ready'" class="peek-feed-status" role="status">{{ feedMessage }}</p>
				<div v-if="v.notes.length" class="peek-note-list">
					<div v-for="(n, nIndex) in v.notes" :key="n.id ?? nIndex" class="peek-note-row" data-flow-item="1">
						<WelcomeNote :note="n" :compact="true" :lang="language" @signin="signin"/>
					</div>
				</div>
			</div>
		</div>

		<div ref="pillM" :inert="chromeHidden" class="peek-mobile-rail" :style="`position:absolute;left:12px;right:12px;top:max(12px,env(safe-area-inset-top));z-index:6;transform:${v.chromeTopT};opacity:${v.chromeOp};transition:transform 420ms cubic-bezier(.22,1,.36,1),opacity 300ms ease,background-color 300ms ease;padding:8px 6px 8px 8px;border-radius:30px;background:${v.popM.bg};backdrop-filter:blur(24px) saturate(1.4);-webkit-backdrop-filter:blur(24px) saturate(1.4);box-shadow:0 0 0 1px var(--hk-divider) inset,0 16px 32px -20px var(--hk-shadow)`">
			<div style="display:flex;align-items:center;gap:8px">
				<span style="display:grid;place-items:center;flex:none;width:44px;height:44px;border-radius:999px;background:var(--hk-accentFill);color:var(--hk-onAccent);font-weight:700;font-size:1.15rem"><img v-if="serverIcon && !iconFailed" :src="serverIcon" alt="" class="peek-server-icon" @error="iconFailed = true"><span v-else>{{ v.serverInitial }}</span></span>
				<div style="flex:1;min-width:0">
					<h2 style="margin:0;font-family:&#x27;HkBrand&#x27;,&#x27;HkHead&#x27;,sans-serif;font-weight:400;font-size:1.2rem;line-height:1;letter-spacing:-.025em;color:var(--hk-fgStrong);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{{ v.serverName }}</h2>
				</div>
				<div style="flex:none;display:flex">
					<button type="button" :aria-label="v.L.about" :title="v.L.about" style="flex:none;width:44px;height:44px;border:0;border-radius:999px;display:grid;place-items:center;background:transparent;color:var(--hk-fgStrong);font-size:20px;cursor:pointer;transition:background .16s,transform .12s" class="peek-state-16 peek-state-17" @click="v.openMFedi"><i class="ti ti-help"></i></button>
					<button type="button" data-language-trigger :aria-expanded="popup === 'lang'" :aria-label="v.L.chooseLang" :title="v.L.chooseLang" style="flex:none;width:44px;height:44px;border:0;border-radius:999px;display:grid;place-items:center;background:transparent;color:var(--hk-fgStrong);font-size:20px;cursor:pointer;transition:background .16s,transform .12s" class="peek-state-18 peek-state-19" @click="v.toggleLangM"><i class="ti ti-world"></i></button>
					<button type="button" :aria-label="v.animLabel" :title="v.animLabel" style="flex:none;width:44px;height:44px;border:0;border-radius:999px;display:grid;place-items:center;background:transparent;color:var(--hk-fgStrong);font-size:20px;cursor:pointer;transition:background .16s,transform .12s" class="peek-state-20 peek-state-21" @click="v.toggleAnim"><i :class="v.animIcon"></i></button>
					<button type="button" data-menu-trigger :aria-expanded="!!popup" :aria-label="v.L.serverMenu" :title="v.L.serverMenu" style="flex:none;width:44px;height:44px;border:0;border-radius:999px;display:grid;place-items:center;background:transparent;color:var(--hk-fgStrong);font-size:20px;cursor:pointer;transition:background .16s,transform .12s" class="peek-state-22 peek-state-23" @click="v.toggleMenuM"><i class="ti ti-dots"></i></button>
				</div>
			</div>
			<WelcomeMenuBody :open="!!popup" :panel="lastPopup" :motion="motion">
				<div style="max-height:440px;overflow-y:auto;scrollbar-width:none;padding:8px 2px 0">
					<template v-if="v.popM.lang">
						<div>
							<div style="padding:7px 9px 6px;font-size:10.5px;font-weight:700;color:var(--hk-fgStrong)">{{ v.L.language }}</div>
							<template v-for="(l, lIndex) in v.langs" :key="l.id ?? lIndex"><button type="button" :aria-pressed="l.on" style="width:100%;min-height:44px;padding:5px 8px;border:0;border-radius:9px;display:flex;align-items:center;gap:9px;background:transparent;color:var(--hk-fgStrong);font:inherit;font-size:13px;text-align:left;cursor:pointer;transition:background .14s,color .14s" class="peek-state-24" @click="l.pick"><span style="width:20px;flex:0 0 20px;text-align:center;font-size:16px;font-weight:700;line-height:1">{{ l.symbol }}</span><span>{{ l.label }}</span><template v-if="l.on"><i class="ti ti-check" style="margin-left:auto;color:var(--hk-accentInk)"></i></template></button></template>
						</div>
					</template>
					<template v-if="v.popM.menu">
						<div>
							<template v-for="(m, mIndex) in v.menuM" :key="m.id ?? mIndex">
								<template v-if="m.isDivider"><div style="height:1px;margin:4px 6px;background:var(--hk-divider)"></div></template>
								<template v-if="m.isItem"><button type="button" :data-menu-item="m.id" style="width:100%;min-height:44px;padding:5px 8px;border:0;border-radius:9px;display:flex;align-items:center;gap:9px;background:transparent;color:var(--hk-fgStrong);font:inherit;font-size:13px;text-align:left;cursor:pointer;transition:background .14s,color .14s" class="peek-state-25" @click="m.act"><i :class="m.icon" style="width:20px;flex:0 0 20px;text-align:center;font-size:16px"></i><span style="flex:1;min-width:0">{{ m.label }}</span><template v-if="m.more"><i class="ti ti-chevron-right" style="color:var(--hk-muted)"></i></template></button></template>
							</template>
						</div>
					</template>
				</div>
			</WelcomeMenuBody>
		</div>

		<button type="button" :tabindex="scrolled > 240 && !page ? 0 : -1" :aria-hidden="scrolled <= 240 || !!page" :aria-label="v.L.toTop" :title="v.L.toTop" :style="`position:absolute;right:14px;bottom:${v.topMBottom};z-index:5;display:grid;place-items:center;width:48px;height:48px;padding:0;border:0;border-radius:999px;background:var(--hk-glass);backdrop-filter:blur(24px) saturate(1.4);-webkit-backdrop-filter:blur(24px) saturate(1.4);box-shadow:0 0 0 1px var(--hk-divider) inset,0 14px 30px -14px var(--hk-shadow);color:var(--hk-fgStrong);font-size:21px;cursor:pointer;opacity:${v.topM.op};transform:${v.topM.tf};pointer-events:${v.topM.pe};transition:opacity 320ms ease,transform 460ms cubic-bezier(.22,1,.36,1),bottom 420ms cubic-bezier(.22,1,.36,1),background-color 160ms ease`" class="peek-state-26" @click="v.jumpTopM"><i class="ti ti-arrow-up"></i></button>

		<div ref="botM" :inert="chromeHidden" class="peek-mobile-rail peek-mobile-bottom-rail" :style="`position:absolute;left:12px;right:12px;bottom:var(--peek-mobile-rail-bottom);z-index:5;transform:${v.chromeBotT};opacity:${v.chromeOp};transition:transform 420ms cubic-bezier(.22,1,.36,1),opacity 300ms ease;display:flex;flex-direction:column;padding:4px 10px 10px;border-radius:32px;background:var(--hk-glass);backdrop-filter:blur(24px) saturate(1.4);-webkit-backdrop-filter:blur(24px) saturate(1.4);box-shadow:0 0 0 1px var(--hk-divider) inset,0 16px 40px -12px var(--hk-shadow)`">
			<button type="button" :aria-expanded="v.sheetOpen" aria-controls="peek-server-summary" :aria-label="language === 'ja' ? 'サーバー紹介' : 'Server introduction'" style="display:flex;flex-direction:column;align-items:center;gap:2px;width:100%;min-height:44px;padding:4px 8px 10px;border:0;background:transparent;color:var(--hk-fgStrong);font:inherit;cursor:pointer" @click="v.toggleSheet">
				<i class="ti ti-chevron-up" :style="`font-size:18px;color:var(--hk-muted);transition:transform 360ms cubic-bezier(.22,1,.36,1);transform:${v.sheetRot}`"></i>
				<span style="font-size:.86rem;line-height:1.65;text-align:center;text-wrap:pretty;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">{{ descriptionText }}</span>
			</button>
			<WelcomeMenuBody id="peek-server-summary" :open="sheetOpen" panel="server" :motion="motion">
				<div style="display:flex;flex-direction:column;gap:8px;padding-bottom:10px">
					<div v-if="statsEnabled" class="peek-stats"><div class="peek-stat"><span style="display:flex;align-items:center;gap:5px;font-size:.72rem;font-weight:700;color:var(--hk-muted)"><i class="ti ti-activity" style="font-size:14px"></i>{{ v.L.active }}</span><strong style="font-size:1.25rem;line-height:1.2;font-variant-numeric:tabular-nums;color:var(--hk-fgStrong)">{{ v.activeAvg }}<small style="margin-left:2px;font-size:.7rem;font-weight:400">{{ v.L.unit }}</small></strong></div><div class="peek-stat"><span style="display:flex;align-items:center;gap:5px;font-size:.72rem;font-weight:700;color:var(--hk-muted)"><i class="ti ti-users" style="font-size:14px"></i>{{ v.L.members }}</span><strong style="font-size:1.25rem;line-height:1.2;font-variant-numeric:tabular-nums;color:var(--hk-fgStrong)">{{ v.members }}<small style="margin-left:2px;font-size:.7rem;font-weight:400">{{ v.L.unit }}</small></strong></div></div>
				</div>
				<p v-if="registrationNotice" id="peek-registration-notice" class="peek-registration-notice" role="status"><span>{{ registrationNotice }}</span></p>
			</WelcomeMenuBody>
			<div style="display:flex;gap:6px">
				<button type="button" style="flex:1;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:50px;border:0;border-radius:999px;background:var(--hk-accentFill);color:var(--hk-onAccent);font:inherit;font-weight:700;cursor:pointer;transition:transform 120ms ease" class="peek-state-28" data-auth-action="login" @click="v.openMLogin"><i class="ti ti-login-2" style="font-size:18px"></i>{{ v.L.login }}</button>
				<button type="button" :disabled="instance.registrationClosed" :title="registrationNotice || undefined" :aria-describedby="registrationNotice && sheetOpen ? 'peek-registration-notice' : undefined" style="flex:1;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:50px;border:0;border-radius:999px;background:var(--hk-tabActiveBg);box-shadow:0 0 0 1px var(--hk-divider) inset;color:var(--hk-fgStrong);font:inherit;font-weight:700;cursor:pointer;transition:transform 120ms ease" class="peek-state-29" data-auth-action="signup" @click="v.openMJoin"><i class="ti ti-user-plus" style="font-size:18px"></i>{{ v.L.join }}</button>
			</div>
		</div>

		<footer ref="based" class="peek-credit" :inert="chromeHidden" :aria-hidden="chromeHidden" :style="{ color: v.basedInit, opacity: v.chromeOp, transform: v.chromeBotT }"><span>Based on</span><strong>Hataskey Lite</strong></footer>
		<div ref="detail" class="peek-detail" :inert="!page" :aria-hidden="!page" tabindex="-1" :style="`position:absolute;inset:0;z-index:20;overflow-y:auto;scrollbar-width:none;background:var(--hk-pageBg);backdrop-filter:blur(36px) saturate(1.3);-webkit-backdrop-filter:blur(36px) saturate(1.3);opacity:${v.pgM.op};clip-path:${v.pgM.clip};pointer-events:${v.pgM.pe};transition:${v.pgM.tr}`">
			<template v-if="v.pgM.fedi"><WelcomeFediPage :lang="v.lang" :active="v.pgM.fediOn" :motion="motion" @back="v.closePgM"></WelcomeFediPage></template>
		</div>
	</div>
</main>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { instanceName, lang as clientLang, url as instanceUrl } from '@@/js/config.js';
import WelcomeNote from './WelcomeNote.vue';
import WelcomeMenuBody from './WelcomeMenuBody.vue';
import WelcomeFediPage from './WelcomeFediPage.vue';
import { computeSink, createWelcomeTokens, getWelcomePhase, mountWelcomeWaves } from './welcome-peek-motion.js';
import { useWelcomePeekData } from './welcome-peek-data.js';
import XSigninDialog from '@/components/MkSigninDialog.vue';
import XSignupBranchDialog from '@/components/MkSignupBranchDialog.vue';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';
import { miLocalStorage } from '@/local-storage.js';
import { mainRouter } from '@/router.js';
import { publicAssetUrl } from '@/utility/welcome-public-notes.js';
import { sanitizeServerDescription } from '@/utility/sanitize-server-description.js';
import { registrationDocument } from '@/utility/registration-consent.js';
import { useScopedPopupTheme } from '@/utility/scoped-popup-theme.js';

// 旗鯖fork(lite-14.0b): Hataskey Lite にはアプリ紹介が無いので、開けるページは連合の説明だけ
type PageId = 'fedi';
type Popup = 'menu' | 'lang' | 'tools' | 'documents';
const root = ref<HTMLElement>();
const cvD = ref<HTMLCanvasElement>(), cvM = ref<HTMLCanvasElement>();
const vpD = ref<HTMLElement>(), vpM = ref<HTMLElement>();
const listD = ref<HTMLElement>(), listM = ref<HTMLElement>();
const pillD = ref<HTMLElement>(), pillM = ref<HTMLElement>(), botM = ref<HTMLElement>();
const fedTrack = ref<HTMLElement>(), based = ref<HTMLElement>(), detail = ref<HTMLElement>();
const mobile = ref(false);
const language = ref<'ja' | 'en'>(clientLang.startsWith('ja') ? 'ja' : 'en');
// The entrance always starts animated; its playback button is local to this page.
const paused = ref(false), dialogOpen = ref(false);
const motion = computed(() => !paused.value);
const page = ref<PageId | null>(null), lastPage = ref<PageId | null>(null);
const popup = ref<Popup | null>(null), lastPopup = ref<Popup>('menu');
let popupTrigger: 'menu' | 'lang' = 'menu';
const sheetOpen = ref(false), chromeScrolledAway = ref(false);
const chromeHidden = computed(() => chromeScrolledAway.value || !!page.value);
const scrolled = ref(0), bottomHeight = ref(180), bottomInset = ref(30);
const flowing = computed(() => motion.value && !page.value && !dialogOpen.value && scrolled.value <= 4);
const { notes, status: feedStatus, enabled: feedEnabled, previewMode, statsEnabled, activity, members, federation } = useWelcomePeekData(flowing);
const time = ref(new Date());
const creditColor = ref<string | null>(null);
const phase = computed(() => getWelcomePhase(time.value.getHours()));
const dark = computed(() => phase.value === 'night' || phase.value === 'midnight');
const authPopup = useScopedPopupTheme(dark);
const accent = computed(() => /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(instance.themeColor ?? '') ? instance.themeColor! : '#6ba5e3');
const tokens = computed(() => createWelcomeTokens(phase.value, accent.value));
const serverName = computed(() => instance.name || instanceName);
const serverIcon = computed(() => publicAssetUrl(instance.iconUrl));
// 旗鯖fork(lite-14.0b): 管理者がリポジトリの URL を設定していればそれを使う（以前の lite の入口と同じ）
const repositoryUrl = computed(() => publicAssetUrl(instance.repositoryUrl) || 'https://github.com/tolehata/hataskey_lite');
const iconFailed = ref(false);
const descriptionText = computed(() => {
	const description = window.document.createElement('div');
	description.innerHTML = sanitizeServerDescription(instance.description).replace(/<br\s*\/?\s*>|<\/p>/gi, '\n');
	return description.textContent?.trim() ?? '';
});
const registrationNotice = computed(() => {
	const ja = language.value === 'ja';
	if (instance.registrationClosed) return ja ? 'このサーバーは現在未開放です' : 'This server is currently closed to registration';
	if (instance.disableRegistration === true) return ja ? '招待コードをお持ちでない方も、\n参加申請を行うことでサーバーに登録できます' : 'If you do not have an invitation code, you can still register by submitting a membership application.';
	return '';
});
const feedMessage = computed(() => {
	const ja = language.value === 'ja';
	return feedStatus.value === 'loading' ? (ja ? '読み込み中…' : 'Loading…')
		: feedStatus.value === 'disabled' ? (ja ? '公開タイムラインは表示されていません' : 'The public timeline is unavailable')
		: feedStatus.value === 'error' ? (ja ? 'ノートを読み込めませんでした' : 'Could not load notes')
		: (ja ? '表示できる公開ノートはありません' : 'No public notes are available');
});
const origin = ref('inset(0px 0px 100% 100% round 26px)'), snap = ref(false);
let pageTrigger: HTMLElement | null = null;
let pageRevision = 0, effectsRevision = 0;
let destroyed = false;
let pageFrame = 0, effectFrame = 0;
let observer: ResizeObserver | undefined, clockTimer: number | undefined;
let waves: ReturnType<typeof mountWelcomeWaves> | undefined;
let animations: Animation[] = [];
let lastScroll = 0, sinkOffset = 0;

function restoreAuthFocus(trigger: Element | null, action: 'login' | 'signup') {
	const canRestore = () => !destroyed && !dialogOpen.value;
	void nextTick(() => {
		if (!canRestore()) return;
		const retainedTrigger = trigger instanceof HTMLElement && root.value?.contains(trigger) ? trigger : null;
		const target = retainedTrigger ?? root.value?.querySelector<HTMLElement>(`[data-auth-action="${action}"]`);
		target?.focus({ preventScroll: true });
	});
}

function signin() {
	if (dialogOpen.value) return;
	const trigger = window.document.activeElement;
	dialogOpen.value = true; popup.value = null;
	const { dispose } = authPopup(XSigninDialog, { autoSet: true }, { closed: () => { dialogOpen.value = false; dispose(); restoreAuthFocus(trigger, 'login'); } });
}

function signup() {
	if (instance.registrationClosed || dialogOpen.value) return;
	const trigger = window.document.activeElement;
	dialogOpen.value = true; popup.value = null;
	const { dispose } = authPopup(XSignupBranchDialog, { autoSet: true }, { closed: () => { dialogOpen.value = false; dispose(); restoreAuthFocus(trigger, 'signup'); } });
}

function selectLanguage(lang: 'ja' | 'en') {
	language.value = lang; popup.value = null;
	const locale = lang === 'ja' ? 'ja-JP' : 'en-US';
	miLocalStorage.setItem('lang', locale);
	if (clientLang !== locale) window.location.reload();
}

function togglePopup(kind: Popup, event?: MouseEvent) {
	const previous = popup.value;
	if (event && (kind === 'menu' || kind === 'lang')) popupTrigger = kind;
	popup.value = popup.value === kind ? null : kind;
	if (popup.value) lastPopup.value = kind;
	if (previous && popup.value && previous !== kind) {
		void nextTick(() => {
			if (destroyed || popup.value !== kind) return;
			const panel = (mobile.value ? pillM.value : pillD.value)?.querySelector<HTMLElement>('.peek-menu-body');
			const target = kind === 'menu' ? panel?.querySelector<HTMLElement>(`[data-menu-item="${previous}"]`) : null;
			(target ?? panel?.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
		});
	}
}

function navigate(path: string) { popup.value = null; mainRouter.pushByPath(path); }

function jumpTop() { (mobile.value ? vpM.value : vpD.value)?.scrollTo({ top: 0, behavior: motion.value ? 'smooth' : 'instant' }); }

function onScroll(event: Event) {
	const el = event.currentTarget as HTMLElement, top = el.scrollTop, delta = top - lastScroll;
	lastScroll = top; scrolled.value = top;
	if (mobile.value) {
		if (top <= 24 || delta < -2) chromeScrolledAway.value = false;
		else if (delta > 2 && !pillM.value?.contains(window.document.activeElement) && !botM.value?.contains(window.document.activeElement)) { chromeScrolledAway.value = true; popup.value = null; }
	}
	applyFlow();
}

function insetOf(target: HTMLElement | null) {
	const frame = root.value;
	if (!target || !frame) return 'inset(0px 0px 100% 100% round 26px)';
	const a = target.getBoundingClientRect(), b = frame.getBoundingClientRect();
	return `inset(${Math.max(0, a.top - b.top)}px ${Math.max(0, b.right - a.right)}px ${Math.max(0, b.bottom - a.bottom)}px ${Math.max(0, a.left - b.left)}px round 26px)`;
}

async function openPage(id: PageId, event: MouseEvent) {
	const revision = ++pageRevision;
	pageTrigger = event.currentTarget as HTMLElement;
	origin.value = insetOf(id === 'fedi' ? (mobile.value ? pillM.value : pillD.value) ?? null : pageTrigger);
	snap.value = true; lastPage.value = id; popup.value = null;
	await nextTick();
	if (destroyed || revision !== pageRevision) return;
	cancelAnimationFrame(pageFrame);
	pageFrame = requestAnimationFrame(() => {
		pageFrame = requestAnimationFrame(() => {
			if (destroyed || revision !== pageRevision) return;
			page.value = id; snap.value = false;
			nextTick(() => { if (!destroyed && page.value === id) { detail.value?.scrollTo({ top: 0 }); detail.value?.focus({ preventScroll: true }); } });
		});
	});
}

function closePage() {
	pageRevision++; cancelAnimationFrame(pageFrame);
	page.value = null; snap.value = false; chromeScrolledAway.value = false;
	nextTick(() => { if (!destroyed) (pageTrigger?.isConnected ? pageTrigger : (mobile.value ? pillM.value : pillD.value)?.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true }); });
}

function dismiss(event: PointerEvent) {
	if (!(event.target instanceof Node)) return;
	if (popup.value && !pillD.value?.contains(event.target) && !pillM.value?.contains(event.target)) popup.value = null;
}

function onKey(event: KeyboardEvent) {
	if (event.key !== 'Escape' || dialogOpen.value) return;
	if (popup.value) { popup.value = null; (mobile.value ? pillM.value : pillD.value)?.querySelector<HTMLElement>(popupTrigger === 'lang' ? '[data-language-trigger]' : '[data-menu-trigger]')?.focus({ preventScroll: true }); } else if (page.value) closePage();
	else if (sheetOpen.value) sheetOpen.value = false;
}

function applyFlow(clock?: number) {
	const vp = mobile.value ? vpM.value : vpD.value, list = mobile.value ? listM.value : listD.value;
	const federationWidth = clock !== undefined && fedTrack.value ? fedTrack.value.offsetWidth / 2 : 0;
	if (vp && list) {
		const targetOffset = mobile.value ? (chromeHidden.value ? 0 : bottomHeight.value + bottomInset.value + 8) : (federation.value.length ? 80 : 0);
		sinkOffset = motion.value ? sinkOffset + (targetOffset - sinkOffset) * .12 : targetOffset;
		let ty = 0;
		if (motion.value && list.getAnimations().length) { try { ty = new DOMMatrixReadOnly(getComputedStyle(list).transform).m42; } catch { /* No transform yet. */ } }
		const zone = mobile.value ? 110 : 120, edge = vp.clientHeight - sinkOffset, base = list.offsetTop + ty - vp.scrollTop;
		const effects = [...list.querySelectorAll<HTMLElement>('[data-flow-item]')].map(el => {
			const effect = computeSink(base + el.offsetTop + el.offsetHeight, edge, motion.value && !el.contains(window.document.activeElement) ? zone : 0);
			return { el, opacity: effect.opacity < 1 ? String(effect.opacity) : '', transform: effect.opacity < 1 ? `translateY(${effect.translate.toFixed(1)}px) scale(${effect.scale.toFixed(3)})` : '', inert: effect.opacity < .02 };
		});
		// Finish geometry reads before writing styles; unchanged cards need no update.
		for (const effect of effects) {
			if (effect.el.style.opacity !== effect.opacity) effect.el.style.opacity = effect.opacity;
			if (effect.el.style.transform !== effect.transform) effect.el.style.transform = effect.transform;
			if (effect.el.inert !== effect.inert) effect.el.inert = effect.inert;
		}
	}
	if (clock !== undefined && fedTrack.value && federationWidth > 0) {
		fedTrack.value.style.transform = `translateX(${(-(clock * .03 % federationWidth)).toFixed(2)}px)`;
	}
}

function onFocusIn(event: FocusEvent) {
	const list = mobile.value ? listM.value : listD.value;
	if (list && ((event.target instanceof Node && list.contains(event.target)) || (event.relatedTarget instanceof Node && list.contains(event.relatedTarget)))) applyFlow();
}

function refreshEffects() {
	cancelAnimationFrame(effectFrame);
	effectFrame = requestAnimationFrame(() => {
		if (destroyed) return;
		bottomHeight.value = botM.value?.offsetHeight ?? 180;
		if (root.value && botM.value && root.value.clientHeight > 0) {
			bottomInset.value = Math.max(0, root.value.clientHeight - botM.value.offsetTop - botM.value.offsetHeight);
		}
		if (waves) waves.refresh();
		else applyFlow();
	});
}

async function mountEffects() {
	const revision = ++effectsRevision;
	waves?.destroy(); waves = undefined; observer?.disconnect();
	await nextTick();
	if (destroyed || revision !== effectsRevision) return;
	const canvas = mobile.value ? cvM.value : cvD.value;
	if (canvas) waves = mountWelcomeWaves(canvas, { phase: () => phase.value, accent: () => accent.value, scene: () => 'login', motion: () => motion.value && !page.value && !dialogOpen.value, reducedMotion: () => !motion.value, toneElement: () => based.value ?? null, onFrame: applyFlow, onTone: color => { creditColor.value = color; } });
	observer = new ResizeObserver(() => {
		const width = root.value?.clientWidth ?? window.innerWidth;
		if (mobile.value !== (width < 1120)) { mobile.value = width < 1120; return; }
		refreshEffects();
	});
	for (const element of [root.value, botM.value, listD.value, listM.value]) if (element) observer.observe(element);
	lastScroll = 0; scrolled.value = 0; sinkOffset = 0; chromeScrolledAway.value = false;
	refreshEffects();
}

watch(mobile, mountEffects);
watch([phase, accent, motion, page, dialogOpen], () => {
	if (!motion.value || page.value || dialogOpen.value) { animations.forEach(animation => animation.cancel()); animations = []; }
	refreshEffects();
});
watch([sheetOpen, chromeHidden], refreshEffects);
watch(() => notes.value[0]?.id, async (id, old) => {
	await nextTick();
	if (destroyed || !motion.value || !flowing.value || !id || !old || id === old) { refreshEffects(); return; }
	const list = mobile.value ? listM.value : listD.value;
	const first = list?.querySelector<HTMLElement>('[data-flow-item]');
	if (list && first && typeof list.animate === 'function') {
		animations.forEach(animation => animation.cancel());
		const options = { duration: 1300, easing: 'cubic-bezier(.22,1,.36,1)' };
		const next = first.nextElementSibling;
		const distance = next instanceof HTMLElement ? next.offsetTop - first.offsetTop : first.offsetHeight;
		animations = [
			list.animate([{ transform: `translateY(${-distance}px)` }, { transform: 'translateY(0)' }], options),
			first.animate([{ opacity: 0, transform: 'translateY(-28px) scale(.95)' }, { opacity: 1, transform: 'none' }], options),
		];
	}
});

function refreshTime() {
	if (!window.document.hidden) time.value = new Date();
}

onMounted(() => {
	const narrow = (root.value?.clientWidth ?? window.innerWidth) < 1120;
	if (mobile.value !== narrow) mobile.value = narrow;
	else void mountEffects();
	clockTimer = window.setInterval(refreshTime, 60_000);
	window.document.addEventListener('visibilitychange', refreshTime);
	window.addEventListener('focus', refreshTime);
	window.document.addEventListener('pointerdown', dismiss); window.document.addEventListener('keydown', onKey);
});
onBeforeUnmount(() => {
	destroyed = true; pageRevision++; effectsRevision++; cancelAnimationFrame(pageFrame); cancelAnimationFrame(effectFrame);
	observer?.disconnect(); waves?.destroy(); window.clearInterval(clockTimer);
	window.document.removeEventListener('visibilitychange', refreshTime);
	window.removeEventListener('focus', refreshTime);
	window.document.removeEventListener('pointerdown', dismiss); window.document.removeEventListener('keydown', onKey);
	animations.forEach(animation => animation.cancel());
});

const v = computed(() => {
	const en = language.value === 'en';
	const L = en ? {
		login: 'Log in', join: instance.registrationClosed ? 'Registration closed' : 'Join', toTop: 'Back to top', gate: 'Log in to read notes older than 6 hours', language: 'Language', chooseLang: 'Choose a language', github: 'View Hataskey Lite on GitHub', about: 'About Hataskey Lite and federation', serverMenu: 'Server menu', federated: 'Federated servers', active: 'Active users (7-day average)', members: 'Members', unit: '',
	} : {
		login: 'ログイン', join: instance.registrationClosed ? '新規受付停止中' : '参加する', toTop: '一番上へ戻る', gate: '6時間より前のノートはログインすると読めます', language: '言語', chooseLang: '言語を選択', github: 'GitHubでHataskey Liteを見る', about: 'Hataskey Liteと連合について', serverMenu: 'サーバーメニュー', federated: '連合しているサーバー', active: 'アクティブ人数(7日平均)', members: 'サーバー人数', unit: '人',
	};
	const pg = { op: page.value ? 1 : 0, pe: page.value ? 'auto' : 'none', clip: page.value ? 'inset(0px 0px 0px 0px round 0px)' : origin.value,
														tr: !motion.value ? 'none' : page.value ? 'clip-path 560ms cubic-bezier(.22,1,.36,1),opacity 140ms ease' : snap.value ? 'none' : 'clip-path 460ms cubic-bezier(.4,0,.2,1),opacity 180ms ease 300ms',
														fedi: lastPage.value === 'fedi', fediOn: page.value === 'fedi',
	};
	const hx = page.value ? { op: 0, left: 'translateX(-56px)', down: 'translateY(28px)', bottom: 'translateY(44px)' } : { op: 1, left: 'none', down: 'none', bottom: 'none' };
	const pop = { bg: popup.value ? (dark.value ? 'rgba(11,13,22,.94)' : 'rgba(255,255,255,.94)') : 'var(--hk-glass)', lang: lastPopup.value === 'lang', menu: lastPopup.value !== 'lang' };
	const langs = (['ja', 'en'] as const).map(id => ({ id, label: id === 'ja' ? '日本語' : 'English', symbol: id === 'ja' ? 'あ' : 'E', on: language.value === id, pick: () => selectLanguage(id) }));
	type MenuItem = { id: string; isItem: boolean; isDivider: boolean; icon: string; label: string; more: boolean; act: () => void };
	const item = (id: string, icon: string, ja: string, english: string, act: () => void, more = false): MenuItem => ({ id, isItem: true, isDivider: false, icon: `ti ti-${icon}`, label: en ? english : ja, act, more });
	const divider = (id: string): MenuItem => ({ id, isItem: false, isDivider: true, icon: '', label: '', more: false, act: () => {} });
	const route = (id: string, icon: string, ja: string, english: string, path: string) => item(id, icon, ja, english, () => navigate(path));
	const back = item('back', 'arrow-left', '戻る', 'Back', () => togglePopup('menu'));
	let menu = [route('info', 'info-circle', 'サーバー情報', 'Server info', '/about'), route('emojis', 'icons', 'カスタム絵文字', 'Custom emoji', '/about#emojis'), route('charts', 'chart-line', 'チャート', 'Charts', '/about#charts'), divider('d1'), route('ads', 'ad', '広告', 'Ads', '/ads'), item('tools', 'tool', 'ツール', 'Tools', () => togglePopup('tools'), true), divider('d2'), route('contact', 'help-circle', 'お問い合わせ', 'Contact', '/contact'), divider('d3'), item('documents', 'bulb', 'ドキュメント', 'Documents', () => togglePopup('documents'), true), route('about', 'info-square-rounded', 'Hataskey Liteについて', 'About Hataskey Lite', '/about-misskey')];
	if (lastPopup.value === 'tools') menu = [back, route('scratchpad', 'terminal-2', 'スクラッチパッド', 'Scratchpad', '/scratchpad'), route('api', 'terminal-2', 'API Console', 'API Console', '/api-console'), route('cookies', 'cookie', '🍪👈', '🍪👈', '/clicker')];
	if (lastPopup.value === 'documents') menu = [back, route('mfc', 'help-circle', 'MFCチートシート', 'MFC cheat sheet', '/mfc-cheat-sheet'), route('shortcuts', 'keyboard', 'ショートカット一覧', 'Keyboard shortcuts', '/keyboard-shortcuts')];
	if (lastPopup.value === 'menu') {
		const links = [
			{ id: 'terms', url: instance.tosUrl, label: i18n.ts.termsOfService, icon: 'notebook' },
			{ id: 'privacy', url: instance.privacyPolicyUrl, label: i18n.ts.privacyPolicy, icon: 'shield-lock' },
			{ id: 'impressum', url: instance.impressumUrl, label: i18n.ts.impressum, icon: 'file-invoice' },
		].flatMap(link => {
			const { url } = registrationDocument(link.url, instanceUrl);
			return url ? [item(link.id, link.icon, link.label, link.label, () => { window.open(url, '_blank', 'noopener,noreferrer'); popup.value = null; })] : [];
		});
		if (links.length) menu.push(divider('policies'), ...links);
	}
	const menuMobile = lastPopup.value === 'menu' ? [item('github', 'brand-github', 'GitHubでHataskey Liteを見る', 'Hataskey Lite on GitHub', () => { window.open(repositoryUrl.value, '_blank', 'noopener,noreferrer'); popup.value = null; }), divider('github-d'), ...menu] : menu;
	const fed = federation.value.map(server => ({ id: server.id, name: server.name?.trim() || server.host, host: server.name?.trim() ? `(${server.host})` : '', color: 'var(--hk-accentBg)', initial: (server.name || server.host).slice(0, 1).toUpperCase() }));
	const fmt = (value: number | null | undefined) => value == null ? '—' : new Intl.NumberFormat(en ? 'en-US' : 'ja-JP', { maximumFractionDigits: 1 }).format(value);
	const top = scrolled.value > 240 && !page.value && !dialogOpen.value ? { op: 1, tf: 'none', pe: 'auto' } : { op: 0, tf: 'translateY(16px) scale(.86)', pe: 'none' };
	return {
		L, lang: language.value, isDark: dark.value, notes: notes.value, langs, menuD: menu, menuM: menuMobile, fedLoop: [...fed.map(server => ({ ...server, id: `${server.id}-first` })), ...fed.map(server => ({ ...server, id: `${server.id}-copy` }))],
		serverName: serverName.value, serverInitial: serverName.value.slice(0, 1), activeAvg: fmt(activity.value?.average), members: fmt(members.value),
		pgD: pg, pgM: pg, hx, hxM: hx, popD: pop, popM: pop,
		openDLogin: signin, openMLogin: signin, openDJoin: signup, openMJoin: signup,
		openDFedi: (event: MouseEvent) => openPage('fedi', event), openMFedi: (event: MouseEvent) => openPage('fedi', event), closePgD: closePage, closePgM: closePage,
		toggleLangD: (event: MouseEvent) => togglePopup('lang', event), toggleLangM: (event: MouseEvent) => togglePopup('lang', event), toggleMenuD: (event: MouseEvent) => togglePopup('menu', event), toggleMenuM: (event: MouseEvent) => togglePopup('menu', event),
		animIcon: motion.value ? 'ti ti-player-pause' : 'ti ti-player-play', animLabel: motion.value ? (en ? 'Pause animation' : 'アニメーションを停止') : (en ? 'Resume animation' : 'アニメーションを再開'), toggleAnim: () => { paused.value = !paused.value; },
		sheetOpen: sheetOpen.value, sheetRot: sheetOpen.value ? 'rotate(180deg)' : 'none', toggleSheet: () => { sheetOpen.value = !sheetOpen.value; },
		topD: top, topM: top, topMBottom: chromeHidden.value ? 'max(24px, env(safe-area-inset-bottom))' : `calc(var(--peek-mobile-rail-bottom) + ${bottomHeight.value + 12}px)`, jumpTopD: jumpTop, jumpTopM: jumpTop, onDeskScroll: onScroll, onMobScroll: onScroll,
		basedInit: creditColor.value ?? (dark.value ? '#ffffff' : '#141414'), chromeTopT: chromeHidden.value ? 'translateY(-160%)' : 'none', chromeBotT: chromeHidden.value ? 'translateY(130%)' : 'none', chromeOp: chromeHidden.value ? 0 : 1,
	};
});
</script>

<style scoped src="./welcome-peek.css"></style>
