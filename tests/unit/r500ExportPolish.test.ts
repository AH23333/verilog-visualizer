/**
 * R500-D（44 号档 P2-13/P2-15；出处 35§2）闸：导出下拉打磨＋双画布导出互指说破。
 *  P2-13 CanvasToolbar 导出下拉——Esc 收起（exportOpen 时 window keydown；旧形只有
 *    点外部 mousedown 一条收路）＋下拉项 hover 走 CSS 类（旧形 onMouseEnter/
 *    onMouseLeave 直改 style.background＝JS 手摇样式，键盘焦点态永远拿不到）。
 *  P2-15 双画布导出语义漂移——「JSON」在两处是不同产物（编译模式 .json＝电路数据
 *    快照；沙盒 .djs＝电路文档，含引用部件定义），用户按同一词会拿错文件。修法＝
 *    两处 tooltip 互指说破（35§2 的裁夺——标签已各自可辨，tooltip 补上「另一种
 *    产物」那半句）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '../..');
const readFile = (rel: string): string => readFileSync(join(REPO, rel), 'utf8');

describe('R500 P2-13：导出下拉 Esc＋hover 出 CSS 类', () => {
  const ct = readFile('src/canvas/CanvasToolbar.tsx');
  const css = readFile('src/index.css');
  it('Esc 收起：exportOpen 时挂 window keydown（Escape 关下拉——旧形只有点外部一条收路）', () => {
    expect(ct, 'keydown 监听在场').toContain("window.addEventListener('keydown'");
    expect(ct, 'Escape 分支过全场台账守卫').toContain("if (e.key !== 'Escape' || !escBelongsTo(exportEscId)) return;");
    expect(ct, '收起并还焦导出钮').toContain('exportButtonRef.current?.focus();');
    expect(ct, '卸载摘监听').toContain("window.removeEventListener('keydown'");
    expect(ct, '菜单触发关系').toContain('aria-haspopup="menu"');
    expect(ct, '菜单语义').toContain('role="menu"');
    expect(ct, '菜单项语义').toContain('role="menuitem"');
  });
  it('hover 出 CSS 类：下拉项 className＋index.css 的 :hover 规则（⛔ JS 手摇 style.background）', () => {
    expect(ct, '⛔ onMouseEnter 直改样式还在').not.toContain('onMouseEnter');
    expect(ct, '⛔ onMouseLeave 直改样式还在').not.toContain('onMouseLeave');
    expect(ct, '下拉项挂类').toContain('className="canvas-export-item"');
    expect(css, ':hover 规则在册').toContain('.canvas-export-item:hover { background: var(--surface-hover); }');
  });
});

describe('R667eh：画布导出菜单键盘环', () => {
  const ct = readFile('src/canvas/CanvasToolbar.tsx');
  it('打开即聚焦首项，打开期间方向键/Home/End 在菜单内移焦', () => {
    expect(ct).toContain("querySelector<HTMLButtonElement>('.canvas-export-item')?.focus()");
    expect(ct).toContain("e.key === 'ArrowDown'");
    expect(ct).toContain("e.key === 'ArrowUp'");
    expect(ct).toContain("e.key === 'Home'");
    expect(ct).toContain("e.key === 'End'");
  });
});

describe('R667du：工具条开关态与速度读数可读', () => {
  const ct = readFile('src/canvas/CanvasToolbar.tsx');
  it('波形/输入是开关钮，带 aria-pressed', () => {
    expect(ct).toContain('aria-pressed={waveOpen}');
    expect(ct).toContain('aria-pressed={inputsOpen}');
  });
  it('速度滑条给真实毫秒读数，不读裸步值', () => {
    expect(ct).toContain('aria-valuetext={`${speedMs} ms`}');
  });
});

describe('R500 P2-15：双画布导出互指说破（.json ≠ .djs）', () => {
  const ct = readFile('src/canvas/CanvasToolbar.tsx');
  const st = readFile('src/components/SandboxToolbar.tsx');
  const en = readFile('src/i18n/en.ts');
  it('编译模式 .json 项 tooltip 指破沙盒 .djs（电路数据快照 vs 电路文档）', () => {
    expect(ct).toContain('电路数据快照（.json）');
    expect(ct).toContain('电路文档 .djs');
    expect(ct).toContain('两种产物');
  });
  it('沙盒 .djs 按钮 tooltip 指破编译模式 .json（另一侧同款互指）', () => {
    expect(st).toContain('电路文档（.djs）');
    expect(st).toContain('电路数据快照');
    expect(st).toContain('两种产物');
  });
  it('新 tooltip 两键 en.ts 补译在册', () => {
    expect(en).toContain('电路数据快照（.json）');
    expect(en).toContain('电路文档（.djs）');
  });
});
