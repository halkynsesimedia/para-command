import type {
	ContainerData,
	ContainerStatus,
	DistillStage,
	ParaKind,
	ParsedNote,
	Priority,
	RecurrenceRule,
	SchemaIssue,
	TaskData,
	TaskStatus,
} from '../types';
import { isValidISODate, toISODate } from '../utils/dates';

/**
 * Tolerant frontmatter reader. Notes may be written by hand or by an AI
 * agent, so values are normalised (case, Turkish/English synonyms, link
 * syntax, date formats). Values that cannot be read are reported as
 * issues instead of being dropped silently.
 *
 * Pure module: no Obsidian imports, so it can be unit tested.
 */

export type RawFrontmatter = Record<string, unknown>;

const PARA_SYNONYMS: Record<string, ParaKind> = {
	inbox: 'inbox',
	'gelen-kutusu': 'inbox',
	gelen: 'inbox',
	project: 'project',
	projects: 'project',
	proje: 'project',
	projeler: 'project',
	area: 'area',
	areas: 'area',
	alan: 'area',
	alanlar: 'area',
	resource: 'resource',
	resources: 'resource',
	kaynak: 'resource',
	kaynaklar: 'resource',
	archive: 'archive',
	archives: 'archive',
	archived: 'archive',
	arsiv: 'archive',
	arşiv: 'archive',
	arşivler: 'archive',
};

const CONTAINER_STATUS_SYNONYMS: Record<string, ContainerStatus> = {
	active: 'active',
	aktif: 'active',
	open: 'active',
	açık: 'active',
	'in-progress': 'active',
	waiting: 'waiting',
	beklemede: 'waiting',
	bekliyor: 'waiting',
	'on-hold': 'waiting',
	paused: 'waiting',
	someday: 'waiting',
	done: 'done',
	completed: 'done',
	complete: 'done',
	closed: 'done',
	bitti: 'done',
	tamam: 'done',
	tamamlandı: 'done',
	dropped: 'dropped',
	cancelled: 'dropped',
	canceled: 'dropped',
	abandoned: 'dropped',
	iptal: 'dropped',
};

const TASK_STATUS_SYNONYMS: Record<string, TaskStatus> = {
	todo: 'todo',
	'to-do': 'todo',
	open: 'todo',
	yapılacak: 'todo',
	bekliyor: 'todo',
	waiting: 'todo',
	doing: 'doing',
	'in-progress': 'doing',
	active: 'doing',
	started: 'doing',
	aktif: 'doing',
	yapılıyor: 'doing',
	devam: 'doing',
	done: 'done',
	completed: 'done',
	complete: 'done',
	x: 'done',
	bitti: 'done',
	tamam: 'done',
	tamamlandı: 'done',
	dropped: 'dropped',
	cancelled: 'dropped',
	canceled: 'dropped',
	abandoned: 'dropped',
	iptal: 'dropped',
};

const TASK_TYPES = new Set(['task', 'görev', 'gorev', 'todo']);

const DISTILL_SYNONYMS: Record<string, DistillStage> = {
	raw: 'raw',
	ham: 'raw',
	draft: 'raw',
	taslak: 'raw',
	summary: 'summary',
	summarized: 'summary',
	distilled: 'summary',
	ozet: 'summary',
	özet: 'summary',
	ozetlendi: 'summary',
	özetlendi: 'summary',
	evergreen: 'evergreen',
	template: 'evergreen',
	şablon: 'evergreen',
	sablon: 'evergreen',
	cekirdek: 'evergreen',
	çekirdek: 'evergreen',
	core: 'evergreen',
	pinned: 'evergreen',
};

