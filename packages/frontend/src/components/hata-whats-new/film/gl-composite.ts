/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルム。WebGL2 で空・オーロラ・光の粒を描き、UI の層を重ねて光らせる・溶かす。
// ⚠️時間で動くものは全部「時間を円の上で回す」か周期30秒の sin で作る（30秒で必ず同じ絵に戻る）。
// ⚠️光の粒のまたたきは遅く・弱く（点滅させない）。
import { BLUE, CONCERTO, LIME } from './palette.js';
import { FILM_DURATION } from './timeline.js';
import type { Sky } from './palette.js';
import type { FilmState } from './timeline.js';

export type GlComposite = {
	render(ui: HTMLCanvasElement, sky: Sky, s: FilmState, t: number): void;
	resize(w: number, h: number): void;
	readonly lost: boolean;
	dispose(): void;
};

const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uPhase;
uniform vec3 uTop, uBottom, uHaze, uLime, uBlue;
uniform vec3 uConcerto[8];
uniform float uNight, uAurora, uDissolve, uGlow, uLod, uPortrait;
uniform sampler2D uUi;
out vec4 fragColor;

float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec3 x) {
	vec3 i = floor(x), f = fract(x);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
		mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
// 時間を円の上で回すノイズ（cycles は整数）。
float loopNoise(vec2 p, float cycles, float seed, float radius) {
	float a = uPhase * cycles + seed;
	return fbm(vec3(p, 0.0) + vec3(radius * cos(a), radius * sin(a), seed * 3.7));
}

void main() {
	vec2 uv = gl_FragCoord.xy / uRes;
	float aspect = uRes.x / uRes.y;
	vec3 col = mix(uBottom, uTop, smoothstep(0.0, 1.0, uv.y));
	col += uHaze * (0.22 + 0.2 * uNight) * exp(-pow((uv.y - 0.06) / 0.32, 2.0));

	// オーロラ：黄緑と青の帯が交互に。差し色が少しだけ混ざる。
	vec3 aur = vec3(0.0);
	float bandSum = 0.0;
	for (int i = 0; i < 3; i++) {
		float fi = float(i);
		float x = uv.x * mix(2.2, 1.3, uPortrait);
		float wave = loopNoise(vec2(x + fi * 1.7, fi), 1.0, fi * 2.1, 0.9);
		float center = mix(0.58, 0.66, uPortrait) + 0.1 * fi - 0.1 + 0.22 * (wave - 0.5);
		float d = uv.y - center;
		float width = 0.05 + 0.02 * fi;
		float band = exp(-d * d / (width * width));
		float curtain = band * (1.0 + 1.6 * smoothstep(0.0, 0.18, d) * exp(-max(d, 0.0) * 7.0));
		float rays = 0.45 + 0.55 * loopNoise(vec2(uv.x * 22.0 + fi * 5.0, fi * 2.0), 2.0, fi, 0.6);
		vec3 c = (i == 1) ? uBlue : uLime;
		c = mix(c, uConcerto[(i * 3 + 1) % 8], 0.18);
		aur += c * curtain * rays;
		bandSum += band;
	}
	vec3 aurColor = aur / max(bandSum, 0.001);
	vec3 night = col + aur * uAurora * 0.85;
	vec3 day = mix(col, col * 0.62 + aurColor * 0.5, clamp(bandSum * uAurora, 0.0, 1.0) * 0.55);
	col = mix(day, night, uNight);

	// 光の粒（協奏曲の差し色）
	vec3 motes = vec3(0.0);
	for (int l = 0; l < 3; l++) {
		float fl = float(l);
		float scale = 10.0 + 8.0 * fl;
		vec2 p = vec2(uv.x * aspect, uv.y) * scale;
		p += vec2(sin(uPhase + fl * 1.3) * 0.7, cos(uPhase + fl * 2.1) * 0.5 + 0.3 * sin(uPhase * 2.0 + fl));
		vec2 cell = floor(p), f = fract(p);
		float h = hash2(cell + fl * 17.0);
		if (h > 0.52) {
			// 粒とにじみはマス目の内側に収める（境目をまたぐと、にじみが切れて見え、継ぎ目でもずれる）。
			vec2 pos = vec2(0.3) + 0.4 * vec2(hash2(cell + 1.3), hash2(cell + 7.1));
			pos += 0.08 * vec2(sin(uPhase * floor(1.0 + h * 2.0) + h * 6.28), cos(uPhase * floor(1.0 + h * 2.0) + h * 9.1));
			float size = (0.035 + 0.05 * hash2(cell + 3.0)) * (1.0 - 0.25 * fl);
			float d = length(f - pos);
			float twinkle = 0.75 + 0.25 * sin(uPhase * floor(1.0 + h * 3.0) + h * 20.0);
			float m = smoothstep(size, 0.0, d) + 0.35 * smoothstep(size * 2.2, 0.0, d);
			motes += uConcerto[int(h * 8.0) % 8] * m * twinkle * (1.0 - 0.3 * fl);
		}
	}
	col += motes * mix(0.28, 0.9, uNight);

	// UI の層
	vec2 uvu = vec2(uv.x, 1.0 - uv.y);
	vec4 ui = texture(uUi, uvu);
	vec2 px = 1.0 / uRes;
	vec4 blur = (textureLod(uUi, uvu + vec2(6.0, 0.0) * px, uLod) + textureLod(uUi, uvu - vec2(6.0, 0.0) * px, uLod)
		+ textureLod(uUi, uvu + vec2(0.0, 6.0) * px, uLod) + textureLod(uUi, uvu - vec2(0.0, 6.0) * px, uLod)) * 0.25;
	// にじませるのは彩度のある明るい色だけ（白いパネルは光らせない）。UI の上には乗せず、まわりにだけ漏らす。
	float bright = max(max(blur.r, blur.g), blur.b);
	float sat = bright - min(min(blur.r, blur.g), blur.b);
	vec3 glow = blur.rgb * smoothstep(0.18, 0.5, sat) * smoothstep(0.35, 0.9, bright) * uGlow * (1.0 - 0.85 * ui.a);
	float vis = 1.0, rim = 0.0;
	if (uDissolve > 0.0) {
		// 下から上へ光になって立ちのぼる（現れるときは上から）。細かい模様に、縦の流れを足す。
		float n = 0.5 * fbm(vec3(uvu * vec2(aspect, 1.0) * 13.0, 3.1)) + 0.5 * (1.0 - uvu.y);
		float edge = 0.045;
		float k = uDissolve * (1.0 + edge * 2.0) - edge;
		vis = smoothstep(k - edge * 0.4, k + edge * 0.4, n);
		rim = clamp(1.0 - abs(n - k) / edge, 0.0, 1.0) * (0.25 + 0.75 * step(0.02, ui.a));
		rim *= step(0.001, uDissolve) * step(uDissolve, 0.999);
		col += mix(uLime, uBlue, smoothstep(0.3, 0.7, n)) * rim * 0.9;
	}
	col = col * (1.0 - ui.a * vis) + ui.rgb * vis;
	col += glow * vis;

	// 周辺を少しだけ落とし、帯の縞を消すための揺らぎ（位置に固定。時間では動かさない）
	col *= 1.0 - 0.14 * pow(length(uv - 0.5) * 1.2, 2.0);
	col += (hash2(gl_FragCoord.xy) - 0.5) / 255.0;
	fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const UNIFORMS = ['uRes', 'uPhase', 'uTop', 'uBottom', 'uHaze', 'uLime', 'uBlue', 'uConcerto', 'uNight', 'uAurora', 'uDissolve', 'uGlow', 'uLod', 'uPortrait', 'uUi'] as const;

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
	const shader = gl.createShader(type);
	if (!shader) return null;
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
		console.warn('[release film] shader:', gl.getShaderInfoLog(shader));
		gl.deleteShader(shader);
		return null;
	}
	return shader;
}

