/**
 * R360／#202 闸：侧栏交互精修（P0 第 6 刀）——可拖宽度＋折叠节＋头部动作区（VS Code 侧栏形）。
 * 钉四面：
 *  ① **可拖宽度**：右缘拖拽手柄（pointer capture 跟手）＋180–480 夹紧（clampSide 单主人）＋
 *     localStorage 记住（UI 临时态——与 last-project.json〔工程态〕分档）＋CSS var --wb-side
 *     （grid 列跟 var 走，Workbench 根 setProperty）；
 *  ② **折叠节**：源码/文档两节各自可折叠（VS Code 侧栏 section 形——节头点击＋chevron 旋转＋
 *     计数）；节体＝arborist 平铺树（清单本就是平的字符串数组——层级树是后续刀）；
 *  ③ **头部动作区**：刷新清单（reload 主人＝轮询共用，⛔ 两处各拉一遍）＋折叠全部/展开全部
 *     （真 toggle secOpen）；⛔「更多…」假菜单（画在那但点不出真东西）；
 *  ④ **真数据不回退**：拆节后 listSources/listDocs 桥读数仍在（⛔ 硬编码假树＝假权威老病灶）＋
 *     激活分流（src:→只读格/doc:→doc.html 编辑器）原样。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `R360 文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8');
};

describe('R360／#202：侧栏交互精修（可拖宽度・折叠节・头部动作区）', () => {
  const wb = read('src/app/Workbench.tsx');
  const css = read('src/index.css');

  it('① 可拖宽度：手柄＋夹紧主人＋localStorage 记住＋CSS var（grid 列跟走）', () => {
    expect(wb, '夹紧域常量（VS Code 同族：太窄树名全截断，太宽编辑区没地方住）').toContain('const SIDE_MIN = 180, SIDE_MAX = 480;');
    expect(wb, '夹宽单主人（读档与拖拽共用——散出去＝两处各夹一遍迟早漂）').toContain('const clampSide = (w: number) => Math.min(SIDE_MAX, Math.max(SIDE_MIN, w));');
    expect(wb, '宽度记忆键（UI 临时态走 localStorage——与 last-project.json〔工程态〕分档）').toContain("const SIDE_WIDTH_KEY = 'vvh.wb.sideWidth';");
    expect(wb, '读档夹紧回放').toContain('setSideWidth(clampSide(v));');
    expect(wb, '拖拽手柄锚（pointer capture 跟手）').toContain('data-workbench-side-resizer');
    expect(wb, 'pointer capture（拖出侧栏外也跟手）').toContain('e.currentTarget.setPointerCapture(e.pointerId);');
    expect(wb, '拖拽实时夹紧').toContain('setSideWidth(clampSide(e.clientX - 48));');
    expect(wb, '落盘最新值（回调版拿拖完的真值，⛔ 渲染快照）').toContain('setSideWidth((w) => {');
    expect(wb).toContain("localStorage.setItem(SIDE_WIDTH_KEY, String(Math.round(w)));");
    expect(wb, '宽度经 CSS var 下发（grid 列跟走）').toContain("rootRef.current?.style.setProperty('--wb-side', `${Math.round(sideWidth)}px`);");
    expect(css, 'grid 侧栏列＝var（默认 240px）').toContain('grid-template-columns: 48px var(--wb-side, 240px) minmax(0, 1fr) 320px;');
    expect(css, '手柄样式（右缘竖条・col-resize）').toContain('.wb-side-resizer { position: absolute; top: 0; right: -2px; width: 5px; height: 100%; cursor: col-resize; z-index: 5; }');
    // 旧形反钉：定宽 240px 网格退役（拖不动＝死宽）。
    expect(css.includes('48px 240px minmax(0, 1fr) 320px;'), '定宽 grid 回潮——可拖宽被绕开').toBe(false);
  });

  it('② 折叠节：源码/文档两节各自可折叠（VS Code section 形・chevron・计数）', () => {
    expect(wb, '节开合 state（两节各自）').toContain('const [secOpen, setSecOpen] = useState({ src: true, doc: true });');
    for (const anchor of ['data-workbench-section={kind}', "data-workbench-section"]) {
      expect(wb.includes(anchor), `节锚缺：${anchor}`).toBe(true);
    }
    expect(wb, '节头点击折叠/展开').toContain('className="wb-sec-head" onClick={() => setSecOpen(');
    expect(wb, 'chevron 旋转态').toContain("'wb-chevron' + (secOpen[kind] ? ' wb-chevron-open' : '')");
    expect(wb, '节头计数（真颗数）').toContain("className=\"wb-sec-count\">{kind === 'src' ? (sources?.length ?? 0) : (docs?.length ?? 0)}");
    expect(css, 'chevron 展开旋转').toContain('.wb-chevron.wb-chevron-open { transform: rotate(90deg); }');
    expect(css, '节体容器（虚拟化树要显式高）').toContain('.wb-sec-body { flex: 1 1 0; min-height: 0; overflow: auto; }');
    // 拆节后清单仍是平铺真树（⛔ 硬编码假节名）。
    expect(wb, '源码节树＝清单桥真读数').toContain("sources.map((s) => ({ id: `src:${s}`, name: s }))");
    expect(wb, '文档节树＝清单桥真读数').toContain("docs.map((d) => ({ id: `doc:${d}`, name: d }))");
  });

  it('③ 头部动作区：刷新清单＋折叠全部（真功能）；⛔「更多…」假菜单', () => {
    expect(wb, '刷新钮锚（真 reload）').toContain('data-workbench-refresh');
    expect(wb, '折叠全部钮锚（真 toggle secOpen）').toContain('data-workbench-collapse-all');
    expect(wb, '折叠全部＝真 toggle（全开⇄全收）').toContain('setSecOpen(allOpen ? { src: false, doc: false } : { src: true, doc: true })');
    // reload 单主人：轮询到位与刷新钮共用（⛔ 两处各拉一遍）。
    expect(wb, 'reload 主人（轮询共用）').toContain('const reload = () => {');
    expect(wb, '轮询到位走 reload 主人').toContain('clearInterval(poll);\n      reload();');
    expect(wb, '卸载守卫（轮询与刷新共用一颗）').toContain('const alive = useRef(true);');
    expect(wb.includes('更多'), '「更多…」假菜单（画在那但点不出真东西）').toBe(false);
    expect(css, '动作区钮样式（VS Code 视图头形）').toContain('.wb-side-title .wb-side-act:hover { color: var(--fg, #ddd); background: var(--line, #3a3a3a); }');
  });

  it('④ 真数据不回退：清单桥读数＋激活分流原样（拆节⛔ 弄丢数据链）', () => {
    expect(wb, '清单桥读数在场（侧栏树数据来自宿主——⛔ 假权威）').toContain('bridgeListSources().then((r: SourcesList)');
    expect(wb, '文档清单同源').toContain('bridgeListDocs().then((r: DocsList)');
    expect(wb, '源码格读宿主正文').toContain('bridgeReadSource(path)');
    expect(wb, '文档激活走 doc.html 编辑器主人').toContain('bridgeOpenDoc(');
    expect(wb, '激活分流（src:→只读格）').toContain("if (id.startsWith('src:')) {");
    expect(wb, '激活分流（doc:→doc.html）').toContain("} else if (id.startsWith('doc:')) {");
    // 头部动作区/节/手柄都在侧栏 aside 作用域内（.wb-side-* 样式⛔ 外溢画布/文档入口）。
    const wbCss = css.slice(css.indexOf('R360'));
    expect(wbCss.match(/^\.wb-side-resizer|^\.wb-side-section|^\.wb-sec-head|^\.wb-sec-body|^\.wb-chevron|^\.wb-side-title|^\.wb-sidebar|^\.workbench|^body\.wb-full|^\.wb-[a-z-]+/gm)?.length ?? 0,
      '侧栏精修样式都得带 .wb-* 作用域').toBeGreaterThanOrEqual(10);
  });
});
