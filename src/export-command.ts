/**
 * Pure helpers for the PDF export hook. Kept free of runtime imports so the
 * node test suite can cover them without the Obsidian runtime.
 */

/** The command behind "Export to PDF" in the file menu. */
export const EXPORT_COMMAND_ID = 'workspace:export-pdf';

/**
 * Words that mean "export" in the UI languages Obsidian ships. The command name
 * is already localized, so matching only on English would fail for most users.
 */
const EXPORT_WORDS = ['export', '导出', '匯出', '导出为', 'エクスポート', 'exportieren', 'exporter', 'экспорт'];

/**
 * True for the export command. The id is checked first; the localized name is
 * a fallback so a renamed command in a future build still matches.
 */
export function isExportCommand(id: string, name: string | undefined): boolean {
	if (id === EXPORT_COMMAND_ID) return true;
	if (!name) return false;
	const lower = name.toLowerCase();
	if (!lower.includes('pdf')) return false;
	return EXPORT_WORDS.some((word) => lower.includes(word));
}
