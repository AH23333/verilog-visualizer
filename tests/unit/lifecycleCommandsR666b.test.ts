/**
 * R666b1／IDE 基线生命周期批：D2（project.init 入册）＋D3（window.new 入册・净态腿）钉。
 *  · D2 定罪：initProject 能力只藏 Home 按钮——命令面板/菜单不可达，「建空目录→打开→初始化」
 *    第一公民流在产品命令面上根本不存在（R666a 撤闸后流程通了，但「初始化」那颗还够不着）；
 *  · D3 定罪：全命令册无 window.new（⛔ Ctrl+Shift+N）——想离开当前工程只剩换根一条路；
 *    新窗腿语义＝**净态**（VS Code New Window：⛔ 恢复上次工程・⛔ 带当前工程・⛔ 动 last/recent 账）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string) => readFileSync(join(__dirname, '..', '..', p), 'utf8').replace(/\r\n/g, '\n');

describe('R666b1 生命周期命令面', () => {
  const defs = () => read('src/app/commands/definitions.ts');
  const main = () => read('src-tauri/src/main.rs');

  it('① D3：window.new 入册——File 菜单头位＋VS Code 原键 Mod+Shift+N（⛔ 蹭 Mod+N＝newFile 的）', () => {
    const c = defs();
    expect(c, "id 在册").toContain("id: 'window.new'");
    expect(c, '键位正主').toContain("keybinding: { base: 'Mod+Shift+N' }");
    expect(c, '菜单 File 头位（order 5＜project.open 10）').toMatch(/id: 'window\.new'[\s\S]{0,200}menu: \{ group: 'file', order: 5 \}/);
    expect(c, '执行臂走 ctx').toContain('run: (ctx) => ctx.newWindow?.(),');
  });

  it('② D2：project.init 入册——有工程才摆（when 同 explorer.newFile 判据）・臂吃 Home 同一颗 RPC', () => {
    const c = defs();
    expect(c, 'id 在册').toContain("id: 'project.init'");
    expect(c, '无根不摆死项').toMatch(/id: 'project\.init'[\s\S]{0,200}when: \(ctx\) => !!ctx\.projectRoot/);
    expect(c, '菜单 File・打开之后初始化之前').toContain("menu: { group: 'file', order: 12 }");
    expect(c, '臂走 ctx').toContain('run: (ctx) => ctx.initProject?.(),');
  });

  it('③ 装配：IdeShell 两臂真接线（新窗错面上屏・初始化成功句与 Home 同文＋reload 刷新）', () => {
    const ide = read('src/app/IdeShell.tsx');
    expect(ide, "新窗枪").toContain("desktopInvoke('vvh_new_window')");
    expect(ide, '新窗失败上屏（⛔ 静默）').toContain("t('新窗口起不来：{msg}'");
    expect(ide, '初始化枪吃现成桥').toContain('bridgeInitProject()');
    expect(ide, '成功句与 Home 同一文（⛔ 两处两话）').toContain("t('.vv 骨架已就绪：新建 {c} 件，保留 {k} 件'");
    expect(ide, '落完刷新树面').toMatch(/bridgeInitProject\(\)[\s\S]{0,240}reload\(\)/);
    expect(ide, '失败句单立（⛔ 借「打开工程没成」＝错归因）').toContain("t('初始化没成：{msg}'");
    const reg = read('src/app/commands/registry.ts');
    expect(reg, 'ctx 两颗可选位').toContain('newWindow?(): void;');
    expect(reg, 'init 位在册').toContain('initProject?(): void;');
  });

  it('④ Rust 腿：净窗＝VV_STARTUP_BLANK 旗＋cwd 钉 exe 家＋⛔ 动账；setup 见旗跳恢复；名册在册', () => {
    const m = main();
    expect(m, '命令本体').toContain('fn vvh_new_window() -> Result<(), String>');
    expect(m, '旗走 env（⛔ argv＝project_command 不透传参数面）').toContain('command.env("VV_STARTUP_BLANK", "1")');
    expect(m, 'cwd 钉 exe 家（⛔ 继承本进程 cwd＝假 LaunchedWith 把本窗工程带进新窗）').toMatch(/let mut command = project_command\(&exe, home\);/);
    expect(m, '新窗⛔ 写 last/recent（没选工程就记账＝谎）').not.toMatch(/fn vvh_new_window[\s\S]{0,600}(save_last_project|push_recent_project)/);
    expect(m, 'handler 名册在册').toMatch(/vvh_open_project,\s*vvh_new_window,\s*vvh_recent_projects/);
    expect(m, 'setup 见旗跳 LastProject 恢复').toMatch(/let saved = if blank \{\s*None\s*\} else \{\s*config_dir\.as_deref\(\)\.and_then\(load_last_project\)\s*\};/);
    expect(m, '净态落 NoProjectChosen 谱（resolve 既有臂⛔ 另造）').toContain('NoProjectChosen,');
  });

  it('⑤ 键位防撞：Mod+Shift+N 全册唯一主人（新键落地先把旧账扫干净）', () => {
    const hits = (defs().match(/keybinding: \{ base: 'Mod\+Shift\+N' \}/g) ?? []).length;
    expect(hits, 'Mod+Shift+N 颗数').toBe(1);
  });
});

/**
 * R666b2／D4＋D5（开机面）：
 *  · D5 定罪：`NoProjectChosen` 档 status 仍报 exe_dir 当根——首启界面全体拿安装目录冒充工作区
 *    （树/布局键/quick walk 三处吃它）；正解＝那颗档**不报根**（null），空根＝正当形；
 *  · D4 定罪：`STARTUP_ROOT_SOURCE` 是 OnceLock＝开机判据焊死——换根后 status 照念
 *    lastProject／noProjectChosen＝出处谎（VS Code 基线：任何状态变化可见可解释）。
 */
