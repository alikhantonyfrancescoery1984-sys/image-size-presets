/**
 * PDF export: ask which image size the exported file should use.
 *
 * Obsidian has no export event, so the export command is hooked in two places,
 * because the file menu and the command palette do not necessarily take the
 * same path:
 *
 *  1. `app.commands.executeCommandById` — the palette and most menu items.
 *  2. the command object itself (`app.commands.commands[...].callback` /
 *     `.checkCallback`) — used when the caller already holds the command.
 *
 * Both are restored in the plugin's `onunload`. The command is never blocked:
 * it always runs, and the dialog Obsidian opens right after is patched by
 * `patchExportDialog` (see export-dialog.ts):
 *
 *  - the landscape and page-margin rows are removed;
 *  - Legal / Letter / Tabloid get Chinese names;
 *  - an "image size" row is inserted under the title toggle.
 *
 * The PDF itself is not printed from the note pane. Obsidian opens a hidden
 * window, renders the Markdown again with `MarkdownRenderer`, and prints that
 * window. The note DOM and the note file are therefore never touched. A
 * MarkdownPostProcessor sees that export-only DOM (`.print`), marks it, and
 * injects a scoped stylesheet:
 *
 *  - "current": the same max-width/max-height cap the note uses, including the
 *    unified-width rule, so the PDF matches what is on screen;
 *  - "original": no plugin cap, only `max-width: 100%` so the paper edge still
 *    constrains oversized images.
 *
 * The stylesheet lives in the throwaway export document, so cancelling, a
 * failed export or a second export needs no note restore and no fixed timer.
 */
import { App, MarkdownView, Modal, Notice, TFile } from 'obsidian';
import type { MarkdownPostProcessorContext } from 'obsidian';
import { hasChineseText, patchExportDialog } from './export-dialog';
import { EXPORT_COMMAND_ID, isExportCommand } from './export-command';
import { strings } from './i18n';
import type ImageSizePresetsPlugin from './main';

/** How long we keep watching for the export dialog to appear. */
const WATCH_FOR_MS = 15_000;

/** If nothing matched by then, dump the dialog so the structure can be fixed. */
const DUMP_AFTER_MS = 3_000;

/** Written inside the plugin folder, so nothing lands in the user's notes. */
const DUMP_FILE = 'debug-dialog.html';

/** The select inserted into Obsidian's export dialog. */
const EXPORT_SELECT = '[data-isp-export-row="1"] select';

/** The export-only stylesheet injected into the hidden print window. */
const EXPORT_STYLE_SELECTOR = 'style[data-isp-export-style="1"]';

const EXPORT_CSS = `
[data-isp-export] img {
	max-width: min(100%, var(--isp-export-width, 100%), var(--isp-export-pane-width, 100%)) !important;
	max-height: var(--isp-export-height, none) !important;
}
[data-isp-export][data-isp-export-mode="current"].isp-export-force img {
	width: auto !important;
}
[data-isp-export][data-isp-export-mode="original"] img {
	max-width: 100% !important;
	max-height: none !important;
}
`;

export type ExportImageMode = 'original' | 'current';

/** The slice of `app.commands` we need; it is not in the public typings. */
interface ExportedCommand {
	id: string;
	name: string;
	callback?: () => unknown;
	checkCallback?: (checking: boolean) => boolean | void;
}

interface CommandsApi {
	/** Property signature on purpose: it is extracted and used as a value. */
	executeCommandById: (id: string) => boolean;
	listCommands: () => { id: string; name: string }[];
	commands?: Record<string, ExportedCommand>;
}

export class ExportGuard {
	/** Set while the Modal.open patch is installed, so the wrapper can reach it. */
	private static active: ExportGuard | null = null;

	private original: ((id: string) => boolean) | null = null;

	private patched: ExportedCommand | null = null;

	private patchedCallback: (() => unknown) | undefined;

	private patchedCheck: ((checking: boolean) => boolean | void) | undefined;

	private originalModalOpen: (() => void) | null = null;

	/** True while a watcher is running, so stacked modals don't pile them up. */
	private watching = false;

	private installed = false;

	/** What the dialog currently has selected. Reset for every dialog. */
	private mode: ExportImageMode = 'current';

