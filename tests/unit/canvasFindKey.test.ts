/**
 * Ctrl+F 部件搜索的分流钉（用户裁决在档〔partSearch.ts 模块头〕：画布聚焦＝部件搜索；
 * 编辑器聚焦＝Monaco 自己吃〔stop propagation〕；其余焦点〔树/面板/状态栏〕＝谁都不吃）。
 *  ① 判定件 isCanvasFindKey 纯逻辑（活动格信号×输入守卫×修饰键矩阵）；
 *  ② 接线钉：CanvasPanel 传 paneActive＝dockview isActive、CanvasApp 吃判定件（⛔ 回潮成组件内 if）。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isCanvasFindKey } from '../../src/lib/partSearch';

const read = (p: string): string => readFileSync(join(__dirname, '..', '..', p), 'utf8');
const key = (over: Partial<{ key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; targetTag: string | null }>) => ({
  key: 'f', ctrlKey: true, metaKey: false, shiftKey: false, targetTag: 'DIV', ...over,
});

describe('① isCanvasFindKey 纯逻辑（分流矩阵）', () => {
  it('画布活动＋普通焦点＝开部件搜索；输入框守卫＝不吃', () => {
    expect(isCanvasFindKey(key({}), true), '画布活动＋Ctrl+F＝部件搜索').toBe(true);
    expect(isCanvasFindKey(key({ targetTag: 'INPUT' }), true), '输入框里＝不吃（找的是框内文本）').toBe(false);
    expect(isCanvasFindKey(key({ targetTag: 'TEXTAREA' }), true), 'TEXTAREA＝不吃').toBe(false);
    expect(isCanvasFindKey(key({ targetTag: 'SELECT' }), true), 'SELECT＝不吃').toBe(false);
  });
  it('本格不在活动＝⛔ 全窗口拦（焦点在树/别格也弹＝抢别格的枪——本钉的正主）', () => {
    expect(isCanvasFindKey(key({}), false), 'paneActive=false＝不吃').toBe(false);
    expect(isCanvasFindKey(key({ targetTag: 'INPUT' }), false), '非活动＋输入框＝更不吃').toBe(false);
  });
  it('扩展壳 webview（paneActive=undefined——窗内只有画布）＝旧行为照旧', () => {
    expect(isCanvasFindKey(key({}), undefined), 'webview 单文档＝照开').toBe(true);
    expect(isCanvasFindKey(key({ targetTag: 'INPUT' }), undefined), 'webview 输入框＝不吃').toBe(false);
  });
  it('修饰键矩阵：Cmd(mac)＝开；Ctrl+大写 F＝开；Ctrl+Shift+F＝⛔（全局搜索的枪——双触发）；裸 F／Ctrl+G＝不吃', () => {
    expect(isCanvasFindKey(key({ ctrlKey: false, metaKey: true }), true), 'mac Cmd+F＝开').toBe(true);
    expect(isCanvasFindKey(key({ key: 'F' }), true), 'Ctrl+大写 F＝开（⇕ toLowerCase）').toBe(true);
    expect(isCanvasFindKey(key({ shiftKey: true }), true), 'Ctrl+Shift+F＝不吃（Mod+Shift+F＝全局搜索＝双触发弹两层——旧形同病）').toBe(false);
    expect(isCanvasFindKey(key({ ctrlKey: false, metaKey: false }), true), '裸 F＝不吃').toBe(false);
    expect(isCanvasFindKey(key({ key: 'g' }), true), 'Ctrl+G＝不吃（转到行的枪）').toBe(false);
  });
});

describe('② 接线钉（⛔ 回潮）', () => {
  it('CanvasPanel 传 paneActive＝dockview isActive（⇔ SourcePanel 同款房规）', () => {
    const shell = read('src/app/IdeShell.tsx');
    expect(shell, 'CanvasPanel 接线').toContain('paneActive={!!props.api.isActive}');
  });
  it('CanvasApp 吃判定件（⛔ 组件内再写 if 分流）＋effect 随 paneActive 重挂', () => {
    const app = read('src/canvas/CanvasApp.tsx');
    expect(app, '判定件在引').toContain('isCanvasFindKey');
    expect(app, 'paneActive 进 props').toContain('paneActive?: boolean');
    expect(app, 'effect 依赖 paneActive').toContain('[paneActive]');
  });
});
