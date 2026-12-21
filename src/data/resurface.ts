import type { ContainerItem, DistillStage } from '../types';
import { areaMatches, type ParaSnapshot } from './selectors';

/**
 * Pure helpers for Tiago Forte's PARA "resurfacing" (just-in-time retrieval)
 * and CODE "Distill" ordering. No Obsidian imports.
 */

export const DISTILL_ORDER: Record<DistillStage, number> = {
	evergreen: 0,
	summary: 1,
	raw: 2,
};

export const DISTILL_LABELS: Record<DistillStage, string> = {
	raw: 'Ham',
	summary: 'Özetlendi',
	evergreen: 'Çekirdek',
};

export function nextDistillStage(current?: DistillStage): DistillStage {
	if (current === 'raw' || current === undefined) return 'summary';
	if (current === 'summary') return 'evergreen';
	return 'raw';
}

export function compareByDistill(a: ContainerItem, b: ContainerItem): number {
	const oa = DISTILL_ORDER[a.distill ?? 'raw'];
	const ob = DISTILL_ORDER[b.distill ?? 'raw'];
	if (oa !== ob) return oa - ob;
	return b.mtime - a.mtime;
}

export interface ResurfaceResult {
	resources: ContainerItem[];
	archives: ContainerItem[];
}

const STOP_WORDS = new Set([
	've',
	'ile',
	'için',
	'bir',
	'bu',
	'da',
	'de',
	'the',
	'and',
	'for',
	'with',
	'yeni',
	'proje',
	'project',
]);

export function tokenizeQuery(text: string): string[] {
	return text
		.toLowerCase()
		.replace(/[^\p{L}\p{N}\s]+/gu, ' ')
		.split(/\s+/)
		.filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

/**
 * Finds relevant `resource` and `archive` notes for a new or active project
 * based on title keyword overlap and/or matching Area.
 */
export function findRelatedNotes(
	snap: ParaSnapshot,
	options: {
		query?: string;
		area?: string;
		excludePath?: string;
		limit?: number;
	},
): ResurfaceResult {
	const tokens = tokenizeQuery(options.query ?? '');
	const area = options.area?.trim();
	const limit = options.limit ?? 5;

	if (tokens.length === 0 && !area) {
		return { resources: [], archives: [] };
	}

	const scoreItem = (item: ContainerItem): number => {
		if (options.excludePath && item.path === options.excludePath) return 0;
		let score = 0;
		const titleLower = item.basename.toLowerCase();
		const areaMatch = area ? areaMatches(item, { name: area }) : false;
		if (areaMatch) score += 2;
		for (const tok of tokens) {
			if (titleLower.includes(tok)) {
				score += 3;
			} else if ((item.areaLink ?? '').toLowerCase().includes(tok)) {
				score += 1;
			}
		}
		if (score > 0 && item.para === 'resource') {
			if (item.distill === 'evergreen') score += 1.5;
			else if (item.distill === 'summary') score += 0.5;
		}
		return score;
	};

	const resources = snap.containers
		.filter((c) => c.para === 'resource')
		.map((item) => ({ item, score: scoreItem(item) }))
		.filter((entry) => entry.score > 0)
		.sort((a, b) => b.score - a.score || compareByDistill(a.item, b.item))
		.slice(0, limit)
		.map((entry) => entry.item);

	const archives = snap.containers
		.filter((c) => c.para === 'archive')
		.map((item) => ({ item, score: scoreItem(item) }))
		.filter((entry) => entry.score > 0)
		.sort((a, b) => b.score - a.score || b.item.mtime - a.item.mtime)
		.slice(0, limit)
		.map((entry) => entry.item);

	return { resources, archives };
}
