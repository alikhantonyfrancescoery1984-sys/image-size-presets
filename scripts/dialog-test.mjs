import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import esbuild from 'esbuild';

/**
 * Browser test for the export-dialog patch.
 *
 * Builds a fake Obsidian "Export to PDF" dialog, runs the real
 * `patchExportDialog` against it in headless Chrome, and checks the result:
 * rows removed, image-size row inserted in the right place, paper names
 * translated, the two callbacks wired.
 *
 *   node scripts/dialog-test.mjs
 */

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const built = await esbuild.build({
	entryPoints: [join(process.cwd(), 'src/export-dialog.ts')],
	bundle: true,
	format: 'iife',
	globalName: 'ISPDialog',
	write: false,
	target: 'chrome120',
});
const code = built.outputFiles[0].text;

const fixture = `<!doctype html>
<html><head><meta charset="utf-8">
<style>
  body { font: 14px system-ui; margin: 0; padding: 20px; }
  .setting-item { display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #ddd; }
</style></head>
<body>
<pre id="out" style="display:none"></pre>
<div class="modal-container">
  <div class="modal">
    <div class="modal-content">
      <div class="setting-item"><div class="setting-item-info"><div class="setting-item-name">将笔记名作为标题</div></div><div class="setting-item-control"><input type="checkbox" checked></div></div>
      <div class="setting-item"><div class="setting-item-info"><div class="setting-item-name">页面尺寸</div></div><div class="setting-item-control"><select><option>A3</option><option selected>A4</option><option>A5</option><option>Legal</option><option>Letter</option><option>Tabloid</option></select></div></div>
      <div class="setting-item"><div class="setting-item-info"><div class="setting-item-name">横向打印</div></div><div class="setting-item-control"><input type="checkbox"></div></div>
      <div class="setting-item"><div class="setting-item-info"><div class="setting-item-name">页边距</div></div><div class="setting-item-control"><select><option>默认</option><option>无</option></select></div></div>
      <div class="setting-item"><div class="setting-item-info"><div class="setting-item-name">缩放百分比</div></div><div class="setting-item-control"><input type="range" value="100"></div></div>
    </div>
    <div class="modal-button-container"><button>导出</button><button>取消</button></div>
  </div>
</div>
<script>${code}</script>
<script>
  const events = [];
  // The labels follow the dialog's own language.
  const labels = (modal) => ISPDialog.hasChineseText(modal)
    ? { rowName: '图片大小', rowDesc: '导出后的图片用哪种大小', current: '当前大小', original: '原图大小' }
    : { rowName: 'Image size', rowDesc: 'Which size the exported images should use', current: 'Current size', original: 'Original size' };
  const hooks = { onMode: (m) => events.push('mode:' + m), onExport: () => events.push('export'), onCancel: () => events.push('cancel') };

  const first = ISPDialog.patchExportDialog(document, labels, hooks);
  const second = ISPDialog.patchExportDialog(document, labels, hooks);

  const rows = [...document.querySelectorAll('.modal .setting-item')]
    .map((row) => row.querySelector('.setting-item-name')?.textContent ?? '');
  const sizeRow = [...document.querySelectorAll('.setting-item')]
    .find((row) => row.querySelector('.setting-item-name')?.textContent === '图片大小');
  const previous = sizeRow?.previousElementSibling?.querySelector('.setting-item-name')?.textContent ?? '';
  const options = [...document.querySelectorAll('.modal option')].map((o) => o.textContent);

  const select = sizeRow.querySelector('select');
  select.value = 'original';
  select.dispatchEvent(new Event('change'));
  [...document.querySelectorAll('button')].find((b) => b.textContent === '导出').click();
  [...document.querySelectorAll('button')].find((b) => b.textContent === '取消').click();

  document.getElementById('out').textContent = JSON.stringify({
    first, second, rows, previous, options, events,
  });
</script>
</body></html>`;

const dir = mkdtempSync(join(tmpdir(), 'isp-dialog-'));
let dom;
try {
	const file = join(dir, 'dialog.html');
	writeFileSync(file, fixture);
	dom = execFileSync(
		CHROME,
		[
			'--headless=new',
			'--disable-gpu',
			'--no-sandbox',
			'--virtual-time-budget=3000',
			'--dump-dom',
			`file://${file}`,
		],
		{ encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
	);
} finally {
	rmSync(dir, { recursive: true, force: true });
}

const decode = (text) =>
	text
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&amp;/g, '&');

const match = dom.match(/<pre id="out"[^>]*>([\s\S]*?)<\/pre>/);
if (!match) {
	console.error('could not read the result from the rendered page');
	process.exit(1);
}
const result = JSON.parse(decode(match[1]));
void readFileSync;

let failures = 0;
const check = (label, condition, detail = '') => {
	if (!condition) failures += 1;
	console.log(`${condition ? '✔' : '✘'} ${label}${condition ? '' : ` (${detail})`}`);
};

check('patch applies the first time', result.first === true);
check('patch is idempotent', result.second === false);
check(
	'printing rows are gone',
	!result.rows.includes('横向打印') && !result.rows.includes('页边距'),
	result.rows.join(' / ')
);
check(
	'image-size row sits directly under the title row',
	result.previous === '将笔记名作为标题',
	`previous was "${result.previous}"`
);
check(
	'rows read title → image size → page size → zoom',
	JSON.stringify(result.rows) === JSON.stringify(['将笔记名作为标题', '图片大小', '页面尺寸', '缩放百分比']),
	result.rows.join(' / ')
);
check(
	'paper sizes are translated',
	['法律用纸', '信纸', '小报'].every((name) => result.options.includes(name)) &&
		!['Legal', 'Letter', 'Tabloid'].some((name) => result.options.includes(name)),
	result.options.join(' / ')
);
check('the inserted row follows the dialog language', result.rows.includes('图片大小'), result.rows.join(' / '));
check('choosing original fires onMode', result.events[0] === 'mode:original', result.events.join(' / '));
check('export fires onExport before the app handles it', result.events[1] === 'export', result.events.join(' / '));
check('cancel fires onCancel', result.events[2] === 'cancel', result.events.join(' / '));

console.log(failures === 0 ? '\nDIALOG OK' : `\n${failures} DIALOG FAILURES`);
process.exit(failures === 0 ? 0 : 1);
