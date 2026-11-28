<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-FileCopyrightText: noridev and cherrypick-project
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: 参加申請ウィザード（1問ずつ進む。見た目は HataskeyUI に合わせる） -->
<template>
<div ref="rootElement" :class="[$style.root, { [$style.noMotion]: !prefer.r.animation.value }]">
	<MkInfo v-if="!applicationsEnabled" warn>{{ i18n.ts._hata._registrationApplications.registrationModeChanged }}</MkInfo>

	<div v-if="applicationsEnabled" :class="$style.progress" role="progressbar" aria-valuemin="1" :aria-valuemax="steps.length" :aria-valuenow="stepIndex + 1" :aria-valuetext="`${stepIndex + 1} / ${steps.length} ${stepLabel}`">
		<div :class="$style.bar" aria-hidden="true">
			<i v-for="(item, index) in steps" :key="item" :class="[$style.segment, { [$style.segmentOn]: index <= stepIndex }]"></i>
		</div>
		<div :class="$style.count" aria-hidden="true"><span>{{ stepIndex + 1 }} / {{ steps.length }}</span><span>{{ stepLabel }}</span></div>
	</div>

	<div :class="[$style.body, { [$style.bodyFlush]: step === 'agreements' }]">
		<!-- ルール・規約・ポリシーが1つも無いサーバーでは同意の段そのものを出さない -->
		<MkRegistrationRules v-if="agreementsRequired" v-show="applicationsEnabled && step === 'agreements'" :application="true" @update:agreed="onAgreementChange" @done="onRulesDone" @cancel="emit('back')"/>

		<!-- 管理者との関係 -->
		<form v-show="applicationsEnabled && step === 'relation'" data-step="relation" :class="$style.step" @submit.prevent="goNext">
			<!-- 同意の段を飛ばしたときは、そこに出ていた連合の注意をここで示す -->
			<template v-if="!agreementsRequired">
				<MkInfo v-if="instance.federation === 'specified'" warn>{{ i18n.ts.federationSpecified }}</MkInfo>
				<MkInfo v-else-if="instance.federation === 'none'" warn>{{ i18n.ts.federationDisabled }}</MkInfo>
			</template>
			<h2 :ref="el => setHeading('relation', el)" tabindex="-1" :class="$style.title">{{ flow.relationTitle }}</h2>
			<p :class="$style.lead">{{ flow.relationDescription }}</p>
			<div role="radiogroup" :aria-label="flow.reviewRelation" :class="$style.choices">
				<button type="button" role="radio" data-relation="new" :aria-checked="relation === 'new'" :class="[$style.choice, { [$style.choiceOn]: relation === 'new' }]" :disabled="submitting" @click="chooseRelation('new')">
					<span :class="$style.choiceIcon" aria-hidden="true"><i class="ti ti-hand-stop"></i></span>
					<span :class="$style.choiceText"><strong>{{ flow.relationNew }}</strong><small>{{ flow.relationNewDescription }}</small></span>
					<i :class="['ti', relation === 'new' ? 'ti-circle-dot' : 'ti-circle', $style.choiceMark]" aria-hidden="true"></i>
				</button>
				<button type="button" role="radio" data-relation="known" :aria-checked="relation === 'known'" :class="[$style.choice, { [$style.choiceOn]: relation === 'known' }]" :disabled="submitting" @click="chooseRelation('known')">
					<span :class="$style.choiceIcon" aria-hidden="true"><i class="ti ti-users"></i></span>
					<span :class="$style.choiceText"><strong>{{ flow.relationKnown }}</strong><small>{{ flow.relationKnownDescription }}</small></span>
					<i :class="['ti', relation === 'known' ? 'ti-circle-dot' : 'ti-circle', $style.choiceMark]" aria-hidden="true"></i>
				</button>
			</div>
		</form>

		<!-- 登録したい理由（はじめまして） -->
		<form v-show="applicationsEnabled && step === 'reason'" data-step="reason" :class="$style.step" @submit.prevent="goNext">
			<h2 :ref="el => setHeading('reason', el)" tabindex="-1" :class="$style.title">{{ flow.reasonTitle }}</h2>
			<p :class="$style.lead">{{ flow.reasonDescription }}</p>
			<div :class="$style.field">
				<label :for="reasonId" :class="$style.label">{{ copy.reasonLabel }} <span :class="$style.required">{{ copy.required }}</span></label>
				<textarea :id="reasonId" v-model="reason" :class="$style.textarea" rows="4" maxlength="1024" required :disabled="submitting" :placeholder="copy.reasonPlaceholder"></textarea>
				<div :class="$style.charCount">{{ reason.length }} / 1024</div>
			</div>
			<div :class="$style.field">
				<label :for="snsId" :class="$style.label">{{ flow.snsLabel }} <span :class="$style.optional">{{ i18n.ts.optional }}</span></label>
				<textarea :id="snsId" v-model="additionalContacts" :class="$style.textarea" rows="2" maxlength="1024" :disabled="submitting" :spellcheck="false" autocomplete="off" :placeholder="copy.contactsPlaceholder" :aria-describedby="`${snsId}-hint`"></textarea>
				<div :id="`${snsId}-hint`" :class="$style.hint"><i class="ti ti-info-circle" aria-hidden="true"></i><span>{{ flow.snsHint }}</span></div>
			</div>
		</form>

		<!-- 確認できる連絡先（知り合い） -->
		<form v-show="applicationsEnabled && step === 'contacts'" data-step="contacts" :class="$style.step" @submit.prevent="goNext">
			<h2 :ref="el => setHeading('contacts', el)" tabindex="-1" :class="$style.title">{{ flow.contactsTitle }}</h2>
			<p :class="$style.lead">{{ flow.contactsDescription }}</p>
			<div :class="$style.field">
				<label :for="contactsId" :class="$style.label">{{ flow.contactsFieldLabel }} <span :class="$style.required">{{ copy.required }}</span></label>
				<textarea
					:id="contactsId"
					v-model="additionalContacts"
					:class="$style.textarea"
					rows="3"
					maxlength="1024"
					required
					:disabled="submitting"
					:spellcheck="false"
					autocomplete="off"
					:placeholder="copy.contactsPlaceholder"
					:aria-describedby="`${contactsId}-hint`"
				></textarea>
				<div :id="`${contactsId}-hint`" :class="$style.hint"><i class="ti ti-info-circle" aria-hidden="true"></i><span>{{ flow.contactsKeptHint }}</span></div>
			</div>
		</form>

		<!-- ユーザーID -->
		<form v-show="applicationsEnabled && step === 'username'" data-step="username" :class="$style.step" @submit.prevent="goNext">
			<h2 :ref="el => setHeading('username', el)" tabindex="-1" :class="$style.title">{{ flow.usernameTitle }}</h2>
			<p :class="$style.lead">{{ flow.usernameDescription }}</p>
			<MkInput v-model="username" :disabled="submitting" type="text" pattern="^[a-zA-Z0-9_]{1,20}$" :spellcheck="false" autocomplete="username" required @update:modelValue="onChangeUsername" @enter="goNext">
				<template #label>{{ copy.usernameLabel }} <span :class="$style.required">{{ copy.required }}</span></template>
				<template #prefix>@</template>
				<template #caption>
					<div><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts.cannotBeChangedLater }}</div>
					<span v-if="usernameState === 'wait'" :class="$style.muted"><MkLoading :em="true"/> {{ i18n.ts.checking }}</span>
					<span v-else-if="usernameState === 'ok'" :class="$style.ok"><i class="ti ti-check ti-fw"></i> {{ i18n.ts.available }}</span>
					<span v-else-if="usernameState === 'unavailable'" :class="$style.ng"><i class="ti ti-alert-triangle ti-fw"></i> {{ copy.usernameUnavailable }}</span>
					<span v-else-if="usernameState === 'error'" :class="$style.ng"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts.error }}</span>
					<span v-else-if="usernameState === 'invalid-format'" :class="$style.ng"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts.usernameInvalidFormat }}</span>
				</template>
			</MkInput>
		</form>

		<!-- パスワード -->
		<form v-show="applicationsEnabled && step === 'password'" data-step="password" :class="$style.step" @submit.prevent="goNext">
			<h2 :ref="el => setHeading('password', el)" tabindex="-1" :class="$style.title">{{ flow.passwordTitle }}</h2>
			<p :class="$style.lead">{{ flow.passwordDescription }}</p>
			<MkInput v-model="password" :disabled="submitting" type="password" autocomplete="new-password" required @update:modelValue="onChangePassword" @enter="goNext">
				<template #label>{{ i18n.ts.password }} <span :class="$style.required">{{ copy.required }}</span></template>
				<template #prefix><i class="ti ti-lock"></i></template>
				<template #caption>
					<span v-if="passwordStrength === 'low'" :class="$style.ng"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts.weakPassword }}</span>
					<span v-if="passwordStrength === 'medium'" :class="$style.warn"><i class="ti ti-check ti-fw"></i> {{ i18n.ts.normalPassword }}</span>
					<span v-if="passwordStrength === 'high'" :class="$style.ok"><i class="ti ti-check ti-fw"></i> {{ i18n.ts.strongPassword }}</span>
				</template>
			</MkInput>
			<MkInput v-model="retypedPassword" :disabled="submitting" type="password" autocomplete="new-password" required @update:modelValue="onChangePasswordRetype" @enter="goNext">
				<template #label>{{ flow.passwordRetypeLabel }} <span :class="$style.required">{{ copy.required }}</span></template>
				<template #prefix><i class="ti ti-lock"></i></template>
				<template #caption>
					<span v-if="passwordRetypeState === 'match'" :class="$style.ok"><i class="ti ti-check ti-fw"></i> {{ i18n.ts.passwordMatched }}</span>
					<span v-if="passwordRetypeState === 'not-match'" :class="$style.ng"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts.passwordNotMatched }}</span>
				</template>
			</MkInput>
		</form>

		<!-- メールアドレス -->
		<form v-show="applicationsEnabled && step === 'email'" data-step="email" :class="$style.step" @submit.prevent="goNext">
			<h2 :ref="el => setHeading('email', el)" tabindex="-1" :class="$style.title">{{ flow.emailTitle }}</h2>
			<p :class="$style.lead">{{ flow.emailDescription }}</p>
			<MkInput v-model="email" :disabled="submitting" type="email" autocomplete="email" required @update:modelValue="onEmailChange" @enter="goNext">
				<template #label>{{ copy.emailLabel }} <span :class="$style.required">{{ copy.required }}</span></template>
				<template #prefix><i class="ti ti-mail"></i></template>
				<template #caption>
					<!-- 旗鯖fork: メアド重複エラー表示 (送信時にサーバーから EMAIL_ALREADY_EXISTS が返ったら表示) -->
					<div v-if="emailUnavailable" :class="$style.ng"><i class="ti ti-alert-triangle ti-fw"></i> {{ copy.emailUnavailable }}</div>
					<span><i class="ti ti-info-circle ti-fw"></i> {{ flow.emailUsageHint }}</span>
				</template>
			</MkInput>
		</form>

		<!-- 確認 -->
		<section v-show="applicationsEnabled && step === 'review'" data-step="review" :class="$style.step">
			<h2 :ref="el => setHeading('review', el)" tabindex="-1" :class="$style.title">{{ flow.applicationReviewTitle }}</h2>
			<p :class="$style.lead">{{ flow.applicationReviewDescription }}</p>
			<dl :class="$style.reviewList">
				<div v-for="row in reviewRows" :key="row.label" :class="$style.reviewRow">
					<dt>{{ row.label }}</dt>
					<dd>{{ row.value }}</dd>
					<button v-if="row.step" type="button" :class="$style.edit" :data-edit="row.step" :disabled="submitting" @click="editStep(row.step)">{{ flow.edit }}</button>
				</div>
			</dl>

			<!-- CAPTCHA（確認の段に一度来たら描画し、行き来してもトークンを保つ） -->
			<MkCaptcha v-if="reviewVisited && instance.enableHcaptcha" ref="hcaptcha" v-model="hCaptchaResponse" :class="$style.captcha" provider="hcaptcha" :sitekey="instance.hcaptchaSiteKey"/>
			<MkCaptcha v-if="reviewVisited && instance.enableMcaptcha" ref="mcaptcha" v-model="mCaptchaResponse" :class="$style.captcha" provider="mcaptcha" :sitekey="instance.mcaptchaSiteKey" :instanceUrl="instance.mcaptchaInstanceUrl"/>
			<MkCaptcha v-if="reviewVisited && instance.enableRecaptcha" ref="recaptcha" v-model="reCaptchaResponse" :class="$style.captcha" provider="recaptcha" :sitekey="instance.recaptchaSiteKey"/>
			<MkCaptcha v-if="reviewVisited && instance.enableTurnstile" ref="turnstile" v-model="turnstileResponse" :class="$style.captcha" provider="turnstile" :sitekey="instance.turnstileSiteKey"/>
			<MkCaptcha v-if="reviewVisited && instance.enableTestcaptcha" ref="testcaptcha" v-model="testcaptchaResponse" :class="$style.captcha" provider="testcaptcha" :sitekey="null"/>

			<MkRegistrationApplicationNotice/>
		</section>

		<p v-if="applicationsEnabled && errorText" role="alert" :class="$style.error"><i class="ti ti-alert-circle" aria-hidden="true"></i> {{ errorText }}</p>
	</div>

	<div v-if="applicationsEnabled && step !== 'agreements'" :class="$style.footer">
		<MkButton rounded :disabled="submitting" @click="goBack"><i class="ti ti-arrow-left"></i> {{ returnToReview ? flow.backToReview : copy.back }}</MkButton>
		<MkButton primary rounded :disabled="submitting" @click="goNext">
			<MkLoading v-if="submitting" :em="true" :colored="false"/>
			<template v-else-if="step === 'review'"><i class="ti ti-send"></i> {{ copy.submit }}</template>
			<template v-else-if="returnToReview">{{ flow.backToReview }} <i class="ti ti-arrow-right"></i></template>
			<template v-else>{{ flow.next }} <i class="ti ti-arrow-right"></i></template>
		</MkButton>
	</div>
