/**
 * Locale matching without any Obsidian import, so the node tests can cover it.
 */

/** True for zh, zh-CN, zh_CN, zh-TW … */
export function isChineseLocale(value: string | null | undefined): boolean {
	if (!value) return false;
	const lang = value.trim().toLowerCase();
	return lang === 'zh' || lang.startsWith('zh-') || lang.startsWith('zh_');
}
