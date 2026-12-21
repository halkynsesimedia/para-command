import { setIcon } from 'obsidian';
import {
	activeProjects,
	itemsWithSchemaIssues,
	placementIssues,
	stuckProjects,
} from '../../data/selectors';
import { formatClock, isRunning, remainingMsAt } from '../../focus/timer';
import type ParaCommandPlugin from '../../main';
import { NewProjectModal } from '../../ui/NewProjectModal';
import {
	getNavBadge,
	PRIMARY_NAV,
	projectDotColor,
	TOOL_NAV,
	type DashboardTab,
} from '../navigation';

export interface RailHandle {
	updateTimer: () => void;
}

/**
 * Pure Tiago Forte PARA sidepanel navigation:
 * - Fixed top header: Brand + Quick Search (`Ctrl K`)
 * - Scrollable body:
 *   - Primary: Bugün, Inbox, Projects, Areas, Resources, Archive
 *   - Pinned active projects with inline `+` button
 *   - Collapsed-by-default "Araçlar" submenu
 * - Fixed footer: Compact live timer pill (with stop/dismiss button) + Settings
 */
export function renderNavigationRail(
	container: HTMLElement,
	plugin: ParaCommandPlugin,
	options: {
		toolsExpanded?: boolean;
		onToggleTools?: () => void;
		onNavigate?: (tab: DashboardTab) => void;
		onCollapse?: () => void;
	} = {},
): RailHandle {
	const snap = plugin.index.snapshot();
	const activeTab = plugin.getActiveTab();
	const overlay = plugin.getOverlay();
	const inToolView =
		overlay === 'review' ||
		overlay === 'health' ||
		TOOL_NAV.some((t) => t.id === activeTab);
	const toolsOpen = Boolean(options.toolsExpanded || inToolView);

	// 1. Non-scrolling top header (Brand + Search)
	const top = container.createDiv({ cls: 'para-rail-top' });

	const brand = top.createDiv({ cls: 'para-brand' });
	const logoSvg = brand.createSvg('svg', {
		cls: 'para-brand-logo',
		attr: { viewBox: '0 0 28 16', 'aria-hidden': 'true' },
	});
	logoSvg.createSvg('circle', {
		attr: {
			cx: '8',
			cy: '8',
			r: '5.5',
			fill: 'none',
			stroke: '#ff3b30',
			'stroke-width': '2',
		},
	});
	logoSvg.createSvg('circle', {
		attr: {
			cx: '20',
			cy: '8',
			r: '5.5',
			fill: 'none',
			stroke: '#ff3b30',
			'stroke-width': '2',
		},
	});
	brand.createSpan({ cls: 'para-brand-text', text: 'PARA' });
	brand.createSpan({ cls: 'para-brand-sep', attr: { 'aria-hidden': 'true' } });
	brand.createSpan({ cls: 'para-brand-pill', text: 'ONE' });

	const collapseBtn = brand.createEl('button', {
		cls: 'para-rail-collapse',
		attr: {
			type: 'button',
			'aria-label': options.onCollapse ? 'Yan paneli gizle' : 'Yan paneli daralt',
			title: options.onCollapse ? 'Yan paneli gizle' : 'Yan paneli daralt',
		},
	});
	setIcon(collapseBtn, 'panel-left-close');
	collapseBtn.addEventListener('click', () => {
		if (options.onCollapse) {
			options.onCollapse();
		} else {
			plugin.app.workspace.leftSplit.collapse();
		}
	});

	const searchBtn = top.createEl('button', {
		cls: 'para-rail-search',
		attr: { type: 'button', 'aria-label': 'Hızlı arama' },
	});
	const searchLeft = searchBtn.createSpan({ cls: 'para-rail-search-left' });
	const sIcon = searchLeft.createSpan({ cls: 'para-nav-icon' });
	setIcon(sIcon, 'search');
	searchLeft.createSpan({ text: 'Ara…' });
	searchBtn.createSpan({ cls: 'para-rail-kbd', text: 'Ctrl K' });
	searchBtn.addEventListener('click', () => plugin.openSearch());

	// 2. Scrollable navigation body
	const scroll = container.createDiv({ cls: 'para-rail-scroll' });

	const nav = scroll.createEl('nav', {
		cls: 'para-nav',
		attr: { 'aria-label': 'PARA görünümleri' },
	});

	for (const item of PRIMARY_NAV) {
		const isActive = overlay === null && activeTab === item.id;
		const btn = nav.createEl('button', {
			cls: isActive ? 'para-rail-item para-rail-item-active' : 'para-rail-item',
			attr: {
				type: 'button',
				'aria-current': isActive ? 'page' : 'false',
				title: `${item.label} (${item.shortcut})`,
			},
		});
		const left = btn.createSpan({ cls: 'para-nav-left' });
		const iconEl = left.createSpan({
			cls: isActive ? 'para-nav-icon para-nav-icon-active' : 'para-nav-icon',
		});
		setIcon(iconEl, item.icon);
		left.createSpan({ cls: 'para-nav-label', text: item.label });

		const badge = getNavBadge(item.id, snap, plugin.settings);
		if (badge) {
			btn.createSpan({
				cls: badge.accent ? 'para-rail-count para-rail-count-accent' : 'para-rail-count',
				text: badge.text,
			});
		}

		btn.addEventListener('click', () => {
			if (options.onNavigate) {
				options.onNavigate(item.id);
			} else {
				void plugin.openDashboard(false, item.id);
			}
		});
	}

	// Pinned active projects
	const projects = activeProjects(snap);
	const stuckSet = new Set(stuckProjects(snap).map((p) => p.path));

	const pinned = scroll.createDiv({ cls: 'para-rail-section' });
	const pHead = pinned.createDiv({ cls: 'para-rail-section-head' });
	pHead.createSpan({ cls: 'para-rail-section-title', text: 'SABİT' });
	const addProjBtn = pHead.createEl('button', {
		cls: 'para-rail-plus',
		attr: { type: 'button', 'aria-label': 'Yeni proje', title: 'Yeni proje' },
	});
	setIcon(addProjBtn, 'plus');
	addProjBtn.addEventListener('click', () => {
		new NewProjectModal(plugin.app, plugin, {
			onCreated: (file) => plugin.openProjectDetail(file.path),
		}).open();
	});

	if (projects.length === 0) {
		pinned.createDiv({ cls: 'para-rail-empty', text: 'Aktif proje yok' });
	} else {
		const list = pinned.createDiv({ cls: 'para-rail-links' });
		for (const proj of projects.slice(0, plugin.settings.wipLimit)) {
			const isSelected =
				overlay === null &&
				activeTab === 'projects' &&
				plugin.getSelectedProjectPath() === proj.path;
			const row = list.createEl('button', {
				cls: isSelected ? 'para-rail-subitem para-rail-subitem-active' : 'para-rail-subitem',
				attr: { type: 'button', title: proj.path },
			});
			const dot = row.createSpan({ cls: 'para-ring-dot' });
			dot.setCssStyles({
				borderColor: projectDotColor(proj.basename, stuckSet.has(proj.path)),
			});
			row.createSpan({ cls: 'para-nav-label', text: proj.basename });
			row.addEventListener('click', () => plugin.openProjectDetail(proj.path));
		}
	}

	// Collapsible submenu for non-PARA tools (collapsed by default)
	const healthCount =
		placementIssues(snap, plugin.settings.folders).length +
		itemsWithSchemaIssues(snap).length;

	const toolsSection = scroll.createDiv({ cls: 'para-rail-section para-rail-tools' });
	const toggleBtn = toolsSection.createEl('button', {
		cls: 'para-rail-toggle',
		attr: {
			type: 'button',
			'aria-expanded': toolsOpen ? 'true' : 'false',
		},
	});
	const toggleLeft = toggleBtn.createSpan({ cls: 'para-nav-left' });
	const chev = toggleLeft.createSpan({ cls: 'para-rail-chev' });
	setIcon(chev, toolsOpen ? 'chevron-down' : 'chevron-right');
	toggleLeft.createSpan({ cls: 'para-rail-section-title', text: 'ARAÇLAR' });

	if (healthCount > 0 && !toolsOpen) {
		toggleBtn.createSpan({
			cls: 'para-rail-alert-dot',
			attr: { title: `${healthCount} sistem sağlığı uyarısı` },
		});
	}
	if (options.onToggleTools) {
		toggleBtn.addEventListener('click', options.onToggleTools);
	}

	if (toolsOpen) {
		const submenu = toolsSection.createDiv({ cls: 'para-rail-submenu' });
		for (const item of TOOL_NAV) {
			const isActive = overlay === null && activeTab === item.id;
			const btn = submenu.createEl('button', {
				cls: isActive ? 'para-rail-subitem para-rail-subitem-active' : 'para-rail-subitem',
				attr: { type: 'button', 'aria-current': isActive ? 'page' : 'false' },
			});
			const iconEl = btn.createSpan({
				cls: isActive ? 'para-nav-icon para-nav-icon-active' : 'para-nav-icon',
			});
			setIcon(iconEl, item.icon);
			btn.createSpan({ cls: 'para-nav-label', text: item.label });
			const badge = getNavBadge(item.id, snap, plugin.settings);
			if (badge) {
				btn.createSpan({
					cls: badge.accent ? 'para-rail-count para-rail-count-accent' : 'para-rail-count',
					text: badge.text,
				});
			}
			btn.addEventListener('click', () => {
				if (options.onNavigate) {
					options.onNavigate(item.id);
				} else {
					void plugin.openDashboard(false, item.id);
				}
			});
		}

		const revActive = overlay === 'review';
		const revBtn = submenu.createEl('button', {
			cls: revActive ? 'para-rail-subitem para-rail-subitem-active' : 'para-rail-subitem',
			attr: { type: 'button' },
		});
		const revIcon = revBtn.createSpan({
			cls: revActive ? 'para-nav-icon para-nav-icon-active' : 'para-nav-icon',
		});
		setIcon(revIcon, 'list-checks');
		revBtn.createSpan({ cls: 'para-nav-label', text: 'Gözden geçir' });
		revBtn.addEventListener('click', () => plugin.openOverlay('review'));

		const healthActive = overlay === 'health';
		const healthBtn = submenu.createEl('button', {
			cls: healthActive ? 'para-rail-subitem para-rail-subitem-active' : 'para-rail-subitem',
			attr: { type: 'button' },
		});
		const hIcon = healthBtn.createSpan({
			cls: healthActive ? 'para-nav-icon para-nav-icon-active' : 'para-nav-icon',
		});
		setIcon(hIcon, healthCount > 0 ? 'shield-alert' : 'shield-check');
		healthBtn.createSpan({ cls: 'para-nav-label', text: 'Sistem sağlığı' });
		if (healthCount > 0) {
			healthBtn.createSpan({
				cls: 'para-rail-count para-rail-count-accent',
				text: String(healthCount),
			});
		}
		healthBtn.addEventListener('click', () => plugin.openOverlay('health'));
	}

	// 3. Non-scrolling footer: live timer pill + Settings & File Explorer toggle
	const footer = container.createDiv({ cls: 'para-rail-footer' });

	const timerRow = footer.createDiv({
		cls: 'para-rail-timer-row para-rail-timer-hidden',
	});
	const timerPill = timerRow.createEl('button', {
		cls: 'para-rail-timer',
		attr: { type: 'button', title: 'Odak sayacını aç' },
	});
	const tIcon = timerPill.createSpan({ cls: 'para-nav-icon' });
	setIcon(tIcon, 'timer');
	const timerInfo = timerPill.createSpan({ cls: 'para-timer-slot-info' });
	const timerTaskEl = timerInfo.createSpan({ cls: 'para-timer-slot-task', text: '' });
	const timerText = timerInfo.createSpan({ cls: 'para-timer-slot-text', text: '' });
	timerPill.addEventListener('click', () => {
		if (options.onNavigate) {
			options.onNavigate('timer');
		} else {
			void plugin.openDashboard(false, 'timer');
		}
	});

	const pauseBtn = timerRow.createEl('button', {
		cls: 'para-rail-timer-stop',
		attr: {
			type: 'button',
			title: 'Duraklat veya devam et',
			'aria-label': 'Duraklat veya devam et',
		},
	});
	setIcon(pauseBtn, 'pause');
	pauseBtn.addEventListener('click', () => {
		plugin.timer.togglePause();
	});

	const stopBtn = timerRow.createEl('button', {
		cls: 'para-rail-timer-stop',
		attr: {
			type: 'button',
			title: 'Sayacı kapat',
			'aria-label': 'Sayacı kapat',
		},
	});
	setIcon(stopBtn, 'x');
	stopBtn.addEventListener('click', () => {
		plugin.timer.stopToIdle();
	});

	const utilRow = footer.createDiv({ cls: 'para-rail-utils' });
	const settingsBtn = utilRow.createEl('button', {
		cls: 'para-rail-util-btn',
		attr: { type: 'button', title: 'Eklenti ayarları' },
	});
	const gear = settingsBtn.createSpan({ cls: 'para-nav-icon' });
	setIcon(gear, 'settings');
	settingsBtn.createSpan({ text: 'Ayarlar' });
	settingsBtn.addEventListener('click', () => plugin.openSettings());

	if (plugin.settings.integrateUI) {
		const peek = plugin.isClassicDockPeek();
		const filesBtn = utilRow.createEl('button', {
			cls: peek ? 'para-rail-icon-btn para-rail-icon-btn-active' : 'para-rail-icon-btn',
			attr: {
				type: 'button',
				title: peek
					? 'Tam ekran PARA paneline dön'
					: 'Klasik dosya gezginini göster',
				'aria-label': 'Klasik dosya gezgini',
			},
		});
		setIcon(filesBtn, 'folder-tree');
		filesBtn.addEventListener('click', () => {
			void plugin.toggleClassicDock();
		});
	}

	const updateTimer = (): void => {
		const st = plugin.timer.getState();
		const running = isRunning(st);
		const isIdle = st.phase === 'idle';
		timerRow.toggleClass('para-rail-timer-hidden', isIdle);
		timerRow.toggleClass('para-rail-timer-running', running);
		if (isIdle) return;
		const clock = formatClock(remainingMsAt(st, Date.now()));
		const phaseLabel =
			st.phase === 'focus'
				? 'Odak'
				: st.phase === 'shortBreak'
					? 'Kısa mola'
					: 'Uzun mola';
		const statusPrefix = running ? phaseLabel : `${phaseLabel} · Durdu`;
		const taskName = st.taskPath
			? plugin.index.snapshot().byPath.get(st.taskPath)?.basename ?? ''
			: '';
		timerTaskEl.setText(taskName);
		timerTaskEl.toggleClass('is-hidden', !taskName);
		timerText.setText(`${statusPrefix} · ${clock}`);
		pauseBtn.empty();
		setIcon(pauseBtn, running ? 'pause' : 'play');
		pauseBtn.setAttr('title', running ? 'Duraklat' : 'Devam et');
	};
	updateTimer();

	return { updateTimer };
}