</div>
</template>

<script lang="ts" setup>
import { ref, shallowRef, computed, nextTick, onBeforeUnmount, useId, watch } from 'vue';
import type { ComponentPublicInstance } from 'vue';
import type { ApplicationDraft, ApplicationInputStep, ApplicationRelation, ApplicationStep, ApplicationStepError } from '@/utility/registration-application-steps.js';
import type { Captcha } from '@/components/MkCaptcha.vue';
import { applicationNeedsAgreements, focusRegistrationElement } from '@/utility/registration-consent.js';
import { applicationSteps, firstInvalidStep, stepError, stepForSubmitError } from '@/utility/registration-application-steps.js';
import MkRegistrationRules from '@/components/MkRegistrationRules.vue';
import MkRegistrationApplicationNotice from '@/components/MkRegistrationApplicationNotice.vue';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkCaptcha from '@/components/MkCaptcha.vue';
import * as os from '@/os.js';
import { useScopedPopupTheme } from '@/utility/scoped-popup-theme.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { fetchInstance, instance } from '@/instance.js';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';

const popup = useScopedPopupTheme();

const copy = i18n.ts._hata._registrationApplications._application;
const flow = i18n.ts._hata._registrationApplications._flow;

const emit = defineEmits<{
	(ev: 'complete', email: string): void;
	(ev: 'back'): void;
}>();

