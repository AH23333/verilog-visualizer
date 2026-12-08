/**
 * 主题 token 管线（批次 A-1／#202）：桌面壳颜色的**单一真源**。
 *
 * 为什么住 TS 而不是 CSS：Monaco 的 defineTheme 吃 JS 值、读不到 CSS 变量——壳层 CSS、
 * 组件内联样式、Monaco 主题三处若各写各的色值必然漂（R364 起 Monaco 双主题就与 ide.css
 * 令牌表不同源，本文件收编）。一处定义、两处消费：
 *   ① buildThemeCss() → installThemeTokens() 注入 <style>，产出 :root 的 --vv-* 语义令牌
 *      ＋ html[data-ide-theme='light'] 覆写 ＋ --ide-* 旧名别名层（迁移两步走：旧样式表
 *      照用 --ide-*，别名指向 --vv-*，硬编码色逐个替换时再直接吃 --vv-*）；
 *   ② monacoThemeData(mode) → IdeShell 的 defineTheme('vv-dark'/'vv-light') 消费同一批值。
 *
 * 档位机制不变：主人＝IdeShell（localStorage 'vvh.ide.theme'＋documentElement.dataset.ideTheme），
 * app.html 先行脚本在 React 装载前挂档位＋底色（⛔ 白闪）——本文件 ⛔ 改那颗键名与属性名。
 *
 * ⚠ 值纪律：本表**只准搬家不准改设计**——每个值都等于迁移前 ide.css/IdeShell 的现读实值
 *   （Dark Modern／Light Modern 对表照旧）；两档同值的令牌（如 --vv-fg-linenum）是现状如此，
 *   ⛔ 顺手"修正"成两档异值。
 */

export type ThemeMode = 'dark' | 'light';

/** B74：档位（第三套主题＝'hcDark' 覆写层；'system'＝跟随系统——解析成 ThemeMode 由消费侧做）。 */
export type ThemeId = ThemeMode | 'hcDark';

/** B74：深色高对比覆写层（VS Code Dark High Contrast 手感——只列**与 dark 异值**的令牌，
 *  其余回落 dark〔⛔ 整套抄一遍＝改 dark 忘 hcDark 的漂移面〕）。对比度实测钉在 themeB74.test：
 *  正文族 ≥4.5、边框 ≥3（WCAG 相对亮度公式）。 */
export const HC_DARK_OVERRIDES: Readonly<Partial<Record<TokenName, string>>> = {
  '--vv-bg-chrome': '#000000',
  '--vv-fg-chrome': '#ffffff',
  '--vv-fg-chrome-muted': '#c0c0c0',
  '--vv-fg-chrome-inactive': '#a0a0a0',
  '--vv-bg-editor': '#000000',
  '--vv-fg-editor': '#ffffff',
  '--vv-fg-editor-muted': '#c0c0c0',
  '--vv-link': '#6ab8ff',
  '--vv-border': '#6f6f6f',
  '--vv-border-strong': '#9f9f9f',
  '--vv-bg-input': '#000000',
  '--vv-bg-menu': '#000000',
  '--vv-border-menu': '#9f9f9f',
  '--vv-bg-tab-active': '#000000',
  '--vv-bg-tab-inactive': '#000000',
  '--vv-error': '#f48771',
  '--vv-warning': '#ffd602',
  '--vv-fg-linenum': '#a0a0a0',
  '--vv-editor-selection': '#0a5ebd',
  '--vv-scrollbar-slider': '#6f6f6f',
  '--vv-bg-warning-banner': '#b8860b',
};

/** 令牌解析（hcDark＝覆写优先、回落 dark）。 */
export function tokenValue(name: TokenName, mode: ThemeId): string {
  if (mode === 'hcDark') return HC_DARK_OVERRIDES[name] ?? THEME_TOKENS[name].dark;
  return THEME_TOKENS[name][mode];
}

