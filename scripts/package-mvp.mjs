import {
	copyFileSync,
	cpSync,
	existsSync,
	mkdirSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = join(rootDir, 'dist');

for (const req of ['main.js', 'manifest.json', 'styles.css']) {
	if (!existsSync(join(rootDir, req))) {
		console.error(`Eksik derleme dosyası: ${req}. Önce "npm run build" çalıştırın.`);
		process.exit(1);
	}
}

mkdirSync(distDir, { recursive: true });

const kurulumGuide = `# PARA Command Center (MVP) — Hızlı Kurulum Kılavuzu

**Yazar:** Babamurat Usmanov  
**Sürüm:** 0.1.0 (MVP) · **Minimum Obsidian:** 1.8.7

---

## Seçenek 1 — Hızlı Kurulum (Kod Derlemeden, 30 Saniye)

1. \`para-command\` klasörünü (içindeki \`main.js\`, \`manifest.json\`, \`styles.css\` ile birlikte) Obsidian vault klasörünüzün altındaki eklenti dizinine kopyalayın:
   \`\`\`text
   <Vault>/.obsidian/plugins/para-command/
   ├── main.js
   ├── manifest.json
   └── styles.css
   \`\`\`
   *(Not: \`.obsidian\` klasörü gizli olabilir; macOS'ta \`Cmd + Shift + .\`, Linux'ta \`Ctrl + H\`, Windows'ta Görünüm → Gizli öğeler ile açabilirsiniz.)*

2. **AI Ajan Desteği (Önerilen):** Paketteki \`AGENTS.md\` dosyasını vault'unuzun **ana kök klasörüne** (\`<Vault>/AGENTS.md\`) kopyalayın.  
   Bu sayede Claude Code, Cursor, Antigravity veya Codex ile vault'unuzda çalışırken ajanlar tüm PARA klasör ve YAML kurallarını otomatik bilir.

3. Obsidian'ı açın (veya \`Ctrl/Cmd + R\` ile yenileyin):
   - **Settings → Community plugins** bölümüne gidin (kapalıysa *Turn on community plugins* seçin).
   - **Installed plugins** listesinden **PARA Command Center** eklentisini etkinleştirin.
   - Sol şeritteki **PARA komuta merkezi** ikonuna tıklayarak başlayın!

---

## Seçenek 2 — Geliştiriciler ve Kodlama Ajanları İçin (\`kaynak-kod/\`)

Tam paketi (\`para-command-mvp.zip\`) indirdiyseniz \`kaynak-kod/\` klasöründe:

\`\`\`bash
npm install
npm test                                    # 31 birim testi çalıştırır
npm run lint                                # ESLint kontrolü
npm run build                               # Production derlemesi alır
npm run install:vault -- /yol/VaultKlasoru  # Vault'a tek komutla kurar
\`\`\`
`;

function createZipFromDir(stageDir, outZipPath) {
	if (existsSync(outZipPath)) {
		rmSync(outZipPath, { force: true });
	}
	const pyScript = `
import os, sys, zipfile
stage_dir, out_zip = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out_zip, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for root, dirs, files in os.walk(stage_dir):
        dirs.sort()
        files.sort()
        for f in files:
            full = os.path.join(root, f)
            rel = os.path.relpath(full, stage_dir).replace(os.sep, '/')
            zf.write(full, rel)
`;
	const res = spawnSync('python3', ['-c', pyScript, stageDir, outZipPath], {
		stdio: 'inherit',
	});
	if (res.status !== 0) {
		process.exit(res.status ?? 1);
	}
}

const stageBase = join(tmpdir(), `para-mvp-stage-${Date.now()}`);

try {
	// 1) Lightweight plug-and-play vault package:
	// Top-level folder is `para-command/` so extracting directly into
	// `<Vault>/.obsidian/plugins/` works immediately in Obsidian.
	const quickStage = join(stageBase, 'quick');
	const quickPlugin = join(quickStage, 'para-command');
	mkdirSync(quickPlugin, { recursive: true });

	for (const f of ['main.js', 'manifest.json', 'styles.css']) {
		copyFileSync(join(rootDir, f), join(quickPlugin, f));
	}
	copyFileSync(
		join(rootDir, 'doc', 'vault-agents-template.md'),
		join(quickPlugin, 'AGENTS.md'),
	);
	writeFileSync(join(quickPlugin, 'KURULUM.md'), kurulumGuide, 'utf8');

	const quickZip = join(distDir, 'para-command-sadece-eklenti.zip');
	createZipFromDir(quickStage, quickZip);

	// 2) Full shareable MVP package (ready-to-install + clean source repo)
	const fullStage = join(stageBase, 'full');
	const fullRoot = join(fullStage, 'para-command-mvp');
	const fullInstallPlugin = join(fullRoot, 'kurulum', 'para-command');
	const fullSource = join(fullRoot, 'kaynak-kod');
	mkdirSync(fullInstallPlugin, { recursive: true });
	mkdirSync(fullSource, { recursive: true });

	writeFileSync(join(fullRoot, 'KURULUM.md'), kurulumGuide, 'utf8');
	for (const f of ['main.js', 'manifest.json', 'styles.css']) {
		copyFileSync(join(rootDir, f), join(fullInstallPlugin, f));
	}
	copyFileSync(
		join(rootDir, 'doc', 'vault-agents-template.md'),
		join(fullRoot, 'kurulum', 'AGENTS.md'),
	);

	const rootFiles = [
		'.editorconfig',
		'.gitignore',
		'.npmrc',
		'AGENTS.md',
		'LICENSE',
		'README.md',
		'esbuild.config.mjs',
		'eslint.config.mts',
		'manifest.json',
		'package-lock.json',
		'package.json',
		'styles.css',
		'tsconfig.json',
		'version-bump.mjs',
		'versions.json',
	];
	for (const f of rootFiles) {
		if (existsSync(join(rootDir, f))) {
			copyFileSync(join(rootDir, f), join(fullSource, f));
		}
	}

	for (const dir of ['src', 'tests', 'scripts']) {
		cpSync(join(rootDir, dir), join(fullSource, dir), { recursive: true });
	}

	const cleanDocs = [
		'grand_plan.md',
		'dashboard_design_spec.md',
		'roadmap.md',
		'ux_roadmap.md',
		'vault-agents-template.md',
	];
	mkdirSync(join(fullSource, 'doc'), { recursive: true });
	for (const d of cleanDocs) {
		if (existsSync(join(rootDir, 'doc', d))) {
			copyFileSync(join(rootDir, 'doc', d), join(fullSource, 'doc', d));
		}
	}

	const fullZip = join(distDir, 'para-command-mvp.zip');
	createZipFromDir(fullStage, fullZip);

	const fmtKb = (p) => `${(statSync(p).size / 1024).toFixed(1)} KB`;
	console.log(`✓ Hızlı eklenti paketi: ${quickZip} (${fmtKb(quickZip)})`);
	console.log(`✓ Tam MVP paketi (kurulum + kaynak kod): ${fullZip} (${fmtKb(fullZip)})`);
} finally {
	rmSync(stageBase, { recursive: true, force: true });
}
