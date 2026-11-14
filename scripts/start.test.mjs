/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';

// Copy only the launcher into a disposable fake repository. No real config,
// ORM, backend entry, database, Redis, or listener is used by these tests.
const launcher = resolve(import.meta.dirname, 'start.mjs');
const traceSource = `
import { appendFileSync } from 'node:fs';
export function record(kind, extra = {}) {
	appendFileSync(process.env.HATA_START_TRACE, JSON.stringify({ kind, cwd: process.cwd(), pid: process.pid, argv: process.argv, execArgv: process.execArgv, mode: process.env.CP_ONLY_QUEUE, ...extra }) + '\\n');
}
`;

async function fixture(t) {
	const root = await mkdtemp(join(tmpdir(), 'hataskey start-'));
	const processes = [];
	t.after(async () => {
		// The fallback backend has its own POSIX process group. Trace entries
		// identify only children created by this fixture; clean them on failure.
		if (process.platform !== 'win32') {
			const trace = await readFile(join(root, 'trace.jsonl'), 'utf8').catch(() => '');
			for (const row of trace.trim().split('\n').filter(Boolean).map(line => JSON.parse(line))) {
				if (row.kind !== 'entry') continue;
				try { process.kill(-row.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
			}
		}
		for (const { child } of processes) {
			try {
				// Each POSIX fixture owns a process group, including any fake
				// backend/cluster children, so a failed assertion cannot leak them.
				if (process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL');
				else child.kill('SIGKILL');
			} catch (error) {
				if (error.code !== 'ESRCH') throw error;
			}
		}
		await Promise.all(processes.map(({ done }) => done));
		await rm(root, { recursive: true, force: true });
	});
	const backend = join(root, 'packages/backend');
	for (const dir of ['scripts', 'packages/backend/scripts', 'packages/backend/built/boot', 'packages/backend/node_modules/typeorm']) {
		await mkdir(join(root, dir), { recursive: true });
	}
	await copyFile(launcher, join(root, 'scripts/start.mjs'));
	await writeFile(join(root, 'package.json'), '{"type":"module"}');
	await writeFile(join(backend, 'package.json'), '{"type":"module"}');
	await writeFile(join(root, 'trace.mjs'), traceSource);
	await writeFile(join(backend, 'node_modules/typeorm/package.json'), '{"type":"module","exports":{"./cli.js":"./cli.js"}}');
	await writeFile(join(backend, 'node_modules/typeorm/cli.js'), `
import { record } from '../../../../trace.mjs';
record('migration');
process.exit(Number(process.env.HATA_MIGRATION_EXIT ?? 0));
`);
	await writeFile(join(backend, 'scripts/check_connect.js'), `
import { record } from '../../../trace.mjs';
record('check');
process.exit(Number(process.env.HATA_CHECK_EXIT ?? 0));
`);
	await writeFile(join(backend, 'built/boot/entry.js'), `
import cluster from 'node:cluster';
import { record } from '../../../../trace.mjs';
if (process.env.HATA_STUB_WAIT && cluster.isPrimary) {
	for (const signal of ['SIGINT', 'SIGTERM']) {
		process.once(signal, () => {
			record('signal', { signal });
			setTimeout(() => { record('drained'); process.exit(0); }, Number(process.env.HATA_STUB_DRAIN_MS ?? 0));
		});
	}
	setInterval(() => {}, 1000);
}
record(cluster.isPrimary ? 'entry' : 'worker');
if (process.env.HATA_STUB_CLUSTER && cluster.isPrimary) {
	const worker = cluster.fork();
	worker.on('exit', code => process.exit(code ?? 1));
} else if (!(process.env.HATA_STUB_WAIT && cluster.isPrimary)) {
	process.exit(0);
}
`);
	await writeFile(join(root, 'fallback.mjs'), `
process.execve = () => { throw new Error('intentional execve fallback'); };
`);
	const trace = join(root, 'trace.jsonl');
	await writeFile(trace, '');
	const env = { ...process.env, NODE_OPTIONS: '', HATA_START_TRACE: trace, CP_ONLY_QUEUE: '1' };
	delete env.NODE_CHANNEL_FD;
	delete env.NODE_CHANNEL_SERIALIZATION_MODE;
	return { root, backend, trace, env, processes };
}

function launch(f, { args = [], nodeArgs = [], env = {}, cwd = f.root } = {}) {
	const child = spawn(process.execPath, [...nodeArgs, join(f.root, 'scripts/start.mjs'), ...args], {
		cwd,
		env: { ...f.env, ...env },
		stdio: ['ignore', 'pipe', 'pipe'],
		detached: process.platform !== 'win32',
	});
	let stdout = '';
	let stderr = '';
	child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
	child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
	const done = once(child, 'close').then(([code, signal]) => ({ code, signal, stdout, stderr }));
	f.processes.push({ child, done });
	return { child, done };
}

async function records(f) {
	return (await readFile(f.trace, 'utf8')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
}

async function waitForEntry(f, child) {
	const deadline = Date.now() + 8000;
	while (Date.now() < deadline) {
		if ((await records(f)).some(row => row.kind === 'entry')) return;
		assert.equal(child.exitCode, null, 'launcher exited before the fake backend started');
		await delay(20);
	}
	throw new Error('fake backend did not start before the deadline');
}

for (const migrate of [false, true]) {
	test(`runs ${migrate ? 'migration, check and backend' : 'check and backend without migration'} in order`, { timeout: 10_000 }, async t => {
		const f = await fixture(t);
		const { done } = launch(f, { args: migrate ? ['--migrate'] : [] });
		const result = await done;
		assert.equal(result.code, 0, result.stderr);
		assert.equal(result.signal, null);
		const rows = await records(f);
		assert.deepEqual(rows.map(row => row.kind), migrate ? ['migration', 'check', 'entry'] : ['check', 'entry']);
		for (const row of rows) {
			assert.equal(row.cwd, f.backend);
			assert.equal(row.mode, '1');
		}
		assert.match(rows.at(-1).argv[1], /built[/\\]boot[/\\]entry\.js$/);
	});
}

for (const [variable, expectedCode, expectedKinds] of [
	['HATA_MIGRATION_EXIT', 23, ['migration']],
	['HATA_CHECK_EXIT', 24, ['migration', 'check']],
]) {
	test(`stops before backend startup when ${variable} fails`, { timeout: 10_000 }, async t => {
		const f = await fixture(t);
		const { done } = launch(f, { args: ['--migrate'], env: { [variable]: String(expectedCode) } });
		const result = await done;
		assert.equal(result.code, expectedCode, result.stderr);
		assert.deepEqual((await records(f)).map(row => row.kind), expectedKinds);
	});
}

test('resolves relative preload paths with spaces before changing cwd', { timeout: 10_000 }, async t => {
	const f = await fixture(t);
	await writeFile(join(f.root, 'env preload.mjs'), "import { record } from './trace.mjs'; record('env-preload');\n");
	await writeFile(join(f.root, 'argv preload.mjs'), "import { record } from './trace.mjs'; record('argv-preload');\n");
	const { done } = launch(f, {
		nodeArgs: ['--import', './argv preload.mjs', '--max-old-space-size=128'],
		env: { NODE_OPTIONS: '--import "./env preload.mjs"' },
	});
	const result = await done;
	assert.equal(result.code, 0, result.stderr);
	const rows = await records(f);
	assert.equal(rows.filter(row => row.kind === 'env-preload').length, 3);
	assert.equal(rows.filter(row => row.kind === 'argv-preload').length, 2);
	const entry = rows.find(row => row.kind === 'entry');
	assert.equal(entry.cwd, f.backend);
	assert.ok(entry.execArgv.includes('--max-old-space-size=128'));
	assert.ok(entry.execArgv.some(value => value.startsWith('file:') && value.endsWith('argv%20preload.mjs')));
});

for (const fallback of [false, true]) {
	test(`cluster workers enter the backend without repeating preflight (fallback: ${fallback})`, { timeout: 10_000 }, async t => {
		const f = await fixture(t);
		const { done } = launch(f, {
			nodeArgs: fallback ? ['--import', './fallback.mjs'] : [],
			args: ['--migrate'],
			env: { HATA_STUB_CLUSTER: '1' },
		});
		const result = await done;
		assert.equal(result.code, 0, result.stderr);
		assert.deepEqual((await records(f)).map(row => row.kind), ['migration', 'check', 'entry', 'worker']);
	});
}

for (const signal of ['SIGINT', 'SIGTERM']) {
	test(`fallback forwards ${signal} sent only to the wrapper PID`, { timeout: 10_000, skip: process.platform === 'win32' }, async t => {
		const f = await fixture(t);
		const { child, done } = launch(f, { nodeArgs: ['--import', './fallback.mjs'], env: { HATA_STUB_WAIT: '1' } });
		await waitForEntry(f, child);
		child.kill(signal);
		const result = await done;
		assert.equal(result.code, 0, result.stderr);
		assert.equal((await records(f)).find(row => row.kind === 'signal').signal, signal);
	});
}

test('terminal group SIGINT allows a slow one-shot backend shutdown to finish', { timeout: 10_000, skip: process.platform === 'win32' }, async t => {
	const f = await fixture(t);
	const { child, done } = launch(f, {
		nodeArgs: ['--import', './fallback.mjs'],
		env: { HATA_STUB_WAIT: '1', HATA_STUB_DRAIN_MS: '300' },
	});
	await waitForEntry(f, child);
	process.kill(-child.pid, 'SIGINT');
	const result = await done;
	assert.equal(result.code, 0, result.stderr);
	const rows = await records(f);
	assert.equal(rows.filter(row => row.kind === 'signal').length, 1);
	assert.equal(rows.at(-1).kind, 'drained');
});

test('reports fallback spawn errors and exits unsuccessfully', { timeout: 10_000 }, async t => {
	const f = await fixture(t);
	await writeFile(join(f.root, 'spawn-error.mjs'), `
import childProcess from 'node:child_process';
import { EventEmitter } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
process.execve = () => { throw new Error('intentional execve fallback'); };
const originalSpawn = childProcess.spawn;
childProcess.spawn = (command, args, options) => {
	if (!args.includes('./built/boot/entry.js')) return originalSpawn(command, args, options);
	const child = new EventEmitter();
	child.kill = () => true;
	process.nextTick(() => child.emit('error', new Error('intentional spawn failure')));
	return child;
};
syncBuiltinESMExports();
`);
	const { done } = launch(f, { nodeArgs: ['--import', './spawn-error.mjs'] });
	const result = await done;
	assert.equal(result.code, 1);
	assert.match(result.stderr, /Failed to start the backend:.*intentional spawn failure/);
	assert.deepEqual((await records(f)).map(row => row.kind), ['check']);
});
