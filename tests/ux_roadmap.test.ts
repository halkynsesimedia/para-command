import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifyAttachmentPath } from '../src/data/paths';
import { parseFrontmatter } from '../src/data/schema';
import {
	areas,
	attachmentsInArea,
	attachmentsInFolder,
	attachmentsInPara,
	buildSnapshot,
	implicitAreaNames,
	openTaskCountInProjects,
	projectsInArea,
	resourcesInArea,
	spentInProjects,
} from '../src/data/selectors';
import { cloneFrontmatter, UndoStack } from '../src/data/undo';
import { DEFAULT_SETTINGS, mergeSettings } from '../src/settings/settings';
import type { AttachmentItem, ParaItem } from '../src/types';
import { classifyAttachmentFormat, isImageExtension } from '../src/utils/format';
import { bucketForTime, defaultTimeForBucket } from '../src/utils/plannerBuckets';
import { parseQuickTaskInput } from '../src/utils/quickParse';

describe('schema: area standard (U1)', () => {
	it('parses standard field on area containers', () => {
		const parsed = parseFrontmatter({
			para: 'area',
			status: 'active',
			standard: 'Haftada 3 antrenman',
			created: '2026-12-21',
		});
		assert.equal(parsed?.kind, 'container');
		if (parsed?.kind === 'container') {
			assert.equal(parsed.para, 'area');
			assert.equal(parsed.standard, 'Haftada 3 antrenman');
		}
	});
});

describe('selectors: area cockpit helpers (U1 / U4)', () => {
	it('groups real and implicit areas with linked projects, resources, and spent time', () => {
		const items: ParaItem[] = [
			{
				kind: 'container',
				path: '2 Areas/Sağlık.md',
				basename: 'Sağlık',
				parent: '2 Areas',
				mtime: 100,
				para: 'area',
				status: 'active',
				standard: '7.5 saat uyku',
				issues: [],
			},
			{
				kind: 'container',
				path: '1 Projects/10K/10K.md',
				basename: '10K',
				parent: '1 Projects/10K',
				mtime: 200,
				para: 'project',
				status: 'active',
				areaLink: 'Sağlık',
				issues: [],
			},
			{
				kind: 'container',
				path: '1 Projects/Bütçe/Bütçe.md',
				basename: 'Bütçe',
				parent: '1 Projects/Bütçe',
				mtime: 200,
				para: 'project',
				status: 'active',
				areaLink: 'Finans',
				issues: [],
			},
			{
				kind: 'container',
				path: '3 Resources/Nefes.md',
				basename: 'Nefes',
				parent: '3 Resources',
				mtime: 300,
				para: 'resource',
				status: 'active',
				areaLink: 'Sağlık',
				issues: [],
			},
			{
				kind: 'task',
				path: '1 Projects/10K/Tasks/Koşu.md',
				basename: 'Koşu',
				parent: '1 Projects/10K/Tasks',
				mtime: 400,
				projectLink: '10K',
				status: 'todo',
				scheduled: '2026-12-21',
				pomodoros: 2,
				spent: 50,
				issues: [],
			},
		];

		const snap = buildSnapshot(items, (link) => {
			if (link === 'Sağlık') return '2 Areas/Sağlık.md';
			if (link === '10K') return '1 Projects/10K/10K.md';
			return null;
		});

		assert.deepEqual(
			areas(snap).map((a) => a.basename),
			['Sağlık'],
		);
		assert.deepEqual(implicitAreaNames(snap), ['Finans']);
		assert.equal(
			projectsInArea(snap, { path: '2 Areas/Sağlık.md', name: 'Sağlık' }).length,
			1,
		);
		assert.equal(
			resourcesInArea(snap, { path: '2 Areas/Sağlık.md', name: 'Sağlık' }).length,
			1,
		);
		assert.equal(openTaskCountInProjects(snap, ['1 Projects/10K/10K.md']), 1);
		assert.equal(
			spentInProjects(snap, ['1 Projects/10K/10K.md'], {
				start: '2026-12-21',
				end: '2026-12-27',
			}),
			50,
		);
		assert.equal(
			spentInProjects(snap, ['1 Projects/10K/10K.md'], {
				start: '2026-12-01',
				end: '2026-12-07',
			}),
			0,
		);
	});
});

