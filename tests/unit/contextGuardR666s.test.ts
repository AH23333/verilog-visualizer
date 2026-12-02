/**
 * R666s（c16）：workbench webview 缺省右键菜单闸。
 * 定罪：app.html 无 document 级 contextmenu 拦——空处右击直出 WebView2「刷新/打印/检查」
 * 原生菜单（画布域级有形，工作台没抄到）。
 * 钉面：①②行为＝假 host（DI 口正身；jsdom 不在册⛔ 为测试装依赖）装闸吃到 preventDefault・
 * 拆卸真拆；③接线＝main.tsx boot 装闸（漏装即罪）；④bubble 相纪律（⛔ capture 绞杀自绘菜单）；
 * ⑤页内自绘菜单链在场形证。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { installContextMenuGuard } from '../../src/app/contextGuard';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

/** jsdom ⛔ 不在册——假 host 记 listeners（dispatch 真走同款路径：handlers 逐个调＋事件记默认态）。 */
function fakeHost() {
  const ls = new Set<(e: Event) => void>();
  return {
    addEventListener: (type: string, fn: EventListenerOrEventListenerObject) => { if (type === 'contextmenu') ls.add(fn as (e: Event) => void); },
    removeEventListener: (type: string, fn: EventListenerOrEventListenerObject) => { if (type === 'contextmenu') ls.delete(fn as (e: Event) => void); },
    fire: (target?: unknown) => { const e = { prevented: false, target: target ?? null, preventDefault() { this.prevented = true; } }; ls.forEach((f) => f(e as unknown as Event)); return e.prevented; },
  };
}

describe('R666s（c16）：右键菜单闸五钉', () => {
  it('① 闸装后右击＝缺省菜单被拦', () => {
    const host = fakeHost();
    const off = installContextMenuGuard(host);
    expect(host.fire(), '① 原生菜单应被 preventDefault').toBe(true);
    off();
  });

  it('② 拆卸闭包真拆（⛔ 摘不掉的闸）', () => {
    const host = fakeHost();
    const off = installContextMenuGuard(host);
    off();
    expect(host.fire(), '② 拆后不再吃拦').toBe(false);
  });

  it('③ 接线在册——main.tsx boot 装闸（工作台正门漏装＝本批罪复）', () => {
    expect(read('src/app/main.tsx'), '③ boot 接线').toContain('installContextMenuGuard(document)');
  });

  it('④ bubble 相纪律——⛔ capture:true 回潮（capture 抢跑＝绞杀页内自绘菜单）', () => {
    const g = read('src/app/contextGuard.ts');
    expect(g.replace(/\r\n/g, '\n'), '④ 注册腿⛔ 第三参 true').not.toMatch(/addEventListener\('contextmenu',\s*onContextMenu,\s*true/);
  });

  it('⑤ 自绘菜单链在场（闸只吃缺省面——四家先拦件名册核实在）', () => {
    expect(read('src/app/TabMenu.tsx'), '⑤ tab 菜单').toContain("addEventListener('contextmenu'");
    expect(read('src/app/TerminalPanel.tsx'), '⑤ 终端菜单').toContain("addEventListener('contextmenu'");
    expect(read('src/components/SandboxFileTree.tsx'), '⑤ 文件树菜单').toContain('onContextMenu');
    expect(read('src/app/UnifiedTree.tsx'), '⑤ 统一树菜单').toContain('onContextMenu');
  });

  it('⑥ 输入域豁免（R666t・c16 自连坐账收口）——input/textarea/contenteditable 右击放原生剪贴链', () => {
    const host = fakeHost();
    const off = installContextMenuGuard(host);
    const editable = (sel: string) => ({ closest: (q: string) => (q.includes('input') && sel === 'input') || (q.includes('textarea') && sel === 'textarea') || (q.includes('contenteditable') && sel === 'ce') ? {} : null });
    expect(host.fire(editable('input') as never), '⑥ input 放行（粘贴链⛔ 断）').toBe(false);
    expect(host.fire(editable('textarea') as never), '⑥ textarea 放行').toBe(false);
    expect(host.fire(editable('ce') as never), '⑥ contenteditable 放行').toBe(false);
    expect(host.fire({ closest: () => null } as never), '⑥ 非输入域照拦').toBe(true);
    expect(host.fire(null), '⑥ 无 target 兜底照拦（⛔ 漏放）').toBe(true);
    off();
  });
});