// --- 段の状態 ---
// ルール・規約・ポリシーが1つも無ければ同意の段を飛ばして関係の質問から始める
const agreementsRequired = computed(() => applicationNeedsAgreements(instance, window.location.origin));
const step = ref<ApplicationStep>(agreementsRequired.value ? 'agreements' : 'relation');
const relation = ref<ApplicationRelation | null>(null);
const hasAdminRelationship = computed<boolean>({
	get: () => relation.value === 'known',
	set: (value) => { relation.value = value ? 'known' : 'new'; },
});
const steps = computed(() => applicationSteps(relation.value).filter(item => item !== 'agreements' || agreementsRequired.value));
const stepIndex = computed(() => Math.max(0, steps.value.indexOf(step.value)));
const returnToReview = ref(false);
const shownError = ref<ApplicationStepError | 'captcha' | null>(null);
const reviewVisited = ref(false);
const agreementsAccepted = ref(!agreementsRequired.value);
// 開いている間にルール等が設定・解除されたら、同意の段を出し直す／飛ばす
watch(agreementsRequired, (required) => {
	if (required) {
		agreementsAccepted.value = false;
		step.value = 'agreements';
	} else {
		agreementsAccepted.value = true;
		if (step.value === 'agreements') step.value = 'relation';
	}
}, { flush: 'sync' });

