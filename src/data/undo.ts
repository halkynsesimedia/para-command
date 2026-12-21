/**
 * Pure bounded Undo stack for reversible PARA file/frontmatter actions (U6).
 * Keeps up to `maxEntries` snapshots in memory (never written to disk).
 */

export interface UndoEntry {
	id: number;
	label: string;
	previousPath: string;
	currentPath: string;
	isFolder: boolean;
	/** File path (inside folder if `isFolder` is true) whose frontmatter was edited. */
	notePreviousPath: string;
	noteCurrentPath: string;
	/** Exact frontmatter keys and values before the mutation. */
	previousFrontmatter: Record<string, unknown>;
	createdAt: number;
}

export class UndoStack {
	private readonly entries: UndoEntry[] = [];
	private nextId = 1;

	constructor(private readonly maxEntries = 10) {}

	push(entry: Omit<UndoEntry, 'id' | 'createdAt'>, now = Date.now()): UndoEntry {
		const full: UndoEntry = {
			...entry,
			id: this.nextId++,
			createdAt: now,
		};
		this.entries.push(full);
		while (this.entries.length > this.maxEntries) {
			this.entries.shift();
		}
		return full;
	}

	peek(): UndoEntry | null {
		return this.entries[this.entries.length - 1] ?? null;
	}

	pop(): UndoEntry | null {
		return this.entries.pop() ?? null;
	}

	popById(id: number): UndoEntry | null {
		const idx = this.entries.findIndex((e) => e.id === id);
		if (idx === -1) return null;
		const [removed] = this.entries.splice(idx, 1);
		return removed ?? null;
	}

	clear(): void {
		this.entries.length = 0;
	}

	get size(): number {
		return this.entries.length;
	}
}

/** Deep-clones plain YAML-compatible frontmatter values safely. */
export function cloneFrontmatter(
	fm: Record<string, unknown> | undefined | null,
): Record<string, unknown> {
	if (!fm) return {};
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(fm)) {
		if (k === 'position') continue;
		out[k] = cloneValue(v);
	}
	return out;
}

function cloneValue(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(cloneValue);
	if (value instanceof Date) return new Date(value.getTime());
	if (value && typeof value === 'object') {
		const copy: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
			copy[k] = cloneValue(v);
		}
		return copy;
	}
	return value;
}
