/**
 * R355／#202（P0 首刀）闸：欢迎页重做的三件正事各钉一面——
 * ① 「打开工程文件夹」主通道：Tauri command `vvh_open_project`（command 面，⛔ 第 23 颗 RPC：
 *    名册是两壳镜像的对账锁，桌面壳本地窗操作进名册＝VS Code 那头被迫答"不支持"）；
 * ② 滚动修复（用户点名痛点①）：app.html 的 <html> 挂 `scrollable` 类＋index.css 分流规则
 *    （首页可滚・画布/文档入口照旧全屏锁定）；
 * ③ hero 按钮只画给桌面壳，且「重开当前工程」那颗 ⛔ 从 rootLine 句子里反解析路径。
 * 本闸读源码文本对账（与 tauriMirror 同族：⛔ 运行期才炸）；文件缺失即红。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `R355 文件缺席：${p}（被重构掉＝要么同步改本闸，要么恢复文件）`).toBe(true);
  return readFileSync(f, 'utf8');
};

describe('R355／#202：欢迎页主入口（打开工程文件夹）＋首页滚动修复', () => {
  const rsProd = read('src-tauri/src/main.rs').split('\n#[cfg(test)]')[0];
  const home = read('src/app/Home.tsx');
  const appHtml = read('app.html');
  const css = read('src/index.css');
  const mainTsx = read('src/app/main.tsx');

  it('① vvh_open_project：command 在场・挂进 generate_handler・⛔ 混进 RPC 名册', () => {
    expect(rsProd, 'command 本体（#[tauri::command] 直接压在 fn 上）').toContain('#[tauri::command]\nfn vvh_open_project');
    // R359：generate_handler 四颗（窗口控制随 R359 自绘标题栏入列）。
    expect(rsProd, '挂进 handler 名册（⛔ 挂了 command 而忘进 generate_handler＝按钮点了没反应）')
      .toContain('generate_handler![protocol::vvh_request, vvh_open_project, vvh_recent_projects, vvh_window_control]');
    // root 缺席＝与菜单同路（挑目录框）；在场＝跳过对话框直开那颗。
    expect(rsProd, 'root=None 分支委托给菜单同款 open_project').toContain('let Some(dir) = root else { open_project(window); return; };');
    expect(rsProd, '不在盘上的目录当面拒（⛔ 静默无操作）').toContain('if !path.is_dir()');
    // R359：原生菜单整段退役（decorations off 后没地方住；菜单栏自绘——「在新窗口打开工程…」
    // 那颗的功能由自绘菜单顶上）。退役反钉：那套再回来＝两颗菜单栏叠罗汉。
    // ⚠ 反钉只咬**可执行码**（writeSites 尺同一族教训：退役说明的注释里写着那颗名字）。
    const rsCode = rsProd.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
    expect(rsCode.includes('app.set_menu'), '原生菜单（set_menu）回潮——自绘菜单与原生菜单双栏').toBe(false);
    expect(rsCode.includes('on_menu_event'), 'on_menu_event 回潮——菜单事件没有主人了').toBe(false);
    // command 面与 RPC 面分家：protocol.rs 的 method 名册 ⛔ 出现这颗（对账锁的另一半由 tauriMirror 闸① 钉）。
    const protoProd = read('src-tauri/src/protocol.rs').split('\n#[cfg(test)]')[0];
    expect(protoProd.includes('vvh_open_project'), 'vvh_open_project 混进了 protocol.rs 的 RPC 名册——command 面不该进那张表').toBe(false);
  });

  it('② spawn_project 单主人：vvh_open_project 与 open_project 挑目录回调共用"开新窗"那半段', () => {
    expect(rsProd, '抽取出的主人本体在场').toMatch(/fn spawn_project\(window: &tauri::WebviewWindow, opened: PathBuf, launch: ProjectLaunch\)/);
    // 调用点恰两处（vvh_open_project 直开＋open_project 挑目录框回调）——多一处＝又一处各写
    // 一遍，少一处＝有条路没走主人。（R359 菜单退役⛔ 影响：菜单回调走的本来就是 open_project，
    // ⛔ 直调 spawn_project——退役前后这颗数都是 2。）
    const calls = rsProd.match(/spawn_project\(&window, /g) ?? [];
    expect(calls.length, `spawn_project 调用点应恰 2 处，现读 ${calls.length}`).toBe(2);
    // 「记住上次工程」只活在这颗主人里（散出去＝迟早只在一头修——R355 抽取的目的本身）。
    expect(rsProd.match(/save_last_project\(&dir, &opened\)/g)?.length, 'save_last_project 调用应只此 1 处（主人内）').toBe(1);
    // project_command 的 spawn 只此一处（shell/继承参数禁令仍由那颗 cargo 测试在原位钉）。
    expect(rsProd.match(/project_command\(&executable, &opened\)\.spawn\(\)/g)?.length, 'project_command().spawn() 应只此 1 处（主人内）').toBe(1);
  });

  it('③ hero 两颗按钮：都在场・都发 vvh_open_project・只画给桌面壳', () => {
    // `(window as any).__TAURI__` 只许 desktop.ts 那颗主人摸（R166 纪律；tauriMirror ⑫ 圈也在钉）。
    // R357：签名带回传（vvh_recent_projects 要读清单）——桥不在＝resolve(undefined) 静默。
    expect(read('src/lib/host/desktop.ts'), 'desktopInvoke 的主人（__TAURI__ 访问收口处；R357 起带回传）').toContain('export function desktopInvoke<T = void>(name: string, args?: Record<string, unknown>): Promise<T | undefined> {');
    expect(home, '主按钮（打开工程文件夹…）').toContain("desktopInvoke('vvh_open_project')");
    expect(home, '次按钮（重开当前工程目录）带 root 参数').toContain("desktopInvoke('vvh_open_project', { root: plainPath(rootPath) })");
    expect(home).toContain('data-home-open-folder');
    expect(home).toContain('data-home-reopen-root');
    // hero 只画给桌面壳（isDesktopShell 包裹）——VS Code webview 误载本页 ⛔ 出现点了没反应的按钮。
    expect(home).toContain('isDesktopShell() && (');
    // 次按钮只在 rootPath 在场时渲染；路径本体另存一颗 state（⛔ 从 rootLine 句子反解析：句子给人念，不是机器协议）。
    expect(home).toContain('{rootPath && (');
    expect(home).toContain('const [rootPath, setRootPath] = useState<string | null>(null);');
  });

  it('④ 既有锚全保留（R355 禁区）：data-home-* 六锚＋两颗 list 桥', () => {
    for (const anchor of ['data-home-root', 'data-home-config', 'data-home-count', 'data-home-more', 'data-home-truncated', 'data-home-list-error']) {
      expect(home.includes(anchor), `Home 锚被 R355 弄丢：${anchor}（活闸族/tauriMirror 咬着）`).toBe(true);
    }
    expect(home).toContain('bridgeListSources');
    expect(home).toContain('bridgeListDocs');
  });

  it('⑤ 滚动分流：app.html 挂 scrollable 类・index.css 两面都在・表真被加载', () => {
    expect(appHtml, '滚动入口（<html> 挂类）').toContain('<html lang="zh-CN" class="scrollable">');
    expect(css, '分流规则在场').toContain('html.scrollable,');
    expect(css, '首页这面要真放行滚动').toContain('overflow-y: auto;');
    // 画布/文档入口的全屏锁原样（分流 ⛔ 改成全摘——画布交互要整面）。
    expect(css, '基础锁仍在').toMatch(/html, body, #root \{[\s\S]*?overflow: hidden;/);
    // main.tsx 得真引这份表（⛔ html 挂了类而规则没被加载＝白挂）。
    expect(mainTsx).toContain("import '../index.css';");
  });

  it('⑥ 垫片原样（R355 禁区自查）＋欢迎页观感样式落在 app.html 的观感表里', () => {
    expect(appHtml, '垫片 vvh_request 桥未动').toContain("invoke('vvh_request'");
    expect(appHtml, '垫片 vvh-message 监听未动').toContain("listen('vvh-message'");
    // R358：欢迎页照 VS Code 欢迎页重排——「开始」链接行（.wrow）退役旧 .btn-primary 渐变大按钮（随行改钉）。
    expect(appHtml, '「开始」链接行观感在 <style> 表里（app.html 就是首页观感的样式源）').toContain('.wrow {');
    expect(appHtml, '两栏布局观感在 <style> 表里').toContain('.welcome-cols {');
  });
});
