// R602／#42 钉：三横幅同场（红+蓝+橙）与 doc 空画布胶囊的共存互斥字面。
// 现场字据（两幕真窗，⛔ 只靠字面）——
//   一幕 .tmpbuild/r602-three.out.log：开 r602_three.djs（loop+leaf+ghost 三颗 cells）
//     1440x300 堆 [637,190,514,84] 三条全在场（cycle-warn 43 / bind-hard 27 / bind-audit 43），
//     sh=125 ch=84 滚到底 lastBottom 274 <= opBottom 278 reach=true；
//     480x260 宿主 [277,203,203,35] 帽 23，sh=325 滚到底 lastBottom 234 <= 238 reach=true；
//     1920x1152 三条正常高 27/27/33 sh=ch=100 帽外＝零回归。
//   二幕 .tmpbuild/r602-three2.out.log：开 r595leaf.djs（docMode＋空画布）同场 stack=false
//     ＝「堆与胶囊共存」在字面上物理不可成立（下述 v2/v3），不是漏量。
// 因此 R601 账「仍开着①②」双清：①三兄弟堆内自滚可达（一幕）②胶囊共存＝互斥（二幕+v4）。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = readFileSync(resolve(__dirname, '../../src/components/SandboxCanvas.tsx'), 'utf8');
const GATE = "if (!cycleWarn && !hardHits.length && !(doc?.onFixBindings && autoHits.length > 0)) return null;";
const GUIDE_COND = 'docEmptyGuideHiddenFor !== doc?.name';

describe('R602 三横幅同场与胶囊共存互斥', () => {
  it('v1 堆门唯一在册＝三源全空才撤堆（三兄弟⛔ 各自对位回潮）', () => {
    expect(SRC.split(GATE).length - 1).toBe(1);
    for (const a of ['data-sb-cycle-warn', 'data-sb-bind-hard', 'data-sb-bind-audit']) {
      expect(SRC).toContain(a);
    }
  });
  it('v2 胶囊门含空画布判据＝有 cells 才谈得上 bind 条', () => {
    expect(SRC.split(GUIDE_COND).length - 1).toBe(1);
    const i = SRC.indexOf(GUIDE_COND);
    expect(SRC.slice(i, i + 200)).toContain('getCells().length === 0');
  });
  it('v3 堆门与胶囊门⛔ 互相引用＝同帧同时在场需非空画布且零 cells（物理互斥）', () => {
    const gi = SRC.indexOf(GUIDE_COND);
    const si = SRC.indexOf(GATE);
    expect(gi).toBeGreaterThan(-1);
    expect(si).toBeGreaterThan(-1);
    // 胶囊条件段里⛔ 出现任何 bar 源变量（堆在场与否不吃胶囊，反之亦然）
    const guideSeg = SRC.slice(gi, SRC.indexOf('>', SRC.indexOf('data-sb-doc-empty-guide', gi)));
    for (const v of ['cycleWarn', 'hardHits', 'autoHits']) {
      expect(guideSeg).not.toContain(v);
    }
    // 堆门段里⛔ 出现胶囊判据
    expect(SRC.slice(si, si + GATE.length)).not.toContain('docEmptyGuideHiddenFor');
  });
  it('v4 一幕在册帽形⛔ 被后续批退掉（R600/R601 双帽字面仍在册）', () => {
    const i = SRC.indexOf('data-sb-banner-stack style={{');
    const stackSeg = SRC.slice(i, SRC.indexOf('}}>', i));
    expect(stackSeg).toContain("maxHeight: 'calc(100% - 12px)'");
    expect(stackSeg).toContain("overflowY: 'auto'");
    const g = SRC.indexOf('data-sb-doc-empty-guide style={{');
    const guideStyle = SRC.slice(g, SRC.indexOf('}}>', g));
    expect(guideStyle).toContain("maxHeight: 'calc(100% - 16px)'");
    expect(guideStyle).toContain("overflowY: 'auto'");
    // R667sy：播报落在文本 span，容器只留锚点。
    expect(SRC.slice(g, g + 1200)).toContain('<span role="status">');
  });
});
