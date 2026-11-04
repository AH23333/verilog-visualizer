/**
 * 批次⑭／§6-B：`shared/windowOpenMode.ts` 那颗决策主人的常驻证人。
 * 覆盖面（用户口径）：3 值 × remember × 三入口——前三段量函数本体，
 * 末段量"三入口⛔ 各写一套"（源码级钉：Home/IdeShell 的开项目臂只许走那颗共用决策，⛔ 直调 `vvh_open_project`）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  parseOpenWindowMode, readWindowOpenMode, decideOpenWindow, modeForRememberedChoice, setTopLevelJsonString,
} from '../../shared/windowOpenMode';
import { VV_WINDOW_OPEN_MODE, findWindowOpenSpec } from '../../shared/hostConfig';
import { parseJsonc } from '../../shared/jsonc';

describe('window.openFoldersInNewWindow/openFilesInNewWindow 决策主人（批次⑭）', () => {
  it('① 名册：两颗键、缺省 prompt、名单 on/off/prompt（⛔ 多一颗也⛔ 少一颗）', () => {
    expect(VV_WINDOW_OPEN_MODE.map((s) => s.key)).toEqual(['window.openFoldersInNewWindow', 'window.openFilesInNewWindow']);
    for (const s of VV_WINDOW_OPEN_MODE) {
      expect(s.def).toBe('prompt');
      expect(s.enumOf).toEqual(['on', 'off', 'prompt']);
    }
    expect(findWindowOpenSpec('folder').kind).toBe('folder');
    expect(findWindowOpenSpec('file').kind).toBe('file');
  });

  it('② 3 值 × 决策：on→新窗、off→本窗、prompt→问', () => {
    expect(decideOpenWindow('on')).toBe('newWindow');
    expect(decideOpenWindow('off')).toBe('currentWindow');
    expect(decideOpenWindow('prompt')).toBe('ask');
  });

  it('③ 取舍：认不出的一律 prompt（缺省即询问，⛔ 静默折成 on/off）', () => {
    expect(parseOpenWindowMode('on')).toBe('on');
    expect(parseOpenWindowMode('off')).toBe('off');
    expect(parseOpenWindowMode('prompt')).toBe('prompt');
    for (const bad of [undefined, null, 'ON', 'always', true, 1, '', {}, []]) {
      expect(parseOpenWindowMode(bad), `坏值 ${JSON.stringify(bad)} 该落 prompt`).toBe('prompt');
    }
    // 读侧只认顶层平名（VS Code 自家形状）；⛔ 在 verilogViz 子对象里找
    expect(readWindowOpenMode({ 'window.openFoldersInNewWindow': 'off' }, 'folder')).toBe('off');
    expect(readWindowOpenMode({ 'window.openFilesInNewWindow': 'on' }, 'file')).toBe('on');
    expect(readWindowOpenMode({ verilogViz: { 'window.openFoldersInNewWindow': 'off' } }, 'folder'), '嵌套那一形⛔ 是这两颗的写法').toBe('prompt');
    expect(readWindowOpenMode(null, 'folder')).toBe('prompt');
    expect(readWindowOpenMode({ 'window.openFoldersInNewWindow': 3 }, 'folder')).toBe('prompt');
  });

  it('④ remember：勾上＝新窗写 on、本窗写 off（下次不再问）', () => {
    expect(modeForRememberedChoice('newWindow')).toBe('on');
    expect(modeForRememberedChoice('currentWindow')).toBe('off');
  });

  it('⑤ 保形改写：替换只动值、插入⛔ 咬注释、空档⛔ 留尾逗号', () => {
    // 已在＝原位替换值，前后一切照旧
    const src = '{\n  // 用户的注释\n  "window.openFoldersInNewWindow": "prompt",\n  "editor.fontSize": 14\n}';
    const got = setTopLevelJsonString(src, 'window.openFoldersInNewWindow', 'off');
    expect(got).toBe('{\n  // 用户的注释\n  "window.openFoldersInNewWindow": "off",\n  "editor.fontSize": 14\n}');
    // 不在＝插到第一个 `{` 后，原有内容⛔ 动
    const ins = setTopLevelJsonString('{\n  "editor.fontSize": 14\n}', 'window.openFilesInNewWindow', 'on');
    expect(ins).toBe('{\n  "window.openFilesInNewWindow": "on",\n  "editor.fontSize": 14\n}');
    // 空对象／空档＝插一颗⛔ 带尾逗号（JSON.parse 当场红的那一形）
    expect(setTopLevelJsonString('{}', 'window.openFoldersInNewWindow', 'on')).toBe('{\n  "window.openFoldersInNewWindow": "on"\n}');
    expect(setTopLevelJsonString('', 'window.openFoldersInNewWindow', 'on')).toBe('{\n  "window.openFoldersInNewWindow": "on"\n}\n');
    // 插完的档 parseJsonc 真读得回那颗（写读两头对得上）
    const fold = (s: string): unknown => { const r = parseJsonc(s); return r.ok ? r.value : null; };
    expect(readWindowOpenMode(fold(got), 'folder')).toBe('off');
    expect(readWindowOpenMode(fold(ins), 'file')).toBe('on');
  });

  it('⑥ 三入口共用那颗臂（源码钉：开项目的腿只走 openProjectWindow，⛔ 再各写一套直调 vvh_open_project）', () => {
    const read = (p: string) => readFileSync(join(__dirname, '..', '..', p), 'utf8');
    const home = read('src/app/Home.tsx');
    const ide = read('src/app/IdeShell.tsx');
    expect(home).toContain("from './openWindowDecision'");
    expect(ide).toContain("from './openWindowDecision'");
    // 最近项目行／打开文件夹钮／重开当前根（Home 三处）＋菜单 openProject/reopenProject（IdeShell 两处）
    expect((home.match(/openProjectWindow\(/g) ?? []).length).toBe(3);
    expect((ide.match(/openProjectWindow\(/g) ?? []).length).toBe(2);
    expect(home, '开项目的腿⛔ 再有直调').not.toContain("desktopInvoke('vvh_open_project'");
    expect(ide, '开项目的腿⛔ 再有直调').not.toContain("desktopInvoke('vvh_open_project'");
  });
});