const RECURRENCE_SYNONYMS: Record<string, RecurrenceRule> = {
	daily: 'daily',
	day: 'daily',
	gunluk: 'daily',
	günlük: 'daily',
	'her gun': 'daily',
	'her gün': 'daily',
	weekdays: 'weekdays',
	weekday: 'weekdays',
	'hafta ici': 'weekdays',
	'hafta içi': 'weekdays',
	'is gunleri': 'weekdays',
	'iş günleri': 'weekdays',
	weekly: 'weekly',
	week: 'weekly',
	haftalik: 'weekly',
	haftalık: 'weekly',
	biweekly: 'biweekly',
	'2 haftada bir': 'biweekly',
	'iki haftada bir': 'biweekly',
	fortnightly: 'biweekly',
	monthly: 'monthly',
	month: 'monthly',
	aylik: 'monthly',
	aylık: 'monthly',
};

const PRIORITY_SYNONYMS: Record<string, Priority> = {
	'1': 1,
	p1: 1,
	high: 1,
	yüksek: 1,
	'2': 2,
	p2: 2,
	medium: 2,
	orta: 2,
	'3': 3,
	p3: 3,
	low: 3,
	düşük: 3,
};

/** Lowercases without the Turkish dotted-İ artefact and unifies separators. */
export function normalizeToken(value: string): string {
	return value
		.trim()
		.toLowerCase()
		.replace(/\u0307/g, '')
		.replace(/[\s_]+/g, '-');
}

/**
 * Reads a note's frontmatter. Returns null when the note is not part of
 * the PARA system (no `para` value and not a task).
 */
export function parseFrontmatter(
	frontmatter: RawFrontmatter | null | undefined,
): ParsedNote | null {
	if (!frontmatter) return null;
	const fm = lowerKeys(frontmatter);
	const issues: SchemaIssue[] = [];

	const typeToken = asToken(fm.type);
	const paraToken = asToken(fm.para);
	if (
		(typeToken && TASK_TYPES.has(typeToken)) ||
		(paraToken && TASK_TYPES.has(paraToken))
	) {
		return parseTask(fm, issues);
	}
	if (paraToken === undefined) return null;

	const para = PARA_SYNONYMS[paraToken];
	if (!para) {
		issues.push({
			field: 'para',
			message: `Bilinmeyen PARA değeri "${String(fm.para)}"; inbox olarak gösteriliyor.`,
		});
	}
	return parseContainer(fm, para ?? 'inbox', issues);
}

function parseContainer(
	fm: RawFrontmatter,
	para: ParaKind,
	issues: SchemaIssue[],
): ContainerData {
	const status =
		readEnum(fm, 'status', CONTAINER_STATUS_SYNONYMS, issues) ??
		(para === 'archive' ? 'done' : 'active');
	return {
		kind: 'container',
		para,
		status,
		areaLink: readLink(fm, 'area', issues),
		due: readDate(fm, 'due', issues),
		outcome: readText(fm, 'outcome'),
		standard: readText(fm, 'standard'),
		distill: readEnum(fm, 'distill', DISTILL_SYNONYMS, issues),
		created: readDate(fm, 'created', issues),
		archived: readDate(fm, 'archived', issues),
		legacyNextAction: readText(fm, 'next_action'),
		issues,
	};
}

function parseTask(fm: RawFrontmatter, issues: SchemaIssue[]): TaskData {
	return {
		kind: 'task',
		projectLink: readLink(fm, 'project', issues),
		areaLink: readLink(fm, 'area', issues),
		parentLink: readLink(fm, 'parent', issues),
		repeat: readEnum(fm, 'repeat', RECURRENCE_SYNONYMS, issues),
		status: readEnum(fm, 'status', TASK_STATUS_SYNONYMS, issues) ?? 'todo',
		scheduled: readDate(fm, 'scheduled', issues),
		time: readTime(fm, 'time', issues),
		due: readDate(fm, 'due', issues),
		estimate: readMinutes(fm, 'estimate', issues),
		pomodoros: readCount(fm, 'pomodoros', issues),
		spent: readMinutes(fm, 'spent', issues) ?? 0,
		priority: readPriority(fm, issues),
		completed: readDate(fm, 'completed', issues),
		created: readDate(fm, 'created', issues),
		issues,
	};
}

