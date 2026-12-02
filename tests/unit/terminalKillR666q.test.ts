/**
 * R666q（c14）：终端根补「杀死当前终端」——VS Code Kill Terminal 标准行入列。
 *
 * 定罪：菜单面终端根只有新建孤颗——关会话唯一入口＝tab 内小 x（看不见摸不着）；
 * 而面板内 closeSession（活必确认/已退静默/墓碑摘）主人早已在册＝真臂只在缺桥。
 * 纪律：split/clear＝面板⛔ 无真力 ⛔ 假菜单列（R359 账）；本臂⛔ 第二套关终端路。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('R666q（c14）：终端根 kill 四钉', () => {
  it('① 名册落位——terminal.killCurrent 真臂・菜单 terminal20sep・⛔ 抢键', () => {
    const d = read('src/app/commands/definitions.ts');
    const start = d.indexOf("id: 'terminal.killCurrent'");
    const blk = d.slice(start, d.indexOf("id: 'editor.close'", start));
    expect(blk, '① 臂＝ctx.killTerminal').toContain('ctx.killTerminal?.()');
    expect(blk, '① 落位＝terminal 组 20 sep').toContain("menu: { group: 'terminal', order: 20, separatorBefore: true }");
    expect(blk, '① ⛔ 缺省键（面板 x 钮照旧，不给 kill 抢键）').not.toContain('keybinding');
  });

  it('② 型账——ctx.killTerminal 臂在册（可选＝假 ctx 不炸，同 newTerminal 理由）', () => {
    expect(read('src/app/commands/registry.ts'), '② 臂入型').toContain('killTerminal?(): void');
  });

  it('③ 桥单颗主人——壳派 vv-term-kill・面板收口 closeSession（⛔ 第二套关终端路）', () => {
    const shell = read('src/app/IdeShell.tsx');
    expect(shell, '③ 壳两拍臂在册').toContain("new CustomEvent('vv-term-kill')");
    expect(shell, '③ ctx 注册腿').toContain('killTerminal: killTerminalPanel');
    const panel = read('src/app/TerminalPanel.tsx');
    expect(panel, '③ 面板监听').toContain("addEventListener('vv-term-kill'");
    expect(panel.replace(/\r\n/g, '\n'), '③ 收口＝closeSession 主人').toContain('void closeSession(activeId)');
  });

  it('④ ⛔ 假菜单——终端组只两颗・split/clear 无名册位（面板无真力不入列）', () => {
    const d = read('src/app/commands/definitions.ts');
    const hits = d.match(/group: 'terminal'/g) ?? [];
    expect(hits.length, '④ 终端组颗数＝2（new+kill）').toBe(2);
    expect(d, '④ ⛔ terminal.split 假列').not.toContain("id: 'terminal.split");
    expect(d, '④ ⛔ terminal.clear 假列').not.toContain("id: 'terminal.clear");
  });

  it('⑤ 词条——en 表 VS Code 官方口径在册', () => {
    expect(read('src/i18n/en.ts'), '⑤ Kill Terminal').toContain("'杀死当前终端': 'Kill Terminal'");
  });
});