describe('R666b2 开机面（D5 空根・D4 出处随换根走）', () => {
  const main = () => read('src-tauri/src/main.rs');

  it('① D5：noProjectChosen 档不报根（null）——⛔ 装目录冒充工作区', () => {
    const p = read('src-tauri/src/protocol.rs');
    expect(p, '空根臂').toContain('Some(crate::RootSource::NoProjectChosen)) {');
    expect(p, '报 null 而非 exe 串').toContain('Value::Null');
    expect(p, '其余档照报真根').toContain('json!(root.to_string_lossy())');
    expect(read('src/lib/host/desktop.ts'), 'TS 类型同步可空').toContain('projectRoot?: string | null,');
  });

  it('② D4：出处账可随换根改（OnceLock→Mutex・SwappedIn 新档・换根 Ok 臂落账）', () => {
    const m = main();
    expect(m, '态从 OnceLock 迁 Mutex（开机判据⛔ 焊死）').toMatch(/static STARTUP_ROOT_SOURCE: std::sync::Mutex<Option<RootSource>> =\s*std::sync::Mutex::new\(None\);/);
    expect(m, '新档名在册').toContain('SwappedIn,');
    expect(m, '开机臂迁 lock 写').toContain('*STARTUP_ROOT_SOURCE.lock().unwrap() = Some(source);');
    const swap = m.slice(m.indexOf('fn swap_project_root'), m.indexOf('fn swap_project_root') + 4200);
    expect(swap, '换根成功 Ok 臂落 SwappedIn').toContain('*STARTUP_ROOT_SOURCE.lock().unwrap() = Some(RootSource::SwappedIn);');
    expect(read('src-tauri/src/protocol.rs'), 'status 报 swappedIn').toContain('Some(crate::RootSource::SwappedIn) => "swappedIn",');
  });

  it('③ 前端两脸分说（空根≠没答・swappedIn 亮真话）', () => {
    const home = read('src/app/Home.tsx');
    expect(home, 'noProjectChosen 正当脸（空根≠没答分两说）').toContain('if (!root) return s.projectRootSource ===');
    expect(home, '空根先问 source').toContain("? t('还没选过工程——用欢迎页的「打开工程文件夹…」按钮挑一颗')");
    expect(home, '没答脸单立（⛔ 两档糊一脸）').toContain("t('没能问到工程目录（宿主那头没答）。')");
    expect(home, 'swappedIn 档上脸表').toContain("swappedIn: t('本会话里换进来的那颗'),");
    expect(read('src/i18n/en.ts'), '新键入册').toContain("'本会话里换进来的那颗'");
  });

  it('④ R666c（D-n）：窗几何 per-project 账——插件全局单档摘干净・自家四件套接线・R666b 净窗连坐', () => {
    const m = main();
    expect(m, '全局单档插件注册退役（真码形⛔ 注释误伤）').not.toContain('tauri_plugin_window_state::');
    expect(read('src-tauri/Cargo.toml'), '依赖摘账（行形）').not.toMatch(/tauri-plugin-window-state\s*=/);
    expect(m, '分档主人＝生效根・没根 none').toContain('fn window_state_key(root: Option<&Path>) -> String');
    expect(m, '关窗落账缝在场').toContain('if let tauri::WindowEvent::CloseRequested { .. } = event');
    expect(m, '落账按当前生效根（换根关窗落新根）').toContain('save_window_state(&dir, &window_state_key(root.as_deref()), window)');
    expect(m, 'setup 尾恢复缝（含 ⛔ visible 还原＝R453 纪律自带）').toContain('restore_window_geometry(&window, dir, &key);');
    expect(m, '离屏守卫（副屏拔掉窗永隐的实测族）').toContain('if on_screen {');
    expect(m, '未选择工程＝停在欢迎页（⛔ 开机自动迎面摆选框）').toContain('未选择工程时停在欢迎页');
    expect(m, '自动摆框那支已退役（欢迎页「打开工程文件夹…」是唯一入口）').not.toContain('if source == RootSource::NoProjectChosen && !blank {');
  });
});