	/** Increments per dialog so log lines from different exports are distinct. */
	private task = 0;

	/** Command id → localized name, so the wrapper stays cheap. */
	private readonly names = new Map<string, string | undefined>();

	constructor(
		private readonly app: App,
		private readonly plugin: ImageSizePresetsPlugin
	) {}

	private get commands(): CommandsApi {
		return (this.app as unknown as { commands: CommandsApi }).commands;
	}

	install(): void {
		if (this.installed) return;
		this.installed = true;
		// Obsidian renders the PDF into a hidden window and runs the normal
		// MarkdownPostProcessor chain there. This is the only documented hook
		// that reaches that DOM; the note's own DOM is deliberately ignored.
		this.plugin.registerMarkdownPostProcessor((el, ctx) => {
			this.styleExportImages(el, ctx);
		});
		this.wrapExecute();
		this.wrapCommandObject();
		// Every native dialog goes through Modal.prototype.open. Hooking it means
		// the export dialog is caught no matter which menu or shortcut opened it;
		// the command hooks above miss some menu paths.
		this.wrapModalOpen();
		console.debug('[ISP] PDF export guard installed');
	}

	uninstall(): void {
		if (this.original) this.commands.executeCommandById = this.original;
		this.original = null;
		this.unwrapCommandObject();
		this.unwrapModalOpen();
		this.restore();
		this.installed = false;
		console.debug('[ISP] PDF export guard uninstalled');
	}

	private wrapModalOpen(): void {
		if (this.originalModalOpen) return;
		const proto = Modal.prototype as unknown as { open: () => void };
		const original = proto.open;
		this.originalModalOpen = original;
		ExportGuard.active = this;
		proto.open = function patchedOpen(this: unknown): void {
			original.call(this);
			ExportGuard.active?.watchDialog();
		};
	}

	private unwrapModalOpen(): void {
		if (!this.originalModalOpen) return;
		(Modal.prototype as unknown as { open: () => void }).open = this.originalModalOpen;
		this.originalModalOpen = null;
		ExportGuard.active = null;
	}

	/** Resets per-export state and drops any artifact left by a previous run. */
	restore(): void {
		this.mode = 'current';
		this.clearExportArtifacts();
	}

	/**
	 * Removes the export-only marker and stylesheet. In the normal export they
	 * die with the hidden window; this also covers Obsidian's in-app test print
	 * and a future caller that reuses one document.
	 */
	private clearExportArtifacts(): void {
		try {
			const doc = activeDocument;
			for (const el of Array.from(doc.querySelectorAll<HTMLElement>('[data-isp-export]'))) {
				delete el.dataset.ispExport;
				delete el.dataset.ispExportMode;
				el.style.removeProperty('--isp-export-width');
				el.style.removeProperty('--isp-export-height');
				el.style.removeProperty('--isp-export-pane-width');
				el.classList.remove('isp-export-force');
			}
			for (const style of Array.from(doc.querySelectorAll(EXPORT_STYLE_SELECTOR))) {
				style.remove();
			}
		} catch (error) {
			console.error('[ISP] could not clear export artifacts', error);
		}
	}

	/** The dialog was opened: every export starts from "current size". */
	private beginDialogTask(): void {
		this.task += 1;
		this.mode = 'current';
		this.clearExportArtifacts();
		console.debug(`[ISP] export dialog #${this.task} opened; image mode reset to current`);
	}

	/**
	 * Capture phase of the 导出 button. This must not block the native export:
	 * it only records the select value, because the actual sizing is applied by
	 * the MarkdownPostProcessor when Obsidian builds the print DOM.
	 */
	private handleExportClick(event: MouseEvent): void {
		const target = event.currentTarget instanceof HTMLElement
			? event.currentTarget
			: (event.target as HTMLElement | null)?.closest<HTMLElement>('.modal');
		const select = target?.querySelector<HTMLSelectElement>(EXPORT_SELECT) ?? null;
		if (select) this.mode = select.value === 'original' ? 'original' : 'current';
		console.debug(`[ISP] export #${this.task} clicked; image mode=${this.mode}`);
	}

