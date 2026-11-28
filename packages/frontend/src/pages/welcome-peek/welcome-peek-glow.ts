/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

type Color = [number, number, number];
export type WelcomeGlowScene = 'login' | 'apps';
export type WelcomeGlowPalette = { base: Color; lights: Color[] };

export function createWelcomeGlowPalette(dark: boolean, accent: string, scene: WelcomeGlowScene = 'login'): WelcomeGlowPalette {
	const valid = /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(accent) ? accent.slice(1) : '6ba5e3';
	const expanded = valid.length === 3 ? [...valid].map(char => char + char).join('') : valid;
	const color = [0, 2, 4].map(index => parseInt(expanded.slice(index, index + 2), 16));
	const high = Math.max(...color), low = Math.min(...color), chroma = high - low;
	const hue = chroma === 0 ? 210 : high === color[0] ? 60 * ((color[1] - color[2]) / chroma % 6)
		: high === color[1] ? 60 * ((color[2] - color[0]) / chroma + 2) : 60 * ((color[0] - color[1]) / chroma + 4);
	const saturation = chroma === 0 ? 0 : Math.min(0.68, chroma / (255 - Math.abs(high + low - 255)));
	const tint = (offset: number): Color => {
		const h = ((hue + (scene === 'apps' ? 32 : 0) + offset + 360) % 360) / 60;
		const c = (1 - Math.abs(2 * 0.59 - 1)) * saturation;
		const x = c * (1 - Math.abs(h % 2 - 1));
		const rgb = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
		return rgb.map(channel => (channel + 0.59 - c / 2) * 255) as Color;
	};
	return { base: scene === 'apps' ? (dark ? [16, 17, 32] : [248, 249, 254]) : (dark ? [12, 17, 30] : [250, 251, 253]), lights: [tint(0), tint(-22), tint(18)] };
}

/** The approved soft-light field. Broad, continuous gradients have no moving outlines. */
export function renderWelcomeGlow(pixels: Uint8ClampedArray | Float64Array, width: number, height: number, seconds: number, palette: WelcomeGlowPalette): void {
	const lights = [
		{ x: -0.16 + 0.12 * Math.sin(seconds / 31), y: 0.12 + 0.12 * Math.sin(seconds / 43), sx: 0.68, sy: 0.9, amount: 0.46 },
		{ x: 1.15 + 0.14 * Math.sin(seconds / 37 + 1), y: 0.74 + 0.1 * Math.cos(seconds / 47), sx: 0.72, sy: 0.86, amount: 0.37 },
		{ x: 0.57 + 0.12 * Math.cos(seconds / 41), y: 1.25 + 0.08 * Math.sin(seconds / 29), sx: 0.9, sy: 0.65, amount: 0.28 },
	];
	const xWeights = lights.map(light => Float64Array.from({ length: width }, (_, x) => Math.exp(-1.8 * ((x / Math.max(1, width - 1) - light.x) / light.sx) ** 2)));
	const yWeights = lights.map(light => Float64Array.from({ length: height }, (_, y) => light.amount * Math.exp(-1.8 * ((y / Math.max(1, height - 1) - light.y) / light.sy) ** 2)));
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const offset = (y * width + x) * 4;
			// Dither stays fixed in space, avoiding banding without adding flicker.
			const dither = ((x * 13 + y * 7) % 11 - 5) * 0.045;
			for (let channel = 0; channel < 3; channel++) {
				let value = palette.base[channel];
				for (let light = 0; light < lights.length; light++) value += (palette.lights[light][channel] - value) * xWeights[light][x] * yWeights[light][y];
				pixels[offset + channel] = value + dither;
			}
			pixels[offset + 3] = 255;
		}
	}
}
