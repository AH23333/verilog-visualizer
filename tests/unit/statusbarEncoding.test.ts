/**
 * UI 拉齐批 B73 闸：状态栏补全——
 *  ① fileEncoding 纯逻辑（两档念法／BOM 探测判据——空串/无 BOM＝utf-8，⛔ 编第三档）；
 *  ② workbenchFocus 编码两臂（现读/派到臂/臂缺席照实缺席）；
 *  ③ 接线源码钉（SourcePanel 两臂真编辑形／StatusBar 编码件与点击主人／编辑区摆位／
 *     editorPrefs 写前提示「这会改写整个文件」在编码与 EOL 两条链上都在册／i18n 键）。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { BOM_CHAR, detectEncodingOf, encodingLabel } from '../../src/app/fileEncoding';
import {
  registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel,
  currentFocusEncoding, setFocusEncoding,
} from '../../src/app/workbenchFocus';

afterEach(() => unregisterSourceEditor('src:t.v'));

describe('B73 ①：fileEncoding 纯逻辑', () => {
  it('BOM 探测：首字符 BOM＝utf-8-bom；无 BOM/空串＝utf-8', () => {
    expect(BOM_CHAR.length, 'BOM 常量＝单字符').toBe(1);
    expect(BOM_CHAR.charCodeAt(0), 'BOM 常量＝U+FEFF（⛔ 零宽裸字面值混进源码）').toBe(0xfeff);
    expect(detectEncodingOf(BOM_CHAR + 'module a;')).toBe('utf-8-bom');
    expect(detectEncodingOf('module a;')).toBe('utf-8');
    expect(detectEncodingOf('')).toBe('utf-8');
  });
  it('两档念法（专名原样——⛔ 过 i18n 编中文名）', () => {
    expect(encodingLabel('utf-8')).toBe('UTF-8');
    expect(encodingLabel('utf-8-bom')).toBe('UTF-8 with BOM');
  });
});

describe('B73 ②：workbenchFocus 编码两臂', () => {
  it('现读＋切派到臂', () => {
    const calls: string[] = [];
    registerSourceEditor('src:t.v', {
      path: () => 't.v', selection: () => null,
      encoding: () => 'utf-8',
      setEncoding: (enc) => { calls.push(enc); },
    });
    setActiveSourcePanel('src:t.v');
    expect(currentFocusEncoding()).toBe('utf-8');
    expect(setFocusEncoding('utf-8-bom')).toBe(true);
    expect(calls).toEqual(['utf-8-bom']);
  });
  it('臂缺席＝null/false 照实缺席（⛔ 编一档）', () => {
    registerSourceEditor('src:t.v', { path: () => 't.v', selection: () => null });
    setActiveSourcePanel('src:t.v');
    expect(currentFocusEncoding()).toBeNull();
    expect(setFocusEncoding('utf-8')).toBe(false);
  });
});

describe('B73 ③：接线源码钉', () => {
  it('SourcePanel 两臂＝真编辑形（detect 判据同一颗主人＋applyEdits 插/删 BOM）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('return detectEncodingOf(m.getLineContent(1));');
    expect(shell).toContain('m.applyEdits([{ range: new monaco.Range(1, 1, 1, 1), text: BOM_CHAR }])');
    expect(shell).toContain("m.applyEdits([{ range: new monaco.Range(1, 1, 1, 2), text: '' }])");
  });
  it('StatusBar 编码件＋点击主人＋编辑区摆位', () => {
    const sb = readFile('src/app/StatusBar.tsx');
    expect(sb).toContain('data-workbench-status-encoding');
    expect(sb).toContain('onClick={() => { void pickEncodingInteractive(); }}');
    expect(sb).toContain('{encodingLabel(enc)}');
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('<StatusEncoding />');
  });
  it('写前提示「这会改写整个文件」——编码与 EOL 两条链都在册（取消＝一颗不动）', () => {
    const ep = readFile('src/app/editorPrefs.ts');
    expect(ep).toContain('这会改写整个文件——保存时按 {enc} 落盘。');
    expect(ep).toContain('这会改写整个文件——所有行尾统一为 {eol}，保存时落盘。');
    // 确认框在切臂**之前**（先问再动——⛔ 先切再问＝提示成摆设）
    const eolSeg = ep.slice(ep.indexOf('export async function pickEolInteractive'), ep.indexOf('// ── B73'));
    expect(eolSeg.indexOf('await showConfirm')).toBeLessThan(eolSeg.indexOf('setFocusEol'));
    expect(eolSeg).toContain('if (!ok) return;');
    const encSeg = ep.slice(ep.indexOf('export async function pickEncodingInteractive'), ep.indexOf('// ── B21'));
    expect(encSeg.indexOf('await showConfirm')).toBeLessThan(encSeg.indexOf('setFocusEncoding'));
    // 编码段⛔ 记档（文档属性不是偏好——EOL 同款纪律；段界到 B21 前〔那节有自己的合法档〕）
    expect(encSeg).not.toContain('localStorage');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ['选择文件编码', '更改文件编码', '更改行尾序列', '这会改写整个文件——保存时按 {enc} 落盘。', '这会改写整个文件——所有行尾统一为 {eol}，保存时落盘。', '切换']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
  });
});

// R624（UX4-240/193 双红・台架幕 r624-status 定罪）：状态栏窄档让位序＋左簇 flex 化。
// 罪证：527 档右簇全载越条右缘（problems 钮 104px 只剩 35px・中心在屏外＝红线读数不可点）；
// 左簇整行 nowrap ellipsis 把 problems 钮一起顶出 clip。修码＝@media 逐档收低优先件
// （⛔ 铃与问题计数永不收）＋左簇 span 单独可缩。本钉＝让位序字面（改档先改真窗幕再动钉）。
describe('R624 状态栏窄档让位', () => {
  const css = readFile('src/app/ide.css').replace(/\r\n/g, '\n');
  it('左簇 flex 化：长路径 ellipsis 只吃自己，problems 钮 flex:none 永驻', () => {
    expect(css).toContain('.ide-status-left { min-width: 0; display: flex; align-items: center; overflow: hidden; }');
    expect(css).toContain('.ide-status-left > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }');
    expect(css).toContain('.ide-status-left > .ide-status-item { flex: none; }');
  });
  it('让位序在册（900/780/700/640/560 五档・⛔ 铃与问题计数出现在收起名单）', () => {
    for (const [w, attr] of [[900, 'encoding'], [780, 'eol'], [700, 'tabsize'], [640, 'language'], [560, 'cursor']] as const) {
      expect(css, `${w}px 档收 ${attr}`).toContain(`@media (max-width: ${w}px) { .ide-status-item[data-workbench-status-${attr}] { display: none; } }`);
    }
    expect(css, '560 档问题钮图标让位（计数文本留守）').toContain('.ide-status-item[data-workbench-status-problems] .codicon { display: none; }');
    for (const never of ['bell', 'problems']) {
      expect(css, `${never}＝信息红线⛔ 被 media 收起`).not.toMatch(new RegExp(`max-width[^)]*\\) \\{[^}]*status-${never}\\] \\{ display: none`));
    }
  });
  it('oracle C 面＝ellipsis 截尾豁免・裸 hidden clip 仍报（⛔ 放水回潮）', () => {
    const oracle = readFile('tests/_sweepOracle.cjs');
    expect(oracle).toContain("c.textOverflow.indexOf('ellipsis')");
    expect(oracle).toMatch(/if \(\/auto\|scroll\/\.test\(c\.overflowX \+ ' ' \+ c\.overflow\)\) \{ scroll = true; break; \} if \(c\.textOverflow/);
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
