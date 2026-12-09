# 图片大小预设 (Image Size Presets)

一次点击，给**一篇笔记**、**一个文件夹**或**整个库**设定图片显示大小。不用写 CSS，也不用一张张拖动角点。现在同一套大小还能带进 **PDF 导出**：选择 **当前大小** 或 **原图大小**。

Obsidian 默认按原始分辨率显示图片，一张 2940px 宽的截图会占满编辑区。每贴一张都拖一次，时间久了很烦。这个插件把这件事变成两次点击。

![Obsidian](https://img.shields.io/badge/Obsidian-1.5.1%2B-6C5CE7) ![license](https://img.shields.io/badge/license-MIT-blue) ![release](https://img.shields.io/github/v/release/alikhantonyfrancescoery1984-sys/image-size-presets)

**[安装](#安装)** · [English](README.md)

<img src="docs/screenshot-stack.png" width="620">

## 安装

还没进官方插件目录，有两种装法。

### BRAT（推荐，能自动更新）

1. 安装并启用 [BRAT](https://github.com/TfTHacker/obsidian42-brat)。
2. 命令面板执行 **BRAT: Add a beta plugin for testing**。
3. 填入 `alikhantonyfrancescoery1984-sys/image-size-presets`，确认。
4. 到 **设置 → 第三方插件** 里启用「图片大小预设」。

BRAT 会在 Obsidian 启动时检查更新，以后新版本自动到位。

### 手动下载

1. 打开[最新 Release](https://github.com/alikhantonyfrancescoery1984-sys/image-size-presets/releases/latest)。
2. 下载 `main.js`、`manifest.json`、`styles.css` 三个文件。
3. 在 `你的库/.obsidian/plugins/image-size-presets/` 下放进去。
4. `Cmd/Ctrl+R` 重载 Obsidian，再到 **设置 → 第三方插件** 启用。

需要 Obsidian **1.5.1** 或更新版本，不需要装别的插件。

### 从源码构建

```bash
git clone https://github.com/alikhantonyfrancescoery1984-sys/image-size-presets.git
cd image-size-presets
npm install
npm run build
cp main.js manifest.json styles.css "/你的库/.obsidian/plugins/image-size-presets/"
```


## 怎么用

点左侧边栏的图片图标（或命令面板执行 **图片大小：打开图片大小面板**）：

- **作用范围**：本笔记 / 本文件夹 / 全部笔记
- **大小**：极小 160 · 小 240 · 中 400 · 大 640 · 特大 900 · 不限
- **对齐**：左 / 居中 / 右 / 跟随默认
- **PDF 导出**：在 Obsidian 原生「导出为 PDF」弹窗里选择 **当前大小** 或 **原图大小**
- **状态行**：告诉你当前实际生效的值，以及它来自哪一层

选一个，面板自动关，立刻生效。

## 选定的大小会压过图片自带宽度

默认情况下，预设会**覆盖图片自带的 `|300` 宽度**。这是它"灵敏"的关键：240 → 400 → 640 之间切换时，笔记里每张超宽的图都会立刻跟着变。

同时保留两个性质：

- **小图不会被放大。** 图片先按原始宽度渲染，再套上限——160px 的图标不管选哪档都还是 160px。
- **不往笔记正文里写东西。** 尺寸存在 frontmatter（`image-width: 400`）和插件设置里，永远不改图片嵌入语法。

如果你更想保留手调的宽度，去插件设置里关掉 **统一宽度**。那时图片只在自己超过上限时才缩小，`|300` 照旧优先。

## 优先级

1. **本笔记** —— frontmatter 里的 `image-width: 400`（填 `none` 表示不限制），可在「属性」面板里改。
2. **本文件夹** —— 存在插件设置里；子文件夹取最精确的那条（`AI learning/sub` 优先于 `AI learning`）。
3. **全局默认** —— 560px。

对齐用同一套优先级，frontmatter 键是 `image-align`。

## PDF 导出大小

Obsidian 原生「导出为 PDF」弹窗会多一行 **图片大小**：

| 选项 | PDF 里的效果 |
| --- | --- |
| **当前大小**（默认） | 按每张图在笔记里实际生效的宽度导出：笔记/文件夹/全局上限、笔记窗格内容宽度；关闭「统一宽度」时还会保留图片自带的 `\|宽度`。 |
| **原图大小** | 取消插件施加的上限，保留图片自带的 `\|宽度`，只用纸张可打印区域做最后约束。 |

能覆盖的情况：

- **160 / 400 / 640 / 不限** 六档预设。
- 每次导出都能在 **当前大小** 与 **原图大小** 之间切换。
- 横图、竖图、小图；小图不会被放大。
- WikiLink 嵌入（`![[image.png|400]]`）和标准 Markdown 图片（`![](image.png)`）。
- 同一张图片多次引用、每次写不同宽度。
- 不同路径下的同名图片。
- 连续两次导出、取消导出、保存失败：每次导出都从 **当前大小** 重新开始，不残留状态。

**不会改写笔记正文或图片文件。** Obsidian 导出时会把 Markdown 重新渲染到一个隐藏窗口；插件只给那个窗口注入一段作用域样式。详见 [docs/export-pdf.md](docs/export-pdf.md)。

**纸张仍是最后一道上限。** 1200px 的图在 A4 上即使选「原图大小」也会缩到可打印宽度；640px 预设也可能被页边距再缩一点。需要完整像素宽度时，请换更大纸张或减小页边距。

## 设置页

| 设置 | 默认 | 说明 |
| --- | --- | --- |
| 统一宽度（忽略图片自带的 `\|宽度`） | 开 | 选定的大小对每张图都生效；关掉后只在自己超过上限时缩小 |
| 默认最大宽度 | 560 | 没单独设置过的笔记用它。`0` = 不限制 |
| 默认最大高度 | 0 | 可选的竖长图上限。**高度会先于宽度生效，导致你选的宽度看起来不准，建议保持 0** |
| 默认对齐 | 跟随默认 | 兜底对齐方式 |
| 文件夹规则 | 空 | 选「本文件夹」时自动添加，可删除 |

## 它管不到的地方

- **Canvas 和 Excalidraw** 里的图片 —— 它们不是 Markdown 视图里的 `<img>`。
- **Pandoc / Word 导出** —— 导出读的是 Markdown 里写的宽度，不是屏幕上的显示效果。PDF 导出已通过上面的弹窗支持。

## 实现方式

`styles.css` 里两条规则：

```css
.markdown-preview-view img, .markdown-reading-view img,
.markdown-rendered img, .markdown-source-view.is-live-preview img {
	max-width: min(100%, var(--isp-width, 100%));
	max-height: var(--isp-height, none);
}

.isp-force img { width: auto !important; }
```

每次打开文件、布局变化、元数据变化时，插件为每个 Markdown 窗格算出宽度、对齐和覆盖开关，把 `--isp-width` / `--isp-height` 和对应 class 写到该窗格容器上。不注入运行时 `<style>`，所以弹出窗口表现一致。

三个细节是为了不让图片闪烁或漏设：

- 点预设时**立刻**把新值画上去，稍后再校准，面板手感不发飘
- Obsidian 重建元数据缓存时 `getFileCache()` 返回 `null`，此时**不动**并稍后重试，而不是回退到默认宽度把每张图都改一遍
- 算出的状态会和上次应用的比对，没变化就完全不碰 DOM（打字时每次按键都会触发元数据事件）

PDF 导出不走当前窗格：Obsidian 会把 Markdown 重新渲染到隐藏窗口，再调用 `printToPDF`。插件注册 `MarkdownPostProcessor`，识别该窗口里的 `.print` 容器，注入带所选上限的 scoped 样式。全程不写笔记，也没有恢复定时器。

## 开发

```bash
npm install
npm run dev         # esbuild 监听
npm run build       # tsc 类型检查 + 生产打包
npm test            # node:test：解析、渲染模型、窗格状态、CSS 契约
npm run test:layout # 无头 Chrome，量真实像素宽度
npm run preview     # 重新生成 docs/screenshot-stack.png
npm run lint        # eslint + eslint-plugin-obsidianmd
```

`main.js` 是构建产物，不入库；由 Release 附带。

## 已知限制

- 设置项还没接入 Obsidian 1.13+ 的设置搜索（尚未采用声明式 `getSettingDefinitions()` API）。
- 文件夹规则按路径前缀匹配，不支持 glob。
- 最大高度设成大于 0 时，竖长图片会先撞高度，导致宽度不准。
- **当前大小** = 你看到的尺寸：窗格很窄时，PDF 会比预设更窄。预设是上限，不是强制放大。
- A4 纸张和页边距是最后上限；640px 预设可能只到可打印宽度。需要完整像素宽度时，请换更大纸张或减小页边距。
- PDF 导出由 Obsidian 桌面端提供；插件只在该弹窗存在时添加「图片大小」行。

## 许可证

MIT
