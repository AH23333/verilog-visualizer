/**
 * 批次⑭／§6-B：`shared/windowOpenMode.ts` 那颗决策主人的常驻证人。
 * 覆盖面（用户口径）：3 值 × remember × 三入口——前三段量函数本体，
 * 末段量"三入口⛔ 各写一套"（源码级钉：Home/IdeShell 的开项目臂只许走那颗共用决策，⛔ 直调 `vvh_open_project`）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  parseOpenWindowMode, readWindowOpenMode, decideOpenWindow, modeForRememberedChoice, setTopLevelJsonString,
} from '../../shared/windowOpenMode';
import { VV_WINDOW_OPEN_MODE, findWindowOpenSpec } from '../../shared/hostConfig';
import { parseJsonc } from '../../shared/jsonc';

describe('window.openFoldersInNewWindow/openFilesInNewWindow 决策主人（批次⑭）', () => {
  it('① 名册：两颗键、缺省 prompt、名单 on/off/prompt（⛔ 多一颗也⛔ 少一颗）', () => {
    expect(VV_WINDOW_OPEN_MODE.map((s) => s.key)).toEqual(['window.openFoldersInNewWindow', 'window.openFilesInNewWindow']);
    for (const s of VV_WINDOW_OPEN_MODE) {
      expect(s.def).toBe('prompt');
      expect(s.enumOf).toEqual(['on', 'off', 'prompt']);
    }
    expect(findWindowOpenSpec('folder').kind).toBe('folder');
    expect(findWindowOpenSpec('file').kind).toBe('file');
  });

  it('② 3 值 × 决策：on→新窗、off→本窗、prompt→问', () => {
    expect(decideOpenWindow('on')).toBe('newWindow');
    expect(decideOpenWindow('off')).toBe('currentWindow');
    expect(decideOpenWindow('prompt')).toBe('ask');
  });

  it('③ 取舍：认不出的一律 prompt（缺省即询问，⛔ 静默折成 on/off）', () => {
    expect(parseOpenWindowMode('on')).toBe('on');
    expect(parseOpenWindowMode('off')).toBe('off');
    expect(parseOpenWindowMode('prompt')).toBe('prompt');
    for (const bad of [undefined, null, 'ON', 'always', true, 1, '', {}, []]) {
      expect(parseOpenWindowMode(bad), `坏值 ${JSON.stringify(bad)} 该落 prompt`).toBe('prompt');
    }
    // 读侧只认顶层平名（VS Code 自家形状）；⛔ 在 verilogViz 子对象里找
    expect(readWindowOpenMode({ 'window.openFoldersInNewWindow': 'off' }, 'folder')).toBe('off');
    expect(readWindowOpenMode({ 'window.openFilesInNewWindow': 'on' }, 'file')).toBe('on');
    expect(readWindowOpenMode({ verilogViz: { 'window.openFoldersInNewWindow': 'off' } }, 'folder'), '嵌套那一形⛔ 是这两颗的写法').toBe('prompt');
    expect(readWindowOpenMode(null, 'folder')).toBe('prompt');
    expect(readWindowOpenMode({ 'window.openFoldersInNewWindow': 3 }, 'folder')).toBe('prompt');
  });

  it('④ remember：勾上＝新窗写 on、本窗写 off（下次不再问）', () => {
    expect(modeForRememberedChoice('newWindow')).toBe('on');
    expect(modeForRememberedChoice('currentWindow')).toBe('off');
  });

  it('⑤ 保形改写：替换只动值、插入⛔ 咬注释、空档⛔ 留尾逗号', () => {
    // 已在＝原位替换值，前后一切照旧
    const src = '{\n  // 用户的注释\n  "window.openFoldersInNewWindow": "prompt",\n  "editor.fontSize": 14\n}';
    const got = setTopLevelJsonString(src, 'window.openFoldersInNewWindow', 'off');
    expect(got).toBe('{\n  // 用户的注释\n  "window.openFoldersInNewWindow": "off",\n  "editor.fontSize": 14\n}');
    // 不在＝插到第一个 `{` 后，原有内容⛔ 动
    const ins = setTopLevelJsonString('{\n  "editor.fontSize": 14\n}', 'window.openFilesInNewWindow', 'on');
    expect(ins).toBe('{\n  "window.openFilesInNewWindow": "on",\n  "editor.fontSize": 14\n}');
    // 空对象／空档＝插一颗⛔ 带尾逗号（JSON.parse 当场红的那一形）
    expect(setTopLevelJsonString('{}', 'window.openFoldersInNewWindow', 'on')).toBe('{\n  "window.openFoldersInNewWindow": "on"\n}');
    expect(setTopLevelJsonString('', 'window.openFoldersInNewWindow', 'on')).toBe('{\n  "window.openFoldersInNewWindow": "on"\n}\n');
    // 插完的档 parseJsonc 真读得回那颗（写读两头对得上）
    const fold = (s: string): unknown => { const r = parseJsonc(s); return r.ok ? r.value : null; };
    expect(readWindowOpenMode(fold(got), 'folder')).toBe('off');
    expect(readWindowOpenMode(fold(ins), 'file')).toBe('on');
  });

  it('⑥ 三入口共用那颗臂（源码钉：开项目的腿只走 openProjectWindow，⛔ 再各写一套直调 vvh_open_project）', () => {
    const read = (p: string) => readFileSync(join(__dirname, '..', '..', p), 'utf8');
    const home = read('src/app/Home.tsx');
    const ide = read('src/app/IdeShell.tsx');
    expect(home).toContain("from './openWindowDecision'");
    expect(ide).toContain("from './openWindowDecision'");
    // 最近项目行／打开文件夹钮／重开当前根（Home 三处）＋菜单 openProject/reopenProject＋B45 openRecent（IdeShell 三处）
    // R667tg：Home 三口后来收进唯一开窗臂 openProject（臂内才调 openProjectWindow）——
    // 直调只剩 1 颗，但三口仍各自 void openProject(，⛔ 减口。
    expect((home.match(/openProjectWindow\(/g) ?? []).length, 'Home 直调只该有臂内一颗').toBe(1);
    expect((home.match(/void openProject\(/g) ?? []).length, 'Home 三口仍各自走 openProject').toBe(3);
    expect((ide.match(/openProjectWindow\(/g) ?? []).length).toBe(3);
    expect(home, '开项目的腿⛔ 再有直调').not.toContain("desktopInvoke('vvh_open_project'");
    expect(ide, '开项目的腿⛔ 再有直调').not.toContain("desktopInvoke('vvh_open_project'");
  });
});

describe('R666f：开窗决策簇深修（取消脸／错路回执／记住后置结算／用户层档）', () => {
  const read = (p: string) => readFileSync(join(__dirname, '..', '..', p), 'utf8');

  it('⑩ D-m 读侧认 VS Code 的 "default"＝prompt（同档；⛔ 白吃用户在别家编辑器写的值）', () => {
    expect(parseOpenWindowMode('default')).toBe('prompt');
    expect(decideOpenWindow(parseOpenWindowMode('default'))).toBe('ask');
    expect(readWindowOpenMode({ 'window.openFoldersInNewWindow': 'default' }, 'folder')).toBe('prompt');
  });

  it('⑪ D-e 无 { 的档⛔ 覆写：原文之后附完整 JSON 档（纯注释形落地还是合法 JSONC）', () => {
    const src = '// 用户的注释，一颗键都还没有';
    const got = setTopLevelJsonString(src, 'window.openFoldersInNewWindow', 'on');
    expect(got, '原文逐字在前（⛔ 重建吞档）').toBe(src + '\n{\n  "window.openFoldersInNewWindow": "on"\n}\n');
    const r = parseJsonc(got);
    expect(r.ok, '注释+档＝读得回').toBe(true);
    expect(r.ok && readWindowOpenMode(r.value, 'folder')).toBe('on');
  });

  it('⑫ D-b 选框取消（null）＝这件事没发生；命令不在场（undefined）才走回退脸（源码钉）', () => {
    const dec = read('src/app/openWindowDecision.ts');
    expect(dec, '取消臂收兵＝canceled，⛔ 再进 honestFallback 开第二颗框').toContain('if (picked === null) return { canceled: true };');
    expect(dec, '旧构建腿照走回退脸').toContain("if (picked === undefined) return honestFallback(t('没能拿到所选目录（选框命令不在场的旧构建），已在新窗口打开。'));");
    expect(dec, '旧那颗把取消与缺席糊成一句的形退役').not.toContain('if (!picked) return honestFallback');
    // D-o：记住挪到结算之后（⛔ 先写档后开枪——取消/失败也钉档＝没兑现的选择记了账）。
    expect(dec).toContain('const settle = async (r: OpenProjectOutcome)');
    expect(dec, '结算口径：取消与两类失败⛔ 记账').toContain('if (remember && !r.canceled && !r.swapError && !r.openError)');
    expect(dec, '旧形「先写后开」的那一行退役').not.toContain("if (remember) out.rememberWhy = await rememberWindowMode('folder', decision as 'newWindow' | 'currentWindow');");
    // D-g：写侧住用户层（localStorage・⛔ 再把档写进每颗工程的 .vscode/settings.json）。
    expect(dec, '写家走 localStorage 用户层').toContain('localStorage.setItem(userWindowModeKey(kind), mode)');
    expect(dec, 'updateConfig 写腿退役').not.toContain('bridgeUpdateConfig');
    // D-g 读侧：工程显式值 > 用户层 > prompt（与 VS Code workspace>user 同构）。
    const reader = read('src/app/windowOpenModeReader.ts');
    expect(reader).toContain("project.folder ?? userMode('folder') ?? 'prompt'");
    expect(reader, '键名与写家共用一颗拼法（⛔ 两处各写字面串）').toContain('userWindowModeKey(kind)');
    expect(dec, 'Rust 错路改回执后 TS 这头才有真话可念（catch 面在案＝G13 那半环）').toContain("await desktopInvoke('vvh_open_project', root ? { root } : {})");
  });

  it('⑬ D-h Rust 带根臂错走 Err 回执（源码钉·与 ideShell 那对互证）', () => {
    const mn = read('src-tauri/src/main.rs');
    const arm = mn.slice(mn.indexOf('fn vvh_open_project'), mn.indexOf('fn vvh_window_control'));
    expect(arm, '错路不再弹原生框（dialog 双脸＝TS 那头照念「已在新窗口打开」）').not.toContain('dialog()');
    expect(arm, 'spawn 的错折进回执').toContain('.map_err(|error| format!("工程未能打开，原窗口不受影响。');
  });
});

describe('批次⑮：同窗换根接真（swap_project_root 臂与重置序列）', () => {
  const read = (p: string) => readFileSync(join(__dirname, '..', '..', p), 'utf8');

  it('⑦ 决策臂：currentWindow 先脏守卫再开枪（closeGuard 在前、swap_project_root 在后；诚实回退腿保留）', () => {
    const dec = read('src/app/openWindowDecision.ts');
    // 本窗臂走那颗换根枪（⛔ 再走 vvh_open_project 假装换根——用户红线：⛔ 静默变新窗）
    expect(dec).toContain("desktopInvoke<RootSwapOk>('swap_project_root'");
    // 开枪前先脏守卫（顺序钉：guardDirtyClose 在 swap_project_root 之前）
    const guardIdx = dec.indexOf('guardDirtyClose');
    const swapIdx = dec.indexOf("desktopInvoke<RootSwapOk>('swap_project_root'");
    expect(guardIdx).toBeGreaterThan(0);
    expect(swapIdx).toBeGreaterThan(guardIdx);
    // UI-138：守卫只问不关——宿主换根失败时旧格/未保存正文必须原样还在；真关格留给成功后的 applyRootSwap。
    const hook = read('src/app/IdeShell.tsx').slice(
      read('src/app/IdeShell.tsx').indexOf('guardDirtyClose: async'),
      read('src/app/IdeShell.tsx').indexOf('},\n    });', read('src/app/IdeShell.tsx').indexOf('guardDirtyClose: async')),
    );
    expect(hook).toContain('confirmDirtyPanels(dirty)');
    expect(hook).not.toContain('closePanelsGuarded(dirty)');
    // 诚实回退腿保留（桥/命令不在场＝明示再走新窗，⛔ 崩、⛔ 假装成功）
    expect(dec).toContain('本窗口打开暂未支持');
    // 四颗拒单码的文案映射住 rootSwap.ts（⛔ 在这里糊）
    expect(dec).toContain("from './rootSwap'");
    expect(dec).toContain('isSwapRejection');
    expect(dec).toContain('swapFailureMessage');
  });

  it('⑧ 壳侧：root-swapped 事件走专用重置序列（先清关再刷新；root-swap-failed 不重置）', () => {
    const ide = read('src/app/IdeShell.tsx');
    // 事件腿：root-swapped 走 applyRootSwap（⛔ 进通用 debounce——notifyFsTick 会让旧格拿旧路径在新根下对账）
    expect(ide).toContain("d.kind === 'root-swapped'");
    expect(ide).toContain('applyRootSwap()');
    // root-swap-failed 不重置（旧根原样，没什么要清的；失败面由调用方摆）
    expect(ide).toContain("d.kind === 'root-swap-failed'");
    // 重置序列顺序钉：先关所有格 → 补 welcome → setSrcOverride(null) → 搜索清零 → quickDirty → reload
    // （窗口取到函数体收尾那颗 `\n  };`——⛔ 魔法字数：序列里多一行清场〔B10 mruClear／B25 索引／B78 model〕
    //  就把后半截在窗口外＝假红，而"顺序"这一维本来也没被 toContain 答过）。
    const start = ide.indexOf('const applyRootSwap');
    const applyBody = ide.slice(start, ide.indexOf('\n  };', start) + 5);
    expect(applyBody).toContain('p.api.close()');
    expect(applyBody).toContain("addPanel({ id: 'welcome'");
    expect(applyBody).toContain('setSrcOverride(null)');
    expect(applyBody).toContain('setSearchSession(EMPTY_SEARCH_SESSION)');
    expect(applyBody).toContain('quickDirty.current = true');
    expect(applyBody).toContain('reload()');
    const order = ['p.api.close()', "addPanel({ id: 'welcome'", 'setSrcOverride(null)', 'setSearchSession(EMPTY_SEARCH_SESSION)', 'quickDirty.current = true', 'reload()'];
    const at = order.map((s) => applyBody.indexOf(s));
    expect(at.every((i) => i >= 0), '序列里少了一颗：' + order.filter((_, k) => at[k] < 0).join('／')).toBe(true);
    expect([...at].sort((x, y) => x - y), '换根重置的先后漂了（先刷新再清关＝旧格拿旧路径在新根下对账）').toEqual(at);
    // 挂钩注册：换根前脏守卫只拦脏格（干净格留着等 applyRootSwap 清关——换根失败时旧根与干净格原样）
    expect(ide).toContain('registerRootSwapHooks');
    expect(ide).toContain('api.panels.filter(isDirtyPanel)');
    // 设置面板 key=projectRoot（换根后重挂＝getConfig 现读新根的 .vscode/settings.json）
    expect(ide).toMatch(/SettingsPanel[^>]*key=\{status\?\.projectRoot/);
  });

  it('⑨ R455：本窗无路径时先问 pick_project_folder（§6-B 回路径选框已接；旧"查无路径"谎话退役）', () => {
    const dec = read('src/app/openWindowDecision.ts');
    // 前端臂：回退前先问宿主选框命令拿路径（拿不到才走新窗回退脸）
    expect(dec, '选框命令那颗腿在场').toContain("desktopInvoke<string | null>('pick_project_folder'");
    expect(dec, '旧那句『宿主弹框挑、前端拿不到』已被真话替换（框现在带回路径）').not.toContain('由宿主弹框挑，前端拿不到具体路径');
    // Rust 侧：命令本体＋名册注册（忘注册＝command 面隐身、TS 永远 catch 走回退＝静默旧行为）
    const mn = read('src-tauri/src/main.rs');
    expect(mn, '命令本体在场').toContain('fn pick_project_folder(app: tauri::AppHandle)');
    expect(mn, '已进 generate_handler 名册').toMatch(/swap_project_root,\s*pick_project_folder,/);
    expect(mn, '⛔ set_parent（R336 永挂坑纪律挪用到这颗新框）').not.toMatch(/fn pick_project_folder[\s\S]{0,420}set_parent/);
  });
});
