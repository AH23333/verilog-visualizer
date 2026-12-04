/**
 * R597／#36：画布顶锚提示条（data-canvas-notice）与底锚迁移条（data-legacy-bar）在
 * 矮宿主里互叠的防回潮钉。
 *
 * 病灶（真窗字据，`.tmpbuild/r595-runC.out.log` R595 C 幕・`.tmpbuild/r597-runC2-base.out.log`
 * 本批基线）：480 档画布宿主 130 高时，notice 长到 89px（top:8 锚）与 legacy 长到 152px
 * （bottom:12 锚）竖向交叠约 89px，legacy 顶溢出宿主上缘 34px＝两条互相盖字；
 * 同幕顺手抓到第三红：legacy 单行硬排把「不再提示」右缘推到 547（宿主右缘 480）＝钮不可达。
 * 修法＝两条各吃「宿主 38%」max-height 帽＋内部纵滚＋legacy flexWrap：
 * 38+38＋顶底锚位⛔ 超宿主＝两臂帽满也遇不上；高档（1920：notice 27・legacy 45）远在帽内＝零回归。
 *
 * 取段教训（尺自身 v1 全红原因）：`data-canvas-notice` 字面在本文件多处出现（注释里还引用
 * 两颗锚名）＝⛔ 用裸锚名取段，必须带上 JSX 属性形 ` style={{` 才唯一。
 *
 * 时间轴教训（本批定案入台账）：notice＝6s transient flash——先在 1920 编再切 480 量＝
 * flash 已过期⛔ 赶不上现场（R595 C 幕只量到单条）。剧本＝m480 先切档、当场编，
 * 两条同在场的窗口里量（`.tmpbuild/r597-probe-c2.json`）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const src = readFileSync(join(ROOT, 'src', 'canvas', 'CanvasApp.tsx'), 'utf8');

// JSX 属性形＝唯一（裸锚名在注释里也被引用，v1 教训）。
// R667sy：notice 后来补了 role=status/aria-live（瞬时提示要播报），整串锚随之更新。
const NOTICE_ANCHOR = 'data-canvas-notice role="status" aria-live="polite" style={{';
const LEGACY_ANCHOR = 'data-legacy-bar style={{';
const segOf = (attr: string, tail: number) => {
  const i = src.indexOf(attr);
  expect(i, `JSX 锚 ${attr} 在册`).toBeGreaterThan(-1);
  return src.slice(i, i + tail);
};

describe('R597 画布顶底两条＝各自 38% 帽＋内滚＋legacy wrap（防互叠回潮）', () => {
  it('data-canvas-notice：maxHeight 38% ＋ overflowY auto 在册', () => {
    const seg = segOf(NOTICE_ANCHOR, 700);
    expect(seg).toMatch(/maxHeight:\s*'38%'/);
    expect(seg).toMatch(/overflowY:\s*'auto'/);
  });

  it('data-legacy-bar：同款帽在册＋flexWrap（钮出宿主第三红的修法）＋两颗钮 shrink 0', () => {
    const seg = segOf(LEGACY_ANCHOR, 1900);
    expect(seg).toMatch(/maxHeight:\s*'38%'/);
    expect(seg).toMatch(/overflowY:\s*'auto'/);
    expect(seg, 'wrap ⛔ 摘＝单行硬排把「不再提示」推出宿主（C2 字据 547>480）').toMatch(/flexWrap:\s*'wrap'/);
    expect(seg.match(/flexShrink:\s*0/g)?.length, '两颗钮 shrink 0 掉一颗＝回潮挤瘪').toBe(2);
  });

  it('R593 偏移法家法⛔ 回潮：两条还是 left/right 归零＋fit-content＋margin auto（⛔ 50%+translateX）', () => {
    for (const attr of [NOTICE_ANCHOR, LEGACY_ANCHOR]) {
      const seg = segOf(attr, 220);
      expect(seg).toMatch(/left:\s*0,\s*right:\s*0,\s*width:\s*'fit-content',\s*margin:\s*'0 auto'/);
      expect(seg, '偏移法居中回潮＝一字一行老病复发').not.toMatch(/left:\s*'50%'/);
    }
  });

  it('帽的算术自证：两条各自 maxHeight 现解析，两帽和＋锚位开销⛔ 超宿主＝帽漂移即红', () => {
    const capOf = (attr: string) => {
      const m = /maxHeight:\s*'(\d+)%'/.exec(segOf(attr, 700));
      expect(m, `${attr} 段里读不到百分数帽`).not.toBeNull();
      return Number((m as RegExpExecArray)[1]);
    };
    const sum = capOf(NOTICE_ANCHOR) + capOf(LEGACY_ANCHOR);
    // 顶锚 8px＋底锚 12px＝宿主 130 时约 15% 的锚位开销；两帽和再加锚位⛔ 超宿主。
    expect(sum + 15, `两帽和 ${sum}＋锚位 15 超了宿主＝互叠回潮`).toBeLessThanOrEqual(100);
  });
});