/** 语义令牌值表：名 → 两档实值。新增消费点一律吃 --vv-* 名；--ide-* 只作别名层存活。 */
export const THEME_TOKENS = {
  /* chrome 面（标题栏/活动栏/状态栏/tab 条） */
  '--vv-bg-chrome': { dark: '#181818', light: '#f8f8f8' },
  '--vv-fg-chrome': { dark: '#cccccc', light: '#3b3b3b' },
  '--vv-fg-chrome-muted': { dark: '#9d9d9d', light: '#616161' },
  '--vv-fg-chrome-inactive': { dark: '#868686', light: '#868686' },
  /* 编辑器与内容面 */
  '--vv-bg-editor': { dark: '#1f1f1f', light: '#ffffff' },
  '--vv-fg-editor': { dark: '#cccccc', light: '#3b3b3b' },
  '--vv-fg-editor-muted': { dark: '#9d9d9d', light: '#616161' },
  /* 强调与链接 */
  '--vv-accent': { dark: '#0078d4', light: '#005fb8' },
  '--vv-fg-on-accent': { dark: '#ffffff', light: '#ffffff' },
  '--vv-link': { dark: '#4daafc', light: '#005fb8' },
  /* R497 P0-4（wb34）：链接 hover 档——ide.css:1080 影子令牌 --ide-link-hover 的真源。
   * dark＝原兜底 #7cc4ff 搬家（现读实值）；light＝hover 加深蓝（对表 --vv-bg-button-hover
   * light #0258a8 同族）。 */
  '--vv-link-hover': { dark: '#7cc4ff', light: '#0258a8' },
  /* 边与分隔 */
  '--vv-border': { dark: '#2b2b2b', light: '#e5e5e5' },
  '--vv-border-strong': { dark: '#454545', light: '#cecece' },
  /* 列表（侧栏树/菜单行） */
  '--vv-bg-list-hover': { dark: '#2a2d2e', light: '#e8e8e8' },
  '--vv-bg-list-active': { dark: '#04395e', light: '#cfe4fb' },
  '--vv-bg-list-inactive-sel': { dark: '#37373d', light: '#e4e6f1' },
  /* 输入/菜单浮层 */
  '--vv-bg-input': { dark: '#313131', light: '#ffffff' },
  '--vv-bg-menu': { dark: '#1f1f1f', light: '#ffffff' },
  '--vv-border-menu': { dark: '#454545', light: '#cecece' },
  '--vv-bg-menu-selected': { dark: '#0078d4', light: '#005fb8' },
  '--vv-fg-on-menu-selected': { dark: '#ffffff', light: '#ffffff' },
  /* tab */
  '--vv-bg-tab-active': { dark: '#1f1f1f', light: '#ffffff' },
  '--vv-bg-tab-inactive': { dark: '#181818', light: '#f8f8f8' },
  '--vv-accent-tab-top': { dark: '#0078d4', light: '#005fb8' },
  /* 状态与浮层 */
  '--vv-bg-close-hover': { dark: '#c42b1c', light: '#c42b1c' },
  '--vv-error': { dark: '#f14c4c', light: '#c42b1c' },
  '--vv-warning': { dark: '#cca700', light: '#bf8803' },
  '--vv-shadow': { dark: '0 4px 16px rgba(0, 0, 0, 0.5)', light: '0 4px 16px rgba(0, 0, 0, 0.16)' },
  /* R500（35§3）：浅底阴影减淡——两档同 0.45 是「现状带过去」不是有意统一（--vv-shadow 同排早分了档） */
  '--vv-shadow-palette': { dark: '0 8px 24px rgba(0, 0, 0, 0.45)', light: '0 8px 24px rgba(0, 0, 0, 0.18)' },
  /* Monaco 编辑器面（原 IdeShell 内联值收编；--vv-fg-editor 复用为行号激活色） */
  '--vv-fg-linenum': { dark: '#6e7681', light: '#6e7681' },
  '--vv-editor-selection': { dark: '#264f78', light: '#add6ff' },
  /* 体验走查卷五 U1：Peek/Rename 命中高亮底——消费面旧形 var(--vscode-…,深色半透兜底)，在册后两档随动。 */
  '--vv-bg-find-match': { dark: 'rgba(234,146,0,.4)', light: 'rgba(255,180,0,.35)' },
  /* 体验轨卷五 U2/F11：画布 hard 红条底（防复发尺咬出的缺表洞——⛔ 深色兜底进浅色壳）。 */
  '--vv-bg-error-banner': { dark: 'rgba(140,30,45,0.94)', light: 'rgba(255,225,225,0.97)' },
  /* AI 面板（原 AIPanel 内联值收编）——R500（35§3）：两档同橙 on 白底 ≈1.98 看不清
   * （HITL 审批强调色）；light 收口深琥珀 #b45309（5.03:1），dark 原橙 ⛔ 动（深底上本就够） */
  '--vv-fg-ai-approval': { dark: '#f0a35e', light: '#b45309' },
  '--vv-diff-add-bg': { dark: 'rgba(46, 160, 67, 0.18)', light: 'rgba(46, 160, 67, 0.18)' },
  '--vv-diff-del-bg': { dark: 'rgba(248, 81, 73, 0.15)', light: 'rgba(248, 81, 73, 0.15)' },
  /* B74：别域消费面收编（--vscode-* 别名层的真值出处——值＝VS Code Dark/Light Modern 对表） */
  '--vv-bg-button-hover': { dark: '#1177bb', light: '#0258a8' },
  '--vv-fg-success': { dark: '#73c991', light: '#1a7f37' },
  /* R497 I-1（wb41）：告警横幅改自洽对——旧值拿 --vv-warning 同族色当横幅底（light 同色
   * 1.00:1 字不可见；dark 1.84 / hcDark 2.30 同 FAIL）。editorWarning.foreground 的语义底
   * 是编辑器面，⛔ 再配横幅底。横幅底收编 0.95 橙实底（消费点原兜底），字色单列
   * --vv-fg-on-warning-banner（R803：橙底白字仅 3.47:1，11px 正文不达 4.5；改深墨字后 ≥5）。 */
  '--vv-bg-warning-banner': { dark: 'rgba(217, 119, 6, 0.95)', light: 'rgba(217, 119, 6, 0.95)' },
  '--vv-fg-on-warning-banner': { dark: '#1f1f1f', light: '#1f1f1f' },
  '--vv-scrollbar-slider': { dark: '#4e4e4e', light: '#c4c4c4' },
  '--vv-git-add': { dark: '#81b88b', light: '#1a7f37' },
  '--vv-git-mod': { dark: '#e2c08d', light: '#9a6700' },
  '--vv-git-del': { dark: '#c74e39', light: '#cf222e' },
  /* B74：widget-shadow 的**颜色**面（--vscode-widget-shadow 消费面是色值〔"0 6px 18px var(...)"〕——
   *  ⛔ 映射到 --vv-shadow 整条阴影串＝非法 CSS）。 */
  '--vv-shadow-color': { dark: 'rgba(0, 0, 0, 0.5)', light: 'rgba(0, 0, 0, 0.16)' },
} as const;

