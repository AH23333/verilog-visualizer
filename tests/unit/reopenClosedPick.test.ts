/**
 * UI 拉齐批 B27 闸：打开最近关闭的编辑器…——
 *  ① 栈投影（新→旧序／⛔ 可变引用）＋按 id 摘（查无 undefined／摘后不在栈）；
 *  ② 接线钉（命令在册⛔ 键位／ctx 臂快选摘开／分流同主人 reopenEntry／i18n 键）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pushClosed, listClosed, removeClosed, clearClosed, closedCount } from '../../src/app/closedPanels';

beforeEach(() => clearClosed());

describe('B27 ①：栈投影与按 id 摘', () => {
  it('投影＝新→旧（栈底最旧栈顶最新——快选清单序）', () => {
    pushClosed({ id: 'src:a.v' });
    pushClosed({ id: 'doc', title: 'b.djs' });
    pushClosed({ id: 'src:c.v' });
    expect(listClosed().map((e) => e.id)).toEqual(['src:c.v', 'doc', 'src:a.v']);
  });
  it('按 id 摘＝摘出并不在栈；查无＝undefined（照实缺席⛔ 编一颗）', () => {
    pushClosed({ id: 'src:a.v' });
    pushClosed({ id: 'src:b.v' });
    expect(removeClosed('src:a.v')?.id).toBe('src:a.v');
    expect(closedCount()).toBe(1);
    expect(listClosed().map((e) => e.id)).toEqual(['src:b.v']);
    expect(removeClosed('src:nope.v')).toBeUndefined();
    expect(closedCount()).toBe(1);   // 查无⛔ 动栈
  });
});

describe('B27 ②：接线钉', () => {
  it('命令在册（⛔ 键位——VS Code Open Recent 也无默认键）', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'workbench.reopenClosedEditorPick'");
    expect(defs).toContain('run: (ctx) => ctx.reopenClosedEditorPick(),');
    const seg = defs.slice(defs.indexOf("id: 'workbench.reopenClosedEditorPick'"), defs.indexOf('run: (ctx) => ctx.reopenClosedEditorPick(),'));
    expect(seg).not.toContain('keybinding');
    const reg = readFile('src/app/commands/registry.ts');
    expect(reg).toContain('reopenClosedEditorPick(): void;');
  });
  it('ctx 臂＝列栈快选＋摘开＋空栈/被弹走两诚实拒＋分流同主人', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, '列栈').toContain('const entries = listClosed();');
    expect(shell, '空栈拒').toContain("showNotice(t('没有可重新打开的编辑器。'), { severity: 'warn' }); return;");
    expect(shell, '摘开').toContain('const e = removeClosed(sel.id);');
    expect(shell, '被弹走拒').toContain("showNotice(t('那颗已经被重开过了。'), { severity: 'warn' }); return;");
    expect(shell, '分流同主人（B4a 弹栈与 B27 快选⛔ 两份判据）').toContain('reopenEntry(e);');
    expect(shell, 'reopenEntry 定义').toContain('const reopenEntry = (e: ClosedPanelEntry): void => {');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ['打开最近关闭的编辑器…', '最近关闭（新→旧）', '那颗已经被重开过了。']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
