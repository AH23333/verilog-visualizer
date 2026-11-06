/**
 * UI 拉齐批 B10 闸：Ctrl+Tab MRU 编辑器切换器——
 *  ① 台账算子（激活挪顶去重／ai 工具面过滤／关格收死链／清空）；
 *  ② 循环会话（栈 <2 不开／步进环绕／反向步进／commit 交 id 清场／cancel 不交）；
 *  ③ 接线源码钉（激活钩 mruRecord／关格钩 mruRemove／换根 mruClear／capture 键监听／弹层渲染）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  mruRecord, mruRemove, mruClear, mruList,
  beginCycle, cycleStep, cycleIndex, cycleList, commitCycle, cancelCycle,
} from '../../src/app/mruSwitcher';

beforeEach(() => mruClear());

describe('B10 ①：台账算子', () => {
  it('激活挪栈顶＋去重（⛔ 只追加堆假历史）', () => {
    mruRecord('src:a.v'); mruRecord('src:b.v'); mruRecord('src:c.v');
    expect(mruList()).toEqual(['src:c.v', 'src:b.v', 'src:a.v']);
    mruRecord('src:a.v');   // 旧格重新激活＝挪顶不复制
    expect(mruList()).toEqual(['src:a.v', 'src:c.v', 'src:b.v']);
  });
  it('ai 工具面⛔ 入账＋空 id 静默', () => {
    mruRecord('src:a.v'); mruRecord('ai'); mruRecord('');
    expect(mruList()).toEqual(['src:a.v']);
  });
  it('关格收死链＋清空', () => {
    mruRecord('src:a.v'); mruRecord('src:b.v');
    mruRemove('src:b.v');
    expect(mruList()).toEqual(['src:a.v']);
    mruClear();
    expect(mruList()).toEqual([]);
  });
});

describe('B10 ②：循环会话', () => {
  it('栈 <2＝beginCycle null（VS Code 同款静默）', () => {
    expect(beginCycle()).toBeNull();
    mruRecord('src:a.v');
    expect(beginCycle()).toBeNull();
  });
  it('步进＝从栈顶出发往后走＋环绕', () => {
    mruRecord('src:a.v'); mruRecord('src:b.v'); mruRecord('src:c.v');
    const base = beginCycle();
    expect(base).toEqual(['src:c.v', 'src:b.v', 'src:a.v']);   // 冻结快照
    expect(cycleIndex()).toBe(0);                              // 光标起在当前活动
    expect(cycleStep(1)).toBe(1);                              // 第一击＝次近那颗
    expect(cycleStep(1)).toBe(2);
    expect(cycleStep(1)).toBe(0);                              // 环绕回顶
  });
  it('反向步进（Shift）＝往栈底去', () => {
    mruRecord('src:a.v'); mruRecord('src:b.v'); mruRecord('src:c.v');
    beginCycle();
    expect(cycleStep(-1)).toBe(2);                             // 第一击反向＝最旧
  });
  it('commit＝交选中 id 并清场；cancel＝不交', () => {
    mruRecord('src:a.v'); mruRecord('src:b.v'); mruRecord('src:c.v');
    beginCycle(); cycleStep(1);
    expect(commitCycle()).toBe('src:b.v');
    expect(cycleIndex()).toBe(-1);
    expect(cycleList()).toEqual([]);                           // 会话已灭
    expect(commitCycle()).toBeNull();                          // 二次 commit＝null
    beginCycle(); cycleStep(1);
    cancelCycle();
    expect(cycleIndex()).toBe(-1);
    expect(cycleStep(1)).toBe(-1);                             // 无会话步进＝-1
  });
  it('循环期台账动＝快照不漂（冻结语义）', () => {
    mruRecord('src:a.v'); mruRecord('src:b.v'); mruRecord('src:c.v');
    beginCycle();
    mruRecord('src:a.v');                                      // 循环期来了颗真激活
    expect(cycleList()).toEqual(['src:c.v', 'src:b.v', 'src:a.v']);   // 快照照旧
    expect(cycleStep(1)).toBe(1);
    expect(commitCycle()).toBe('src:b.v');
  });
});

describe('B10 ③：接线源码钉', () => {
  it('台账三钩（激活挪顶／关格收死链／换根清空）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, '激活钩').toContain('if (e.panel) mruRecord(e.panel.id);');
    expect(shell, '关格钩').toContain('mruRemove(p.id);');
    expect(shell, '换根清').toContain('mruClear();');
  });
  it('键手势接线（capture Tab／keyup Control／blur 兜底／Esc 取消）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, 'Tab 判定').toContain("e.key !== 'Tab' || !e.ctrlKey || e.metaKey || e.altKey");
    expect(shell, 'capture 挂').toContain("window.addEventListener('keydown', onKeyDown, true)");
    expect(shell, 'Ctrl 松').toContain("e.key !== 'Control' || cycleIndex() < 0");
    expect(shell, 'blur 兜底').toContain("window.addEventListener('blur', onBlur)");
    expect(shell, 'Esc 取消').toContain("e.key === 'Escape' && cycleIndex() >= 0");
    expect(shell, '落定 focus').toContain('apiRef.current?.getPanel(id)?.focus()');
  });
  it('弹层渲染＋i18n 键＋样式锚', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('mruTick >= 0 && (');
    expect(shell).toContain('cycleList().map((id) =>');
    const view = readFile('src/app/MruOverlay.tsx');
    expect(view).toContain('data-workbench-mru-row');
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'最近使用的编辑器':");
    const css = readFile('src/app/ide.css');
    for (const sel of ['.ide-mru-mask', '.ide-mru-row-active']) {
      expect(css.includes(sel), `样式锚在册：${sel}`).toBe(true);
    }
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
