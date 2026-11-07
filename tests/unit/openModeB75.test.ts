/**
 * UI 拉齐批 B75 闸：工程打开模式盘点＋拖拽核用——
 *  ① 询问框项序钉（「在本窗口打开」排首〔父会话口径〕、两颗齐全、记住勾在册）＋缺省档读数钉
 *    （名册 def='prompt'＝每次询问；认不出一律 prompt——⛔ 静默折成挑过了）；
 *  ② 设置行在册钉（WindowOpenRows 挂 VV_WINDOW_OPEN_MODE 名册派生、data-testid 锚）；
 *  ③ 资源管理器拖拽读数钉（onMove 编排：冲突询问/Ctrl 复制分流/子树拦截/失效链——纯算子族
 *    已在 explorerTree.test ⑯⑰ 钉，本文件钉编排接线）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseOpenWindowMode, decideOpenWindow } from '../../shared/windowOpenMode';
import { VV_WINDOW_OPEN_MODE } from '../../shared/hostConfig';

describe('B75 ①：打开模式现状读数', () => {
  it('缺省＝每次询问（名册 def 与取舍同读——不是「直接新开窗口不问」）', () => {
    for (const s of VV_WINDOW_OPEN_MODE) expect(s.def).toBe('prompt');
    expect(parseOpenWindowMode(undefined)).toBe('prompt');
    expect(decideOpenWindow('prompt')).toBe('ask');
    expect(decideOpenWindow('off')).toBe('currentWindow');
    expect(decideOpenWindow('on')).toBe('newWindow');
  });
  it('询问框：本窗口排首、两颗齐、记住勾在册', () => {
    const dec = readFile('src/app/openWindowDecision.ts');
    const cur = dec.indexOf("{ id: 'currentWindow'");
    const nw = dec.indexOf("{ id: 'newWindow'");
    expect(cur, '「在本窗口打开」缺席').toBeGreaterThan(0);
    expect(nw, '「在新窗口打开」缺席').toBeGreaterThan(0);
    expect(cur, '本窗口要排首（父会话口径）').toBeLessThan(nw);
    expect(dec).toContain("rememberLabel: t('记住我的选择，不再询问')");
    expect(dec).toContain('showPickWithRemember');
    expect(dec).toContain('return { canceled: true }');   // 取消＝一颗不开
  });
});

describe('B75 ②：设置行在册（设置里能定默认模式）', () => {
  it('WindowOpenRows 名册派生＋写回同一颗主人', () => {
    const sp = readFile('src/canvas/SettingsPanel.tsx');
    expect(sp).toContain('data-testid="set-window-open"');
    expect(sp).toContain('VV_WINDOW_OPEN_MODE.map');
    expect(sp).toContain('writeWindowMode(kind, value)');
  });
});

describe('B75 ③：资源管理器拖拽读数钉（onMove 编排接线）', () => {
  it('修饰键分流＋冲突询问＋子树拦截＋失效链', () => {
    const tree = readFile('src/app/UnifiedTree.tsx');
    // Ctrl＝复制、Shift/无键＝移动（VS Code 口径）——dragover capture 记账、onMove 现读
    expect(tree).toContain('dragMod.current = { ctrl: e.ctrlKey, shift: e.shiftKey }');
    expect(tree).toContain('const copy = !!mod?.ctrl;');
    // 冲突询问（⛔ 静默覆盖/静默让位）——覆盖只给文件→文件、重命名走 conflictFreeCopyName
    expect(tree).toContain("showPick({");
    expect(tree).toContain('目标目录已有同名项');
    expect(tree).toContain('conflictFreeCopyName');
    // 三颗 RPC 分流：复制／覆盖移动（copy+删源）／普通移动
    expect(tree).toContain('await bridgeCopyPath(rel, to, overwrite ? true : undefined)');
    expect(tree).toContain('await bridgeDeletePath(rel)');
    expect(tree).toContain('await bridgeRenamePath(rel, to)');
    // 拖目录进自己子树＝诚实报错（isDescendantTarget——段界判据纯件已钉）
    expect(tree).toContain('isDescendantTarget(rel, target)');
    // 落完失效各源父目录＋目标目录（失败颗照样重取＝视觉回滚）
    expect(tree).toContain('invalidateDirs([...dirs])');
  });
  it('拖拽视觉诚实钉（nodrop 禁止光标——arborist 已⛔ 落，hover 期不许给可落假脸）', () => {
    const tree = readFile('src/app/UnifiedTree.tsx');
    expect(tree).toContain("row.classList.add('ide-node-nodrop')");
    expect(tree).toContain('disableDrop={dropGuard}');
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
