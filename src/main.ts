import { Notice, Plugin, WorkspaceLeaf } from 'obsidian';
import { ParaActions } from './data/actions';
import { UndoStack, type UndoEntry } from './data/undo';
import { VaultIndex } from './data/vaultIndex';
import { TimerController } from './focus/TimerController';
import { ParaSettingTab } from './settings/ParaSettingTab';
import { mergeSettings, type ParaSettings } from './settings/settings';
import { ParaSearchModal } from './ui/ParaSearchModal';
import { QuickCaptureModal } from './ui/QuickCaptureModal';
import { isDashboardTab, type DashboardTab } from './views/navigation';
import {
	ParaDashboardView,
	VIEW_TYPE_DASHBOARD,
} from './views/ParaDashboardView';
import { ParaSidebarView, VIEW_TYPE_SIDEBAR } from './views/ParaSidebarView';

const STORAGE_ACTIVE_TAB = 'para-command-active-tab';
const STORAGE_LAST_REVIEW = 'para-command-last-review';

const BODY_CLS_INTEGRATED = 'para-ui-integrated';
const BODY_CLS_SEAMLESS = 'para-dock-seamless';

export type DashboardOverlay = 'review' | 'health' | null;

/**
 * Plugin entry point. Anchors `ParaSidebarView` permanently in Obsidian's
 * left dock, replaces empty "New tab" leaves with `ParaDashboardView`, and
 * coordinates seamless UI chrome integration.
 */
export default class ParaCommandPlugin extends Plugin {
	settings!: ParaSettings;
	index!: VaultIndex;
	actions!: ParaActions;
	timer!: TimerController;
	private activeTab: DashboardTab = 'today';
	private selectedProjectPath: string | null = null;
	private selectedAreaKey: string | null = null;
	private overlay: DashboardOverlay = null;
	private lastReviewDate: string | null = null;
	private classicDockPeek = false;
	private readonly convertingLeaves = new WeakSet<WorkspaceLeaf>();
	private lastLeftCollapsed = false;
	readonly undo = new UndoStack(10);
	private toastEntry: UndoEntry | null = null;
	private toastTimer: number | null = null;
	private toastPaused = false;

