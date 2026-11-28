<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="root" :class="$style.root" :data-motion="canAnimate">
	<button type="button" :class="$style.back" @click="emit('back')"><i class="ti ti-arrow-left" aria-hidden="true"></i>{{ copy.back }}</button>
	<div :class="$style.intro">
		<div :class="$style.kicker"><span aria-hidden="true"></span>HELLO, FEDIVERSE</div>
		<h2 :class="$style.heading" :aria-label="copy.aria">
			<span :class="$style.headingBrand"><span ref="globe" :class="$style.globe" aria-hidden="true"><i ref="globeIcon" class="ti ti-world"></i></span><span ref="word" :class="$style.word">Hataskey Lite</span></span>{{ copy.t1 }}<br>{{ copy.t2 }}
		</h2>
		<p :class="$style.lead"><span :class="$style.leadBrand">Hataskey Lite</span><template v-for="(line, index) in copy.lead.split('\n')" :key="index"><br v-if="index" :class="$style.leadBreak">{{ line }}</template></p>
		<p :class="$style.note">{{ copy.note }}</p>
	</div>
	<div :class="$style.map">
		<div ref="serverA" :class="$style.server" data-side="other"><i class="ti ti-server-2" aria-hidden="true"></i><strong>{{ copy.other }}</strong></div>
		<i ref="link" class="ti ti-arrows-left-right" :class="$style.link" aria-hidden="true"></i>
		<div ref="serverB" :class="$style.server" data-side="home"><span :class="$style.serverBrand">Hataskey Lite</span><strong>{{ copy.yours }}</strong></div>
		<p :class="$style.compatible">{{ copy.any }}</p>
	</div>
	<div :class="$style.disclosure" :data-open="open">
		<button :id="`${uid}-toggle`" type="button" :class="$style.toggle" :aria-expanded="open" :aria-controls="`${uid}-panel`" @click="toggle"><i class="ti ti-chevron-right" aria-hidden="true"></i>{{ copy.what }}</button>
		<div :id="`${uid}-panel`" :class="$style.collapse" role="region" :aria-labelledby="`${uid}-toggle`" :aria-hidden="!open" :inert="!open">
			<div :class="$style.collapseInner">
				<div :class="$style.primer">
					<div :class="$style.mailHeading">
						<i ref="mail" class="ti ti-mail" aria-hidden="true"></i>
						<span :class="$style.mailLabel">
							<span :class="$style.srOnly">{{ copy.mail }}</span>
							<span ref="mailText" :class="$style.mailText" aria-hidden="true"><span v-for="(part, index) in mailParts" :key="`${lang}-${index}`" :class="$style.mailPart"><span v-for="(char, charIndex) in part" :key="charIndex" :class="$style.mailCharacter" data-mail-character>{{ char }}</span></span></span>
						</span>
					</div>
					<p><template v-for="(line, index) in copy.p1.split('\n')" :key="index"><br v-if="index === 1"><br v-else-if="index" :class="$style.leadBreak">{{ line }}</template></p>
					<p><template v-for="(line, index) in copy.p2.split('\n')" :key="index"><br v-if="index">{{ line }}</template></p>
				</div>
			</div>
		</div>
	</div>
	<section :class="$style.credits" :aria-labelledby="`${uid}-credits`">
		<h3 :id="`${uid}-credits`">{{ copy.creditsTitle }}</h3>
		<p><template v-for="(line, index) in copy.credits.split('\n')" :key="index"><br v-if="index">{{ line }}</template></p>
	</section>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, useTemplateRef, watch } from 'vue';

const props = withDefaults(defineProps<{
	lang?: 'ja' | 'en';
	active?: boolean;
	motion?: boolean;
}>(), { lang: 'ja', active: true, motion: true });
const emit = defineEmits<{ (event: 'back'): void }>();
const uid = useId();
const root = useTemplateRef('root');
const globe = useTemplateRef('globe');
const globeIcon = useTemplateRef('globeIcon');
const word = useTemplateRef('word');
const serverA = useTemplateRef('serverA');
const serverB = useTemplateRef('serverB');
const link = useTemplateRef('link');
const mail = useTemplateRef('mail');
const mailText = useTemplateRef('mailText');
const open = ref(false);
const canAnimate = computed(() => props.motion);
const animations = new Set<Animation>();
const mailAnimations = new Set<Animation>();
let mounted = false;
let playRevision = 0;

