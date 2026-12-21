import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const forceAgents = args.includes('--force-agents');
const skipAgents = args.includes('--no-agents');
const vaultArg = args.find((a) => !a.startsWith('--'));

if (!vaultArg) {
	console.error(
		'Kullanım: npm run install:vault -- <vault-yolu> [--force-agents] [--no-agents]',
	);
	process.exit(1);
}

const vaultPath = resolve(vaultArg);
if (!existsSync(vaultPath)) {
	console.error(`Hata: Vault klasörü bulunamadı: ${vaultPath}`);
	process.exit(1);
}

if (!existsSync(join(rootDir, 'main.js'))) {
	console.log('main.js bulunamadı, önce production build alınıyor...');
	const build = spawnSync('npm', ['run', 'build'], {
		stdio: 'inherit',
		cwd: rootDir,
		shell: process.platform === 'win32',
	});
	if (build.status !== 0) {
		process.exit(build.status ?? 1);
	}
}

const pluginDest = join(vaultPath, '.obsidian', 'plugins', 'para-command');
mkdirSync(pluginDest, { recursive: true });

for (const file of ['main.js', 'manifest.json', 'styles.css']) {
	copyFileSync(join(rootDir, file), join(pluginDest, file));
}
console.log(`✓ Eklenti dosyaları kopyalandı: ${pluginDest}`);

const agentsSrc = join(rootDir, 'doc', 'vault-agents-template.md');
const agentsDest = join(vaultPath, 'AGENTS.md');
if (!skipAgents && existsSync(agentsSrc)) {
	if (!existsSync(agentsDest) || forceAgents) {
		copyFileSync(agentsSrc, agentsDest);
		console.log(`✓ AI ajan kılavuzu kopyalandı: ${agentsDest}`);
	} else {
		console.log(
			`• ${agentsDest} zaten mevcut (üzerine yazmak için --force-agents kullanın).`,
		);
	}
}

console.log(
	'\nHazır! Obsidian → Settings → Community plugins altından "PARA Command Center" eklentisini etkinleştirin.',
);