// ---------------------------------------------------------------------------
// Field readers

function lowerKeys(fm: RawFrontmatter): RawFrontmatter {
	const out: RawFrontmatter = {};
	for (const [key, value] of Object.entries(fm)) {
		const k = normalizeToken(key).replace(/-/g, '_');
		if (!(k in out)) out[k] = value;
	}
	return out;
}

function isEmpty(value: unknown): boolean {
	return (
		value === undefined ||
		value === null ||
		(typeof value === 'string' && value.trim() === '') ||
		(Array.isArray(value) && value.length === 0)
	);
}

/** Flattens single-item lists, e.g. unquoted `[[Link]]` parsed as [["Link"]]. */
function unwrap(
	value: unknown,
	field: string,
	issues: SchemaIssue[],
): unknown {
	let current = value;
	let depth = 0;
	while (Array.isArray(current) && depth < 3) {
		if (current.length > 1 && depth === 0) {
			issues.push({
				field,
				message: 'Birden çok değer var; yalnızca ilki kullanılıyor.',
			});
		}
		current = current[0];
		depth++;
	}
	return current;
}

function asToken(value: unknown): string | undefined {
	const v: unknown = Array.isArray(value) ? value[0] : value;
	if (typeof v === 'string' && v.trim() !== '') return normalizeToken(v);
	return undefined;
}

function readText(fm: RawFrontmatter, field: string): string | undefined {
	const value = fm[field];
	if (isEmpty(value)) return undefined;
	if (typeof value === 'string') return value.trim();
	if (typeof value === 'number' || typeof value === 'boolean') {
		return String(value);
	}
	return undefined;
}

function readEnum<T extends string>(
	fm: RawFrontmatter,
	field: string,
	synonyms: Record<string, T>,
	issues: SchemaIssue[],
): T | undefined {
	const raw = fm[field];
	if (isEmpty(raw)) return undefined;
	const token = asToken(unwrap(raw, field, issues));
	const value = token ? synonyms[token] : undefined;
	if (!value) {
		issues.push({
			field,
			message: `Bilinmeyen değer "${String(raw)}"; varsayılan kullanılıyor.`,
		});
	}
	return value;
}

/** Extracts the target of `[[Target#heading|alias]]`, or plain text. */
export function parseLinkText(value: string): string | undefined {
	const match = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/.exec(value);
	const target = (match ? match[1] : value)?.trim().replace(/\.md$/i, '');
	return target ? target : undefined;
}

function readLink(
	fm: RawFrontmatter,
	field: string,
	issues: SchemaIssue[],
): string | undefined {
	const raw = fm[field];
	if (isEmpty(raw)) return undefined;
	const value = unwrap(raw, field, issues);
	if (typeof value !== 'string') {
		issues.push({ field, message: 'Bağlantı metin olarak okunamadı.' });
		return undefined;
	}
	return parseLinkText(value);
}

function readDate(
	fm: RawFrontmatter,
	field: string,
	issues: SchemaIssue[],
): string | undefined {
	const raw = fm[field];
	if (isEmpty(raw)) return undefined;
	const value = unwrap(raw, field, issues);
	const parsed = parseDateValue(value);
	if (!parsed) {
		issues.push({
			field,
			message: `Tarih okunamadı "${String(raw)}"; YYYY-MM-DD biçimini kullanın.`,
		});
	}
	return parsed;
}