const copy = computed(() => props.lang === 'en' ? {
	back: 'Back', aria: 'Hataskey Lite brings other servers closer.', t1: ' brings', t2: 'other servers closer.',
	lead: ' is a lighter edition of Hataskey, social software built on CherryPick, which grew out of Misskey, with ease of use layered on top.',
	note: '* It supports ActivityPub, the shared protocol servers use to talk to each other.',
	other: 'Another server', yours: 'Your server', any: 'Any server that supports ActivityPub can connect both ways.',
	what: 'What is federation?', mail: 'Federation works a lot like email.',
	p1: 'You can send email to people who use a different provider. Social networks can work the same way: people can talk without all gathering on one server. That way of connecting is called federation.',
	p2: 'Each server is its own place, with its own people and rules. ActivityPub is the shared protocol that carries posts and replies between them. The whole connected world is called the Fediverse.',
	creditsTitle: 'Acknowledgements',
	credits: 'Hataskey Lite is a lighter edition of Hataskey. Hataskey is a fork of CherryPick, and CherryPick is a fork of Misskey. We are deeply grateful to these projects.\nThis implementation builds on their work. Hataskey Lite is not an official project of Misskey Project or CherryPick Project and is not affiliated with or endorsed by either project.',
} : {
	back: '戻る', aria: 'Hataskey Liteから、サーバーの向こうへ', t1: 'から、', t2: 'サーバーの向こうへ',
	lead: 'は、Misskeyから生まれたCherryPickに使いやすさを重ねた\nHataskeyの、軽量版のSNSソフトウェアです',
	note: '※ サーバー同士でやり取りする共通の仕組み「ActivityPub」に対応しています',
	other: '別のサーバー', yours: 'あなたのサーバー', any: 'もちろん、ActivityPubに対応したサーバーであれば相互につながりあえます',
	what: '連合って？', mail: '例えると、連合はメールに似ています',
	p1: 'メールは、使うサービスが違っても送り合えますよね。\nSNSでも、みんなが同じサーバーに集まらなくても会話できる。\nそんなつながり方が「連合」です',
	p2: 'サーバーは、集まる人やルールがそれぞれ違う居場所。\nActivityPubは、その間で投稿や返信を届け合うための共通の仕組みです。\nこうしてつながる世界全体を「Fediverse（フェディバース）」と呼びます',
	creditsTitle: '謝辞',
	credits: 'Hataskey LiteはHataskeyの軽量版です。HataskeyはCherryPickのフォークで、CherryPickはMisskeyのフォークです。各プロジェクトへ深く感謝します。\nこの実装はそのうえに立っています。Hataskey LiteはMisskey ProjectおよびCherryPick Projectの公式プロジェクトではなく、両プロジェクトとの提携・推薦を示すものではありません',
});

// Keep natural word boundaries while the decorative letters move independently.
const mailParts = computed(() => {
	const parts: string[] = [];
	const words = typeof Intl.Segmenter === 'function'
		? Array.from(new Intl.Segmenter(props.lang, { granularity: 'word' }).segment(copy.value.mail), item => item.segment)
		: props.lang === 'en' ? copy.value.mail.split(/(?<=\s)/u) : Array.from(copy.value.mail);
	for (const part of words) {
		if (/^[、。,.!?\s]+$/u.test(part) && parts.length) parts[parts.length - 1] += part;
		else parts.push(part);
	}
	return parts.map(part => Array.from(part));
});

function run(element: HTMLElement | null, frames: Keyframe[], options: KeyframeAnimationOptions, group = animations) {
	if (!canAnimate.value || !props.active || !element?.animate) return;
	const animation = element.animate(frames, { fill: 'both', ...options });
	group.add(animation);
	// Stopping or replacing a reveal rejects finished with AbortError.
	void animation.finished.catch(() => { group.delete(animation); });
	// Finished effects match the base styles. Remove their fill so subsequent
	// activations, reduced motion and unmounting cannot leave stale transforms.
	animation.addEventListener('finish', () => { animation.cancel(); group.delete(animation); }, { once: true });
}

function cancelGroup(group: Set<Animation>) {
	for (const animation of group) animation.cancel();
	group.clear();
}

function cancelAnimations() {
	playRevision++;
	cancelGroup(animations);
	cancelGroup(mailAnimations);
}

function stagger() {
	const element = root.value;
	if (!element) return;
	const bounds = element.getBoundingClientRect();
	if (!bounds.width) return;
	const center = bounds.left + bounds.width / 2;
	Array.from(element.children).slice(0, 24).forEach((child, index) => {
		const rect = child.getBoundingClientRect();
		if (!rect.width) return;
		const offset = (rect.left + rect.width / 2 - center) / bounds.width;
		const x = Math.abs(offset) > .12 ? Math.sign(offset) * 24 : 0;
		const y = x ? 6 : index === 0 ? -14 : 18;
		run(child as HTMLElement, [{ opacity: 0, transform: `translate(${x}px,${y}px)` }, { opacity: 1, transform: 'none' }], {
			duration: 560, delay: 60 + Math.min(index, 10) * 45, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards',
		});
	});
}