export type TokenName = keyof typeof THEME_TOKENS;

/** 旧名别名层：ide.css 与存量内联样式照用 --ide-*（迁移第一步＝指向新 token，⛔ 一次改崩样式）。 */
export const LEGACY_ALIASES: Readonly<Record<string, TokenName>> = {
  '--ide-chrome': '--vv-bg-chrome',
  '--ide-chrome-fg': '--vv-fg-chrome',
  '--ide-chrome-muted': '--vv-fg-chrome-muted',
  '--ide-chrome-inactive': '--vv-fg-chrome-inactive',
  '--ide-editor': '--vv-bg-editor',
  '--ide-editor-fg': '--vv-fg-editor',
  '--ide-editor-muted': '--vv-fg-editor-muted',
  '--ide-accent': '--vv-accent',
  '--ide-accent-fg': '--vv-fg-on-accent',
  '--ide-link': '--vv-link',
  '--ide-border': '--vv-border',
  '--ide-border-strong': '--vv-border-strong',
  '--ide-list-hover': '--vv-bg-list-hover',
  '--ide-list-active': '--vv-bg-list-active',
  '--ide-list-inactive-sel': '--vv-bg-list-inactive-sel',
  '--ide-input': '--vv-bg-input',
  '--ide-menu': '--vv-bg-menu',
  '--ide-menu-border': '--vv-border-menu',
  '--ide-menu-selected': '--vv-bg-menu-selected',
  '--ide-menu-selected-fg': '--vv-fg-on-menu-selected',
  '--ide-tab-active': '--vv-bg-tab-active',
  '--ide-tab-inactive': '--vv-bg-tab-inactive',
  '--ide-tab-active-top': '--vv-accent-tab-top',
  '--ide-close-hover': '--vv-bg-close-hover',
  '--ide-error': '--vv-error',
  '--ide-warning': '--vv-warning',
  '--ide-shadow': '--vv-shadow',
  /* R497 P0-4（wb34）追记：影子令牌收编——下面五颗 ide.css 有引用（var(--ide-*)）却从未
   * 在本层定义＝永远吃 ide.css 硬编码深色兜底，Light/hcDark 档出不可读控件。逐颗指向
   * 语义最近族：status-hover→列表 hover（VS Code statusBarItem.hoverBackground 同值）；
   * chrome-border→控件边（下拉/钮边在 chrome 面上，取 border-strong 保两档可见）；
   * panel-bg→菜单浮层面（select option 弹层/空态条）；link-hover→新令牌 --vv-link-hover
   * （见上）；fg-dim→chrome-muted（占位/空态灰）。 */
  '--ide-status-hover': '--vv-bg-list-hover',
  '--ide-chrome-border': '--vv-border-strong',
  '--ide-panel-bg': '--vv-bg-menu',
  '--ide-link-hover': '--vv-link-hover',
  '--ide-fg-dim': '--vv-fg-chrome-muted',
};

