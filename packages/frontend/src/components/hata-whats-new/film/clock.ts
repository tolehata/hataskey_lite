/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey Lite のリリースフィルムの時計。requestAnimationFrame で経過秒を進め、duration で輪のように戻る。
// 本家の映像の時計（ループするときの動き）だけを写したもの。タブが裏・大きさ0のあいだは次のフレームを頼まない。

type FilmClockOptions = {
	/** 1周の長さ（秒） */
	duration: number;
	/** 時刻が進むたびに呼ぶ（経過秒） */
	onFrame: (seconds: number) => void;
};

export type FilmClock = {
	readonly time: number;
	readonly playing: boolean;
	play(): void;
	pause(): void;
	seek(seconds: number): void;
	setVisible(visible: boolean): void;
	destroy(): void;
};

export function createFilmClock(options: FilmClockOptions): FilmClock {
	let elapsed = 0;
	let running = false;
	let visible = true;
	let frame: number | undefined;
	let lastStamp: number | undefined;
	const cancel = () => {
		if (frame !== undefined) cancelAnimationFrame(frame);
		frame = undefined;
		// 止まっていた時間は数えない（再開した最初のフレームは時刻を進めない）
		lastStamp = undefined;
	};
	const tick = (stamp: number): void => {
		frame = undefined;
		if (!running || !visible) return;
		if (lastStamp !== undefined) elapsed += Math.max(0, (stamp - lastStamp) / 1000);
		lastStamp = stamp;
		if (elapsed >= options.duration) elapsed %= options.duration;
		options.onFrame(elapsed);
		schedule();
	};
	const schedule = () => {
		if (running && visible && frame === undefined) frame = requestAnimationFrame(tick);
	};

	return {
		get time() { return elapsed; },
		get playing() { return running; },
		play() { running = true; schedule(); },
		pause() { running = false; cancel(); },
		seek(seconds: number) { elapsed = ((seconds % options.duration) + options.duration) % options.duration; lastStamp = undefined; options.onFrame(elapsed); },
		setVisible(next: boolean) { visible = next; if (visible) schedule(); else cancel(); },
		destroy() { running = false; cancel(); },
	};
}
