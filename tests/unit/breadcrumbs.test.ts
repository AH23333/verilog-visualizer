/**
 * UI 拉齐批 B6b 闸：面包屑（源码格顶路径段条）——
 *  ① segmentsOf 纯函数（空段滤掉）；
 *  ② 接线源码钉（SourcePanel 挂载／末段静置不可点／兄弟直读 childrenOf／下钻循环／
 *    isDocRel 分流／连击一枪／诚实三面：读不出 toast・空目录明说・帽咬着 placeHolder 说破）。
 */
import { describe, it, expect } from 'vitest';
import { segmentsOf } from '../../src/app/Breadcrumbs';

describe('B6b ①：segmentsOf 纯函数', () => {
  it('常规分段＋空段滤掉', () => {
    expect(segmentsOf('a/b/c.v')).toEqual(['a', 'b', 'c.v']);
    expect(segmentsOf('top.v')).toEqual(['top.v']);
    expect(segmentsOf('a//b/')).toEqual(['a', 'b']);
  });
});

describe('B6b ②：接线源码钉', () => {
  const bc = readFile('src/app/Breadcrumbs.tsx');
  it('SourcePanel 挂载＋段条锚＋末段静置不可点', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, 'SourcePanel 挂面包屑（path 现读随改名走）').toContain('<Breadcrumbs path={path}');   // B19 起带符号段三 props——钉前缀不钉全串
    expect(bc, '段条锚').toContain('data-workbench-crumbs');
    expect(bc, '目录段按钮锚').toContain('data-workbench-crumb');
    expect(bc, '末段静置锚（⛔ 按钮——它已是你）').toContain('data-workbench-crumb-leaf');
    expect(bc, '末段判据').toContain('const last = i === segs.length - 1;');
  });
  it('点段＝childrenOf 直读同层兄弟（父目录＝segs[0..i-1]）；选目录下钻；选文件按 isDocRel 开格', () => {
    expect(bc, '父目录算式').toContain("const startDir = segs.slice(0, i).join('/');");
    expect(bc, '下钻起点＝父目录').toContain('let dir = startDir;');
    expect(bc, '直读真目录（⛔ 树缓存冒充）').toContain('bridgeChildrenOf(dir)');
    expect(bc, '下钻循环').toContain("if (sel.id.startsWith('dir:')) { dir = sel.id.slice(4); continue; }");
    expect(bc, '开格分流同一颗主人（.djs→doc、其余→src）').toContain('isDocRel(rel) ? { kind: \'doc\', path: rel, name: rel } : { kind: \'src\', path: rel, name: rel }');
    expect(bc, '连击只发一枪（busy 闸⛔ 叠两张快选）').toContain('if (busy) return;');
  });
  it('诚实三面：读不出 toast・空目录明说・帽咬着 placeHolder 说破（⛔ 静默）', () => {
    expect(bc, '读不出＝warn toast').toContain("showNotice(t('没能列出这层目录：{msg}', { msg: errorText(e) }), { severity: 'warn' });");
    expect(bc, '空目录＝明说').toContain("showNotice(t('（空目录）'));");
    expect(bc, '帽咬着＝placeHolder 说破').toContain("t('这层还有更多（已达读取上限）——输入可过滤')");
  });
});

describe('R921：面包屑末段/符号段可缩（B6 的「一律不缩」在 280/320 撑破容器）', () => {
  const bc = readFile('src/app/Breadcrumbs.tsx');
  const css = readFile('src/app/ide.css');
  it('①JSX 收缩锚：末段 seg 带 vv-crumbs-seg-leaf、符号 seg 带 vv-crumbs-seg-symbol', () => {
    expect(bc, '末段 seg 收缩锚（CSS 直选免 :has）').toContain("'vv-crumbs-seg' + (last ? ' vv-crumbs-seg-leaf' : '')");
    expect(bc, '符号 seg 收缩锚').toContain('vv-crumbs-seg vv-crumbs-seg-symbol');
    expect(bc, '符号钮族类（max-width 240 覆盖锚）').toContain('vv-crumbs-btn vv-crumbs-symbol');
  });
  it('②CSS 优先级：末段/符号段也可缩，容器不再被撑破', () => {
    expect(css, '可缩锚（leaf＋symbol）').toContain('.vv-crumbs-seg-leaf, .vv-crumbs-seg-symbol { flex: 0 1 auto; min-width: 0; overflow: hidden; }');
    expect(css, '目录段 seg 可缩（min-width:0 是 flex 收缩的前提）').toContain('.vv-crumbs-seg { display: inline-flex; align-items: center; min-width: 0; flex: 0 1 auto; }');
  });
  it('③CSS 单段占地帽＋省略：目录段 160/符号段 240/文件名 320，且都跟容器收', () => {
    expect(css, '目录段按钮省略链（max-width 160＋ellipsis＋min-width:0——button 默认 min-content 不缩的病源就是它）').toContain('min-width: 0; max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;');
    expect(css, '符号段宽限 240 且跟容器收').toContain('.vv-crumbs-symbol { max-width: min(240px, 100%); min-width: 0; }');
    expect(css, '文件名帽 320 且跟容器收').toContain('.vv-crumbs-leaf { color: var(--ide-chrome-fg); padding: 1px 3px; overflow: hidden; text-overflow: ellipsis; max-width: min(320px, 100%); min-width: 0; white-space: nowrap; }');
  });
});

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
