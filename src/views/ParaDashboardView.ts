import { ItemView, Notice, setIcon, WorkspaceLeaf } from 'obsidian';
import type ParaCommandPlugin from '../main';
import { todayISO } from '../utils/dates';
import { renderAreaDetailView } from './components/AreaDetailView';
import {
	renderAreasView,
	type AreasViewState,
} from './components/AreasView';
import {
	renderFocusMapView,
	type FocusMapState,
} from './components/FocusMapView';
import { renderHealthView } from './components/HealthView';
import { renderInboxView } from './components/InboxView';
import { renderArchiveView } from './components/ParaListView';
import { renderPlannerView } from './components/PlannerView';
import { renderProjectDetailView } from './components/ProjectDetailView';
import { renderProjectsView } from './components/ProjectsView';
import {
	renderResourcesView,
	type ResourcesViewState,
} from './components/ResourcesView';
import { renderReviewView } from './components/ReviewView';
import { renderTimerView, type TimerViewHandle } from './components/TimerView';
import { renderTodayView, type TodaySubTab } from './components/TodayView';
import { handleDashboardKeydown } from './keyboard';

export const VIEW_TYPE_DASHBOARD = 'para-command-dashboard';

/**
 * Main workspace canvas for PARA Command Center. Navigation lives
 * permanently in Obsidian's native left split (`ParaSidebarView`), so the
 * sidepanel stays anchored even when opening notes or closing tabs.
 */
export class ParaDashboardView extends ItemView {
	private unsubscribe: (() => void) | null = null;
	private unsubscribeTimer: (() => void) | null = null;
	private timerHandle: TimerViewHandle | null = null;
	private lastTimerSignature = '';
	private selectedDay: string = todayISO();
	private todaySubTab: TodaySubTab = 'agenda';
	private plannerFilter = '';
	private areasState: AreasViewState = {
		query: '',
		filter: 'all',
	};
	private resourcesState: ResourcesViewState = {
		query: '',
		format: 'all',
		distill: 'all',
		area: 'all',
		groupByArea: false,
	};
	private archiveQuery = '';
	private reviewStep = 0;
	private inboxIndex = 0;
	private focusMapState: FocusMapState = {
		range: 'week',
		groupBy: 'project',
		selectedId: null,
	};