/** WebGL2 が使えなければ null。 */
export function createGlComposite(canvas: HTMLCanvasElement): GlComposite | null {
	let gl: WebGL2RenderingContext | null = null;
	try {
		// ソフトウェア描画の WebGL（古い GPU の代わり）は重すぎるので断り、静止画にする。
		gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
	} catch {
		gl = null;
	}
	if (!gl) return null;
	const vs = compile(gl, gl.VERTEX_SHADER, VERT), fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
	const program = gl.createProgram();
	if (!vs || !fs) return null;
	gl.attachShader(program, vs); gl.attachShader(program, fs);
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn('[release film] link:', gl.getProgramInfoLog(program)); return null; }
	const buffer = gl.createBuffer();
	gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
	const vao = gl.createVertexArray();
	gl.bindVertexArray(vao);
	const aPos = gl.getAttribLocation(program, 'aPos');
	gl.enableVertexAttribArray(aPos);
	gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
	const texture = gl.createTexture();
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	const loc = Object.fromEntries(UNIFORMS.map(name => [name, gl.getUniformLocation(program, name)])) as Record<typeof UNIFORMS[number], WebGLUniformLocation | null>;
	const concerto = new Float32Array(CONCERTO.flat());
	let lost = false;
	const onLost = (event: Event) => { event.preventDefault(); lost = true; };
	canvas.addEventListener('webglcontextlost', onLost);
	const g = gl;
	return {
		get lost() { return lost || g.isContextLost(); },
		resize(w, h) { if (!lost) g.viewport(0, 0, w, h); },
		render(ui, sky, s, t) {
			if (lost || g.isContextLost() || canvas.width === 0 || canvas.height === 0) return;
			g.useProgram(program);
			g.bindVertexArray(vao);
			g.activeTexture(g.TEXTURE0);
			g.bindTexture(g.TEXTURE_2D, texture);
			g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
			g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
			g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, ui);
			g.generateMipmap(g.TEXTURE_2D);
			g.uniform2f(loc.uRes, canvas.width, canvas.height);
			g.uniform1f(loc.uPhase, 2 * Math.PI * t / FILM_DURATION);
			g.uniform3fv(loc.uTop, sky.top); g.uniform3fv(loc.uBottom, sky.bottom); g.uniform3fv(loc.uHaze, sky.haze);
			g.uniform3fv(loc.uLime, LIME); g.uniform3fv(loc.uBlue, BLUE);
			g.uniform3fv(loc.uConcerto, concerto);
			g.uniform1f(loc.uNight, sky.night);
			g.uniform1f(loc.uAurora, sky.aurora);
			g.uniform1f(loc.uDissolve, s.dissolve);
			g.uniform1f(loc.uGlow, 0.12 + 0.6 * sky.night);
			g.uniform1f(loc.uLod, Math.max(1, Math.log2(canvas.width / 1920 * 40)));
			g.uniform1f(loc.uPortrait, canvas.height > canvas.width ? 1 : 0);
			g.uniform1i(loc.uUi, 0);
			g.drawArrays(g.TRIANGLES, 0, 3);
		},
		dispose() {
			canvas.removeEventListener('webglcontextlost', onLost);
			if (g.isContextLost()) return;
			g.deleteTexture(texture); g.deleteBuffer(buffer); g.deleteVertexArray(vao);
			g.deleteProgram(program); g.deleteShader(vs); g.deleteShader(fs);
			g.getExtension('WEBGL_lose_context')?.loseContext();
		},
	};
}
