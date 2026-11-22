// R517（18 号档 C1/C3/C4）：faithful 逐字节还原链缺角＋右键菜单陈旧闭包的接线钉。
// C3/C4 是行为级修复，但装载路径吃 paper/digitaljs（node 无 jsdom）⇒ 源码钉钉住接线形状
// （R11.1 白名单同源纪律：粘贴 pasteClipboard / 装载 loadCells 两条链必须等高）；
// C1 是闭包身份问题（首帧冻结），同样只能源码钉。变异验证：摘任一刀对应钉即红。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('C3：loadCells 的 Subcircuit 分支补齐外壳行字段还原（faithful 缺角一）', () => {
  const src = read('src/lib/sandboxLoad.ts');
  it('mirror 经 ctorParams 构造期带出（分支手拼 subArgs 不经 spawnCell 的 extra 合并——显式带出）', () => {
    expect(src).toContain('const subExtra = ctorParams(c);');
    expect(src).toContain('if (subExtra.mirror) subArgs.mirror = subExtra.mirror;');
  });
  it('label/order/angle 三行字段 set 还原（原先只补 angle 即 continue）', () => {
    // R542（F9 吞错收口）重钉：裸 try/set 旧形改 setTracked（语义不变——还原仍走 cell.set，
    // 失败从静默改记账）。三字段各自仍有条件守卫＋tracked set。
    expect(src).toContain("if (c.label != null) setTracked(sub, 'label', c.label, c);");
    expect(src).toContain("if (c.order != null) setTracked(sub, 'order', c.order, c);");
    expect(src).toContain("if (c.angle) setTracked(sub, 'angle', c.angle, c);");
  });
  it('migrateMirror＋applyMirror 重挂（旧档屏幕语义迁移＋镜像落地——通用路径同款）', () => {
    // R542 重钉：migrateMirror 加 losses 记账参数（第三参）、applyMirror 收进 applyMirrorTracked。
    expect(src).toContain('const subMirrored = migrateMirror(c, sub, losses);');
    expect(src).toContain('applyMirrorTracked(sub, c)');
  });
});

describe('C4：loadCells 对 Annotation 显式带回 instance attrs/size（faithful 缺角二——pasteClipboard 同款）', () => {
  const src = read('src/lib/sandboxLoad.ts');
  it('Annotation 分支在 cellExtra 上带出 attrs/size（ctorParams 不含它们 ⇒ 重建后只剩 {label:{text}}）', () => {
    expect(src).toContain("if (c.type === 'Annotation') {");
    expect(src).toContain('if (c.attrs) cellExtra.attrs = c.attrs;');
    expect(src).toContain('if (c.size) cellExtra.size = c.size;');
  });
  it('与 pasteClipboard 的形状互证：粘贴侧同款显式带回（两条装载链等高——摘掉任一侧＝漂移）', () => {
    const canvas = read('src/components/SandboxCanvas.tsx');
    expect(canvas).toContain("...(c.type === ANNOTATION_TYPE ? { attrs: c.attrs, size: c.size } : {})");
  });
});

describe('C1：右键空白菜单改「ref 持本次渲染闭包」（canvasPushRef 同款形状——三个导出口原先冻结首帧闭包）', () => {
  const src = read('src/components/SandboxCanvas.tsx');
  it('菜单体经 ref 每帧赋新闭包（activeFile/handler 永远当帧——原先 useCallback deps 恒定⇒捕获首帧 null）', () => {
    expect(src).toContain('const openBlankMenuRef = useRef<(x: number, y: number) => void>(() => {});');
    expect(src).toContain('openBlankMenuRef.current = (x: number, y: number) => {');
  });
  it('稳定蹦床：openBlankMenu 身份恒定（画布重建 effect 的 deps 不翻新），派发走 ref', () => {
    expect(src).toContain('const openBlankMenu = useCallback((x: number, y: number) => openBlankMenuRef.current(x, y), []);');
    expect(src, '旧形状（useCallback 直持菜单体）必须已摘净').not.toContain('const openBlankMenu = useCallback((x: number, y: number) => {');
  });
  it('三个导出口仍在菜单体内（网表/JSON/SVG——动作本身不搬家，只换闭包来源）', () => {
    expect(src).toContain("{ label: t('导出 SVG'), id: 'export-svg', action: () => handleExportSvg() }");
    expect(src).toContain("{ label: t('导出综合网表 (.v)'), id: 'export-netlist', action: () => handleExportNetlist() }");
    expect(src).toContain("if (activeFile) handleExportDjs(activeFile); } }");
  });
});
