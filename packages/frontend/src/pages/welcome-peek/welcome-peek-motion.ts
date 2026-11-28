/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createWelcomeGlowPalette, renderWelcomeGlow } from './welcome-peek-glow.js';
import type { WelcomeGlowPalette, WelcomeGlowScene } from './welcome-peek-glow.js';

export type WelcomePhase = 'morning' | 'day' | 'evening' | 'night' | 'midnight';
type Color = [number, number, number];
export type WelcomePalette = WelcomeGlowPalette;

const DEFAULT_ACCENT = '#6ba5e3';

function hex(value: string): Color {
	const valid = /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value) ? value.slice(1) : DEFAULT_ACCENT.slice(1);
	const expanded = valid.length === 3 ? [...valid].map(char => char + char).join('') : valid;
	return [0, 2, 4].map(index => parseInt(expanded.slice(index, index + 2), 16)) as Color;
}

function mix(accent: string, other: string, ratio: number): Color {
	const a = hex(accent), b = hex(other);
	return a.map((value, index) => Math.round(value + (b[index] - value) * ratio)) as Color;
}

function css(color: Color, alpha?: number): string {
	const channels = color.map(Math.round).join(',');
	return alpha === undefined ? `rgb(${channels})` : `rgba(${channels},${alpha})`;
}

export function getWelcomePhase(hour: number): WelcomePhase {
	const localHour = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
	return localHour < 5 ? 'midnight' : localHour < 10 ? 'morning' : localHour < 16 ? 'day' : localHour < 19 ? 'evening' : 'night';
}

export function createWelcomePalette(phase: WelcomePhase, accent: string, scene: WelcomeGlowScene = 'login'): WelcomePalette {
	return createWelcomeGlowPalette(phase === 'night' || phase === 'midnight', accent, scene);
}

export function createWelcomeTokens(phase: WelcomePhase, accent: string): Record<`--hk-${string}`, string> {
	const dark = phase === 'night' || phase === 'midnight';
	const lightAccent = css(mix(accent, '#ffffff', 0.45));
	const values = dark ? {
		bg: '#05060c', panel: '#0b0d16', fg: '#dadada', fgStrong: '#f2f2f2', muted: '#a8a8a8',
		accent: lightAccent, accentFill: lightAccent, accentInk: lightAccent,
		accentBg: css(mix(accent, '#ffffff', 0.45), 0.16), divider: 'rgba(255,255,255,.12)', onAccent: '#10131f',
		tab: 'rgba(255,255,255,.4)', tabActiveBg: 'rgba(255,255,255,.1)', glass: 'rgba(16,18,28,.58)',
		shadow: 'rgba(0,0,0,.5)', pageBg: 'rgba(8,10,18,.97)',
	} : {
		bg: '#ffffff', panel: '#ffffff', fg: '#555555', fgStrong: '#2e2e2e', muted: '#6b6b6b',
		accent: css(hex(accent)), accentFill: css(mix(accent, '#000000', 0.3)), accentInk: css(mix(accent, '#000000', 0.38)),
		accentBg: css(hex(accent), 0.16), divider: 'rgba(0,0,0,.1)', onAccent: '#ffffff',
		tab: 'rgba(0,0,0,.38)', tabActiveBg: 'rgba(0,0,0,.06)', glass: 'rgba(255,255,255,.62)',
		shadow: 'rgba(0,0,0,.14)', pageBg: 'rgba(255,255,255,.97)',
	};
	return Object.fromEntries(Object.entries(values).map(([name, value]) => [`--hk-${name}`, value]));
}

export function computeSink(bottom: number, edge: number, zone: number): { opacity: number; translate: number; scale: number } {
	const progress = zone > 0 ? Math.max(0, Math.min(1, (bottom - (edge - zone * 0.35)) / zone)) : 0;
	return { opacity: 1 - progress * progress, translate: progress * progress * 36, scale: 1 - 0.16 * progress };
}