	async onload(): Promise<void> {
		await this.loadSettings();

		const savedTab: unknown = this.app.loadLocalStorage(STORAGE_ACTIVE_TAB);
		if (isDashboardTab(savedTab)) {
			this.activeTab = savedTab;
		}
		const savedReview: unknown = this.app.loadLocalStorage(STORAGE_LAST_REVIEW);
		if (typeof savedReview === 'string') {
			this.lastReviewDate = savedReview;
		}

		this.index = new VaultIndex(this, () => this.settings.folders);
		this.actions = new ParaActions(
			this.app,
			() => this.settings,
			(entry) => this.pushUndoToast(entry),
		);
		this.timer = new TimerController(this);

		this.registerView(
			VIEW_TYPE_DASHBOARD,
			(leaf) => new ParaDashboardView(leaf, this),
		);
		this.registerView(
			VIEW_TYPE_SIDEBAR,
			(leaf) => new ParaSidebarView(leaf, this),
		);

		this.addRibbonIcon('layout-dashboard', 'PARA komuta merkezini aç', () => {
			void this.activateCommandCenter();
		});

		this.addCommand({
			id: 'open-dashboard',
			name: 'PARA komuta merkezini aç',
			callback: () => {
				void this.activateCommandCenter();
			},
		});

		this.addCommand({
			id: 'open-sidebar',
			name: 'PARA kenar çubuğunu aç',
			callback: () => {
				this.classicDockPeek = false;
				this.syncUIChrome();
				void this.openSidebar(false);
			},
		});

		this.addCommand({
			id: 'toggle-classic-dock',
			name: 'Klasik dosya gezginini göster / gizle',
			callback: () => {
				void this.toggleClassicDock();
			},
		});

		this.addCommand({
			id: 'quick-capture',
			name: 'Hızlı yakala (Inbox)',
			callback: () => {
				this.openQuickCapture();
			},
		});

		this.addCommand({
			id: 'search',
			name: 'PARA içinde hızlı ara',
			callback: () => {
				this.openSearch();
			},
		});

		this.addCommand({
			id: 'weekly-review',
			name: 'Haftalık gözden geçirmeyi başlat',
			callback: () => {
				this.openOverlay('review');
			},
		});

		this.addCommand({
			id: 'open-health',
			name: 'Sistem sağlığı panelini aç',
			callback: () => {
				this.openOverlay('health');
			},
		});

		this.addCommand({
			id: 'undo-last-action',
			name: 'Son PARA işlemini geri al',
			callback: () => {
				void this.performUndo();
			},
		});

		this.addCommand({
			id: 'rebuild-index',
			name: 'PARA indeksini yeniden tara',
			callback: () => {
				this.index.rebuild();
			},
		});

		this.addSettingTab(new ParaSettingTab(this.app, this));

		this.register(() => {
			if (this.toastTimer !== null) {
				window.clearTimeout(this.toastTimer);
				this.toastTimer = null;
			}
			activeDocument.body.classList.remove(
				BODY_CLS_INTEGRATED,
				BODY_CLS_SEAMLESS,
			);
		});

		this.app.workspace.onLayoutReady(() => {
			this.index.start();
			this.timer.start();
			this.syncUIChrome();
			this.lastLeftCollapsed = this.app.workspace.leftSplit.collapsed;

			this.registerEvent(
				this.app.workspace.on('layout-change', () => {
					void this.replaceEmptyLeaves();
					const collapsed = this.app.workspace.leftSplit.collapsed;
					if (collapsed !== this.lastLeftCollapsed) {
						this.lastLeftCollapsed = collapsed;
						this.refreshDashboardViews();
					}
				}),
			);

			void this.bootstrapWorkspace();
		});
	}

	onunload(): void {}

