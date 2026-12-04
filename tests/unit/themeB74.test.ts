/**
 * UI 拉齐批 B74 闸：主题系统——
 *  ① token 纯逻辑（hcDark 覆写优先/回落 dark、buildThemeCss 三块〔dark/light/hcDark〕＋--vscode-* 别名层、
 *     monaco/xterm 消费同档、dataset→档解析）；
 *  ② 对比度实测（WCAG 相对亮度——hcDark 正文族 ≥4.5、边框 ≥3；light/dark 关键对实值钉〔VS Code 原值
 *     照实记，不足 4.5 的如实记不顺手改〔themeTokens 值纪律〕〕）；
 *  ③ 接线源码钉（跟随系统档真监听/三档循环/快选四档/终端同源喂值＋观察重喂/app.html 先行脚本三档/en 键）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  THEME_TOKENS, tokenValue, buildThemeCss, monacoThemeData,
  monacoThemeForDataset, themeIdForDataset, xtermThemeFor, VSCODE_ALIASES, type TokenName,
} from '../../src/app/themeTokens';

/* ── WCAG 相对亮度与对比度（实测算子——⛔ 靠目测说「能看清」） ──────────────────────── */
function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`非 #rrggbb：${hex}`);
  const n = parseInt(m[1], 16);
  const chan = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * chan((n >> 16) & 255) + 0.7152 * chan((n >> 8) & 255) + 0.0722 * chan(n & 255);
}
function ratio(fg: string, bg: string): number {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe('B74 ①：token 纯逻辑', () => {
  it('hcDark＝覆写优先、未列回落 dark（⛔ 整套抄一遍的漂移面）', () => {
    expect(tokenValue('--vv-bg-editor', 'hcDark')).toBe('#000000');
    expect(tokenValue('--vv-accent', 'hcDark')).toBe(THEME_TOKENS['--vv-accent'].dark);
    expect(tokenValue('--vv-bg-editor', 'dark')).toBe('#1f1f1f');
  });
  it('buildThemeCss 三块齐＋别名双层（--ide-* 与 --vscode-* 同喂）', () => {
    const css = buildThemeCss();
    expect(css).toContain(":root {\n  color-scheme: dark;");
    expect(css).toContain("html[data-ide-theme='light'] {");
    expect(css).toContain("html[data-ide-theme='hcDark'] {");
    expect(css).toContain('--ide-chrome: var(--vv-bg-chrome);');
    expect(css).toContain('--vscode-editor-background: var(--vv-bg-editor);');
    expect(css).toContain('--vscode-widget-shadow: var(--vv-shadow-color);');
    // hcDark 块里真有覆写值（不是空块）
    const hc = css.slice(css.indexOf("html[data-ide-theme='hcDark']"));
    expect(hc).toContain('--vv-bg-editor: #000000;');
  });
  it('monaco/xterm 消费同档（⛔ 第二套色）', () => {
    const hc = monacoThemeData('hcDark');
    expect(hc.base).toBe('vs-dark');
    expect(hc.colors['editor.background']).toBe('#000000');
    expect(hc.colors['editor.selectionBackground']).toBe('#0a5ebd');
    expect(monacoThemeData('light').colors['editor.background']).toBe('#ffffff');
    expect(xtermThemeFor('light')).toEqual({
      background: '#ffffff', foreground: '#3b3b3b', cursor: '#3b3b3b', selectionBackground: '#add6ff',
    });
    expect(xtermThemeFor('hcDark').background).toBe('#000000');
  });
  it('dataset→档 解析（认不得＝dark 缺省正本）', () => {
    expect(monacoThemeForDataset('light')).toBe('vv-light');
    expect(monacoThemeForDataset('hcDark')).toBe('vv-hc-dark');
    expect(monacoThemeForDataset(undefined)).toBe('vv-dark');
    expect(themeIdForDataset('weird')).toBe('dark');
    expect(themeIdForDataset('hcDark')).toBe('hcDark');
  });
});

describe('B74 ②：对比度实测（WCAG 相对亮度——配色得能看清的读数）', () => {
  it('hcDark 正文族 ≥4.5（编辑器/chrome/muted/inactive/链接/错误/警告/行号）', () => {
    const bg = tokenValue('--vv-bg-editor', 'hcDark');
    const pairs: Array<[TokenName, string]> = [
      ['--vv-fg-editor', bg], ['--vv-fg-chrome', bg], ['--vv-fg-chrome-muted', bg],
      ['--vv-fg-chrome-inactive', bg], ['--vv-link', bg], ['--vv-error', bg],
      ['--vv-warning', bg], ['--vv-fg-linenum', bg],
    ];
    for (const [fg, b] of pairs) {
      const r = ratio(tokenValue(fg, 'hcDark'), b);
      expect(r, `hcDark ${fg} on ${b}＝${r.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('hcDark 边框族 ≥3（非文本 UI 件）', () => {
    const bg = tokenValue('--vv-bg-editor', 'hcDark');
    for (const fg of ['--vv-border', '--vv-border-strong'] as const) {
      const r = ratio(tokenValue(fg, 'hcDark'), bg);
      expect(r, `hcDark ${fg} on ${bg}＝${r.toFixed(2)}`).toBeGreaterThanOrEqual(3);
    }
  });
  it('dark/light 关键对实值钉（VS Code 原值照实记——不足 4.5 的如实记，⛔ 顺手改设计）', () => {
    // 正文族：两档都达标（实测 ≫4.5）
    expect(ratio(THEME_TOKENS['--vv-fg-editor'].dark, THEME_TOKENS['--vv-bg-editor'].dark)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(THEME_TOKENS['--vv-fg-editor'].light, THEME_TOKENS['--vv-bg-editor'].light)).toBeGreaterThanOrEqual(4.5);
    // 状态色：VS Code Light Modern 原值——实测照实记（≈3~4.5 区间；钉实测下限 3.0 防暗改）
    const warnL = ratio(THEME_TOKENS['--vv-warning'].light, THEME_TOKENS['--vv-bg-editor'].light);
    const errL = ratio(THEME_TOKENS['--vv-error'].light, THEME_TOKENS['--vv-bg-editor'].light);
    expect(warnL, `light 警告色实测 ${warnL.toFixed(2)}（VS Code 原值——照实记）`).toBeGreaterThanOrEqual(3.0);
    expect(errL, `light 错误色实测 ${errL.toFixed(2)}（VS Code 原值——照实记）`).toBeGreaterThanOrEqual(3.0);
  });
  it('R500（35§3）：两档同值遗产收口——light 档 AI 审批字色 ≥4.5＋调色板浮层阴影浅底减淡', () => {
    // 35§3 点名的「现状带过去」两颗（⛔ 有意统一）：--vv-fg-ai-approval 两档同橙
    // #f0a35e——on 白底实测 ≈1.98（HITL 强调色浅色下看不清）；--vv-shadow-palette
    // 两档同 rgba(0,0,0,.45)——浅底阴影偏重。这两颗不是 VS Code 原值（值纪律的豁免
    // 面），是本仓自己的洞——按 35§3 分档收口。hcDark 落回 dark 原值（:78 清单 ⛔ 动）。
    const r = ratio(THEME_TOKENS['--vv-fg-ai-approval'].light, THEME_TOKENS['--vv-bg-editor'].light);
    expect(r, `light AI 审批字色 on 白底＝${r.toFixed(2)}（旧 #f0a35e 实测 ≈1.98）`).toBeGreaterThanOrEqual(4.5);
    expect(THEME_TOKENS['--vv-fg-ai-approval'].dark, 'dark 原橙 ⛔ 顺手改（深底上本就够）').toBe('#f0a35e');
    expect(THEME_TOKENS['--vv-shadow-palette'].light, '浅底阴影减淡（⛔ 与 dark 同 0.45 重影）').not.toBe(THEME_TOKENS['--vv-shadow-palette'].dark);
  });
});

describe('B74 ③：接线源码钉', () => {
  it('跟随系统档真监听＋三档循环＋快选四档＋解析档挂 dataset', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain("matchMedia('(prefers-color-scheme: dark)')");
    expect(shell).toContain("mq.addEventListener('change', on)");
    expect(shell).toContain("v === 'light' || v === 'hcDark' || v === 'system' ? v : 'dark'");
    expect(shell).toContain("theme === 'system' ? (osDark ? 'dark' : 'light') : theme");
    expect(shell).toContain("dataset.ideTheme = 'hcDark'");
    expect(shell).toContain("const next = v === 'dark' ? 'light' : v === 'light' ? 'system' : 'dark';");
    expect(shell).toContain("{ id: 'hcDark', label: t('深色高对比') }");
    expect(shell).toContain("{ id: 'system', label: t('跟随系统') }");
    expect(shell).toContain('pickColorTheme,');
    expect(shell).toContain("monaco.editor.defineTheme('vv-hc-dark', monacoThemeData('hcDark'));");
  });
  it('命令在册＋ctx 臂', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'workbench.colorTheme'");
    const reg = readFile('src/app/commands/registry.ts');
    expect(reg).toContain('pickColorTheme(): void;');
  });
  it('终端同源喂值＋观察重喂（xterm 不吃 CSS 变量）', () => {
    const tp = readFile('src/app/TerminalPanel.tsx');
    expect(tp).toContain('theme: xtermThemeFor(themeIdForDataset(document.documentElement.dataset.ideTheme))');
    expect(tp).toContain('term.options.theme = xtermThemeFor(themeIdForDataset(document.documentElement.dataset.ideTheme))');
    expect(tp).toContain("attributeFilter: ['data-ide-theme']");
  });
  it('app.html 先行脚本三档（system 现场折、hcDark 原样挂）', () => {
    const html = readFile('app.html');
    expect(html).toContain("localStorage.getItem('vvh.ide.theme')");
    expect(html).toContain("prefers-color-scheme: dark");
    expect(html).toContain("dataset.ideTheme = 'hcDark'");
  });
  it('--vscode-* 别名层覆盖 canvas 消费面（一处亮一处暗的正主钉）', () => {
    for (const k of ['--vscode-editor-background', '--vscode-sideBar-background', '--vscode-foreground',
      '--vscode-focusBorder', '--vscode-button-background', '--vscode-panel-border'] as const) {
      expect(VSCODE_ALIASES[k], `别名在册：${k}`).toBeTruthy();
    }
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ['颜色主题…', '选择颜色主题', '深色', '浅色', '深色高对比', '跟随系统']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
  });
});

/* ── R497 I-1（wb41）：告警横幅成对自洽 ────────────────────────────────────────────
 * 病：--vscode-editorWarning-foreground/-background 被配成同一横幅的字色/底色——
 * light #bf8803 on #bf8803＝1.00:1（字不可见），dark 1.84 / hcDark 2.30 同 FAIL。
 * 修（wb41 修法·消费点优先）：横幅底保留 0.95 橙实底（收编进 --vv-bg-warning-banner），
 * 字色单列 --vv-fg-on-warning-banner（三档白）。旧测试盲区＝只测了 warning-on-editor，
 * 没测横幅 fg/bg 对——本块补齐。 */
describe('B74 ④：I-1 告警横幅 fg/bg 对比度（三档 ≥4.5）', () => {
  it('横幅对三档达标（按纯橙算＝浅底最劣臂；0.95 alpha 合成底只会更深）', () => {
    for (const mode of ['dark', 'light', 'hcDark'] as const) {
      const fg = tokenValue('--vv-fg-on-warning-banner', mode);
      const bg = mode === 'hcDark'
        ? tokenValue('--vv-bg-warning-banner', mode)
        : '#d97706';
      const r = ratio(fg, bg);
      expect(r, `横幅 ${mode}：${fg} on ${bg}＝${r.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('横幅底色令牌收编 0.95 橙实底（旧 #b26a00/#bf8803 同色对退役）', () => {
    expect(THEME_TOKENS['--vv-bg-warning-banner'].dark).toBe('rgba(217, 119, 6, 0.95)');
    expect(THEME_TOKENS['--vv-bg-warning-banner'].light).toBe('rgba(217, 119, 6, 0.95)');
  });
  it('两处消费点改吃成对令牌（⛔ 再拿 editorWarning-foreground 配横幅底）', () => {
    const canvas = readFile('src/canvas/CanvasApp.tsx');
    const sandbox = readFile('src/components/SandboxCanvas.tsx');
    expect(canvas).toContain('var(--vv-fg-on-warning-banner, #1f1f1f)');
    expect(sandbox).toContain('var(--vv-fg-on-warning-banner, #1f1f1f)');
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