type WaveOptions = {
	phase: () => WelcomePhase;
	accent: () => string;
	scene?: () => WelcomeGlowScene;
	motion: () => boolean;
	/** A system reduced-motion change stops immediately; the pause button eases out. */
	reducedMotion?: () => boolean;
	onFrame?: (clock: number) => void;
	onTone?: (color: string) => void;
	toneElement?: () => HTMLElement | null;
};

/** A shared clock keeps the background, its transitions and pause controls in step. */
export function mountWelcomeWaves(canvas: HTMLCanvasElement, options: WaveOptions): { refresh: () => void; destroy: () => void } {
	const ownerDocument = canvas.ownerDocument;
	const view = ownerDocument.defaultView;
	if (!view) return { refresh: () => {}, destroy: () => {} };
	let context: CanvasRenderingContext2D | null = null;
	try { context = canvas.getContext('2d', { alpha: false }); } catch { /* The DOM animation clock remains available without canvas access. */ }
	let readable = true;
	let phase = options.phase(), accent = options.accent(), scene = options.scene?.() ?? 'login';
	let target = createWelcomePalette(phase, accent, scene);
	let palette = createWelcomePalette(phase, accent, scene);
	let clock = 40_000, speed = options.motion() && !options.reducedMotion?.() ? 1 : 0;
	let width = 1, height = 1;
	let bitmap: ImageData | undefined, lastDrawClock = -Infinity;
	let frame: number | undefined, lastTimestamp: number | undefined;
	let lastTone = -Infinity, lastColor: string | undefined;
	let destroyed = false;
	const initialVisibility = canvas.style.visibility;
	let rendererHidden = false;

	function disableRenderer() {
		context = null;
		bitmap = undefined;
		// Expose the page's existing background instead of an opaque partial bitmap.
		canvas.style.visibility = 'hidden';
		rendererHidden = true;
	}

	function resize() {
		if (!context) return;
		try {
			const bounds = canvas.getBoundingClientRect();
			width = Math.max(1, canvas.clientWidth || bounds.width || 1);
			height = Math.max(1, canvas.clientHeight || bounds.height || 1);
			// Match the approved mock; broad gradients do not need device-resolution bitmaps.
			const pixelsWide = width < 1120 ? 104 : 220;
			const pixelsHigh = Math.max(1, Math.min(440, Math.round(pixelsWide * height / width)));
			if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh || !bitmap) {
				canvas.width = pixelsWide;
				canvas.height = pixelsHigh;
				bitmap = context.createImageData(pixelsWide, pixelsHigh);
			}
		} catch {
			disableRenderer();
		}
	}

	function readTarget() {
		const nextPhase = options.phase(), nextAccent = options.accent(), nextScene = options.scene?.() ?? 'login';
		if (nextPhase === phase && nextAccent === accent && nextScene === scene) return;
		phase = nextPhase;
		accent = nextAccent;
		scene = nextScene;
		target = createWelcomePalette(phase, accent, scene);
	}

	function tone(timestamp: number, force: boolean) {
		if (!options.onTone || (!force && timestamp - lastTone < 400)) return;
		lastTone = timestamp;
		let color = phase === 'night' || phase === 'midnight' ? '#ffffff' : '#141414';
		if (context && readable) {
			// Sample the credit's actual position on either layout.
			let left = 12, top = height - 48, sampleLogicalWidth = 110, sampleLogicalHeight = 40;
			const element = options.toneElement?.();
			if (element) {
				const bounds = element.getBoundingClientRect(), canvasBounds = canvas.getBoundingClientRect();
				if (canvasBounds.width > 0 && canvasBounds.height > 0 && bounds.width > 0 && bounds.height > 0) {
					left = (bounds.left - canvasBounds.left) * width / canvasBounds.width;
					top = (bounds.top - canvasBounds.top) * height / canvasBounds.height;
					sampleLogicalWidth = bounds.width * width / canvasBounds.width;
					sampleLogicalHeight = bounds.height * height / canvasBounds.height;
				}
			}
			const scaleX = canvas.width / width, scaleY = canvas.height / height;
			const x = Math.min(canvas.width - 1, Math.max(0, Math.floor(left * scaleX)));
			const y = Math.min(canvas.height - 1, Math.max(0, Math.floor(top * scaleY)));
			const sampleWidth = Math.max(1, Math.min(canvas.width - x, Math.ceil((left + sampleLogicalWidth) * scaleX) - x));
			const sampleHeight = Math.max(1, Math.min(canvas.height - y, Math.ceil((top + sampleLogicalHeight) * scaleY) - y));
			try {
				const pixels = context.getImageData(x, y, sampleWidth, sampleHeight).data;
				let luminance = 0, samples = 0;
				for (let index = 0; index < pixels.length; index += 64) {
					luminance += 0.2126 * pixels[index] + 0.7152 * pixels[index + 1] + 0.0722 * pixels[index + 2];
					samples++;
				}
				if (samples) color = luminance / samples > 150 ? '#141414' : '#ffffff';
			} catch {
				// Keep drawing, but do not keep retrying a restricted readback.
				readable = false;
			}
		}
		if (color !== lastColor) {
			lastColor = color;
			options.onTone(color);
		}
	}

	function paint(timestamp: number, forceTone = false, paletteChanged = false) {
		if (context && bitmap && (forceTone || paletteChanged || speed === 0 || clock - lastDrawClock >= 1000 / 30)) {
			try {
				renderWelcomeGlow(bitmap.data, canvas.width, canvas.height, (clock - 40_000) * 0.00075, palette);
				context.putImageData(bitmap, 0, 0);
				lastDrawClock = clock;
			} catch {
				// Disable only the failed renderer, preserving onFrame and lifecycle controls.
				disableRenderer();
			}
		}
		options.onFrame?.(clock);
		tone(timestamp, forceTone);
	}

	function schedule() {
		if (!destroyed && !ownerDocument.hidden && frame === undefined) frame = view!.requestAnimationFrame(tick);
	}

	function tick(timestamp: number) {
		frame = undefined;
		if (destroyed || ownerDocument.hidden) return;
		readTarget();
		const still = options.reducedMotion?.() === true;
		const running = options.motion() && !still;
		const elapsed = lastTimestamp === undefined ? 0 : Math.max(0, Math.min(50, timestamp - lastTimestamp));
		lastTimestamp = timestamp;
		let settled = true;
		const currentColors = [palette.base, ...palette.lights], targetColors = [target.base, ...target.lights];
		currentColors.forEach((color, index) => color.forEach((value, channel) => {
			const delta = targetColors[index][channel] - value;
			if (still || !context || Math.abs(delta) < 0.05) color[channel] = targetColors[index][channel];
			else { color[channel] = value + delta * (1 - Math.exp(-elapsed / 180)); settled = false; }
		}));
		const targetSpeed = running ? 1 : 0;
		speed = still ? 0 : speed + (targetSpeed - speed) * 0.05;
		if (Math.abs(speed - targetSpeed) < 0.002) speed = targetSpeed;
		clock += elapsed * speed;
		paint(timestamp, false, !settled);
		if (running || speed > 0 || !settled) schedule();
		else lastTimestamp = undefined;
	}

	function refresh() {
		if (destroyed || ownerDocument.hidden) return;
		readTarget();
		resize();
		if (options.reducedMotion?.()) {
			speed = 0;
			palette = createWelcomePalette(phase, accent, scene);
		}
		paint(view!.performance.now(), true);
		schedule();
	}

	function visibilityChange() {
		if (frame !== undefined) view!.cancelAnimationFrame(frame);
		frame = undefined;
		lastTimestamp = undefined;
		if (!ownerDocument.hidden) refresh();
	}

	if (!context) disableRenderer();
	const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(refresh) : null;
	observer?.observe(canvas);
	view.addEventListener('resize', refresh);
	ownerDocument.addEventListener('visibilitychange', visibilityChange);
	refresh();
	return {
		refresh,
		destroy() {
			if (destroyed) return;
			destroyed = true;
			bitmap = undefined;
			if (rendererHidden) canvas.style.visibility = initialVisibility;
			if (frame !== undefined) view.cancelAnimationFrame(frame);
			observer?.disconnect();
			view.removeEventListener('resize', refresh);
			ownerDocument.removeEventListener('visibilitychange', visibilityChange);
		},
	};
}