	async loadSettings(): Promise<void> {
		this.settings = mergeSettings(await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	/** Applies or removes seamless dark-chrome classes on `document.body`. */
	syncUIChrome(): void {
		const body = activeDocument.body;
		body.classList.toggle(BODY_CLS_INTEGRATED, this.settings.integrateUI);
		body.classList.toggle(
			BODY_CLS_SEAMLESS,
			this.settings.integrateUI && !this.classicDockPeek,
		);
	}

	isClassicDockPeek(): boolean {
		return this.classicDockPeek;
	}

	/** Switches between seamless PARA sidepanel and classic Obsidian File Explorer. */
	async toggleClassicDock(): Promise<void> {
		this.classicDockPeek = !this.classicDockPeek;
		this.syncUIChrome();
		if (this.classicDockPeek) {
			const explorer = this.app.workspace.getLeavesOfType('file-explorer')[0];
			if (explorer) {
				await this.app.workspace.revealLeaf(explorer);
			}
		} else {
			await this.openSidebar(false);
		}
		this.refreshViews();
	}

	getActiveTab(): DashboardTab {
		return this.activeTab;
	}

	setActiveTab(tab: DashboardTab): void {
		const changed =
			this.activeTab !== tab ||
			this.selectedProjectPath !== null ||
			this.selectedAreaKey !== null ||
			this.overlay !== null;
		this.activeTab = tab;
		this.selectedProjectPath = null;
		this.selectedAreaKey = null;
		this.overlay = null;
		this.app.saveLocalStorage(STORAGE_ACTIVE_TAB, tab);
		void this.openDashboard(false);
		if (changed) this.refreshViews();
	}

	getOverlay(): DashboardOverlay {
		return this.overlay;
	}

	openOverlay(overlay: DashboardOverlay): void {
		this.overlay = overlay;
		this.selectedProjectPath = null;
		this.selectedAreaKey = null;
		void this.openDashboard(false);
		this.refreshViews();
	}

	getLastReviewDate(): string | null {
		return this.lastReviewDate;
	}

	markReviewCompleted(isoDate: string): void {
		this.lastReviewDate = isoDate;
		this.app.saveLocalStorage(STORAGE_LAST_REVIEW, isoDate);
		this.overlay = null;
		this.activeTab = 'today';
		this.refreshViews();
	}

	getSelectedProjectPath(): string | null {
		return this.selectedProjectPath;
	}

	openProjectDetail(projectPath: string | null): void {
		this.activeTab = 'projects';
		this.selectedProjectPath = projectPath;
		this.selectedAreaKey = null;
		this.overlay = null;
		this.app.saveLocalStorage(STORAGE_ACTIVE_TAB, 'projects');
		void this.openDashboard(false);
		this.refreshViews();
	}

	getSelectedAreaKey(): string | null {
		return this.selectedAreaKey;
	}

	/** Opens the command cockpit for an Area (`path` for real notes, `implicit:<name>` otherwise). */
	openAreaDetail(areaKey: string | null): void {
		this.activeTab = 'areas';
		this.selectedAreaKey = areaKey;
		this.selectedProjectPath = null;
		this.overlay = null;
		this.app.saveLocalStorage(STORAGE_ACTIVE_TAB, 'areas');
		void this.openDashboard(false);
		this.refreshViews();
	}

	focusTask(taskPath: string): void {
		this.timer.focusTask(taskPath, true);
		this.activeTab = 'timer';
		this.selectedProjectPath = null;
		this.selectedAreaKey = null;
		this.overlay = null;
		this.app.saveLocalStorage(STORAGE_ACTIVE_TAB, 'timer');
		void this.openDashboard(false);
		this.refreshViews();
	}

	// -----------------------------------------------------------------------
	// Undo Toast (U6)

	getUndoToast(): UndoEntry | null {
		return this.toastEntry;
	}

	dismissUndoToast(): void {
		if (this.toastTimer !== null) {
			window.clearTimeout(this.toastTimer);
			this.toastTimer = null;
		}
		this.toastEntry = null;
		this.toastPaused = false;
		this.refreshDashboardViews();
	}

	pauseUndoToast(paused: boolean): void {
		this.toastPaused = paused;
		if (paused && this.toastTimer !== null) {
			window.clearTimeout(this.toastTimer);
			this.toastTimer = null;
		} else if (!paused && this.toastEntry) {
			this.scheduleToastClear();
		}
	}

	async performUndo(entryId?: number): Promise<void> {
		const entry =
			entryId !== undefined ? this.undo.popById(entryId) : this.undo.pop();
		if (!entry) return;
		this.dismissUndoToast();
		try {
			await this.actions.restoreUndo(entry);
			new Notice(`Geri alındı: ${entry.label}`);
		} catch (error) {
			const msg = error instanceof Error ? error.message : String(error);
			new Notice(`Geri alınamadı: ${msg}`);
		}
	}

	private pushUndoToast(raw: Omit<UndoEntry, 'id' | 'createdAt'>): void {
		const entry = this.undo.push(raw);
		this.toastEntry = entry;
		this.toastPaused = false;
		this.scheduleToastClear();
		this.refreshDashboardViews();
	}

	private scheduleToastClear(): void {
		if (this.toastTimer !== null) {
			window.clearTimeout(this.toastTimer);
		}
		this.toastTimer = window.setTimeout(() => {
			if (this.toastPaused) return;
			this.toastTimer = null;
			this.toastEntry = null;
			this.refreshDashboardViews();
		}, 5500);
	}

	openQuickCapture(): void {
		new QuickCaptureModal(this.app, this).open();
	}

	openSearch(): void {
		new ParaSearchModal(this.app, this).open();
	}

	openSettings(): void {
		const setting = (
			this.app as unknown as {
				setting?: { open: () => void; openTabById: (id: string) => void };
			}
		).setting;
		if (!setting) return;
		setting.open();
		setting.openTabById(this.manifest.id);
	}

	/** Re-renders open PARA views (dashboard + persistent left sidebar). */
	refreshViews(): void {
		this.refreshDashboardViews();
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SIDEBAR)) {
			if (leaf.view instanceof ParaSidebarView) {
				leaf.view.render();
			}
		}
	}

