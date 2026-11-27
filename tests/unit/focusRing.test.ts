/**
 * UI 拉齐批 B8a 闸：F6 焦点环——
 *  ① nextRingIndex 环序算子（无段首末、中段步进、环绕、反向）；
 *  ② FOCUS_RING 段表（序即环序＋容器锚全是壳上真锚——⛔ 钉不存在的锚）；
 *  ③ 壳接线源码钉（命令在册 F6/Shift+F6、ctx 两方法、tabIndex=-1 兜底落点）。
 */
import { describe, it, expect } from 'vitest';
import { FOCUS_RING, nextRingIndex, pickRingTarget } from '../../src/app/focusRing';

describe('R582 ①：段内落点＝按候选序命中（真窗 F6 实锤那颗文档不符）', () => {
  it('逗号是**优先级**而非文档序：textarea 不在场才退第一颗钮', () => {
    const probed: string[] = [];
    const host = { textarea: { n: 'TA' }, button: { n: 'BT' } } as Record<string, unknown>;
    const got = pickRingTarget({
      querySelector: (sel: string) => { probed.push(sel); return (host[sel] ?? null) as Element | null; },
    }, 'textarea, button');
    expect(got, '输入面在场＝落输入面（⛔ 落顶部那颗钮＝到面板打不了字）').toBe(host.textarea as never);
    expect(probed, '候选逐颗试且**首命中即停**（⛔ 回魂一次合成串交给 querySelector＝拿的是文档序）').toEqual(['textarea']);
  });
  it('首候选不在场→次候选；全不在场→null（交容器本体兜底，⛔ 在此处瞎造落点）', () => {
    const host = { button: { n: 'BT' } } as Record<string, unknown>;
    const probed: string[] = [];
    expect(pickRingTarget({
      querySelector: (s: string) => { probed.push(s); return (host[s] ?? null) as Element | null; },
    }, 'textarea, button')).toBe(host.button as never);
    expect(probed, '输入面不在场才轮到钮（候选序＝优先级）').toEqual(['textarea', 'button']);
    expect(pickRingTarget({ querySelector: () => null }, 'textarea, button')).toBeNull();
    expect(pickRingTarget({ querySelector: () => null }, ' , ')).toBeNull();   // 空候选⛔ 炸
  });
});

describe('B8a ①：环序算子', () => {
  it('无段（cur=-1）：正向去首、反向去末', () => {
    expect(nextRingIndex(5, -1, false)).toBe(0);
    expect(nextRingIndex(5, -1, true)).toBe(4);
  });
  it('中段步进＋两端环绕', () => {
    expect(nextRingIndex(5, 2, false)).toBe(3);
    expect(nextRingIndex(5, 2, true)).toBe(1);
    expect(nextRingIndex(5, 4, false)).toBe(0);   // 末→首
    expect(nextRingIndex(5, 0, true)).toBe(4);    // 首→末
  });
  it('段数 0＝-1（全灭⛔ 炸）', () => {
    expect(nextRingIndex(0, -1, false)).toBe(-1);
  });
});

describe('B8a ②：环段表', () => {
  it('序即环序＋六段在册（R582 补 AI 辅助栏）', () => {
    expect(FOCUS_RING.map((p) => p.id)).toEqual(['activitybar', 'sidebar', 'editor', 'panel', 'aibar', 'statusbar']);
  });
  it('容器锚全是壳上真锚（⛔ 钉不存在的锚）', () => {
    const shell = readFile('src/app/IdeShell.tsx') + readFile('src/app/AIPanel.tsx');   // 辅助栏锚在面板真身
    for (const p of FOCUS_RING) {
      const anchor = p.container.replace(/[[\]]/g, '');
      expect(shell.includes(anchor), `容器锚在壳：${anchor}`).toBe(true);
    }
  });
  it('R582：AI 辅助栏落点＝输入面优先（真窗实测旧环从不进面板；到面板⛔ 打不了字＝B81 诱饵同一维）', () => {
    const ai = FOCUS_RING.find((p) => p.id === 'aibar')!;
    expect(ai.container, '锚必须是面板那颗真钩子').toBe('[data-workbench-ai-panel]');
    expect(ai.target, 'textarea 优先（F6 之后直接能打字）').toBe('textarea, button');
    expect(ai.target.startsWith('button'), '⛔ 只落钮（到面板却打不了字）').toBe(false);
  });
});

describe('B8a ③：壳接线源码钉', () => {
  it('命令在册（F6／Shift+F6）＋ctx 两方法＋tabIndex=-1 兜底落点', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'workbench.focusNextPart'");
    expect(defs).toContain("id: 'workbench.focusPreviousPart'");
    expect(defs).toContain("keybinding: { base: 'F6' },");
    expect(defs).toContain("keybinding: { base: 'Shift+F6' },");
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, 'ctx 正向').toContain('focusNextPart: () => focusNextPart(false),');
    expect(shell, 'ctx 反向').toContain('focusPreviousPart: () => focusNextPart(true),');
    expect(shell, '编辑区容器兜底可程序聚焦（⛔ 焦点掉进虚空）')
      .toContain('<div className="ide-editor-main" ref={editorHostRef} tabIndex={-1}>');
  });
  it('编辑区落点＝Monaco 0.57 真输入面（native EditContext——⛔ 回魂只读 textarea 诱饵）', () => {
    const ring = FOCUS_RING.find((p) => p.id === 'editor')!;
    expect(ring.target).toBe('.native-edit-context, .dv-tab');
    expect(ring.target.includes('monaco-editor textarea'), '⛔ F6 落回 IME 诱饵（0.57 只读 textarea——到编辑区却打不了字）').toBe(false);
  });
  it('当前段判定＝最深匹配（底面板区嵌在编辑器宿主里——首配恒判成编辑区＝原地打转，真机实锤）', () => {
    const src = readFile('src/app/focusRing.ts');
    // 最深匹配循环（⛔ findIndex 首配——.ide-editor-host ⊃ [data-workbench-panel-area] 的嵌套在案）
    expect(src).toContain('for (let i = 0; i < available.length; i++) {');
    expect(src.includes('available.findIndex'), '⛔ 回魂环序首配（面板 tab 永远判成在编辑区）').toBe(false);
    // 嵌套真源钉：壳 JSX 里底面板区确在编辑器宿主里（哪天改平级了，这颗钉提醒复核最深匹配的必要性）
    const shell = readFile('src/app/IdeShell.tsx');
    const hostIdx = shell.indexOf('data-workbench-editor ref={editorDropRef}');
    const panelIdx = shell.indexOf('data-workbench-panel-area');
    expect(hostIdx > -1 && panelIdx > hostIdx, '面板区应仍嵌在编辑器宿主内').toBe(true);
  });
});

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