/** B74：--vscode-* 别名层——canvas（index.css 全量 var(--vscode-*) 消费）、ide.css 的 git 装饰、
 *  CanvasApp 内联兜底那批：桌面壳此前 --vscode-* **未定义**＝永远吃深色硬编码兜底（一处亮一处暗的
 *  正主）。这里把消费面映射到 --vv-*（注入点＝installThemeTokens 的 IDE 壳；独立页 doc/index 没这颗
 *  脚本＝照旧吃各自兜底〔⛔ 误喂〕）。 */
export const VSCODE_ALIASES: Readonly<Record<string, TokenName>> = {
  '--vscode-editor-background': '--vv-bg-editor',
  '--vscode-editorWidget-background': '--vv-bg-menu',
  '--vscode-sideBar-background': '--vv-bg-chrome',
  '--vscode-foreground': '--vv-fg-chrome',
  '--vscode-descriptionForeground': '--vv-fg-chrome-muted',
  '--vscode-disabledForeground': '--vv-fg-chrome-inactive',
  '--vscode-widget-border': '--vv-border',
  '--vscode-panel-border': '--vv-border',
  '--vscode-focusBorder': '--vv-accent',
  '--vscode-button-background': '--vv-accent',
  '--vscode-button-foreground': '--vv-fg-on-accent',
  '--vscode-button-hoverBackground': '--vv-bg-button-hover',
  '--vscode-button-secondaryBackground': '--vv-bg-list-inactive-sel',
  '--vscode-list-hoverBackground': '--vv-bg-list-hover',
  // 体验轨接管批：防复发尺咬出的三颗缺表洞（笔误那颗走消费面改形，这里补真名三颗）。
  '--vscode-list-inactiveSelectionBackground': '--vv-bg-list-inactive-sel',
  '--vscode-menu-border': '--vv-border',
  '--vscode-textBlockQuote-background': '--vv-bg-list-hover',
  '--vscode-menu-background': '--vv-bg-menu',
  '--vscode-menu-selectionBackground': '--vv-bg-menu-selected',
  '--vscode-dropdown-background': '--vv-bg-input',
  '--vscode-dropdown-foreground': '--vv-fg-editor',
  '--vscode-dropdown-border': '--vv-border',
  '--vscode-input-background': '--vv-bg-input',
  '--vscode-input-border': '--vv-border',
  '--vscode-statusBar-background': '--vv-bg-chrome',
  '--vscode-scrollbarSlider-background': '--vv-scrollbar-slider',
  '--vscode-widget-shadow': '--vv-shadow-color',
  '--vscode-errorForeground': '--vv-error',
  '--vscode-editorError-foreground': '--vv-error',
  '--vscode-testing-iconPassed': '--vv-fg-success',
  '--vscode-editorWarning-foreground': '--vv-warning',
  '--vscode-editorWarning-background': '--vv-bg-warning-banner',
  '--vscode-editorInfo-foreground': '--vv-link',
  '--vscode-gitDecoration-addedResourceForeground': '--vv-git-add',
  '--vscode-gitDecoration-modifiedResourceForeground': '--vv-git-mod',
  '--vscode-gitDecoration-deletedResourceForeground': '--vv-git-del',
  /* R497 P0-4（wb34）追记：源文件运行图钉（ide.css:642）——原兜底 #89d185＝绿族 →
   * --vv-fg-success（light #1a7f37 同为 VS Code 浅色绿）。 */
  '--vscode-icon-startForeground': '--vv-fg-success',
  /* 体验走查卷五 U1 批扫对账（消费面 `var(--vscode-*, 深色兜底)` 全量比别名表——缺表项在浅色壳
   *  即白底白字/深底深字：SettingsPanel 正文族首当其冲）。补全在册＝两档随动；
   *  ⛔ 再留缺表洞（同款雷由 themeVscodeAliasParity 尺钉死，见 tests/unit）。 */
  '--vscode-editor-foreground': '--vv-fg-editor',
  '--vscode-input-foreground': '--vv-fg-editor',
  '--vscode-textLink-foreground': '--vv-link',
  '--vscode-list-activeSelectionBackground': '--vv-bg-list-active',
  '--vscode-list-activeSelectionForeground': '--vv-fg-chrome',
  '--vscode-button-secondaryForeground': '--vv-fg-chrome',
  '--vscode-editor-findMatchHighlightBackground': '--vv-bg-find-match',
  '--vscode-inputValidation-warningBackground': '--vv-bg-warning-banner',
  '--vscode-charts-green': '--vv-fg-success',
  '--vscode-settings-modifiedItemIndicator': '--vv-accent',
  '--vscode-editorInfo-background': '--vv-editor-selection',
  '--vscode-inputValidation-errorBackground': '--vv-bg-error-banner',
};

