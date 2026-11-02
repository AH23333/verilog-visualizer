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
  '--vv-error': { dark: '#f14c4c', light: '#e51400' },
  '--vv-warning': { dark: '#cca700', light: '#bf8803' },
  '--vv-shadow': { dark: '0 4px 16px rgba(0, 0, 0, 0.5)', light: '0 4px 16px rgba(0, 0, 0, 0.16)' },
  '--vv-shadow-palette': { dark: '0 8px 24px rgba(0, 0, 0, 0.45)', light: '0 8px 24px rgba(0, 0, 0, 0.45)' },
  /* Monaco 编辑器面（原 IdeShell 内联值收编；--vv-fg-editor 复用为行号激活色） */
  '--vv-fg-linenum': { dark: '#6e7681', light: '#6e7681' },
  '--vv-editor-selection': { dark: '#264f78', light: '#add6ff' },
  /* AI 面板（原 AIPanel 内联值收编——两档同值＝现状，⛔ 顺手分档） */
  '--vv-fg-ai-approval': { dark: '#f0a35e', light: '#f0a35e' },
  '--vv-diff-add-bg': { dark: 'rgba(46, 160, 67, 0.18)', light: 'rgba(46, 160, 67, 0.18)' },
  '--vv-diff-del-bg': { dark: 'rgba(248, 81, 73, 0.15)', light: 'rgba(248, 81, 73, 0.15)' },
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
};

export function tokenValue(name: TokenName, mode: ThemeMode): string {
  return THEME_TOKENS[name][mode];
}

/** 产出整套令牌层的 CSS 文本（纯函数——测试可直咬，⛔ 依赖 DOM）。 */
export function buildThemeCss(): string {
  const names = Object.keys(THEME_TOKENS) as TokenName[];
  const line = (mode: ThemeMode) => (n: TokenName) => `  ${n}: ${tokenValue(n, mode)};`;
  const block = (mode: ThemeMode) => names.map(line(mode)).join('\n');
  const aliases = Object.entries(LEGACY_ALIASES)
    .map(([legacy, token]) => `  ${legacy}: var(${token});`)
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
    ':root {',
    aliases,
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

/** 语法高亮四色（原 IdeShell 内联值收编——Monaco 独占消费者，仍归一处）。 */
const MONACO_SYNTAX_RULES: Readonly<Record<ThemeMode, { token: string; foreground: string }[]>> = {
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
};

/** Monaco 颜色键 → 壳层语义令牌（编辑器底色/前景与壳同源＝切主题不脱节）。 */
const MONACO_COLOR_TOKENS: Readonly<Record<string, TokenName>> = {
  'editor.background': '--vv-bg-editor',
  'editor.foreground': '--vv-fg-editor',
  'editorLineNumber.foreground': '--vv-fg-linenum',
  'editorLineNumber.activeForeground': '--vv-fg-editor',
  'editor.selectionBackground': '--vv-editor-selection',
};

export function monacoThemeData(mode: ThemeMode): MonacoThemeData {
  const colors: Record<string, string> = {};
  for (const [key, token] of Object.entries(MONACO_COLOR_TOKENS)) colors[key] = tokenValue(token, mode);
  return {
    base: mode === 'light' ? 'vs' : 'vs-dark',
    inherit: true,
    rules: MONACO_SYNTAX_RULES[mode].map((r) => ({ ...r })),
    colors,
  };
}