	/**
	 * Applies the image cap inside Obsidian's hidden print window. The selectors
	 * are scoped to this one container, so nothing leaks into the note.
	 */
	private styleExportImages(el: HTMLElement, ctx: MarkdownPostProcessorContext): void {
		try {
			const view = (el.matches('.markdown-preview-view')
				? el
				: el.closest<HTMLElement>('.markdown-preview-view')) ?? null;
			if (!view || !view.closest('.print')) return;

			const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
			const resolved = this.plugin.effectiveWidthFor(
				file instanceof TFile ? file : this.app.workspace.getActiveFile()
			);
			const width = Math.max(0, Math.round(resolved.width ?? 0));
			const height = Math.max(0, Number(this.plugin.settings.defaultHeight) || 0);
			const force = this.mode === 'current' && this.plugin.settings.overrideInlineWidth && width > 0;
			const paneWidth = this.mode === 'current' ? this.measurePaneWidth(ctx.sourcePath) : 0;

			view.dataset.ispExport = '1';
			view.dataset.ispExportMode = this.mode;
			view.style.setProperty('--isp-export-width', width > 0 ? `${width}px` : '100%');
			view.style.setProperty('--isp-export-height', height > 0 ? `${height}px` : 'none');
			if (paneWidth > 0) view.style.setProperty('--isp-export-pane-width', `${paneWidth}px`);
			else view.style.removeProperty('--isp-export-pane-width');
			view.classList.toggle('isp-export-force', force);
			this.ensureExportStyle(view.ownerDocument);

			console.debug(
				`[ISP] export #${this.task} print DOM styled: mode=${this.mode}, ` +
					`width=${width > 0 ? `${width}px` : '100%'}, height=${height > 0 ? `${height}px` : 'none'}, ` +
					`force=${force}, pane=${paneWidth > 0 ? `${paneWidth}px` : 'n/a'}, source=${ctx.sourcePath}`
			);
		} catch (error) {
			console.error('[ISP] failed to style the export print DOM', error);
		}
	}

	private ensureExportStyle(doc: Document): void {
		if (doc.querySelector(EXPORT_STYLE_SELECTOR)) return;
		const style = doc.createElement('style');
		style.dataset.ispExportStyle = '1';
		style.textContent = EXPORT_CSS;
		doc.head.appendChild(style);
	}