const rootElement = ref<HTMLElement>();
const headings: Partial<Record<ApplicationStep, HTMLElement>> = {};

function setHeading(target: ApplicationStep, element: Element | ComponentPublicInstance | null) {
	if (element instanceof HTMLElement) {
		headings[target] = element;
	} else {
		delete headings[target];
	}
}

watch(step, (target) => {
	shownError.value = null;
	if (target === 'review') reviewVisited.value = true;
}, { flush: 'sync' });
watch(step, (target) => {
	void nextTick(() => {
		if (target !== step.value) return;
		focusRegistrationElement(target === 'agreements' ? rootElement.value?.querySelector<HTMLElement>('button[aria-controls]') : headings[target], { scrollToTop: true });
	});
}, { flush: 'post' });

const modeUnavailable = ref(false);
const applicationsEnabled = computed(() => !instance.registrationClosed && instance.disableRegistration === true && !modeUnavailable.value);
let disposed = false;
let modeVersion = 0;

// --- CAPTCHA refs（MkSignupDialog.form.vue と同一パターン）---
const hcaptcha = ref<Captcha | undefined>();
const mcaptcha = ref<Captcha | undefined>();
const recaptcha = ref<Captcha | undefined>();
const turnstile = ref<Captcha | undefined>();
const testcaptcha = ref<Captcha | undefined>();

// --- フォーム値 ---
const reason = ref('');
const reasonId = useId();
const snsId = useId();
const additionalContacts = ref('');
const contactsId = useId();
const username = ref('');
const password = ref('');
const retypedPassword = ref('');
const email = ref('');
const submitting = ref(false);

// --- CAPTCHA レスポンス ---
const hCaptchaResponse = ref<string | null>(null);
const mCaptchaResponse = ref<string | null>(null);
const reCaptchaResponse = ref<string | null>(null);
const turnstileResponse = ref<string | null>(null);
const testcaptchaResponse = ref<string | null>(null);

