import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const testsDir = join(rootDir, 'tests');
const testEntries = readdirSync(testsDir)
	.filter((f) => f.endsWith('.test.ts'))
	.sort()
	.map((f) => join(testsDir, f));

if (testEntries.length === 0) {
	console.error('No test files found in tests/');
	process.exit(1);
}

const outDir = mkdtempSync(join(tmpdir(), 'para-command-tests-'));

try {
	const bundledFiles = [];
	for (const entry of testEntries) {
		const outName = entry.split(/[/\\]/).pop().replace(/\.ts$/, '.mjs');
		const outfile = join(outDir, outName);
		await esbuild.build({
			entryPoints: [entry],
			bundle: true,
			platform: 'node',
			format: 'esm',
			target: 'node20',
			outfile,
			external: ['obsidian'],
			logLevel: 'warning',
		});
		bundledFiles.push(outfile);
	}

	const run = spawnSync(process.execPath, ['--test', ...bundledFiles], {
		stdio: 'inherit',
		cwd: rootDir,
	});
	process.exitCode = run.status ?? 1;
} finally {
	rmSync(outDir, { recursive: true, force: true });
}
