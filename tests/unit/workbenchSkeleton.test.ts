/**
 * R356／#202（P0 第 2 刀）闸：dockview 工作台骨架——用户裁决①「全套 dockview」的骨架刀。
 * 钉三面：①五区骨架真的用 dockview-react＋react-arborist 搭（⛔ 假骨架＝div 画个样子）；
 * ②侧边栏树接**真数据**（listSources/listDocs/readSource 桥——⛔ 硬编码假树＝「假权威」老病灶）；
 * ③AI 常驻右栏本刀是**诚实占位**（后续刀才从浮动圆钮迁入——⛔ 画一套假 AI 装上）。
 * 双态判据：工作台＝app.html 第二形态（#workbench hash 切换）——⛔ 新 html 入口
 * （那要动 vite 入口表＋tauriMirror 垫片名册两壳对账锁，涟漪⛔ 值）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `R356 文件缺席：${p}（被重构掉＝要么同步改本闸，要么恢复文件）`).toBe(true);
  return readFileSync(f, 'utf8');
};

describe('R356／#202：dockview 工作台骨架（五区・真树・AI 栏诚实占位）', () => {
  const wb = read('src/app/Workbench.tsx');
  const mainTsx = read('src/app/main.tsx');
  const home = read('src/app/Home.tsx');
  const css = read('src/index.css');
  const pkg = JSON.parse(read('package.json'));

  it('① 库真用上：dockview-react（含主题 css）＋react-arborist（含 dnd provider）', () => {
    expect(pkg.dependencies['dockview-react'], 'dockview-react 在 deps').toBeTruthy();
    expect(pkg.dependencies['react-arborist'], 'react-arborist 在 deps').toBeTruthy();
    expect(wb, 'DockviewReact 组件真被渲染（⛔ 只装不用）').toContain('DockviewReact className="dockview-theme-vs"');
    expect(wb, 'dockview 主题样式真被引入（⛔ 忘引 css＝裸 div 观感）').toContain("import 'dockview-react/dist/styles/dockview.css'");
    expect(wb, '虚拟化树用 react-arborist').toContain("from 'react-arborist'");
    expect(wb, 'arborist 的 dnd peer 真接上（HTML5Backend）').toContain("from 'react-dnd-html5-backend'");
  });

  it('② 五区骨架：活动栏/侧边栏/dockview 编辑区/常驻右 AI 栏/状态栏（VS Code 形）', () => {
    for (const anchor of ['data-workbench-root', 'data-workbench-activitybar', 'data-workbench-sidebar', 'data-workbench-editor', 'data-workbench-ai', 'data-workbench-statusbar']) {
      expect(wb.includes(anchor), `五区锚缺：${anchor}`).toBe(true);
    }
    expect(wb, '侧栏树数据来自宿主清单桥（⛔ 硬编码假树＝假权威老病灶）').toContain('bridgeListSources()');
    expect(wb, '文档清单同源').toContain('bridgeListDocs()');
    expect(wb, '源码格读宿主正文').toContain('bridgeReadSource(path)');
    expect(wb, '文档激活走 doc.html 编辑器主人（⛔ 假编辑格）').toContain('bridgeOpenDoc(');
    expect(wb, '欢迎格＝Home 整颗复用（欢迎页锚一颗不少）').toContain('<Home />');
  });

  it('③ AI 常驻右栏＝诚实占位（R358 迁入前⛔ 画假 AI）；源码格＝只读（Monaco 是 P1 的刀）', () => {
    expect(wb, 'AI 栏占位句要说出真状态（现在从哪进）——R361 返修：删批次号承诺（「（R358）」早被打脸，再写批次号还会陈旧）').toContain('AI 面板将从画布的浮动按钮迁入这一栏；现在仍从画布进入。');
    expect(wb.includes('monaco'), 'Monaco ⛔ 提前混进本刀（P1 的刀）').toBe(false);
    expect(wb, '源码格只读展示').toMatch(/<pre>\{body \?\? t\('读取中…'\)\}<\/pre>/);
  });

  it('④ 双态路由：app.html 第二形态（#workbench hash）——⛔ 新 html 入口', () => {
    expect(mainTsx, 'Shell 路由组件（欢迎/工作台双态）').toContain('function Shell()');
    expect(mainTsx, 'hash 判据').toContain("location.hash.indexOf('workbench') >= 0");
    expect(mainTsx, 'hashchange 监听（切态⛔ 靠整页重载）').toContain("'hashchange'");
    expect(mainTsx, 'Workbench 真挂进路由').toContain("<Workbench />");
    const vite = read('vite.config.ts');
    expect(vite.includes('workbench.html'), '⛔ 长出了新 html 入口（vite 入口表）——本刀判据＝双态而非新入口').toBe(false);
    expect(existsSync(join(REPO, 'workbench.html')), '⛔ workbench.html 落了盘——双态判据被绕开').toBe(false);
  });

  it('⑤ Home 欢迎态保留「进入工作台」入口；index.css 五区样式在场且作用域锁死', () => {
    expect(home, 'hero 的第三颗按钮（hash 切到工作台态）').toContain("data-home-workbench onClick={() => { location.hash = 'workbench'; }}");
    expect(home, '按钮文案').toContain("t('进入工作台')");
    expect(css, 'app 形态（摘首页那套 body padding；R359 顶 36px 让位自绘标题栏）').toContain('body.wb-full { display: block; padding: 36px 0 0; }');
    expect(css, '五区 grid 骨架').toContain('grid-template-areas:');
    expect(css, '编辑区不吃死宽（dockview 要弹性格；R360 侧栏列＝var 可拖宽，默认 240px）').toContain('grid-template-columns: 48px var(--wb-side, 240px) minmax(0, 1fr) 320px;');
    // 工作台样式全部 .workbench/.wb-* 作用域（⛔ 裸类外溢到画布/文档入口）。
    const wbCss = css.slice(css.indexOf('R356／#202'));
    expect(wbCss.match(/^\.workbench \{|^body\.wb-full|^\.wb-[a-z-]+|^\.welcome-pane|^\.source-view/gm)?.length ?? 0,
      '工作台样式都得带 .workbench/.wb-* 作用域').toBeGreaterThanOrEqual(10);
  });
});