async function play() {
	cancelAnimations();
	const revision = playRevision;
	await nextTick();
	if (!mounted || revision !== playRevision || !canAnimate.value || !props.active) return;
	stagger();
	const timing = { duration: 1850, delay: 120, easing: 'cubic-bezier(.35,0,.25,1)' };
	const out = 'cubic-bezier(.16,1,.3,1)';
	const far = 'translate3d(calc(100% - 1em),0,0)';
	const origin = 'translate3d(0,0,0)';
	run(globe.value, [
		{ opacity: 1, transform: far, offset: 0 }, { opacity: 1, transform: far, offset: .06 },
		{ opacity: 1, transform: origin, offset: .66 }, { opacity: 0, transform: origin, offset: .7 }, { opacity: 0, transform: origin, offset: 1 },
	], timing);
	run(globeIcon.value, [
		{ transform: 'rotate(0deg)', offset: 0 }, { transform: 'rotate(0deg)', offset: .06 },
		{ transform: 'rotate(-360deg)', offset: .66 }, { transform: 'rotate(-360deg)', offset: 1 },
	], timing);
	run(word.value, [
		{ opacity: 0, clipPath: 'inset(0 0 0 100%)', offset: 0 }, { opacity: 0, clipPath: 'inset(0 0 0 100%)', offset: .72 },
		{ opacity: 1, clipPath: 'inset(0 0 0 0)', offset: 1 },
	], { duration: 1850, delay: 120, easing: out });
	run(serverA.value, [{ opacity: 0, transform: 'translate3d(20px,0,0)' }, { opacity: 1, transform: 'none' }], { duration: 850, delay: 450, easing: out });
	run(serverB.value, [{ opacity: 0, transform: 'translate3d(-20px,0,0)' }, { opacity: 1, transform: 'none' }], { duration: 850, delay: 450, easing: out });
	run(link.value, [{ opacity: 0, clipPath: 'inset(0 50% 0 50%)' }, { opacity: 1, clipPath: 'inset(0 0 0 0)' }], { duration: 950, delay: 300, easing: out });
	if (open.value) playMail();
}

function playMail() {
	cancelGroup(mailAnimations);
	if (!open.value) return;
	run(mail.value, [
		{ opacity: 0, transform: 'translate3d(0,-1.25em,0) rotate(-7deg) scale(.86)' },
		{ opacity: 1, offset: .5 }, { opacity: 1, transform: 'none' },
	], { duration: 700, delay: 120, easing: 'cubic-bezier(.16,1,.3,1)' }, mailAnimations);
	run(mailText.value, [
		{ opacity: 0, transform: 'translate3d(0,.1em,0)', filter: 'blur(2px)' }, { opacity: 1, transform: 'none', filter: 'none' },
	], { duration: 520, delay: 520, easing: 'ease-out' }, mailAnimations);
	const characters = mailText.value?.querySelectorAll<HTMLElement>('[data-mail-character]') ?? [];
	characters.forEach((character, index) => {
		// The previous entrance's wipe: letters share a 45% reveal window,
		// starting across the first 55% of the sequence.
		const start = index / characters.length * .55;
		const from = { opacity: 0, transform: 'translate3d(0,88px,0) rotate(5deg)', filter: 'blur(5px)' };
		const to = { opacity: 1, transform: 'none', filter: 'none' };
		run(character, [
			{ ...from, offset: 0 },
			...(start ? [{ ...from, offset: start }] : []),
			{ ...to, offset: Math.min(1, start + .45) },
			{ ...to, offset: 1 },
		], { duration: 560, delay: 520, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }, mailAnimations);
	});
}

function toggle() { open.value = !open.value; }

watch(open, () => playMail(), { flush: 'post' });
watch(() => [props.active, props.motion, props.lang], () => {
	if (props.active && canAnimate.value) void play(); else cancelAnimations();
});
onMounted(() => {
	mounted = true;
	if (props.active) void play();
});
onBeforeUnmount(() => {
	mounted = false;
	cancelAnimations();
});
</script>