describe('quickParse (U3)', () => {
	it('parses duration, time, and priority tokens while preserving task title', () => {
		const res = parseQuickTaskInput('Fiyatlandırma sayfasını test et 45dk 14:30 !1');
		assert.equal(res.title, 'Fiyatlandırma sayfasını test et');
		assert.equal(res.estimate, 45);
		assert.equal(res.time, '14:30');
		assert.equal(res.priority, 1);
	});

	it('handles hour formats, single-digit hours, and p2/p3 shortcuts', () => {
		const a = parseQuickTaskInput('Mimari inceleme 1.5sa 9:05 p2');
		assert.equal(a.title, 'Mimari inceleme');
		assert.equal(a.estimate, 90);
		assert.equal(a.time, '09:05');
		assert.equal(a.priority, 2);

		const b = parseQuickTaskInput('Kısa e-posta 1h30m p3');
		assert.equal(b.estimate, 90);
		assert.equal(b.priority, 3);
	});

	it('keeps plain titles untouched', () => {
		const res = parseQuickTaskInput('Yeni sunum taslağı');
		assert.equal(res.title, 'Yeni sunum taslağı');
		assert.equal(res.estimate, undefined);
		assert.equal(res.time, undefined);
		assert.equal(res.priority, undefined);
	});
});

describe('plannerBuckets (U5)', () => {
	it('maps times to time-of-day buckets and default slot times', () => {
		assert.equal(bucketForTime('08:30'), 'morning');
		assert.equal(bucketForTime('12:00'), 'midday');
		assert.equal(bucketForTime('15:30'), 'afternoon');
		assert.equal(bucketForTime('20:00'), 'evening');
		assert.equal(bucketForTime(undefined), 'anytime');

		assert.equal(defaultTimeForBucket('morning'), '09:00');
		assert.equal(defaultTimeForBucket('midday'), '13:00');
		assert.equal(defaultTimeForBucket('afternoon'), '16:00');
		assert.equal(defaultTimeForBucket('evening'), '19:00');
		assert.equal(defaultTimeForBucket('anytime'), undefined);
	});
});

describe('UndoStack (U6)', () => {
	it('keeps bounded entries, pops by id, and deep-clones frontmatter without position', () => {
		const stack = new UndoStack(2);
		const fm = { para: 'inbox', tags: ['a', 'b'], position: { line: 0 } };
		const cloned = cloneFrontmatter(fm);
		assert.equal('position' in cloned, false);
		(cloned.tags as string[]).push('c');
		assert.deepEqual(fm.tags, ['a', 'b']);

		const e1 = stack.push({
			label: '1',
			previousPath: 'a.md',
			currentPath: 'b.md',
			isFolder: false,
			notePreviousPath: 'a.md',
			noteCurrentPath: 'b.md',
			previousFrontmatter: cloned,
		});
		const e2 = stack.push({
			label: '2',
			previousPath: 'c.md',
			currentPath: 'd.md',
			isFolder: false,
			notePreviousPath: 'c.md',
			noteCurrentPath: 'd.md',
			previousFrontmatter: {},
		});
		const e3 = stack.push({
			label: '3',
			previousPath: 'e.md',
			currentPath: 'f.md',
			isFolder: false,
			notePreviousPath: 'e.md',
			noteCurrentPath: 'f.md',
			previousFrontmatter: {},
		});

		assert.equal(stack.size, 2);
		assert.equal(stack.popById(e1.id), null);
		assert.equal(stack.popById(e2.id)?.id, e2.id);
		assert.equal(stack.pop()?.id, e3.id);
		assert.equal(stack.size, 0);
	});
});