/** Accepts YYYY-MM-DD (with optional time part), DD.MM.YYYY and Date objects. */
export function parseDateValue(value: unknown): string | undefined {
	if (value instanceof Date && !isNaN(value.getTime())) {
		return toISODate(value);
	}
	if (typeof value !== 'string') return undefined;
	const text = value.trim();
	let iso: string | undefined;
	const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(text);
	if (isoMatch) {
		iso = `${isoMatch[1]}-${pad(isoMatch[2])}-${pad(isoMatch[3])}`;
	}
	const dmyMatch = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(text);
	if (dmyMatch) {
		iso = `${dmyMatch[3]}-${pad(dmyMatch[2])}-${pad(dmyMatch[1])}`;
	}
	return iso && isValidISODate(iso) ? iso : undefined;
}

function pad(part: string | undefined): string {
	return (part ?? '').padStart(2, '0');
}

function readTime(
	fm: RawFrontmatter,
	field: string,
	issues: SchemaIssue[],
): string | undefined {
	const raw = fm[field];
	if (isEmpty(raw)) return undefined;
	const value = unwrap(raw, field, issues);
	const parsed = parseTimeValue(value);
	if (!parsed) {
		issues.push({
			field,
			message: `Saat okunamadı "${String(raw)}"; tırnak içinde "HH:mm" yazın.`,
		});
	}
	return parsed;
}

export function parseTimeValue(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const match = /^(\d{1,2})[:.](\d{2})$/.exec(value.trim());
	if (!match) return undefined;
	const h = Number(match[1]);
	const m = Number(match[2]);
	if (h > 23 || m > 59) return undefined;
	return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function readMinutes(
	fm: RawFrontmatter,
	field: string,
	issues: SchemaIssue[],
): number | undefined {
	const raw = fm[field];
	if (isEmpty(raw)) return undefined;
	const value = unwrap(raw, field, issues);
	const parsed = parseMinutesValue(value);
	if (parsed === undefined) {
		issues.push({
			field,
			message: `Süre okunamadı "${String(raw)}"; dakika olarak sayı yazın.`,
		});
	}
	return parsed;
}

/** Accepts 45, "45", "45 dk", "45m", "1.5h", "1 saat", "1h30m". */
export function parseMinutesValue(value: unknown): number | undefined {
	if (typeof value === 'number') {
		return Number.isFinite(value) && value >= 0 ? Math.round(value) : undefined;
	}
	if (typeof value !== 'string') return undefined;
	const text = normalizeToken(value).replace(/-/g, '').replace(',', '.');
	if (/^\d+(\.\d+)?$/.test(text)) return Math.round(Number(text));
	const combo = /^(?:(\d+(?:\.\d+)?)(?:h|sa|saat|hours?))?(?:(\d+)(?:m|dk|dakika|min|mins|minutes?))?$/.exec(
		text,
	);
	if (combo && (combo[1] || combo[2])) {
		const hours = combo[1] ? Number(combo[1]) : 0;
		const minutes = combo[2] ? Number(combo[2]) : 0;
		return Math.round(hours * 60 + minutes);
	}
	return undefined;
}

function readCount(
	fm: RawFrontmatter,
	field: string,
	issues: SchemaIssue[],
): number {
	const raw = fm[field];
	if (isEmpty(raw)) return 0;
	const value = unwrap(raw, field, issues);
	const n = typeof value === 'string' ? Number(value.trim()) : value;
	if (typeof n === 'number' && Number.isInteger(n) && n >= 0) return n;
	issues.push({ field, message: `Sayı okunamadı "${String(raw)}".` });
	return 0;
}

function readPriority(
	fm: RawFrontmatter,
	issues: SchemaIssue[],
): Priority | undefined {
	const raw = fm.priority;
	if (isEmpty(raw)) return undefined;
	const value = unwrap(raw, 'priority', issues);
	const token =
		typeof value === 'number' ? String(value) : asToken(value);
	const parsed = token ? PRIORITY_SYNONYMS[token] : undefined;
	if (!parsed) {
		issues.push({
			field: 'priority',
			message: `Öncelik okunamadı "${String(raw)}"; 1, 2 veya 3 yazın.`,
		});
	}
	return parsed;
}
