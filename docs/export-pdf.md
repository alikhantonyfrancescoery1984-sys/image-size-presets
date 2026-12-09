# PDF export: image size

Obsidian does not print the live note pane. When 导出为 PDF runs, it opens a
hidden window, renders the Markdown again with `MarkdownRenderer`, runs the
normal `MarkdownPostProcessor` chain, and calls `printToPDF` on that window.
The note file and the editor buffer are never modified.

That is why the plugin asks the question inside Obsidian's own export dialog and
answers it in the export-only DOM:

```
导出为 PDF
├── 将笔记名作为标题            [toggle]
├── 图片大小                    [当前大小 ▾]   ← inserted by the plugin
├── 页面尺寸                    [A4 ▾]         （Legal → 法律用纸 …）
├── 缩放百分比                  [────●────]
└── 导出 / 取消
```

The 横向打印 (landscape) and 页边距 (page margin) rows are still removed; the
other native controls are untouched.

## What the two answers do

| Answer | Effect |
| --- | --- |
| **当前大小** (default) | The hidden print DOM gets the same cap the note uses: `max-width: min(100%, selected width, note pane width)`, `max-height`, and `width: auto` when 统一宽度 is on. The PDF matches the note, including inline `\|width` rules when 统一宽度 is off. |
| **原图大小** | No plugin cap. Inline `\|width` values still apply, and `max-width: 100%` keeps oversized images inside the paper. |
| 取消 | No print DOM is created. The next dialog starts on 当前大小 again. |

Both answers are implemented as a scoped stylesheet placed in the throwaway
print document. Nothing is written to the note, so there is no backup, no
restore timer, and no 120-second window.

## How it hooks the export

`ExportGuard.install()` is called from `onload`. It installs:

1. `app.commands.executeCommandById` — the palette and most menu items.
2. The `workspace:export-pdf` command object (`callback` / `checkCallback`) —
   used when the caller already holds the command.
3. `Modal.prototype.open` — catches menu paths the command hooks miss.

The dialog is patched when it appears. When Obsidian renders the PDF,
`MarkdownPostProcessor` sees the export-only `.print` container and applies the
selected size there. The stylesheet selector is scoped to that container.

## Current-size semantics

- The selected preset is a maximum. A small image stays at its natural size; a
  tall image only reaches the cap if it is wide enough.
- The note pane's content width is an additional maximum, so a narrow pane
  exports exactly what is on screen.
- A4 paper is the final maximum. With default margins, a 640px image may be
  reduced to the printable width; that is the required paper boundary, not a
  failed preset.

## Verifying

```bash
npm run build
```

Then, in Obsidian, open a note with images, run 导出为 PDF, switch between
当前大小 and 原图大小, and inspect the image dimensions in the generated PDF
(not only the dialog). Use 160 / 400 / 640 / 不限, a wide image, a tall image,
a small image, two same-named images in different folders, and one image
referenced twice with different widths.