/** 产出整套令牌层的 CSS 文本（纯函数——测试可直咬，⛔ 依赖 DOM）。
 *  B74：hcDark 块（覆写层——回落 :root 的 dark 全量）；--vscode-* 别名块（指向 --vv-*，两档随动）。 */
export function buildThemeCss(): string {
  const names = Object.keys(THEME_TOKENS) as TokenName[];
  const line = (mode: ThemeId) => (n: TokenName) => `  ${n}: ${tokenValue(n, mode)};`;
  const block = (mode: ThemeId) => names.map(line(mode)).join('\n');
  const legacy = Object.entries(LEGACY_ALIASES)
    .map(([name, token]) => `  ${name}: var(${token});`)
    .join('\n');
  const vscode = Object.entries(VSCODE_ALIASES)
    .map(([name, token]) => `  ${name}: var(${token});`)
    .join('\n');
  return [
    ':root {',
    '  color-scheme: dark;',
    block('dark'),
    '}',
    "html[data-ide-theme='light'] {",
    '  color-scheme: light;',
    block('light'),
    '}',
    "html[data-ide-theme='hcDark'] {",
    '  color-scheme: dark;',
    block('hcDark'),
    '}',
    ':root {',
    legacy,
    vscode,
    '}',
  ].join('\n');
}

const STYLE_ID = 'vv-theme-tokens';

/** 装载点＝main.tsx 模块顶层（React 渲染前同步跑；app.html 先行脚本已把底色挂上，⛔ 白闪）。 */
export function installThemeTokens(): void {
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = buildThemeCss();
  document.head.appendChild(el);
}

/* ── Monaco 侧消费（同一批值，⛔ 第二套手写色） ───────────────────────────────────── */

