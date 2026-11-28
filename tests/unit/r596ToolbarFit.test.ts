/**
 * R596／#34：沙盒工具条窄段防「竖排一字一行＋六行顶爆画布」钉（v2 形）。
 *
 * 病灶（真窗字据 .tmpbuild/r596-runGeo/Dock.out.log·旧 dist）：480+坞开＝宿主 100 档，
 * topbar `flexWrap:'wrap'` 长出 **665 高**把画布整个顶出宿主，六颗钮被压到 min-content＝
 * 「自定义门」五字竖排三行（h54/h65）。
 * v1 修形（单行＋overflowX 滚动）被真窗否掉：480+坞开＝dbg 独占可视把六钮推进滚动深处，
 * 1920+坞开＝尾部两颗进滚动＝高档⛔ 逐字回归（`.tmpbuild/r596-postDock.out.log` 字据）。
 * v2＝wrap 留着＋钮固有宽（sm nowrap+flexShrink:0）＋dbg 内部自包（wrap＋minWidth:0＋
 * nowrap 继承）＋maxHeight 帽＋overflowY 滚——1920 两行全显形⛔ 变。
 * post 真窗字据＝`.tmpbuild/r596-post*.out.log`（本账历史节，⛔ 写死在尺）。
 *
 * 本尺只钉**源码字面**（防回潮）：wrap 摘掉＝红；钮样式摘 whiteSpace/flexShrink＝红；
 * 帽摘掉＝红（六行顶爆回潮）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, ...rel.split('/')), 'utf8');
const src = read('src/components/SandboxToolbar.tsx');

describe('R596 沙盒工具条＝wrap＋固有宽＋高度帽（v2 防回潮）', () => {
  it('topbar：wrap 留着（v1 单行滚动形被真窗否）＋maxHeight 帽＋overflowY auto（防六行顶爆）', () => {
    const i = src.indexOf('data-sandbox-topbar');
    expect(i, 'data-sandbox-topbar 锚还在').toBeGreaterThan(-1);
    const seg = src.slice(i, i + 520);
    expect(seg, 'wrap ⛔ 再摘（高档两行全显靠它）').toMatch(/flexWrap:\s*'wrap'/);
    expect(seg).toMatch(/maxHeight:\s*132/);
    expect(seg).toMatch(/overflowY:\s*'auto'/);
    expect(seg, '横向⛔ hidden＝64px 现场把 91px 钮切掉＝不可达').toMatch(/overflowX:\s*'auto'/);
    expect(seg, 'v1 单行滚动形回潮').not.toMatch(/flexWrap:\s*'nowrap'/);
  });

  it('sm（所有文本钮共用的样式体）：whiteSpace nowrap＋flexShrink 0（钮保固有宽＝⛔ 挤成竖排）', () => {
    const i = src.indexOf('const sm: CSSProperties');
    expect(i).toBeGreaterThan(-1);
    const seg = src.slice(i, src.indexOf('};', i));
    expect(seg).toMatch(/whiteSpace:\s*'nowrap'/);
    expect(seg).toMatch(/flexShrink:\s*0/);
  });

  it('debug-bar：flexShrink 0＋whiteSpace nowrap（dock2 实证反面：shrink 形被压 w42⇒滑条切、内部 wrap 出 h174 顶爆帽）', () => {
    const i = src.indexOf('data-sandbox-debug-bar');
    expect(i).toBeGreaterThan(-1);
    const seg = src.slice(i, i + 320);
    expect(seg).toMatch(/flexShrink:\s*0/);
    expect(seg).toMatch(/whiteSpace:\s*'nowrap'/);
    expect(seg, 'dbg 内部 wrap 形回潮＝h174 顶爆帽').not.toMatch(/flexWrap:\s*'wrap'/);
  });

  it('gate 名输入框：flexShrink 0（宽 110 的输入⛔ 被压成竖条）', () => {
    expect(src).toMatch(/width:\s*110,\s*flexShrink:\s*0/);
  });

  it('锚名在册（gateAnchors 同源防漂）：六颗受治钮的 data-* 一字不动', () => {
    for (const a of ['data-testid="save-file"', 'data-testid="save-as-gate"', 'data-testid="expr-gen"',
      'data-testid="export-netlist"', 'data-sandbox-bindings', 'data-sandbox-drc-run']) {
      expect(src.includes(a), `锚 ${a} 掉字`).toBe(true);
    }
  });
});