<style module>
.credits {
	padding-top: 22px;
	border-top: 1px solid var(--hk-divider);
	line-height: 1.8;
}
.credits h3 { margin: 0 0 8px; color: var(--hk-fgStrong); font-size: 1rem; }
.credits p { margin: 0; overflow-wrap: anywhere; }
.root {
	container-type: inline-size;
	display: flex;
	flex-direction: column;
	gap: 22px;
	max-width: 760px;
	margin: 0 auto;
	color: var(--hk-fg);
}
.back { align-self: flex-start; display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 6px 18px 6px 14px; border: 0; border-radius: 999px; background: var(--hk-tabActiveBg); color: var(--hk-fgStrong); font: inherit; font-weight: 700; cursor: pointer; }
.back:hover { background: var(--hk-accentBg); }
.back > i { font-size: 18px; }
.intro { display: flex; flex-direction: column; gap: 14px; }
.kicker { display: flex; align-items: center; gap: 12px; font-size: 12px; font-weight: 800; letter-spacing: .1em; color: var(--hk-accentInk); }
.kicker > span { flex: none; width: 26px; height: 2px; background: var(--hk-accent); }
.heading { margin: 0; font-family: 'HkHead', sans-serif; font-size: clamp(1.6rem, 8.4cqw, 2.7rem); line-height: 1.3; color: var(--hk-fgStrong); }
.headingBrand { position: relative; display: inline-block; font-family: 'HkBrand', Righteous, sans-serif; font-weight: 400; letter-spacing: -.02em; }
.globe { position: absolute; inset: 0; display: grid; place-items: center start; line-height: 1; opacity: 0; color: var(--hk-accentInk); }
.globe > i { display: block; font-size: 1em; line-height: 1; }
.word { display: inline-block; }
.lead { margin: 0; font-size: .98rem; line-height: 1.9; word-break: auto-phrase; line-break: strict; }
.leadBrand { font-family: 'HkBrand', Righteous, sans-serif; font-size: 1.08em; letter-spacing: -.01em; color: var(--hk-fgStrong); }
.leadBreak { display: none; }
@container welcome-peek (width < 1120px) {
	.leadBreak { display: initial; }
}
.note { margin: 0; font-size: .82rem; line-height: 1.75; color: var(--hk-muted); word-break: auto-phrase; line-break: strict; }
.map { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: stretch; gap: 14px 8px; padding: 16px; border-radius: 24px; background: var(--hk-panel); box-shadow: 0 0 0 1px var(--hk-divider) inset; }
.server { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 112px; padding: 14px 8px; border-radius: 18px; text-align: center; }
.server[data-side="other"] { background: var(--hk-tabActiveBg); }
.server[data-side="home"] { background: var(--hk-accentBg); }
.server > i { font-size: 30px; line-height: 1; color: var(--hk-muted); }
.server > strong { font-size: .86rem; color: var(--hk-fgStrong); }
.serverBrand { font-family: 'HkBrand', Righteous, sans-serif; font-size: clamp(1.2rem, 6cqw, 1.7rem); letter-spacing: -.02em; line-height: 30px; color: var(--hk-fgStrong); }
.link { align-self: center; display: grid; place-items: center; width: 40px; height: 40px; border-radius: 999px; background: var(--hk-accentBg); color: var(--hk-accentInk); font-size: 21px; }
.compatible { grid-column: 1 / -1; margin: 0; text-align: center; font-size: .86rem; line-height: 1.75; word-break: auto-phrase; line-break: strict; }
.disclosure { border-radius: 24px; background: var(--hk-panel); box-shadow: 0 0 0 1px var(--hk-divider) inset; }
.toggle { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 56px; padding: 8px 16px; border: 0; border-radius: 24px; background: transparent; color: var(--hk-fgStrong); font: inherit; font-weight: 700; font-size: 1rem; text-align: left; cursor: pointer; }
.toggle > i { font-size: 18px; transition: transform 220ms cubic-bezier(.2, .9, .2, 1); }
.disclosure[data-open="true"] .toggle > i { transform: rotate(90deg); }
.collapse { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 420ms cubic-bezier(.22, 1, .36, 1); }
.disclosure[data-open="true"] .collapse { grid-template-rows: 1fr; }
.collapseInner { min-height: 0; overflow: hidden; }
.primer { display: flex; flex-direction: column; gap: 12px; padding: 4px 18px 20px; }
.mailHeading { display: flex; align-items: center; gap: 10px; font-weight: 700; line-height: 1.5; color: var(--hk-fgStrong); }
.mailHeading > i { display: grid; place-items: center; flex: none; width: 40px; height: 40px; border-radius: 999px; background: var(--hk-accentBg); color: var(--hk-accentInk); font-size: 20px; }
.mailLabel { min-width: 0; word-break: auto-phrase; }
.mailText { display: block; overflow: hidden; padding-bottom: .12em; }
.mailPart { display: inline-block; white-space: nowrap; }
.mailCharacter { display: inline-block; white-space: pre; transform-origin: center bottom; }
.srOnly { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.primer > p { margin: 0; font-size: .92rem; line-height: 1.9; word-break: auto-phrase; line-break: strict; }
.root[data-motion="false"] .toggle > i,
.root[data-motion="false"] .collapse { transition: none; }
.back:focus-visible,
.toggle:focus-visible { outline: 2px solid var(--hk-accentInk); outline-offset: 3px; }
</style>