/** 结构对齐 monaco.editor.IStandaloneThemeData 的消费面（⛔ 为类型 import monaco 本体）。 */
export type MonacoThemeData = {
  base: 'vs' | 'vs-dark';
  inherit: true;
  rules: { token: string; foreground: string }[];
  colors: Record<string, string>;
};

/** 语法高亮四色（原 IdeShell 内联值收编——Monaco 独占消费者，仍归一处）。
 *  B74：hcDark 一套（VS Code Dark High Contrast 语法族手感——明度整体抬档）。 */
const MONACO_SYNTAX_RULES: Readonly<Record<ThemeId, { token: string; foreground: string }[]>> = {
  dark: [
    { token: 'comment', foreground: '6A9955' },
    { token: 'keyword', foreground: '569CD6' },
    { token: 'number', foreground: 'B5CEA8' },
    { token: 'string', foreground: 'CE9178' },
  ],
  light: [
    { token: 'comment', foreground: '008000' },
    { token: 'keyword', foreground: '0000FF' },
    { token: 'number', foreground: '098658' },
    { token: 'string', foreground: 'A31515' },
  ],
  hcDark: [
    { token: 'comment', foreground: '7CA668' },
    { token: 'keyword', foreground: '7CD0FF' },
    { token: 'number', foreground: 'C8F0A8' },
    { token: 'string', foreground: 'FFC08D' },
  ],
};

/** Monaco 颜色键 → 壳层语义令牌（编辑器底色/前景与壳同源＝切主题不脱节）。 */
const MONACO_COLOR_TOKENS: Readonly<Record<string, TokenName>> = {
  'editor.background': '--vv-bg-editor',
  'editor.foreground': '--vv-fg-editor',
  'editorLineNumber.foreground': '--vv-fg-linenum',
  'editorLineNumber.activeForeground': '--vv-fg-editor',
  'editor.selectionBackground': '--vv-editor-selection',
};

export function monacoThemeData(mode: ThemeId): MonacoThemeData {
  const colors: Record<string, string> = {};
  for (const [key, token] of Object.entries(MONACO_COLOR_TOKENS)) colors[key] = tokenValue(token, mode);
  return {
    base: mode === 'light' ? 'vs' : 'vs-dark',
    inherit: true,
    rules: MONACO_SYNTAX_RULES[mode].map((r) => ({ ...r })),
    colors,
  };
}

/** Monaco 主题注册名（三档——defineTheme/setTheme 同一套名，⛔ 两处各拼字面量）。 */
export const MONACO_THEME_NAMES: Readonly<Record<ThemeId, string>> = {
  dark: 'vv-dark',
  light: 'vv-light',
  hcDark: 'vv-hc-dark',
};

/** dataset.ideTheme 现值 → Monaco 主题名（缺省/认不得＝dark——档位主人的缺省正本）。 */
export function monacoThemeForDataset(v: string | undefined): string {
  if (v === 'light') return MONACO_THEME_NAMES.light;
  if (v === 'hcDark') return MONACO_THEME_NAMES.hcDark;
  return MONACO_THEME_NAMES.dark;
}

/* ── 终端侧消费（xterm theme 子集——⛔ 为类型 import xterm 本体） ─────────────────────── */

/** xterm ITheme 的消费子集（终端四处同 token 的那半——底/文/光标/选区）。 */
export type XtermThemeSubset = { background: string; foreground: string; cursor: string; selectionBackground: string };

/** xterm 主题（与 Monaco/壳同源——TerminalPanel 建端与主题切换观察同喂这颗）。 */
export function xtermThemeFor(mode: ThemeId): XtermThemeSubset {
  return {
    background: tokenValue('--vv-bg-editor', mode),
    foreground: tokenValue('--vv-fg-editor', mode),
    cursor: tokenValue('--vv-fg-editor', mode),
    selectionBackground: tokenValue('--vv-editor-selection', mode),
  };
}

/** dataset.ideTheme 现值 → 令牌档（缺省/认不得＝dark——monacoThemeForDataset 同判据）。 */
export function themeIdForDataset(v: string | undefined): ThemeId {
  if (v === 'light') return 'light';
  if (v === 'hcDark') return 'hcDark';
  return 'dark';
}