describe('settings: dailyCapacityMinutes (U5)', () => {
	it('defaults to 360 minutes and merges overrides', () => {
		assert.equal(DEFAULT_SETTINGS.dailyCapacityMinutes, 360);
		assert.equal(mergeSettings({ dailyCapacityMinutes: 240 }).dailyCapacityMinutes, 240);
		assert.equal(mergeSettings({}).dailyCapacityMinutes, 360);
	});
});

import {
	compareByDistill,
	findRelatedNotes,
	nextDistillStage,
	tokenizeQuery,
} from '../src/data/resurface';

describe('schema & resurface: distill & just-in-time retrieval (v0.3)', () => {
	it('parses Turkish and English distill synonyms', () => {
		const a = parseFrontmatter({ para: 'resource', distill: 'çekirdek' });
		const b = parseFrontmatter({ para: 'resource', distill: 'ozetlendi' });
		const c = parseFrontmatter({ para: 'resource', distill: 'draft' });
		assert.equal(a?.kind === 'container' && a.distill, 'evergreen');
		assert.equal(b?.kind === 'container' && b.distill, 'summary');
		assert.equal(c?.kind === 'container' && c.distill, 'raw');
	});

	it('cycles distill stages and orders evergreen before summary and raw', () => {
		assert.equal(nextDistillStage(undefined), 'summary');
		assert.equal(nextDistillStage('raw'), 'summary');
		assert.equal(nextDistillStage('summary'), 'evergreen');
		assert.equal(nextDistillStage('evergreen'), 'raw');

		const raw: ParaItem = {
			kind: 'container', path: 'r1.md', basename: 'Raw', parent: '3 Resources', mtime: 300,
			para: 'resource', status: 'active', distill: 'raw', issues: [],
		};
		const core: ParaItem = {
			kind: 'container', path: 'r2.md', basename: 'Core', parent: '3 Resources', mtime: 100,
			para: 'resource', status: 'active', distill: 'evergreen', issues: [],
		};
		const sum: ParaItem = {
			kind: 'container', path: 'r3.md', basename: 'Sum', parent: '3 Resources', mtime: 200,
			para: 'resource', status: 'active', distill: 'summary', issues: [],
		};
		const sorted = [raw, sum, core].sort(compareByDistill);
		assert.deepEqual(sorted.map((x) => x.basename), ['Core', 'Sum', 'Raw']);
	});

	it('resurfaces matching resources and archives by keyword and area', () => {
		assert.deepEqual(tokenizeQuery('Yeni Web Sitesi ve Lansman'), ['web', 'sitesi', 'lansman']);
		const items: ParaItem[] = [
			{
				kind: 'container', path: '3 Resources/Web Tasarım Şablonu.md', basename: 'Web Tasarım Şablonu',
				parent: '3 Resources', mtime: 100, para: 'resource', status: 'active',
				areaLink: 'Ürün', distill: 'evergreen', issues: [],
			},
			{
				kind: 'container', path: '4 Archive/Eski Web Projesi/Eski Web Projesi.md', basename: 'Eski Web Projesi',
				parent: '4 Archive/Eski Web Projesi', mtime: 200, para: 'archive', status: 'done',
				archived: '2026-06-01', areaLink: 'Ürün', issues: [],
			},
			{
				kind: 'container', path: '3 Resources/Yemek Tarifleri.md', basename: 'Yemek Tarifleri',
				parent: '3 Resources', mtime: 300, para: 'resource', status: 'active',
				areaLink: 'Yaşam', distill: 'raw', issues: [],
			},
		];
		const snap = buildSnapshot(items, () => null);
		const found = findRelatedNotes(snap, { query: 'Web lansman', area: 'Ürün' });
		assert.deepEqual(found.resources.map((r) => r.basename), ['Web Tasarım Şablonu']);
		assert.deepEqual(found.archives.map((a) => a.basename), ['Eski Web Projesi']);
	});
});

import { completedStreak, weeklyActivity } from '../src/data/selectors';

