import { App, PluginSettingTab, Setting } from 'obsidian';
import type ParaCommandPlugin from '../main';
import {
	POMODORO_PRESETS,
	type PomodoroDurations,
	type PomodoroPresetId,
} from './settings';

/** Settings tab for PARA folders, dashboard behavior, limits, and Pomodoro. */
export class ParaSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: ParaCommandPlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl).setName('Genel').setHeading();

		new Setting(containerEl)
			.setName('Açılışta paneli göster')
			.setDesc('Obsidian açıldığında komuta merkezi ve sol panel otomatik yüklenir.')
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.openOnStartup)
					.onChange(async (value) => {
						this.plugin.settings.openOnStartup = value;
						await this.saveAndRefresh();
					}),
			);

		new Setting(containerEl)
			.setName('Tam arayüz entegrasyonu (komuta modu)')
			.setDesc(
				'Sol paneli Obsidian kenar çubuğuna tam ekran sabitler ve klasik şerit/sekme kalabalığını gizler.',
			)
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.integrateUI)
					.onChange(async (value) => {
						this.plugin.settings.integrateUI = value;
						this.plugin.syncUIChrome();
						await this.saveAndRefresh();
					}),
			);

		new Setting(containerEl)
			.setName('Boş sekmeleri komuta merkeziyle değiştir')
			.setDesc(
				'Sekme kapatıldığında veya yeni boş sekme açıldığında varsayılan ekran yerine PARA paneli açılır.',
			)
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.replaceNewTab)
					.onChange(async (value) => {
						this.plugin.settings.replaceNewTab = value;
						await this.saveAndRefresh();
						if (value) {
							void this.plugin.replaceEmptyLeaves();
						}
					}),
			);

		new Setting(containerEl)
			.setName('Aktif proje sınırı (WIP)')
			.setDesc('Bu sayının üzerinde aktif proje olduğunda uyarı gösterilir.')
			.addText((text) =>
				text
					.setPlaceholder('7')
					.setValue(String(this.plugin.settings.wipLimit))
					.onChange(async (value) => {
						const parsed = parsePositiveInt(value, 1, 50);
						if (parsed === null) return;
						this.plugin.settings.wipLimit = parsed;
						await this.saveAndRefresh();
					}),
			);

		new Setting(containerEl)
			.setName('Eski proje eşiği (gün)')
			.setDesc('Bu kadar gün hiçbir görevi güncellenmeyen proje eski sayılır.')
			.addText((text) =>
				text
					.setPlaceholder('14')
					.setValue(String(this.plugin.settings.staleDays))
					.onChange(async (value) => {
						const parsed = parsePositiveInt(value, 1, 365);
						if (parsed === null) return;
						this.plugin.settings.staleDays = parsed;
						await this.saveAndRefresh();
					}),
			);

		const dayNames = [
			'Pazar',
			'Pazartesi',
			'Salı',
			'Çarşamba',
			'Perşembe',
			'Cuma',
			'Cumartesi',
		];
		new Setting(containerEl)
			.setName('Haftalık gözden geçirme günü')
			.setDesc('Bu gün geldiğinde panelde gözden geçirme hatırlatması görünür.')
			.addDropdown((dropdown) => {
				dayNames.forEach((label, idx) => {
					dropdown.addOption(String(idx), label);
				});
				dropdown
					.setValue(String(this.plugin.settings.reviewDay))
					.onChange(async (value) => {
						const parsed = Number(value);
						if (!Number.isInteger(parsed) || parsed < 0 || parsed > 6) return;
						this.plugin.settings.reviewDay = parsed;
						await this.saveAndRefresh();
					});
			});

		new Setting(containerEl)
			.setName('Dot-matrix widget kartlarını göster')
			.setDesc('Bugün ve projeler ekranlarının üstünde canlı nokta-matris widget kartlarını gösterir.')
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.showDotWidgets)
					.onChange(async (value) => {
						this.plugin.settings.showDotWidgets = value;
						await this.saveAndRefresh();
					}),
			);

		new Setting(containerEl)
			.setName('Günlük planlama kapasitesi (dk)')
			.setDesc('Planlayıcı ekranında bu süreyi aşan günler için nazik yoğunluk uyarısı gösterilir.')
			.addText((text) =>
				text
					.setPlaceholder('360')
					.setValue(String(this.plugin.settings.dailyCapacityMinutes))
					.onChange(async (value) => {
						const parsed = parsePositiveInt(value, 30, 960);
						if (parsed === null) return;
						this.plugin.settings.dailyCapacityMinutes = parsed;
						await this.saveAndRefresh();
					}),
			);

		new Setting(containerEl).setName('PARA klasörleri').setHeading();

		const folderFields: Array<{
			key: keyof ParaCommandPlugin['settings']['folders'];
			name: string;
			desc: string;
		}> = [
			{ key: 'inbox', name: 'Inbox klasörü', desc: 'Yeni yakalamalar buraya düşer.' },
			{ key: 'projects', name: 'Projects klasörü', desc: 'Her proje kendi alt klasöründe durur.' },
			{ key: 'areas', name: 'Areas klasörü', desc: 'Sorumluluk alanları klasörü.' },
			{ key: 'resources', name: 'Resources klasörü', desc: 'Kaynak notları klasörü.' },
			{ key: 'archive', name: 'Archive klasörü', desc: 'Arşivlenen notlar ve projeler.' },
			{
				key: 'tasks',
				name: 'Görev alt klasörü',
				desc: 'Proje ve Inbox içinde görev dosyalarının tutulduğu alt klasör adı.',
			},
		];

		for (const field of folderFields) {
			new Setting(containerEl)
				.setName(field.name)
				.setDesc(field.desc)
				.addText((text) =>
					text
						.setValue(this.plugin.settings.folders[field.key])
						.onChange(async (value) => {
							const cleaned = value.trim().replace(/^\/+|\/+$/g, '');
							if (!cleaned) return;
							this.plugin.settings.folders[field.key] = cleaned;
							await this.saveAndRefresh();
						}),
				);
		}

		new Setting(containerEl).setName('Pomodoro').setHeading();

		new Setting(containerEl)
			.setName('Süre profili')
			.setDesc('Hazır bir profil seçin veya özel süreleri elle ayarlayın.')
			.addDropdown((dropdown) => {
				for (const preset of POMODORO_PRESETS) {
					dropdown.addOption(preset.id, preset.label);
				}
				dropdown.addOption('custom', 'Özel');
				dropdown
					.setValue(this.plugin.settings.pomodoro.preset)
					.onChange(async (value) => {
						this.plugin.settings.pomodoro.preset = value as PomodoroPresetId;
						await this.saveAndRefresh();
						this.display();
					});
			});

		if (this.plugin.settings.pomodoro.preset === 'custom') {
			const customFields: Array<{
				key: keyof PomodoroDurations;
				name: string;
				desc: string;
				min: number;
				max: number;
			}> = [
				{ key: 'focus', name: 'Odak süresi (dk)', desc: 'Tek bir odak seansı.', min: 1, max: 180 },
				{ key: 'shortBreak', name: 'Kısa mola (dk)', desc: 'Seanslar arası kısa mola.', min: 1, max: 60 },
				{ key: 'longBreak', name: 'Uzun mola (dk)', desc: 'Döngü sonundaki uzun mola.', min: 1, max: 90 },
				{
					key: 'sessionsBeforeLong',
					name: 'Uzun molaya kadar seans',
					desc: 'Kaç odak seansından sonra uzun mola verileceği.',
					min: 1,
					max: 12,
				},
			];

			for (const field of customFields) {
				new Setting(containerEl)
					.setName(field.name)
					.setDesc(field.desc)
					.addText((text) =>
						text
							.setValue(String(this.plugin.settings.pomodoro.custom[field.key]))
							.onChange(async (value) => {
								const parsed = parsePositiveInt(value, field.min, field.max);
								if (parsed === null) return;
								this.plugin.settings.pomodoro.custom[field.key] = parsed;
								await this.saveAndRefresh();
							}),
					);
			}
		}
	}

	private async saveAndRefresh(): Promise<void> {
		await this.plugin.saveSettings();
		this.plugin.refreshViews();
	}
}

function parsePositiveInt(raw: string, min: number, max: number): number | null {
	const trimmed = raw.trim();
	if (!/^\d+$/.test(trimmed)) return null;
	const n = Number(trimmed);
	if (!Number.isInteger(n) || n < min || n > max) return null;
	return n;
}
