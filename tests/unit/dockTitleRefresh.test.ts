/**
 * R584 闸：坞格标题（tab 脸）与第三方关闭钮的 aria-label 必须**随语言档翻新**。
 *
 * 立案证据（真窗，`tests/p101-ai-closure-real-gate.cjs eval`）：在活窗里把「界面语言」切到 `en` 之后
 * 菜单栏立刻翻成 `File / View / Terminal / Help`（`document.documentElement.lang = en`），
 * 但 AI 坞那颗 tab 照念 **「AI 面板」**、关闭钮 aria-label 照念 **「关闭 AI 面板」**——
 * 违 R245／#172 自家口径「即时换语言、⛔ 重载、面板开合全保留」。
 * 两处同一把锁：① 标题字串只在 `addPanel`／布局回放那一刻算一次；② 上游 `dockview-react.js` 的
 * tab 组件把 `messages` 存在 `init`（`:12390`），只在 `init` 与 `onDidTitleChange` 时 `render()`
 * 写 aria-label（`:12401/:12408`）⇒ 换档⛔ 重画。所以修法是**一拍 setTitle**：标题翻新顺带把
 * 第三方那颗 aria-label 一起翻新（⛔ 自己去摸 DOM 写属性＝第二份实现）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const shell = (): string =>
  readFileSync(join(REPO, 'src', 'app', 'IdeShell.tsx'), 'utf8').replace(/\r\n/g, '\n');

/** 剥注释（行注释/块注释）——本族判据看的是**代码**，⛔ 让注释里的字样蒙过闸。 */
const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

describe('R584 ①：臂的形状——每拍比一次、变了才写', () => {
  it('useDockTitle 存在且只走 api.setTitle（⛔ 自己摸 DOM 写 textContent/aria）', () => {
    const body = strip(shell());
    const m = body.match(/function useDockTitle\([\s\S]*?\n\}/);
    expect(m, '坞格标题翻新臂⛔ 在册').toBeTruthy();
    const fn = m![0];
    expect(fn).toContain('api.title !== title');
    expect(fn).toContain('api.setTitle(title)');
    expect(fn.includes('querySelector'), '⛔ 绕过 dockview 直改 DOM：' + fn).toBe(false);
    expect(fn.includes('setAttribute'), '⛔ 代第三方写 aria：' + fn).toBe(false);
  });
  it('臂自己订阅换档（坞格内容住在 dockview 的 React 树里，吃不到入口根 LocaleLive 那次重渲染）', () => {
    const fn = strip(shell()).match(/function useDockTitle\([\s\S]*?\n\}/)![0];
    expect(fn, '⛔ useLocale()＝切档后这颗臂根本不重跑（真窗实测过第一版的错）：' + fn).toContain('useLocale()');
    expect(shell()).toContain("import { useLocale } from '../i18n/useLocale'");
  });
  it('⛔ 依赖数组冻住（冻在 `[props.api]`＝换档不重跑，等于没修）', () => {
    const fn = strip(shell()).match(/function useDockTitle\([\s\S]*?\n\}/)![0];
    expect(/useEffect\([\s\S]*?,\s*\[[^\]]*\]\s*\)/.test(fn), 'effect⛔ 带 deps：' + fn).toBe(false);
    expect(/useEffect\([^)]*\)\s*;/.test(fn) || fn.includes('});'), 'effect⛔ 在册：' + fn).toBe(true);
  });
});

describe('R584 ②：三颗固定标题坞格全部接线', () => {
  const WIRING = [
    ['AIPanelDock', "useDockTitle(props.api, t('AI 面板'))"],
    ['WelcomePanel', "useDockTitle(props.api, t('欢迎'))"],
    ['KeybindingsDock', "useDockTitle(props.api, t('键盘快捷键'))"],
  ] as const;
  for (const [who, line] of WIRING) {
    it(`${who} 吃臂，且与 addPanel 用同一颗键（⛔ 第二份文案）`, () => {
      const src = strip(shell());
      expect(src, `${who} ⛔ 接标题翻新臂`).toContain(line);
      const key = line.match(/t\('([^']+)'\)/)![1];
      expect(src, `addPanel 侧的标题键「${key}」⛔ 与臂同源`).toContain(`title: t('${key}')`);
    });
  }
  it('快捷键坞格注册的是壳（⛔ 裸组件吃不到 props.api）', () => {
    const src = strip(shell());
    expect(src, 'components.keybindings ⛔ 指向 KeybindingsDock').toContain('keybindings: KeybindingsDock');
    expect(src, '壳本体照交 KeybindingsView（⛔ 顺手重写面板）').toContain('return <KeybindingsView />;');
  });
});

describe('R584 ③：⛔ 把用户数据（文件名／画布名）也拖进这套臂', () => {
  it('source/canvas/doc 三格⛔ 吃 useDockTitle（它们的标题主人是基名与 ● 脏前缀）', () => {
    const src = strip(shell());
    for (const fn of ['SourcePanel', 'CanvasPanel', 'DocPanel']) {
      const body = src.match(new RegExp(`function ${fn}\\([\\s\\S]*?\\n\\}`))?.[0] ?? '';
      expect(body.includes('useDockTitle'), `${fn} 的标题主人⛔ 是基名链（:625 那颗），不该双写`).toBe(false);
    }
  });
});
