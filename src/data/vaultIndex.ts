import { debounce, Plugin, TFile, TFolder } from 'obsidian';
import { DEFAULT_SETTINGS } from '../settings/settings';
import type { AttachmentItem, FolderSettings, ParaItem } from '../types';
import { classifyAttachmentPath } from './paths';
import { parseFrontmatter } from './schema';
import { buildSnapshot, type ParaSnapshot } from './selectors';

type Listener = () => void;

/**
 * Live index of PARA notes and non-Markdown attachments (PDFs, images,
 * documents) inside PARA folders. Reads frontmatter from the metadata cache
 * and updates incrementally when files change, including edits made outside
 * Obsidian (e.g. by an AI agent). Listeners are notified once things
 * settle (debounced).
 */
export class VaultIndex {
	private readonly items = new Map<string, ParaItem>();
	private readonly attachments = new Map<string, AttachmentItem>();
	private readonly listeners = new Set<Listener>();
	private snapshotCache: ParaSnapshot | null = null;
	private started = false;
	private ready = false;
	private readonly notify = debounce(() => this.emit(), 150, true);

	constructor(
		private readonly plugin: Plugin,
		private readonly getFolders: () => FolderSettings = () => DEFAULT_SETTINGS.folders,
	) {}

	private get app() {
		return this.plugin.app;
	}

	/** Builds the index and starts listening. Call from `onLayoutReady`. */
	start(): void {
		if (this.started) return;
		this.started = true;
		const { metadataCache, vault } = this.app;

		this.plugin.registerEvent(
			metadataCache.on('changed', (file) => {
				if (this.indexFile(file)) this.invalidate();
			}),
		);
		this.plugin.registerEvent(
			vault.on('create', (file) => {
				if (file instanceof TFile && file.extension !== 'md') {
					if (this.indexAttachment(file)) this.invalidate();
				}
			}),
		);
		this.plugin.registerEvent(
			vault.on('rename', (file, oldPath) => {
				if (file instanceof TFolder) {
					this.rebuild();
					return;
				}
				const removedNote = this.items.delete(oldPath);
				const removedAtt = this.attachments.delete(oldPath);
				let added = false;
				if (file instanceof TFile) {
					added =
						file.extension === 'md'
							? this.indexFile(file)
							: this.indexAttachment(file);
				}
				if (removedNote || removedAtt || added) this.invalidate();
			}),
		);
		this.plugin.registerEvent(
			vault.on('delete', (file) => {
				if (file instanceof TFolder) {
					this.rebuild();
				} else {
					const removedNote = this.items.delete(file.path);
					const removedAtt = this.attachments.delete(file.path);
					if (removedNote || removedAtt) this.invalidate();
				}
			}),
		);
		// The cache may still be filling on first start; rebuild once it is done.
		let firstResolve = true;
		this.plugin.registerEvent(
			metadataCache.on('resolved', () => {
				if (!firstResolve) return;
				firstResolve = false;
				this.rebuild();
			}),
		);
		this.plugin.register(() => this.notify.cancel());

		this.rebuild();
	}

	/** Full rescan of all markdown notes and PARA attachments. */
	rebuild(): void {
		this.items.clear();
		this.attachments.clear();
		for (const file of this.app.vault.getFiles()) {
			if (file.extension === 'md') {
				this.indexFile(file);
			} else {
				this.indexAttachment(file);
			}
		}
		this.ready = true;
		this.invalidate();
	}

	isReady(): boolean {
		return this.ready;
	}

	/** Current derived view; cached until the next change. */
	snapshot(): ParaSnapshot {
		if (!this.snapshotCache) {
			const { metadataCache } = this.app;
			this.snapshotCache = buildSnapshot(
				this.items.values(),
				(link, source) => metadataCache.getFirstLinkpathDest(link, source)?.path ?? null,
				this.attachments.values(),
			);
		}
		return this.snapshotCache;
	}

	/** Registers a listener; returns a function that removes it. */
	subscribe(listener: Listener): () => void {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}

	/** Returns true when the index changed. */
	private indexFile(file: TFile): boolean {
		if (file.extension !== 'md') return false;
		const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter;
		const parsed = parseFrontmatter(frontmatter);
		if (!parsed) return this.items.delete(file.path);
		this.items.set(file.path, {
			...parsed,
			path: file.path,
			basename: file.basename,
			parent: file.parent?.path === '/' ? '' : (file.parent?.path ?? ''),
			mtime: file.stat.mtime,
		});
		return true;
	}

	/** Indexes non-Markdown files inside PARA folders; returns true on change. */
	private indexAttachment(file: TFile): boolean {
		if (file.extension === 'md' || file.name.startsWith('.')) {
			return this.attachments.delete(file.path);
		}
		const parent = file.parent?.path === '/' ? '' : (file.parent?.path ?? '');
		const placed = classifyAttachmentPath(parent, this.getFolders());
		if (!placed) {
			return this.attachments.delete(file.path);
		}
		this.attachments.set(file.path, {
			kind: 'attachment',
			path: file.path,
			name: file.name,
			basename: file.basename,
			extension: file.extension.toLowerCase(),
			parent,
			mtime: file.stat.mtime,
			size: file.stat.size,
			para: placed.para,
			subpath: placed.subpath,
		});
		return true;
	}

	private invalidate(): void {
		this.snapshotCache = null;
		if (this.ready) this.notify();
	}

	private emit(): void {
		for (const listener of this.listeners) {
			try {
				listener();
			} catch (error) {
				console.error('[para-command] listener failed', error);
			}
		}
	}
}