	/**
	 * The note pane can be narrower than the selected preset. The PDF should
	 * then match the narrower on-screen size, so the pane's content width is
	 * used as an additional upper bound. Returns 0 when it cannot be measured.
	 */
	private measurePaneWidth(sourcePath: string): number {
		try {
			const view = this.app.workspace.getActiveViewOfType(MarkdownView);
			if (!view || view.file?.path !== sourcePath) return 0;

			const selectors = ['.markdown-preview-sizer', '.cm-content', '.markdown-preview-view', '.cm-sizer'];
			for (const selector of selectors) {
				const el = view.containerEl.querySelector<HTMLElement>(selector);
				if (!el) continue;
				// Both the reading view and the live-preview editor exist in the DOM;
				// the inactive one reports a stale width. Only measure a rendered box.
				if (el.getClientRects().length === 0) continue;
				const rect = el.getBoundingClientRect();
				if (rect.width <= 0) continue;
				const style = getComputedStyle(el);
				const padding =
					(Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
				const width = rect.width - padding;
				if (Number.isFinite(width) && width > 0) return Math.round(width);
			}
		} catch (error) {
			console.warn('[ISP] could not measure the note pane width', error);
		}
		return 0;
	}

	private wrapExecute(): void {
		if (this.original) return;
		const commands = this.commands;
		// Restore the exact function object later, but call a bound copy so the
		// method keeps its receiver without an unsafe `any` from Function.call.
		const raw = commands.executeCommandById;
		this.original = raw;
		const call = raw.bind(commands);

		commands.executeCommandById = (id: string): boolean => {
			if (isExportCommand(id, this.commandName(id))) this.watchDialog();
			return call(id);
		};
	}

	/** Covers callers that invoke the command object directly (e.g. the menu). */
	private wrapCommandObject(): void {
		if (this.patched) return;
		const command = this.commands.commands?.[EXPORT_COMMAND_ID];
		if (!command) return;

		this.patched = command;
		this.patchedCallback = command.callback;
		this.patchedCheck = command.checkCallback;

		const callCallback = this.patchedCallback?.bind(command);
		const callCheck = this.patchedCheck?.bind(command);

		if (callCallback) {
			command.callback = () => {
				this.watchDialog();
				callCallback();
				return undefined;
			};
		}

		if (callCheck) {
			command.checkCallback = (checking: boolean): boolean | void => {
				if (checking) return callCheck(true);
				this.watchDialog();
				callCheck(false);
				return true;
			};
		}
	}

	private unwrapCommandObject(): void {
		if (!this.patched) return;
		if (this.patchedCallback) this.patched.callback = this.patchedCallback;
		if (this.patchedCheck) this.patched.checkCallback = this.patchedCheck;
		this.patched = null;
		this.patchedCallback = undefined;
		this.patchedCheck = undefined;
	}

	/**
	 * Watches the DOM briefly so the dialog Obsidian opens right after the
	 * command can be patched. Stops on its own.
	 */
	private watchDialog(): void {
		if (this.watching) return;
		this.watching = true;
		const doc = activeDocument;
		const started = Date.now();
		let dumped = false;
		const tick = (): void => {
			try {
				const patched = patchExportDialog(
					doc,
					(modal) => {
						const dict = hasChineseText(modal) ? strings.zh : strings.en;
						return {
							rowName: dict.exportRowName,
							rowDesc: dict.exportRowDesc,
							current: dict.exportCurrent,
							original: dict.exportOriginal,
						};
					},
					{
						onMode: (mode) => {
							this.mode = mode;
							console.debug(`[ISP] export #${this.task} image mode changed to ${mode}`);
						},
						onExport: (event) => this.handleExportClick(event),
						onCancel: () => {
							console.debug(`[ISP] export #${this.task} cancelled`);
							this.restore();
						},
					}
				);

				if (patched) this.beginDialogTask();

				// Nothing matched: the dialog is probably built with different markup
				// than this plugin expects. Save it once so the selector can be fixed.
				// A dialog that is already patched is a success, not a miss. Without
				// this guard every extra Modal.open dumps a perfectly good dialog.
				const hasPatchedExport = !!doc.querySelector('.modal[data-isp-export-patched="1"]');
				if (!patched && !hasPatchedExport && !dumped && Date.now() - started > DUMP_AFTER_MS) {
					dumped = true;
					this.dumpDialog();
				}
			} catch (error) {
				console.error('[ISP] failed while patching the export dialog', error);
			}
		};
		const observer = new MutationObserver(tick);
		tick();
		observer.observe(doc.body, { childList: true, subtree: true });
		window.setTimeout(() => {
			observer.disconnect();
			this.watching = false;
		}, WATCH_FOR_MS);
	}

	/** Writes the export dialog's markup next to the plugin for debugging. */
	private dumpDialog(): void {
		try {
			const doc = activeDocument;
			const containers = Array.from(doc.querySelectorAll<HTMLElement>('.modal-container'));
			let holder = containers.length > 0 ? containers[containers.length - 1] : null;
			if (!holder) {
				// Unknown markup: find the element that holds the title row.
				const all = Array.from(doc.querySelectorAll<HTMLElement>('div'));
				const title = all.find((el) => el.children.length === 0 && /将笔记名作为标题|use note name as title/i.test(el.textContent ?? ''));
				holder = title?.closest('.modal, .modal-container, .prompt') as HTMLElement | null;
				holder = holder ?? (title?.parentElement?.parentElement?.parentElement as HTMLElement | null);
			}
			const html = holder?.outerHTML ?? doc.body.outerHTML.slice(0, 400_000);
			const path = `${this.app.vault.configDir}/plugins/image-size-presets/${DUMP_FILE}`;
			void this.app.vault.adapter.write(path, html);
			new Notice('未匹配到导出对话框，结构已写入 debug-dialog.html', 8000);
		} catch (error) {
			console.error('[ISP] could not dump the export dialog', error);
		}
	}

	private commandName(id: string): string | undefined {
		if (this.names.has(id)) return this.names.get(id);
		let name: string | undefined;
		try {
			name = this.commands.listCommands().find((command) => command.id === id)?.name;
		} catch (error) {
			console.warn('[ISP] could not resolve a command name', id, error);
			name = undefined;
		}
		this.names.set(id, name);
		return name;
	}
}
