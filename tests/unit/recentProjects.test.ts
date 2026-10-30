/**
 * R357／#202（P0 第 3 刀）闸：最近工程列表（Rust 真存储）＋欢迎页视觉打磨。
 * 钉三面：①Rust 侧 recent-projects.json 真落盘（环形 10 颗・去重提最前・消失的颗滤掉）＋
 * `vvh_recent_projects` command（command 面⛔ RPC 名册）；②与 boot 用的 last-project.json
 * **分档**（boot 恢复逻辑零动——R200 那套口径原样）；③首页「最近工程」区＝真读数
 * （空清单不画・⛔ 编历史）＋行卡视觉。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `R357 文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8');
};

describe('R357／#202：最近工程列表（真存储・分档・command 面）＋欢迎页打磨', () => {
  const rs = read('src-tauri/src/main.rs');
  const rsProd = rs.split('\n#[cfg(test)]')[0];
  const home = read('src/app/Home.tsx');
  const appHtml = read('app.html');
  const desktop = read('src/lib/host/desktop.ts');

  it('① Rust：环形清单真落盘＋vvh_recent_projects command 挂载（⛔ RPC 名册）', () => {
    expect(rsProd, '清单档名（环形 10 颗）').toContain('config_dir.join("recent-projects.json")');
    expect(rsProd, '帽常量').toContain('const RECENT_PROJECTS_CAP: usize = 10;');
    expect(rsProd, '推入＝去重提最前＋裁帽').toContain('list.retain(|p| p != &opened);');
    expect(rsProd, '消失的颗当场滤掉（清单说的每颗都真开得出来）').toContain('.filter(|p| PathBuf::from(p).is_dir())');
    expect(rsProd, 'command 本体').toContain('#[tauri::command]\nfn vvh_recent_projects(app: tauri::AppHandle) -> Vec<String>');
    expect(rsProd, '挂进 handler 名册').toContain('generate_handler![protocol::vvh_request, vvh_open_project, vvh_recent_projects, vvh_window_control]');
    expect(rsProd, 'spawn 主人里单值与清单各落各的档').toContain('save_last_project(&dir, &opened).err().or_else(|| push_recent_project(&dir, &opened).err())');
    // command 面 vs RPC 面（R355 判的延续）：protocol.rs 名册⛔ 出现这颗。
    const protoProd = read('src-tauri/src/protocol.rs').split('\n#[cfg(test)]')[0];
    expect(protoProd.includes('vvh_recent_projects'), 'vvh_recent_projects 混进了 RPC 名册').toBe(false);
  });

  it('② 与 boot 那份单值分档：last-project.json 形态零动（R200 口径原样）', () => {
    expect(rsProd, 'boot 单值档名原样').toContain('config_dir.join("last-project.json")');
    expect(rsProd, 'load_last_project 的 is_dir 防消失口径原样').toContain('path.is_dir().then_some(path)');
    const bootPin = rsProd.match(/fn load_last_project\(config_dir: &Path\) -> Option<PathBuf> \{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(bootPin.includes('recent'), 'load_last_project 被塞进了 recent 的逻辑——分档判被绕开').toBe(false);
  });

  it('③ 首页「最近工程」区：真读数（空清单不画）・行卡锚・desktopInvoke 带回传', () => {
    expect(home, '清单读数走 command 面').toContain("desktopInvoke<string[]>('vvh_recent_projects')");
    expect(home, '读数守卫（⛔ 拿非数组当清单）').toContain('Array.isArray(r) ? r : []');
    expect(home, '空清单不画（⛔ 编历史）').toContain('{recent && recent.length > 0 && (');
    expect(home, '区锚').toContain('data-home-recent');
    expect(home, '行锚').toContain('data-home-recent-item');
    expect(home, '行点击＝在新窗口打开那颗（同 vvh_open_project 带 root 的真通道）').toContain("desktopInvoke('vvh_open_project', { root: plainPath(r) })");
    expect(home, '最多列 5 颗（10 颗环形清单的显示帽）').toContain('recent.slice(0, 5)');
    expect(desktop, 'desktopInvoke 带回传（桥不在＝resolve(undefined) 静默）').toContain('export function desktopInvoke<T = void>(name: string, args?: Record<string, unknown>): Promise<T | undefined> {');
  });

  it('④ 视觉打磨（R358 照 VS Code 欢迎页重排后随行）：两栏布局＋链接行＋最近工程行形', () => {
    expect(appHtml, '两栏布局（左＝开始/最近，右＝内容卡）').toContain('grid-template-columns: minmax(280px, 340px) 1fr;');
    expect(appHtml, '「开始」链接行（退役渐变大按钮）').toContain('.wrow {');
    expect(appHtml, '最近工程行（VS Code「最近」形）').toContain('.recent-row {');
    expect(appHtml, '路径整串可见（⛔ 截断成猜谜）').toContain('overflow-wrap: anywhere;');
    expect(appHtml, '行 hover 淡底（VS Code 观感）').toContain('.recent-row:hover {');
  });

  it('⑤ cargo 侧口径测试在场（环形・去重・帽・滤消失四条一钉）', () => {
    expect(rs, 'cfg(test) 区的口径测试').toContain('fn recent_projects_ring_dedupes_caps_and_prunes_missing()');
    expect(rs, '去重提最前断言').toContain('最近＝最前，重复颗提位而⛔ 双记');
    expect(rs, '帽断言').toContain('清单长度压在帽上');
  });
});
