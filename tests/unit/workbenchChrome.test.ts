/**
 * R359／#202 闸：工作台 chrome 全面照 VS Code——自绘标题栏（decorations off）＋原生菜单退役
 * ＋活动栏可点切换/折叠侧栏＋状态栏左右分区（用户「你还是没按照我说的参考 vscode」整改第 2 刀）。
 * 钉五面：
 *  ① **自绘标题栏**：tauri.conf decorations:false＋TitleBar 组件（菜单栏/command center/窗口控制）；
 *  ② **窗口控制有主人**：vvh_window_control command（minimize/maximize/close）挂 generate_handler，
 *    前端只经 desktopInvoke 摸（R166 纪律）；⛔ 混进 RPC 名册；
 *  ③ **原生菜单退役**：decorations off 后没地方住——set_menu/on_menu_event 反钉⛔ 回潮；
 *  ④ **活动栏可点**：点「资源管理器」开/收侧栏（VS Code 同一颗图标折叠）；⛔ 假装饰图标
 *    （R356 那两颗点不动的 span 退役——「画在那但点不动」＝假装饰老病灶）；
 *  ⑤ **状态栏左右分区**：左＝工程目录句；右＝真颗数读数（源码/文档——⛔ 编静态数字）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `R359 文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8');
};
/** 普查只咬**可执行码**（writeSites 尺同一族教训：退役说明的注释里写着那颗名字，反钉把它当回潮红牌）。 */
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

