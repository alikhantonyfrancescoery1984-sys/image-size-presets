/**
 * Patches Obsidian's own "Export to PDF" dialog. No Obsidian imports on
 * purpose: everything here works on a plain DOM tree, which is what lets it be
 * tested in a real browser (see scripts/dialog-test.mjs).
 *
 * Three jobs:
 *  1. remove the rows the plugin does not need (landscape, page margin);
 *  2. translate the three paper sizes Obsidian ships untranslated;
 *  3. insert an "image size" row right under the title toggle.
 */

export const PAPER_LABELS: Record<string, string> = {
	Legal: '法律用纸',
	Letter: '信纸',
	Tabloid: '小报',
};

/** Settings rows that are removed from the export dialog. */
export const REMOVED_ROWS = ['横向打印', 'Landscape printing', '页边距', 'Page margin', 'Page margins'];

const PAPER_MARK = 'ispPaper';
const PATCHED_MARK = 'ispExportPatched';
const ROW_MARK = 'ispExportRow';

export interface ExportDialogLabels {
	rowName: string;
	rowDesc: string;
	current: string;
	original: string;
}

export interface ExportDialogHooks {
	onMode: (mode: 'current' | 'original') => void;
	/** Fires before Obsidian's own handler, so the export sees the change. */
	onExport: (event: MouseEvent) => void;
	onCancel: () => void;
}

/** Returns the Chinese name, or null when the text is not a paper size. */
export function translatePaperName(text: string | null | undefined): string | null {
	if (!text) return null;
	const key = text.trim();
	return Object.prototype.hasOwnProperty.call(PAPER_LABELS, key) ? PAPER_LABELS[key] : null;
}

/** True when a settings row with this title should be removed. */
export function shouldRemoveRow(text: string | null | undefined): boolean {
	if (!text) return false;
	const key = text.trim().toLowerCase();
	return REMOVED_ROWS.some((row) => row.toLowerCase() === key);
}

/** Rewrites matching paper labels under `root`; returns how many changed. */
export function localizePaperLabels(root: ParentNode): number {
	let changed = 0;
	for (const element of Array.from(root.querySelectorAll('*'))) {
		if (element.children.length > 0) continue;
		const html = element as HTMLElement;
		if (html.dataset?.[PAPER_MARK]) continue;
		const translated = translatePaperName(html.textContent);
		if (translated === null) continue;
		html.textContent = translated;
		html.dataset[PAPER_MARK] = '1';
		changed += 1;
	}
	return changed;
}

function rowName(row: Element): string {
	return row.querySelector('.setting-item-name')?.textContent?.trim() ?? '';
}

function isExportDialog(modal: Element): boolean {
	for (const row of Array.from(modal.querySelectorAll('.setting-item'))) {
		if (/将笔记名作为标题|use note name as title/i.test(rowName(row))) return true;
	}
	return false;
}

/**
 * Patches every unpatched export dialog under `root`. Safe to call repeatedly:
 * patched dialogs are marked and skipped.
 */
/** True when the element's text contains CJK characters. */
export function hasChineseText(element: Element): boolean {
	return /[\u4e00-\u9fff]/.test(element.textContent ?? '');
}

export function patchExportDialog(
	doc: Document,
	labelsFor: (modal: Element) => ExportDialogLabels,
	hooks: ExportDialogHooks
): boolean {
	let patched = false;

	for (const modal of Array.from(doc.querySelectorAll<HTMLElement>('.modal'))) {
		if (modal.dataset[PATCHED_MARK]) continue;
		if (!isExportDialog(modal)) continue;

		modal.dataset[PATCHED_MARK] = '1';
		patched = true;

		// Follow the dialog's own language: it is Chinese here, so the inserted
		// row and the paper names must be Chinese too.
		const labels = labelsFor(modal);
		if (hasChineseText(modal)) localizePaperLabels(modal);

		const rows = Array.from(modal.querySelectorAll<HTMLElement>('.setting-item'));
		const titleRow = rows.find((row) => /将笔记名作为标题|use note name as title/i.test(rowName(row)));

		for (const row of rows) {
			if (shouldRemoveRow(rowName(row))) row.remove();
		}

		if (titleRow && titleRow.parentElement) insertSizeRow(doc, titleRow, labels, hooks);
		hookButtons(modal, hooks);
	}

	return patched;
}

function insertSizeRow(
	doc: Document,
	after: HTMLElement,
	labels: ExportDialogLabels,
	hooks: ExportDialogHooks
): void {
	const parent = after.parentElement;
	if (!parent || parent.querySelector('[data-isp-export-row="1"]')) return;

	const row = doc.createElement('div');
	row.className = 'setting-item';
	row.dataset[ROW_MARK] = '1';

	const info = doc.createElement('div');
	info.className = 'setting-item-info';
	const name = doc.createElement('div');
	name.className = 'setting-item-name';
	name.textContent = labels.rowName;
	const desc = doc.createElement('div');
	desc.className = 'setting-item-description';
	desc.textContent = labels.rowDesc;
	info.append(name, desc);

	const control = doc.createElement('div');
	control.className = 'setting-item-control';
	const select = doc.createElement('select');
	select.className = 'dropdown';
	for (const [value, text] of [
		['current', labels.current],
		['original', labels.original],
	] as const) {
		const option = doc.createElement('option');
		option.value = value;
		option.textContent = text;
		select.append(option);
	}
	select.value = 'current';
	select.addEventListener('change', () => {
		hooks.onMode(select.value === 'original' ? 'original' : 'current');
	});
	control.append(select);

	row.append(info, control);
	after.insertAdjacentElement('afterend', row);
}

const EXPORT_BUTTONS = ['导出', 'export'];
const CANCEL_BUTTONS = ['取消', 'cancel'];

/**
 * Listens in the capture phase on the dialog itself, so it runs before the
 * button's own handler — the export must already be prepared when Obsidian
 * starts rendering.
 */
function hookButtons(modal: HTMLElement, hooks: ExportDialogHooks): void {
	modal.addEventListener(
		'click',
		(event) => {
			const target = event.target as HTMLElement | null;
			const button = target?.closest('button');
			if (!button) return;
			const text = (button.textContent ?? '').trim().toLowerCase();
			if (EXPORT_BUTTONS.includes(text)) hooks.onExport(event);
			else if (CANCEL_BUTTONS.includes(text)) hooks.onCancel();
		},
		true
	);
}