	private refreshDashboardViews(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_DASHBOARD)) {
			if (leaf.view instanceof ParaDashboardView) {
				leaf.view.render();
			}
		}
	}

	private async bootstrapWorkspace(): Promise<void> {
		if (this.settings.integrateUI || this.settings.openOnStartup) {
			await this.openSidebar(false);
		}
		if (this.settings.replaceNewTab) {
			await this.replaceEmptyLeaves();
		}
		if (this.settings.openOnStartup) {
			await this.openDashboard(true);
		}
	}

	async activateCommandCenter(): Promise<void> {
		this.classicDockPeek = false;
		this.syncUIChrome();
		await this.openSidebar(false);
		await this.openDashboard(false);
	}

	/**
	 * Converts any empty "New tab" leaf in the center workspace (`rootSplit`)
	 * into the PARA dashboard so closing a tab never drops back to a dead screen.
	 */
	async replaceEmptyLeaves(): Promise<void> {
		if (!this.settings.replaceNewTab) return;
		const { workspace } = this.app;
		const emptyLeaves = workspace
			.getLeavesOfType('empty')
			.filter((leaf) => leaf.getRoot() === workspace.rootSplit);

		for (const leaf of emptyLeaves) {
			if (this.convertingLeaves.has(leaf)) continue;
			this.convertingLeaves.add(leaf);
			try {
				await leaf.setViewState({
					type: VIEW_TYPE_DASHBOARD,
					active: true,
				});
			} finally {
				this.convertingLeaves.delete(leaf);
			}
		}
	}

	/** Reveals an existing dashboard leaf, or opens one in the main area. */
	async openDashboard(
		onlyIfMissing = false,
		tab?: DashboardTab,
	): Promise<void> {
		if (tab) {
			this.activeTab = tab;
			this.selectedProjectPath = null;
			this.selectedAreaKey = null;
			this.overlay = null;
			this.app.saveLocalStorage(STORAGE_ACTIVE_TAB, tab);
		}
		const { workspace } = this.app;
		const existing = workspace.getLeavesOfType(VIEW_TYPE_DASHBOARD)[0];
		if (existing) {
			if (!onlyIfMissing) await workspace.revealLeaf(existing);
			this.refreshViews();
			return;
		}
		// Reuse an empty center leaf if present instead of leaving a dead "New tab" beside us
		const emptyMain = workspace
			.getLeavesOfType('empty')
			.find((l) => l.getRoot() === workspace.rootSplit);
		const leaf = emptyMain ?? workspace.getLeaf('tab');
		await leaf.setViewState({
			type: VIEW_TYPE_DASHBOARD,
			active: true,
		});
		await workspace.revealLeaf(leaf);
	}

	/** Anchors and reveals `ParaSidebarView` inside Obsidian's native left dock. */
	async openSidebar(onlyIfMissing = false): Promise<void> {
		const { workspace } = this.app;
		if (workspace.leftSplit.collapsed && !onlyIfMissing) {
			workspace.leftSplit.expand();
		}
		const existing = workspace.getLeavesOfType(VIEW_TYPE_SIDEBAR)[0];
		if (existing) {
			if (!onlyIfMissing) {
				await workspace.revealLeaf(existing);
			}
			return;
		}
		const leaf = workspace.getLeftLeaf(false);
		if (!leaf) return;
		await leaf.setViewState({
			type: VIEW_TYPE_SIDEBAR,
			active: true,
		});
		await workspace.revealLeaf(leaf);
	}
}
