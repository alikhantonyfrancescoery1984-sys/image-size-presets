import test from 'node:test';
import assert from 'node:assert/strict';

import { EXPORT_COMMAND_ID, isExportCommand } from '../src/export-command';
import { localizePaperLabels, shouldRemoveRow, translatePaperName } from '../src/export-dialog';

test('the export command is recognised by id', () => {
	assert.equal(isExportCommand(EXPORT_COMMAND_ID, undefined), true);
	assert.equal(isExportCommand('workspace:export-pdf', 'Whatever'), true);
});

test('the export command is recognised by a localized name', () => {
	assert.equal(isExportCommand('unknown:1', '导出为 PDF'), true);
	assert.equal(isExportCommand('unknown:2', 'Export to PDF'), true);
	assert.equal(isExportCommand('unknown:3', 'Export to PDF...'), true);
});

test('other commands are left alone', () => {
	assert.equal(isExportCommand('editor:toggle-bold', 'Toggle bold'), false);
	assert.equal(isExportCommand('workspace:export', 'Export'), false);
	assert.equal(isExportCommand('app:go-back', undefined), false);
	assert.equal(isExportCommand('workspace:export-pdf-other', undefined), false);
});

test('the three untranslated paper sizes map to Chinese', () => {
	assert.equal(translatePaperName('Legal'), '法律用纸');
	assert.equal(translatePaperName('Letter'), '信纸');
	assert.equal(translatePaperName('Tabloid'), '小报');
	assert.equal(translatePaperName('  Legal '), '法律用纸');
});

test('already-translated text is left alone', () => {
	assert.equal(translatePaperName('A4'), null);
	assert.equal(translatePaperName('纸'), null);
	assert.equal(translatePaperName(''), null);
	assert.equal(translatePaperName(null), null);
});

/** Minimal stand-in for the DOM pieces localizePaperLabels touches. */
function fakeRoot(entries: { text: string; childCount?: number }[]) {
	const elements = entries.map((entry) => ({
		children: new Array(entry.childCount ?? 0).fill({}),
		textContent: entry.text,
		dataset: {} as Record<string, string>,
	}));
	return { root: { querySelectorAll: () => elements } as unknown as ParentNode, elements };
}

test('labels inside the dialog are rewritten in place', () => {
	const { root, elements } = fakeRoot([{ text: 'A4' }, { text: 'Legal' }, { text: 'Tabloid' }]);
	assert.equal(localizePaperLabels(root), 2);
	assert.deepEqual(
		elements.map((el) => el.textContent),
		['A4', '法律用纸', '小报']
	);
});

test('elements with children are never touched, and a second pass is a no-op', () => {
	const { root, elements } = fakeRoot([{ text: 'Letter', childCount: 1 }, { text: 'Letter' }]);
	assert.equal(localizePaperLabels(root), 1);
	assert.equal(elements[0].textContent, 'Letter', 'leaf-only replacement');
	assert.equal(elements[1].textContent, '信纸');
	assert.equal(localizePaperLabels(root), 0, 'marked elements are skipped');
});

test('only the printing rows are marked for removal', () => {
	assert.equal(shouldRemoveRow('横向打印'), true);
	assert.equal(shouldRemoveRow('Landscape printing'), true);
	assert.equal(shouldRemoveRow('页边距'), true);
	assert.equal(shouldRemoveRow('Page margin'), true);
	assert.equal(shouldRemoveRow('将笔记名作为标题'), false);
	assert.equal(shouldRemoveRow('缩放百分比'), false);
	assert.equal(shouldRemoveRow(null), false);
});