// --- ユーザー名チェック ---
const usernameState = ref<ApplicationDraft['usernameState']>(null);
const usernameAbortController = shallowRef<null | AbortController>(null);

// 旗鯖fork: メアド重複検出フラグ (送信時にサーバーから EMAIL_ALREADY_EXISTS が返った時に true)
const emailUnavailable = ref(false);

// --- パスワード ---
const passwordStrength = ref<'' | 'low' | 'medium' | 'high'>('');
const passwordRetypeState = ref<null | 'match' | 'not-match'>(null);

const draft = computed<ApplicationDraft>(() => ({
	relation: relation.value,
	reason: reason.value,
	additionalContacts: additionalContacts.value,
	username: username.value,
	usernameState: usernameState.value,
	password: password.value,
	retypedPassword: retypedPassword.value,
	email: email.value,
}));

const captchaMissing = computed(() =>
	(instance.enableHcaptcha && !hCaptchaResponse.value) ||
	(instance.enableMcaptcha && !mCaptchaResponse.value) ||
	(instance.enableRecaptcha && !reCaptchaResponse.value) ||
	(instance.enableTurnstile && !turnstileResponse.value) ||
	(instance.enableTestcaptcha && !testcaptchaResponse.value));

// --- 送信可否 ---
const shouldDisableSubmitting = computed((): boolean =>
	!applicationsEnabled.value || submitting.value || !agreementsAccepted.value ||
	firstInvalidStep(draft.value) != null || captchaMissing.value);

// 入力を直し始めたら、前に出した理由を消す
watch([reason, additionalContacts, username, password, retypedPassword, email, hCaptchaResponse, mCaptchaResponse, reCaptchaResponse, turnstileResponse, testcaptchaResponse], () => {
	shownError.value = null;
}, { flush: 'sync' });

const stepLabel = computed(() => {
	switch (step.value) {
		case 'agreements': return copy.agreements;
		case 'relation': return flow.reviewRelation;
		case 'reason': return flow.reviewReason;
		case 'contacts': return flow.reviewContacts;
		case 'username': return copy.usernameLabel;
		case 'password': return i18n.ts.password;
		case 'email': return copy.emailLabel;
		case 'review': return flow.confirmInput;
	}
	return '';
});

const errorText = computed(() => {
	switch (shownError.value) {
		case 'relation': return flow.errRelation;
		case 'reason': return flow.errReason;
		case 'contacts': return flow.errContacts;
		case 'contactsTooLong': return flow.errContactsTooLong;
		case 'usernameFormat': return i18n.ts.usernameInvalidFormat;
		case 'usernameChecking': return flow.errUsernameChecking;
		case 'usernameUnavailable': return copy.usernameUnavailable;
		case 'passwordLength': return flow.passwordLengthDescription;
		case 'passwordMismatch': return flow.errPasswordMismatch;
		case 'email': return flow.errEmail;
		case 'captcha': return flow.errCaptcha;
	}
	return null;
});

const reviewRows = computed(() => {
	const rows: { label: string; value: string; step: ApplicationInputStep | null }[] = [
		{ label: flow.reviewRelation, value: relation.value === 'known' ? flow.relationKnown : flow.relationNew, step: 'relation' },
	];
	if (relation.value === 'known') {
		rows.push({ label: flow.reviewContacts, value: additionalContacts.value.trim(), step: 'contacts' });
	} else {
		rows.push({ label: flow.reviewReason, value: reason.value.trim(), step: 'reason' });
		if (additionalContacts.value.trim()) rows.push({ label: flow.reviewSns, value: additionalContacts.value.trim(), step: 'reason' });
	}
	rows.push(
		{ label: copy.usernameLabel, value: `@${username.value}`, step: 'username' },
		{ label: copy.emailLabel, value: email.value.trim(), step: 'email' },
		{ label: i18n.ts.password, value: flow.passwordSetHidden, step: 'password' },
	);
	return rows;
});

// --- 段の移動 ---
function onAgreementChange(agreed: boolean) {
	if (!agreementsRequired.value) return;
	agreementsAccepted.value = agreed;
	if (!agreed) step.value = 'agreements';
}

function onRulesDone() {
	if (applicationsEnabled.value && agreementsAccepted.value) step.value = 'relation';
}

function chooseRelation(value: ApplicationRelation) {
	relation.value = value;
	shownError.value = null;
}

function reviewInput() {
	if (!agreementsAccepted.value) {
		step.value = 'agreements';
		return;
	}
	const invalid = firstInvalidStep(draft.value);
	if (invalid != null) {
		step.value = invalid;
		shownError.value = stepError(invalid, draft.value);
		return;
	}
	returnToReview.value = false;
	step.value = 'review';
}