describe('R359／#202：工作台 chrome 照 VS Code（自绘标题栏・菜单退役・活动栏可点・状态栏分区）', () => {
  const rsProd = read('src-tauri/src/main.rs').split('\n#[cfg(test)]')[0];
  const conf = JSON.parse(read('src-tauri/tauri.conf.json'));
  const tb = read('src/app/TitleBar.tsx');
  const wb = read('src/app/Workbench.tsx');
  const mainTsx = read('src/app/main.tsx');
  const css = read('src/index.css');

  it('① 自绘标题栏：decorations off＋TitleBar（菜单栏/command center/窗口控制）两态共用', () => {
    expect(conf.app.windows[0].decorations, 'tauri.conf 摘系统框（decorations:false）').toBe(false);
    expect(mainTsx, 'Shell 挂 TitleBar（两态共用——VS Code 标题栏也是全局的）').toContain('<TitleBar mode={mode} />');
    for (const anchor of ['data-titlebar-root', 'data-titlebar-command-center', 'data-titlebar-menu', 'data-titlebar-minimize', 'data-titlebar-maximize', 'data-titlebar-close']) {
      expect(tb.includes(anchor), `标题栏锚缺：${anchor}`).toBe(true);
    }
    // command center 念工程名（basename）；真搜索＝P1 的 cmdk 刀——本刀⛔ 画成可点按钮而无动作。
    expect(tb, '菜单只有真功能（⛔ 编「编辑/转到/运行/终端」假菜单；键带助记符避开共享词表「文件」＝sandbox 面板标题）').toContain("menu('file', t('文件(F)'), fileMenu)");
    expect(tb, '查看菜单（形态切换）').toContain("menu('view', t('查看(V)'), viewMenu)");
    expect(tb.includes('<button className="tb-command-center'), 'command center 画成可点按钮而无动作＝假交互').toBe(false);
    expect(css, '标题栏样式（fixed 顶・36px）').toContain('.titlebar { position: fixed; top: 0;');
    // R361 返修：decorations off 后窗口必须有拖拽面——data-tauri-drag-region="deep"（Tauri 内建：
    // 拖空白移动窗口・双击 toggle 最大化・按钮天然阻断）。⛔ 裸 div 摆那（窗口在屏幕上动不了＝逻辑破绽）。
    expect(tb, '标题栏＝拖拽面（deep：非交互子树全可拖——按钮/菜单被 Tauri 判定天然阻断）').toContain('<div className="titlebar" data-titlebar-root data-tauri-drag-region="deep">');
    expect(tb.includes('onMouseDown'), '自写 mousedown 拖拽（⛔ Tauri 内建 drag region 才是路——IPC 往返丢 mouseup）').toBe(false);
  });

  it('② 窗口控制有主人：vvh_window_control command 挂 handler・前端只经 desktopInvoke', () => {
    expect(rsProd, 'command 本体（三颗操作各答各的错）').toContain('#[tauri::command]\nfn vvh_window_control(window: tauri::WebviewWindow, op: String) -> Result<(), String> {');
    expect(rsProd, '三颗操作的分发（minimize/maximize[含还原]/close）').toContain('"minimize" => window.minimize()');
    expect(rsProd).toContain('"close" => window.close()');
    expect(rsProd, '挂进 handler 名册').toContain('generate_handler![protocol::vvh_request, vvh_open_project, vvh_recent_projects, vvh_window_control]');
    expect(tb, '前端走 command 面（⛔ 手摸 __TAURI__）').toContain("desktopInvoke('vvh_window_control', { op: 'minimize' })");
    expect(tb).toContain("desktopInvoke('vvh_window_control', { op: 'maximize' })");
    expect(tb).toContain("desktopInvoke('vvh_window_control', { op: 'close' })");
    const protoProd = read('src-tauri/src/protocol.rs').split('\n#[cfg(test)]')[0];
    expect(protoProd.includes('vvh_window_control'), 'vvh_window_control 混进了 RPC 名册——command 面⛔ 进那张表').toBe(false);
  });

  it('③ 原生菜单退役（decorations off 后没地方住）：set_menu/on_menu_event 反钉', () => {
    const rsCode = stripComments(rsProd);
    expect(rsCode.includes('app.set_menu'), '原生菜单回潮——会与自绘菜单栏双栏叠罗汉').toBe(false);
    expect(rsCode.includes('on_menu_event'), '菜单事件监听回潮——没有主人的事件').toBe(false);
    expect(rsCode.includes('SubmenuBuilder'), '原生菜单构建器残留（死 import/死码）').toBe(false);
    // 「在新窗口打开工程…」那颗的真功能由自绘菜单顶上（发 vvh_open_project 无 root＝弹目录框＝同路）。
    expect(tb, '自绘「文件」菜单顶上打开工程入口').toContain("{ label: t('打开工程文件夹…'), action: () => desktopInvoke('vvh_open_project') }");
  });

  it('④ 活动栏可点：点「资源管理器」开/收侧栏；⛔ 假装饰图标', () => {
    expect(wb, 'toggle 锚（点同一颗图标折叠侧栏＝VS Code 形）').toContain('data-workbench-toggle-sidebar');
    expect(wb, '侧栏显隐 state').toContain('const [sideOpen, setSideOpen] = useState(true);');
    expect(wb, '侧栏条件渲染').toContain('{sideOpen && (');
    expect(wb, '折叠变体类（列跟着收，⛔ 留空列）').toContain("'workbench' + (sideOpen ? '' : ' wb-noside')");
    expect(css, '折叠变体（列收掉）').toContain('.workbench.wb-noside {');
    expect(css, '激活态高亮（VS Code 左竖条）').toContain('.wb-ab-active');
    // R356 那两颗点不动的 span 死图标退役反钉（画在那但点不动＝假装饰）。
    expect(wb.includes('<span className="wb-ab-item"'), '点不动的死图标回潮（假装饰）').toBe(false);
  });

  it('⑤ 状态栏左右分区（VS Code 形）：左＝工程目录；右＝真颗数读数', () => {
    expect(wb, '左区（工程目录句）').toContain('wb-status-left');
    expect(wb, '右区（颗数读数锚）').toContain('data-workbench-status-counts');
    expect(wb, '颗数来自宿主清单桥真读数（⛔ 编静态数字）').toContain("t('{n} 份源码 · {m} 份文档', { n: sources?.length ?? 0, m: docs?.length ?? 0 })");
    expect(css, '右区贴右（左右分区形）').toContain('.wb-statusbar .wb-status-right { margin-left: auto;');
    // 让位：标题栏 36px（欢迎态 body 顶 padding／工作台高 calc）——⛔ 被标题栏盖住状态栏。
    expect(css, '工作台高让位标题栏').toContain('height: calc(100vh - 36px);');
  });
});
