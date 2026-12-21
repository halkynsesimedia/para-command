import { ItemView, WorkspaceLeaf } from 'obsidian';
import type ParaCommandPlugin from '../main';
import { renderNavigationRail, type RailHandle } from './components/railNav';

export const VIEW_TYPE_SIDEBAR = 'para-command-sidebar';

/**
 * Optional standalone PARA sidepanel view sharing the exact same
 * `renderNavigationRail` component as the integrated dashboard shell.
 */
export class ParaSidebarView extends ItemView {
	private unsubscribe: (() => void) | null = null;
	private unsubscribeTimer: (() => void) | null = null;
	private railHandle: RailHandle | null = null;
	private toolsExpanded = false;

	constructor(
		leaf: WorkspaceLeaf,
		private readonly plugin: ParaCommandPlugin,
	) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE_SIDEBAR;
	}

	getDisplayText(): string {
		return 'PARA komuta';
	}

	getIcon(): string {
		return 'compass';
	}

	async onOpen(): Promise<void> {
		this.unsubscribe = this.plugin.index.subscribe(() => this.render());
		this.unsubscribeTimer = this.plugin.timer.subscribe(() => {
			this.railHandle?.updateTimer();
		});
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
		this.railHandle = null;
		await Promise.resolve();
	}

	render(): void {
		const container = this.contentEl;
		container.empty();
		container.addClass('para-ui', 'para-rail-dock');
		this.railHandle = renderNavigationRail(container, this.plugin, {
			toolsExpanded: this.toolsExpanded,
			onToggleTools: () => {
				this.toolsExpanded = !this.toolsExpanded;
				this.render();
			},
		});
	}
}
