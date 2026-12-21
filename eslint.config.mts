import obsidianmd from 'eslint-plugin-obsidianmd';
import globals from 'globals';
import { globalIgnores, defineConfig } from 'eslint/config';

export default defineConfig(
	globalIgnores([
		'node_modules',
		'dist',
		'doc',
		'scripts',
		'tests',
		'esbuild.config.mjs',
		'version-bump.mjs',
		'versions.json',
		'main.js',
		'package.json',
		'package-lock.json',
		'tsconfig.json',
	]),
	{
		languageOptions: {
			globals: {
				...globals.browser,
			},
			parserOptions: {
				projectService: {
					allowDefaultProject: ['eslint.config.mts', 'manifest.json'],
				},
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: ['.json'],
			},
		},
	},
	...obsidianmd.configs.recommended,
	{
		rules: {
			// Obsidian 1.13+ declarative settings API; not in obsidian@1.12.3 types
			// and this plugin targets minAppVersion 1.8.7.
			'obsidianmd/settings-tab/prefer-setting-definitions': 'off',
			// Keep sentence-case active while allowing PARA/Turkish domain terms
			// and the lowercase unit placeholder "dk" (dakika).
			'obsidianmd/ui/sentence-case': [
				'warn',
				{
					acronyms: [
						'PARA',
						'WIP',
						'API',
						'URL',
						'UI',
						'SVG',
						'YAML',
						'JSON',
						'ID',
						'PDF',
						'HTML',
						'CSS',
						'HTTP',
						'HTTPS',
						'CLI',
					],
					ignoreWords: ['Inbox', 'Tasks'],
					ignoreRegex: ['^dk$'],
				},
			],
		},
	},
);
