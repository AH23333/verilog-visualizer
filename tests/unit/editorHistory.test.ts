/**
 * UI 拉齐批 B4 闸：已关格栈（Ctrl+Shift+T 重开）＋激活历史台账（Alt+←/→）——
 *  ① closedPanels：编辑器族过滤／同 id 去重／帽 10／弹栈序／suspend 挂起／清场；
 *  ② navHistory：推进去重 no-op（导航回跳不截 forward——核心判据）／截顶压新／退进走查／帽 50；
 *  ③ 壳接线源码钉（入栈订阅／激活推进／换根清场／ctx 三方法／命令与键位）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  pushClosed, popClosed, peekClosed, clearClosed, suspendClosed, closedCount,
} from '../../src/app/closedPanels';
import { navRecord, navBack, navForward, canNavBack, canNavForward, clearNav } from '../../src/app/navHistory';

beforeEach(() => { clearClosed(); clearNav(); });

describe('B4a：已关格栈（重开 Ctrl+Shift+T）', () => {
  it('只收编辑器族（src:/canvas/doc/welcome）——AI/外来 id 拒入', () => {
    pushClosed({ id: 'ai' });
    pushClosed({ id: 'something-else' });
    expect(closedCount()).toBe(0);
    pushClosed({ id: 'src:a.v', params: { path: 'a.v' } });
    pushClosed({ id: 'canvas', params: { src: null }, title: '电路画布' });
    pushClosed({ id: 'doc', params: { path: 'x.djs' } });
    pushClosed({ id: 'welcome' });
    expect(closedCount()).toBe(4);
  });
  it('同 id 去重留最新；弹栈 LIFO；peek 不弹', () => {
    pushClosed({ id: 'src:a.v', params: { path: 'a.v' }, title: '旧' });
    pushClosed({ id: 'src:b.v', params: { path: 'b.v' } });
    pushClosed({ id: 'src:a.v', params: { path: 'a.v' }, title: '新' });
    expect(closedCount()).toBe(2);
    expect(peekClosed()?.title).toBe('新');
    expect(closedCount()).toBe(2);
    expect(popClosed()?.title).toBe('新');
    expect(popClosed()?.id).toBe('src:b.v');
    expect(popClosed()).toBeUndefined();   // 空栈＝undefined（调用方诚实拒）
  });
  it('帽 10：溢出挤最旧（⛔ 无界堆）', () => {
    for (let i = 0; i < 13; i += 1) pushClosed({ id: `src:f${i}.v` });
    expect(closedCount()).toBe(10);
    expect(peekClosed()?.id).toBe('src:f12.v');
    expect(popClosed()?.id).toBe('src:f12.v');
    expect(peekClosed()?.id).toBe('src:f11.v');
  });
  it('suspendClosed：挂起期不入栈（换根批量关格不是「用户想重开」的格）', () => {
    suspendClosed(() => {
      pushClosed({ id: 'src:old.v' });
      pushClosed({ id: 'doc' });
    });
    expect(closedCount()).toBe(0);
    pushClosed({ id: 'src:new.v' });   // 挂起解除＝照常入栈
    expect(closedCount()).toBe(1);
  });
});

describe('B4b：激活历史台账（Alt+←/→）', () => {
  it('推进＋退/进走查；同格连击去重', () => {
    navRecord('src:a.v');
    navRecord('src:a.v');   // 同格连击＝no-op
    navRecord('src:b.v');
    navRecord('doc');
    expect(canNavBack()).toBe(true);
    expect(navBack()?.panelId).toBe('src:b.v');
    expect(navBack()?.panelId).toBe('src:a.v');
    expect(canNavBack()).toBe(false);
    expect(navBack()).toBeNull();   // 栈底＝静默 null
    expect(navForward()?.panelId).toBe('src:b.v');
    expect(navForward()?.panelId).toBe('doc');
    expect(canNavForward()).toBe(false);
    expect(navForward()).toBeNull();
  });
  it('核心判据：后退引发的「激活记录」不截 forward 栈（同指针位去重）', () => {
    navRecord('src:a.v');
    navRecord('src:b.v');
    navRecord('src:c.v');
    const b = navBack();
    expect(b?.panelId).toBe('src:b.v');
    navRecord('src:b.v');            // ← 后退聚焦引发的激活事件：必须 no-op
    expect(canNavForward(), 'forward 栈活着（⛔ 被回跳记录吃掉）').toBe(true);
    expect(navForward()?.panelId).toBe('src:c.v');
    navRecord('src:c.v');            // 前进回顶同样 no-op
    expect(canNavBack()).toBe(true);
  });
  it('新记录截掉 forward 段再压顶', () => {
    navRecord('src:a.v');
    navRecord('src:b.v');
    navBack();
    navRecord('src:d.v');            // 用户去了新格＝forward 段作废（b 被截——账变 [a,d]）
    expect(canNavForward()).toBe(false);
    expect(navBack()?.panelId).toBe('src:a.v');   // ⛔ 不是 b：forward 截断是真截
    expect(navBack()).toBeNull();
  });
  it('AI 面板⛔ 入账（工具面不是编辑器历史）', () => {
    navRecord('src:a.v');
    navRecord('ai');
    expect(navBack()).toBeNull();   // ai 没进栈——a.v 已是栈顶指针位
    navRecord('doc');
    expect(navBack()?.panelId).toBe('src:a.v');
  });
  it('帽 50：溢出挤最旧（⛔ 无界堆）', () => {
    for (let i = 0; i < 55; i += 1) navRecord(`src:n${i}.v`);
    let steps = 0;
    while (navBack() !== null) steps += 1;
    expect(steps).toBe(49);          // 50 颗栈 ⇒ 可退 49 步
  });
});

describe('B4③：壳接线源码钉', () => {
  it('入栈订阅／激活推进／换根清场／ctx 三方法／命令与键位', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, 'onDidRemovePanel 收端入栈（块体——B10 起同钩 mruRemove 收死链）').toContain('api.onDidRemovePanel((p) => {');
    expect(shell, '入栈推颗').toContain('pushClosed({ id: p.id, params: p.params as Record<string, unknown> | undefined, title: p.title ?? undefined });');
    expect(shell, '激活推进台账').toContain('if (e.panel) navRecord(e.panel.id);');
    expect(shell, '换根批量关格挂起入栈').toContain('suspendClosed(() => { for (const p of a.panels.slice()) p.api.close(); });');
    expect(shell, '换根两本账清场').toContain('clearClosed();\n      clearNav();');
    expect(shell, '重开＝弹栈分流（⛔ addPanel 第二套）').toContain('const e = popClosed();');
    expect(shell, '栈空诚实拒').toContain("showNotice(t('没有可重新打开的编辑器。'), { severity: 'warn' });");
    expect(shell, '已关格跳过（getPanel 现查⛔ 快照）').toContain('while (e && !api.getPanel(e.panelId)) e = navBack();');
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'workbench.reopenClosedEditor'");
    expect(defs).toContain("id: 'workbench.navigateBack'");
    expect(defs).toContain("id: 'workbench.navigateForward'");
    expect(defs).toContain("keybinding: { base: 'Mod+Shift+T' },");
    expect(defs).toContain("keybinding: { base: 'Alt+ArrowLeft' },");
    expect(defs).toContain("keybinding: { base: 'Alt+ArrowRight' },");
  });
});

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