describe('dot widgets metrics (streak & weekly activity)', () => {
	it('computes consecutive completed streak ending today or yesterday', () => {
		const mk = (id: string, completed: string): ParaItem => ({
			kind: 'task',
			path: `t/${id}.md`,
			basename: id,
			parent: 't',
			mtime: 100,
			status: 'done',
			completed,
			pomodoros: 0,
			spent: 0,
			issues: [],
		});
		const snap = buildSnapshot(
			[mk('1', '2026-12-20'), mk('2', '2026-12-19'), mk('3', '2026-12-18'), mk('4', '2026-12-15')],
			() => null,
		);
		// Today (21st) has no done tasks yet, streak from yesterday is still 3
		assert.equal(completedStreak(snap, '2026-12-21'), 3);
		// Completing a task on 21st extends streak to 4
		const snap2 = buildSnapshot(
			[mk('0', '2026-12-21'), mk('1', '2026-12-20'), mk('2', '2026-12-19'), mk('3', '2026-12-18')],
			() => null,
		);
		assert.equal(completedStreak(snap2, '2026-12-21'), 4);

		const week = weeklyActivity(snap2, '2026-12-21', '2026-12-21');
		assert.equal(week.length, 7);
		assert.equal(week[0]?.iso, '2026-12-21');
		assert.equal(week[0]?.done, 1);
	});

	it('defaults showDotWidgets to true and merges overrides', () => {
		assert.equal(DEFAULT_SETTINGS.showDotWidgets, true);
		assert.equal(mergeSettings({ showDotWidgets: false }).showDotWidgets, false);
	});
});

describe('non-Markdown PARA attachments (PDF, images, docs)', () => {
	it('classifies attachment paths by PARA root and extracts relative subpath', () => {
		const f = DEFAULT_SETTINGS.folders;
		assert.deepEqual(classifyAttachmentPath('1 Projects/Web/Assets', f), {
			para: 'project',
			subpath: 'Web/Assets',
		});
		assert.deepEqual(classifyAttachmentPath('2 Areas/Finans', f), {
			para: 'area',
			subpath: 'Finans',
		});
		assert.deepEqual(classifyAttachmentPath('3 Resources', f), {
			para: 'resource',
		});
		assert.equal(classifyAttachmentPath('Templates', f), null);
	});

	it('filters attachments by folder, para bucket, and area', () => {
		const att = (
			path: string,
			parent: string,
			para: AttachmentItem['para'],
			subpath?: string,
		): AttachmentItem => ({
			kind: 'attachment',
			path,
			name: path.split('/').pop() ?? path,
			basename: (path.split('/').pop() ?? path).replace(/\.[^.]+$/, ''),
			extension: 'pdf',
			parent,
			mtime: 100,
			size: 2048,
			para,
			subpath,
		});

		const snap = buildSnapshot([], () => null, [
			att('1 Projects/Web/brief.pdf', '1 Projects/Web', 'project', 'Web'),
			att('2 Areas/Finans/vergi.pdf', '2 Areas/Finans', 'area', 'Finans'),
			att('3 Resources/Finans/rehber.pdf', '3 Resources/Finans', 'resource', 'Finans'),
			att('3 Resources/genel.png', '3 Resources', 'resource'),
		]);

		assert.equal(attachmentsInPara(snap, 'resource').length, 2);
		assert.equal(attachmentsInFolder(snap, '1 Projects/Web').length, 1);
		assert.equal(attachmentsInArea(snap, 'Finans', ['1 Projects/Web']).length, 3);
	});

	it('classifies attachment extensions into doc, image, and data formats', () => {
		assert.equal(classifyAttachmentFormat('PDF'), 'doc');
		assert.equal(classifyAttachmentFormat('docx'), 'doc');
		assert.equal(classifyAttachmentFormat('png'), 'image');
		assert.equal(classifyAttachmentFormat('WEBP'), 'image');
		assert.equal(classifyAttachmentFormat('xlsx'), 'data');
		assert.equal(classifyAttachmentFormat('mp4'), 'data');
		assert.equal(isImageExtension('jpg'), true);
		assert.equal(isImageExtension('pdf'), false);
	});
});