function goNext() {
	if (submitting.value) return;
	const current = step.value;
	if (current === 'review') {
		void onSubmit();
		return;
	}
	if (current === 'agreements') {
		onRulesDone();
		return;
	}
	const error = stepError(current, draft.value);
	if (error != null) {
		shownError.value = error;
		return;
	}
	if (current === 'email' || returnToReview.value) {
		reviewInput();
		return;
	}
	step.value = steps.value[steps.value.indexOf(current) + 1] ?? 'review';
}

function goBack() {
	if (submitting.value) return;
	// 変更中なら、確認へ戻る前に検査する（欠けた段があればそこで止める）
	if (returnToReview.value) {
		reviewInput();
		return;
	}
	const index = steps.value.indexOf(step.value);
	if (index > 0) {
		step.value = steps.value[index - 1];
	} else {
		// 同意の段が無いときの最初の段からは、招待コード・申請の分岐画面へ戻る
		emit('back');
	}
}

function editStep(target: ApplicationInputStep) {
	returnToReview.value = true;
	step.value = target;
}

// --- モード切替 ---
watch(() => [instance.disableRegistration, instance.registrationClosed], () => { modeUnavailable.value = false; });
watch(applicationsEnabled, () => {
	modeVersion++;
	usernameAbortController.value?.abort();
	if (applicationsEnabled.value) {
		onChangeUsername();
	} else {
		additionalContacts.value = '';
	}
}, { flush: 'sync' });
onBeforeUnmount(() => { disposed = true; usernameAbortController.value?.abort(); clearSecrets(); });

function onEmailChange() {
	if (emailUnavailable.value) {
		emailUnavailable.value = false;
	}
}

