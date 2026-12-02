/**
 * UI 拉齐批 B9 闸：键盘快捷键只读页——
 *  ① 投影算子（假命令：键位格式化／无键位空串／whenKey 上屏／hidden 也在列）；
 *  ② 过滤算子（id/标题/类别/键位四域・大小写不敏感・空串全表・键位域认格式化串）；
 *  ③ 真名册投影（IDE_COMMANDS 全行＋Mod 按平台展开真值＋本命令诚实无键位）；
 *  ④ 接线源码钉（命令在册／ctx 方法／dockview 格注册／齿轮菜单项／i18n 键／样式锚）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { registerCommands, resetCommandsForTest } from '../../src/app/commands/registry';
import { projectKeybindings, filterKeybindings, type KeybindingRow } from '../../src/app/keybindingsPage';
import { IDE_COMMANDS } from '../../src/app/commands/definitions';

describe('B9 ①：投影算子（假命令）', () => {
  it('键位格式化＋无键位空串＋whenKey 上屏＋hidden 在列', () => {
    resetCommandsForTest();
    registerCommands([
      { id: 'a.one', title: () => '甲一', category: () => '甲类', keybinding: { base: 'Mod+B' }, run: () => {} },
      { id: 'a.two', title: () => '甲二', category: () => '甲类', whenKey: 'projectRoot', when: () => true, run: () => {} },
      { id: 'a.three', title: () => '甲三', category: () => '乙类', keybinding: { base: 'Shift+F6' }, hidden: true, run: () => {} },
    ]);
    const rows = projectKeybindings('win32');
    expect(rows.map((r) => r.id)).toEqual(['a.one', 'a.two', 'a.three']);   // 注册序（含 hidden）
    expect(rows[0].keys).toBe('Ctrl+B');                                     // Mod → win32 Ctrl
    expect(rows[1].keys).toBe('');                                           // 无键位照实空串
    expect(rows[1].when).toBe('projectRoot');                                // whenKey 身份串上屏
    expect(rows[0].when).toBe('');
    expect(rows[2].keys).toBe('Shift+F6');                                   // F 键大写归一
  });
  it('mac 平台 Mod → ⌘ 符号形', () => {
    resetCommandsForTest();
    registerCommands([
      { id: 'm.one', title: () => 'x', category: () => 'y', keybinding: { base: 'Mod+Shift+P' }, run: () => {} },
    ]);
    expect(projectKeybindings('darwin')[0].keys).toBe('⇧⌘P');
  });
});

describe('B9 ②：过滤算子', () => {
  const rows: KeybindingRow[] = [
    { id: 'editor.gotoLine', title: '转到行…', category: '编辑器', keys: 'Ctrl+G', when: '', overridden: false, hasDefault: true, rebindable: true },
    { id: 'view.theme', title: '切换主题', category: '视图', keys: '', when: '', overridden: false, hasDefault: false, rebindable: true },
    { id: 'project.reopen', title: '在新窗口打开当前工程', category: '工程', keys: '', when: 'projectRoot', overridden: false, hasDefault: false, rebindable: true },
  ];
  it('四域子串・大小写不敏感', () => {
    expect(filterKeybindings(rows, 'gotoline').map((r) => r.id)).toEqual(['editor.gotoLine']);   // id 域
    expect(filterKeybindings(rows, '主题').map((r) => r.id)).toEqual(['view.theme']);           // 标题域
    expect(filterKeybindings(rows, '工程').map((r) => r.id)).toEqual(['project.reopen']);       // 类别域
    expect(filterKeybindings(rows, 'ctrl+g').map((r) => r.id)).toEqual(['editor.gotoLine']);    // 键位域（格式化串小写对）
  });
  it('空串＝全表；无中＝空', () => {
    expect(filterKeybindings(rows, '  ')).toHaveLength(3);
    expect(filterKeybindings(rows, '不存在的词')).toEqual([]);
  });
});

describe('B9 ③：真名册投影', () => {
  it('全命令在列（含 hidden）＋Mod 展开真值＋本命令诚实无键位', () => {
    resetCommandsForTest();
    registerCommands(IDE_COMMANDS);
    const rows = projectKeybindings('win32');
    expect(rows.length).toBe(IDE_COMMANDS.length);
    const byId = new Map(rows.map((r) => [r.id, r]));
    // hidden 的工作台内部件也在列（键位页的价值＝查「这颗键干什么」）
    // R667（c8）：F1 次键照列——本页＝键位权威表，主/次两键全显示。
    expect(byId.get('workbench.paletteCommands')?.keys).toBe('Ctrl+Shift+P / F1');
    // Mod 按 win32 展开成 Ctrl（⛔ 页上写出 Mod+ 这种声明串）
    expect(byId.get('editor.gotoLine')?.keys).toBe('Ctrl+G');
    expect(byId.get('view.explorer')?.keys).toBe('Ctrl+B');
    // chord 不支持→本命令诚实不挂键位（⛔ 挂个假键装支持）
    expect(byId.get('workbench.openKeyboardShortcuts')?.keys).toBe('');
    // whenKey 上屏
    expect(byId.get('project.reopen')?.when).toBe('projectRoot');
  });
});

describe('B9 ④：接线源码钉', () => {
  it('命令在册＋ctx 方法＋run 走 openKeybindings', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'workbench.openKeyboardShortcuts'");
    expect(defs).toContain('run: (ctx) => ctx.openKeybindings(),');
    const reg = readFile('src/app/commands/registry.ts');
    expect(reg).toContain('openKeybindings(): void;');
  });
  it('dockview 格注册＋单例开格主人＋齿轮菜单项', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    // R584：注册面换成壳 `KeybindingsDock`——坞格内容住在 dockview 自己的 React 树里，吃不到入口根
    // 换档重渲染，标题翻新得格自己订阅（`useDockTitle`）；壳里交的还是同一颗本体（⛔ 换实现、⛔ 换文案）。
    expect(shell, '组件注册（R584 起＝壳 KeybindingsDock）').toContain('keybindings: KeybindingsDock');
    expect(shell, '壳内仍交同一颗面板本体').toContain('return <KeybindingsView />;');
    expect(shell, '单例格 id').toContain("api.getPanel('workbench:keybindings')");
    expect(shell, 'ctx 接线').toContain('openKeybindings: () => openKeybindingsRef.current(),');
    expect(shell, '齿轮菜单项').toContain("id: 'gear-keybindings'");
  });
  it('面板组件锚＋i18n 键＋样式锚', () => {
    const view = readFile('src/app/KeybindingsView.tsx');
    expect(view).toContain('data-workbench-keybindings-search');
    expect(view).toContain('projectKeybindings(platform, overrides)');
    expect(view).toContain('filterKeybindings(');
    const en = readFile('src/i18n/en.ts');
    for (const k of ['键盘快捷键', '按名称或键位搜索快捷键', '全部恢复默认', '按下新键位，Esc 取消', 'Monaco 内建绑定，不可改', '没有匹配的快捷键。']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
    const css = readFile('src/app/ide.css');
    for (const sel of ['.ide-kb-search', '.ide-kb-table', '.ide-kb-edit', '.ide-kb-capture', '.ide-kb-reset-all']) {
      expect(css.includes(sel), `样式锚在册：${sel}`).toBe(true);
    }
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