	constructor(
		leaf: WorkspaceLeaf,
		private readonly plugin: ParaCommandPlugin,
	) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE_DASHBOARD;
	}

	getDisplayText(): string {
		return 'PARA komuta merkezi';
	}

	getIcon(): string {
		return 'layout-dashboard';
	}

	async onOpen(): Promise<void> {
		this.contentEl.setAttr('tabindex', '-1');
		this.registerDomEvent(this.contentEl, 'keydown', (evt: KeyboardEvent) => {
			if ((evt.metaKey || evt.ctrlKey) && evt.key.toLowerCase() === 'k') {
				evt.preventDefault();
				this.plugin.openSearch();
				return;
			}
			if (
				(evt.metaKey || evt.ctrlKey) &&
				!evt.shiftKey &&
				!evt.altKey &&
				evt.key.toLowerCase() === 'z'
			) {
				const target = evt.target as HTMLElement | null;
				const typing =
					target &&
					(target.tagName === 'INPUT' ||
						target.tagName === 'TEXTAREA' ||
						target.tagName === 'SELECT' ||
						target.isContentEditable);
				if (!typing && this.plugin.undo.size > 0) {
					evt.preventDefault();
					void this.plugin.performUndo();
					return;
				}
			}
			const handled = handleDashboardKeydown(
				evt,
				this.plugin,
				this.plugin.index.snapshot(),
				{
					getSelectedIndex: () => this.inboxIndex,
					setSelectedIndex: (index) => {
						this.inboxIndex = index;
						this.render();
					},
				},
			);
			if (handled) evt.preventDefault();
		});

		this.unsubscribe = this.plugin.index.subscribe(() => this.render());
		this.unsubscribeTimer = this.plugin.timer.subscribe(() => {
			if (this.plugin.getActiveTab() !== 'timer') return;
			const sig = this.timerSignature();
			if (this.timerHandle && sig === this.lastTimerSignature) {
				this.timerHandle.updateTick();
			} else {
				this.render();
			}
		});
		this.registerEvent(
			this.app.workspace.on('css-change', () => {
				this.render();
			}),
		);
		this.render();
		await Promise.resolve();
	}

	async onClose(): Promise<void> {
		if (this.unsubscribe) {
			this.unsubscribe();
			this.unsubscribe = null;
		}
		if (this.unsubscribeTimer) {
			this.unsubscribeTimer();
			this.unsubscribeTimer = null;
		}
		this.timerHandle = null;
		await Promise.resolve();
	}

	render(): void {
		const container = this.contentEl;
		container.empty();
		container.addClass('para-ui', 'para-app-host');

		const activeTab = this.plugin.getActiveTab();
		const overlay = this.plugin.getOverlay();
		const isDeepStage =
			overlay === null && (activeTab === 'timer' || activeTab === 'focus');
		const snap = this.plugin.index.snapshot();

		const main = container.createEl('main', {
			cls: isDeepStage ? 'para-main para-main-solo para-main-deep' : 'para-main para-main-solo',
		});

		const inner = main.createDiv({
			cls:
				activeTab === 'focus' || activeTab === 'planner'
					? 'para-inner para-inner-wide'
					: 'para-inner',
		});
		this.timerHandle = null;

		// Show an inline reopen bar whenever Obsidian's native left dock is collapsed
		if (this.app.workspace.leftSplit.collapsed) {
			const reopenBar = inner.createDiv({ cls: 'para-reopen-bar' });
			const reopenBtn = reopenBar.createEl('button', {
				cls: 'para-rail-reopen',
				attr: {
					type: 'button',
					'aria-label': 'PARA yan panelini aç',
					title: 'PARA yan panelini aç',
				},
			});
			const rIcon = reopenBtn.createSpan({ cls: 'para-btn-icon' });
			setIcon(rIcon, 'panel-left-open');
			reopenBtn.createSpan({ text: 'Menü' });
			reopenBtn.addEventListener('click', () => {
				void this.plugin.openSidebar(false);
			});
		}

		if (overlay === 'health') {
			renderHealthView(inner, this.plugin, snap, () => {
				this.plugin.openOverlay(null);
			});
			return;
		}
		if (overlay === 'review') {
			renderReviewView(
				inner,
				this.plugin,
				snap,
				this.reviewStep,
				(nextStep) => {
					this.reviewStep = nextStep;
					this.render();
				},
				() => {
					this.reviewStep = 0;
					this.plugin.markReviewCompleted(todayISO());
					new Notice('Haftalık gözden geçirme tamamlandı.');
				},
				() => {
					this.plugin.openOverlay(null);
				},
			);
			return;
		}

		switch (activeTab) {
			case 'today':
				renderTodayView(
					inner,
					this.plugin,
					snap,
					this.selectedDay,
					this.todaySubTab,
					(iso) => {
						this.selectedDay = iso;
						this.render();
					},
					(tab) => {
						this.todaySubTab = tab;
						this.render();
					},
				);
				break;
			case 'focus':
				renderFocusMapView(
					inner,
					this.plugin,
					snap,
					this.focusMapState,
					(patch) => {
						this.focusMapState = { ...this.focusMapState, ...patch };
						this.render();
					},
				);
				break;
			case 'inbox':
				renderInboxView(inner, this.plugin, snap, this.inboxIndex, (idx) => {
					if (this.inboxIndex !== idx) {
						this.inboxIndex = idx;
						this.render();
					}
				});
				break;
			case 'projects': {
				const selected = this.plugin.getSelectedProjectPath();
				if (selected) {
					renderProjectDetailView(inner, this.plugin, snap, selected);
				} else {
					renderProjectsView(inner, this.plugin, snap);
				}
				break;
			}
			case 'areas': {
				const selectedArea = this.plugin.getSelectedAreaKey();
				if (selectedArea) {
					renderAreaDetailView(inner, this.plugin, snap, selectedArea);
				} else {
					renderAreasView(
						inner,
						this.plugin,
						snap,
						this.areasState,
						(patch) => {
							this.areasState = { ...this.areasState, ...patch };
							this.render();
						},
						(q) => {
							this.areasState = { ...this.areasState, query: q };
						},
					);
				}
				break;
			}
			case 'resources':
				renderResourcesView(
					inner,
					this.plugin,
					snap,
					this.resourcesState,
					(patch) => {
						this.resourcesState = { ...this.resourcesState, ...patch };
						this.render();
					},
					(q) => {
						this.resourcesState = { ...this.resourcesState, query: q };
					},
				);
				break;
			case 'archive':
				renderArchiveView(inner, this.plugin, snap, this.archiveQuery, (q) => {
					this.archiveQuery = q;
				});
				break;
			case 'planner':
				renderPlannerView(
					inner,
					this.plugin,
					snap,
					this.selectedDay,
					this.plannerFilter,
					(iso) => {
						this.selectedDay = iso;
						this.render();
					},
					(q) => {
						this.plannerFilter = q;
					},
				);
				break;
			case 'timer':
				this.lastTimerSignature = this.timerSignature();
				this.timerHandle = renderTimerView(inner, this.plugin, snap);
				break;
		}

		// Persistent Undo Toast overlay (U6)
		const toast = this.plugin.getUndoToast();
		if (toast) {
			const bar = container.createDiv({
				cls: 'para-undo-toast',
				attr: { role: 'status', 'aria-live': 'polite' },
			});
			bar.addEventListener('mouseenter', () => this.plugin.pauseUndoToast(true));
			bar.addEventListener('mouseleave', () => this.plugin.pauseUndoToast(false));
			bar.createSpan({ cls: 'para-undo-text', text: toast.label });

			const undoBtn = bar.createEl('button', {
				cls: 'para-btn para-btn-sm para-btn-primary',
				attr: { type: 'button' },
			});
			const uIcon = undoBtn.createSpan({ cls: 'para-btn-icon' });
			setIcon(uIcon, 'undo-2');
			undoBtn.createSpan({ text: 'Geri al' });
			undoBtn.addEventListener('click', () => {
				void this.plugin.performUndo(toast.id);
			});

			const closeBtn = bar.createEl('button', {
				cls: 'para-agenda-play',
				attr: { type: 'button', 'aria-label': 'Kapat' },
			});
			setIcon(closeBtn, 'x');
			closeBtn.addEventListener('click', () => this.plugin.dismissUndoToast());
		}
	}

	private timerSignature(): string {
		const st = this.plugin.timer.getState();
		const prompt = this.plugin.timer.getCompletedProjectPromptPath() ?? '';
		const running = st.endsAt !== null ? '1' : '0';
		return `${st.phase}|${st.taskPath ?? ''}|${running}|${st.cycle}|${prompt}|${this.plugin.settings.pomodoro.preset}`;
	}
}