function getPasswordStrength(source: string): number {
	let strength = 0;
	let power = 0.018;
	if (/[a-zA-Z]/.test(source) && /[0-9]/.test(source)) power += 0.020;
	if (/[a-z]/.test(source) && /[A-Z]/.test(source)) power += 0.015;
	if (/[!\x22\#$%&@'()*+,-./_]/.test(source)) power += 0.02;
	strength = power * source.length;
	return Math.max(0, Math.min(1, strength));
}

function onChangeUsername(): void {
	usernameAbortController.value?.abort();
	usernameAbortController.value = null;
	if (!applicationsEnabled.value) return;
	if (username.value === '') {
		usernameState.value = null;
		return;
	}

	if (!username.value.match(/^[a-zA-Z0-9_]{1,20}$/)) {
		usernameState.value = 'invalid-format';
		return;
	}

	usernameState.value = 'wait';
	const controller = new AbortController();
	const checkedUsername = username.value;
	usernameAbortController.value = controller;
	const isCurrent = () => !disposed && applicationsEnabled.value && !controller.signal.aborted && usernameAbortController.value === controller && username.value === checkedUsername;

	misskeyApi('username/available', {
		username: checkedUsername,
	}, undefined, controller.signal).then(result => {
		if (isCurrent()) usernameState.value = result.available ? 'ok' : 'unavailable';
	}).catch((err) => {
		if (isCurrent() && err.name !== 'AbortError') {
			usernameState.value = 'error';
		}
	});
}

watch([password, retypedPassword], onChangePasswordRetype, { flush: 'sync' });

function clearSecrets() {
	password.value = '';
	retypedPassword.value = '';
	additionalContacts.value = '';
	resetCaptcha();
}

function onChangePassword(): void {
	if (password.value === '') {
		passwordStrength.value = '';
		return;
	}

	const s = getPasswordStrength(password.value);
	passwordStrength.value = s > 0.7 ? 'high' : s > 0.3 ? 'medium' : 'low';
}

function onChangePasswordRetype(): void {
	if (retypedPassword.value === '') {
		passwordRetypeState.value = null;
		return;
	}

	passwordRetypeState.value = password.value === retypedPassword.value ? 'match' : 'not-match';
}

function resetCaptcha() {
	hCaptchaResponse.value = null;
	mCaptchaResponse.value = null;
	reCaptchaResponse.value = null;
	turnstileResponse.value = null;
	testcaptchaResponse.value = null;
	hcaptcha.value?.reset?.();
	mcaptcha.value?.reset?.();
	recaptcha.value?.reset?.();
	turnstile.value?.reset?.();
	testcaptcha.value?.reset?.();
}

async function onSubmit(): Promise<void> {
	if (step.value !== 'review' || submitting.value) return;
	if (shouldDisableSubmitting.value) {
		if (!applicationsEnabled.value) return;
		// 欠けた入力があれば、黙って止めずにその段へ戻して理由を出す
		const invalid = agreementsAccepted.value ? firstInvalidStep(draft.value) : null;
		if (invalid != null) {
			returnToReview.value = true;
			step.value = invalid;
			shownError.value = stepError(invalid, draft.value);
		} else if (captchaMissing.value) {
			shownError.value = 'captcha';
		}
		return;
	}
	submitting.value = true;
	const version = modeVersion;
	const submittedEmail = email.value.trim();

	try {
		await (misskeyApi as any)('registration/apply', {
			username: username.value,
			password: password.value,
			reason: hasAdminRelationship.value ? undefined : reason.value.trim(),
			hasAdminRelationship: hasAdminRelationship.value,
			additionalContacts: additionalContacts.value.trim() || undefined,
			email: submittedEmail,
			'hcaptcha-response': hCaptchaResponse.value,
			'm-captcha-response': mCaptchaResponse.value,
			'g-recaptcha-response': reCaptchaResponse.value,
			'turnstile-response': turnstileResponse.value,
			'testcaptcha-response': testcaptchaResponse.value,
		}, null);

		clearSecrets();
		if (!disposed && applicationsEnabled.value && version === modeVersion) emit('complete', submittedEmail);
	} catch (err: any) {
		if (disposed) return;
		submitting.value = false;
		resetCaptcha();

		const code = err?.code;
		// エラーの対象の段へ戻し、直したら確認へ帰れるようにする
		const target = agreementsAccepted.value ? stepForSubmitError(code) : 'agreements';
		returnToReview.value = target !== 'review' && target !== 'agreements';
		step.value = target;

		if (code === 'REGISTRATION_APPLICATIONS_DISABLED') {
			modeUnavailable.value = true;
			let refreshed = false;
			await fetchInstance(true).then(() => { refreshed = true; }).catch(() => { /* Keep the stale form blocked if the refresh fails. */ });
			if (!disposed) {
				os.alert({ type: 'info', text: i18n.ts._hata._registrationApplications.registrationModeChanged }, popup);
				if (refreshed) emit('back');
			}
		} else if (code === 'ADDITIONAL_CONTACTS_REQUIRED') {
			os.alert({ type: 'error', text: copy.contactsRequiredHint }, popup);
		} else if (code === 'USERNAME_ALREADY_EXISTS') {
			usernameState.value = 'unavailable';
			os.alert({ type: 'error', text: copy.usernameUnavailableAlert }, popup);
		} else if (code === 'EMAIL_ALREADY_EXISTS') {
			// 旗鯖fork: メアド重複時はフィールド下にも赤字表示し、モーダルでも通知
			emailUnavailable.value = true;
			os.alert({ type: 'error', text: copy.emailUnavailable }, popup);
		} else if (code === 'INVALID_EMAIL') {
			os.alert({ type: 'error', text: copy.invalidEmail }, popup);
		} else if (code === 'CAPTCHA_FAILED') {
			os.alert({ type: 'error', text: copy.captchaFailed }, popup);
		} else if (code === 'RATE_LIMIT_EXCEEDED') {
			os.alert({ type: 'error', text: copy.rateLimitExceeded }, popup);
		} else if (code === 'UNKNOWN_API_ENDPOINT') {
			os.alert({ type: 'error', text: copy.unknownApiEndpoint }, popup);
		} else {
			os.alert({ type: 'error', text: `${i18n.ts.somethingHappened} (${code || 'unknown'})` }, popup);
		}
		return;
	}

	submitting.value = false;
}
</script>

<style lang="scss" module>
.root {
	--wz-accent: var(--MI_THEME-accent);
	--wz-text: var(--MI_THEME-fg);
	--wz-bg: var(--MI_THEME-panel);
	--wz-line: color-mix(in srgb, var(--wz-text) 14%, transparent);
	display: flex;
	flex-direction: column;
	min-height: 100cqh;
	background: var(--MI_THEME-panel);
	color: var(--wz-text);
}

.progress {
	padding: 14px 22px 0;
}

.bar {
	display: flex;
	gap: 4px;
}

.segment {
	flex: 1;
	height: 4px;
	border-radius: 999px;
	background: color-mix(in srgb, var(--wz-text) 12%, transparent);
	transition: background 0.3s;
}

.segmentOn {
	background: var(--wz-accent);
}

.count {
	display: flex;
	justify-content: space-between;
	margin-top: 8px;
	font-size: 0.8em;
	opacity: 0.7;
}

.body {
	flex: 1;
	padding: 16px 22px 8px;
}

// 同意の段は MkRegistrationRules 自身が余白を持つ
.bodyFlush {
	padding: 0;
}

.step {
	display: flex;
	flex-direction: column;
	gap: 14px;
}

.title {
	margin: 0;
	font-size: 1.3em;
	line-height: 1.45;

	&:focus {
		outline: none;
	}
}

.lead {
	margin: 0;
	font-size: 0.9em;
	line-height: 1.7;
	white-space: pre-line;
	opacity: 0.75;
}

.choices {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.choice {
	display: flex;
	align-items: center;
	gap: 14px;
	width: 100%;
	padding: 16px;
	border-radius: 16px;
	border: 1px solid var(--wz-line);
	background: color-mix(in srgb, var(--wz-bg) 60%, transparent);
	color: inherit;
	font: inherit;
	text-align: left;
	cursor: pointer;
	transition: border-color 0.15s, background 0.15s;

	&:hover {
		border-color: color-mix(in srgb, var(--wz-accent) 50%, transparent);
	}

	&:focus-visible {
		outline: 2px solid var(--wz-accent);
		outline-offset: 2px;
	}
}

.choiceOn {
	border: 2px solid var(--wz-accent);
	padding: 15px;
	background: color-mix(in srgb, var(--wz-accent) 9%, transparent);
}

.choiceIcon {
	display: grid;
	place-items: center;
	flex: none;
	width: 42px;
	height: 42px;
	border-radius: 12px;
	font-size: 22px;
	background: color-mix(in srgb, var(--wz-accent) 12%, transparent);
	color: var(--wz-accent);
}

.choiceText {
	display: flex;
	flex-direction: column;

	> small {
		font-size: 0.85em;
		line-height: 1.6;
		opacity: 0.75;
	}
}

.choiceMark {
	margin-left: auto;
	font-size: 20px;
	opacity: 0.4;

	.choiceOn & {
		color: var(--wz-accent);
		opacity: 1;
	}
}

.field {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.label {
	font-weight: bold;
	font-size: 0.9em;
}

.required {
	color: var(--MI_THEME-error);
	font-size: 0.8em;
}

.optional {
	font-size: 0.8em;
	font-weight: normal;
	opacity: 0.7;
}

.textarea {
	width: 100%;
	padding: 11px 14px;
	border: 1px solid color-mix(in srgb, var(--wz-text) 16%, transparent);
	border-radius: 14px;
	background: color-mix(in srgb, var(--wz-bg) 72%, transparent);
	color: inherit;
	font: inherit;
	line-height: 1.7;
	resize: vertical;
	box-sizing: border-box;

	&:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}

	&:focus {
		border-color: var(--wz-accent);
		outline: 2px solid var(--wz-accent);
		outline-offset: 2px;
	}
}

.charCount {
	margin-top: -4px;
	text-align: right;
	font-size: 0.8em;
	opacity: 0.6;
}

.hint {
	display: flex;
	gap: 6px;
	align-items: flex-start;
	font-size: 0.85em;
	line-height: 1.6;
	opacity: 0.8;
}

.muted { opacity: 0.6; }
.ok { color: var(--MI_THEME-success); }
.warn { color: var(--MI_THEME-warn); }
.ng { color: var(--MI_THEME-error); }

.reviewList {
	margin: 0;
	border-radius: 16px;
	border: 1px solid var(--wz-line);
	background: color-mix(in srgb, var(--wz-bg) 55%, transparent);
}

.reviewRow {
	display: grid;
	grid-template-columns: 92px 1fr auto;
	gap: 10px;
	align-items: baseline;
	padding: 11px 14px;
	font-size: 0.95em;

	& + & {
		border-top: 1px solid color-mix(in srgb, var(--wz-text) 8%, transparent);
	}

	> dt {
		font-size: 0.85em;
		opacity: 0.7;
	}

	> dd {
		margin: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
}

.edit {
	padding: 0;
	border: none;
	background: none;
	color: var(--wz-accent);
	font: inherit;
	font-size: 0.85em;
	font-weight: bold;
	cursor: pointer;

	&:disabled {
		opacity: 0.5;
		cursor: default;
	}
}

.captcha {
	margin: 4px 0;
}

.error {
	display: flex;
	gap: 6px;
	align-items: center;
	margin: 12px 0 0;
	color: var(--MI_THEME-error);
	font-size: 0.9em;
}

.footer {
	position: sticky;
	bottom: 0;
	display: flex;
	justify-content: space-between;
	gap: 10px;
	padding: 12px 22px 18px;
	border-top: 1px solid color-mix(in srgb, var(--wz-text) 8%, transparent);
	background: color-mix(in srgb, var(--MI_THEME-panel) 82%, transparent);
	-webkit-backdrop-filter: blur(16px);
	backdrop-filter: blur(16px);
}

// v-show で display が戻るたびにアニメーションが最初から再生される
.step {
	animation: stepIn 260ms ease both;
}

@keyframes stepIn {
	from { opacity: 0; transform: translateY(8px); }
	to { opacity: 1; transform: translateY(0); }
}

.noMotion .step {
	animation: none;
}

@media (prefers-reduced-motion: reduce) {
	.step {
		animation: none;
	}
}
</style>
