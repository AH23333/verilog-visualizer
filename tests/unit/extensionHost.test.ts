// Extension Host 的**整条链**在无头环境里跑一遍（`vscode` 走 vitest.config.ts 的 alias 指到那颗桩）。
// 片 5（全面原生）后的形状：旧 React UI 的 12 颗文件/配置 RPC 死了 ⇒ 那批格子由
// ProjectStore 直调（vscodeShell.test.ts）与 dispatch 级格子接替；新增两块无头可判的核心：
//   · `.djs` custom editor 全生命周期（openCustomDocument → init → edit/脏标 → save/backup → revert）
//   · `verilogViz.compileAndShow`（依赖闭包 → 推编译单 → 保存自动重编译）
// ⚠ 射程（与桩自己那份说明一致）：这里证的是"我们这边的接线对"，⛔ 证 VS Code 那边会这么干——
//   后者仍归真机点验。
// @vitest-environment node
import { auditDay } from '../../extension/src/apiAudit';  // R374：档名日期唯一主人（本地日）——测试与写端同一颗，⛔ 再散 toISOString
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { VV_WRITEABLE } from '../../shared/hostConfig';
import { readLf } from './_readLf';   // R443／#210：读时统一行尾——probeRollback 那格的 `;\n`／`\n}` 抽取只假设 LF

const ROOT = path.resolve(__dirname, '..', '..');

type Stub = typeof import('./vscodeApiStub');

const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';
const DEV = 2, PROD = 1;                               // 与 vscode.ExtensionMode 同值

let vscode: Stub;
beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine();
});

/** 一颗最小可用的 ExtensionContext（`extensionUri` 落在 appRoot 里＝内置扩展那一档） */
const ctx = (mode: number) => ({
  subscriptions: [] as any[],
  extensionUri: vscode.Uri.file(EXT_DIR),
  extensionPath: EXT_DIR,   // 真宿主恒有这颗（R188 第一次经由 `host.agentRun` 走到它才露脸：旧桩⛔ 它＝runAgent 一进门就炸成 HANDLER_ERROR）
  globalStorageUri: vscode.Uri.file(GLOBAL_HOME),
  extensionMode: mode,
});

/**
 * 起一次宿主。**顺序由这里独占**：清场 → 铺内存盘 → activate → 放干那颗异步装载 webview 的 promise。
 * ⚠ 上一版把 `resetMachine()` 留在铺盘之后，于是每个"先 seed 再 boot"的用例都在断言一颗
 *   被自己抹掉的文件——症状是"找不到前端构建产物"，看着像产品缺陷，其实是台架（判据写坏的时候⛔ 响得没说服力）。
 */
async function boot(opts: { folders?: string[], mode?: number, seed?: Record<string, string>, appRoot?: string } = {}) {
  process.env.VV_MCP = 'off';   // 台架⛔ 碰真命名管道（MCP 协议判据在 mcpBridge.test.ts 直调 handleMcpLine；管道往返归真宿主 harness）
  const ext = await import('../../extension/src/extension');
  // 每颗用例独占一份账：`pending` 缓冲与 `dirState` 都是模块级状态，⛔ 清场就会串门——
  // A 工作区缓冲的行会被下一次 flush 写进 B 的日档；先开过户的用例让后面无 `.vv/` 的用例
  // 也被说成"已开户"（`sys.selfCheck` 的 audit.ready 就是读它的）。
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
  vscode.resetMachine({
    ...(opts.appRoot ? { appRoot: opts.appRoot } : {}),
    ...(opts.folders ? { workspaceFolders: opts.folders.map((f, i) => ({ uri: vscode.Uri.file(f), name: f, index: i })) } : {}),
  });
  for (const [p, text] of Object.entries(opts.seed || {})) vscode.seedText(p, text);
  ext.activate(ctx(opts.mode ?? PROD) as any);
  await new Promise((r) => setTimeout(r, 0));          // wirePanel 里那颗 async IIFE（读 index.html → 改 HTML）
  return ext;
}

/** 走**真通道**问宿主一句话：面板消息处理器收 req，回 res */
async function rpc(panel: any, method: string, args: Record<string, unknown> = {}) {
  await panel.fired[0]({ vvh: 'req', id: `q-${panel.messageLog.length}`, method, args });
  const res = panel.messageLog[panel.messageLog.length - 1];
  expect(res.vvh).toBe('res');
  return res;
}
/** ⚠ 走桩自己的 `Uri.file`：内存盘的键是 `/d:/...`（带前导斜杠，与真宿主 `uri.path` 同形），
 *   手打串直接 toLowerCase 会少掉那颗斜杠 ⇒ 判据当场假红（上一版就是这个）。 */
const has = (abs: string) => vscode.state.files.has(vscode.Uri.file(abs).path.toLowerCase());

describe('开局面板：判据真的接在 activate 上（⛔ 只是"纯函数存在"）', () => {
  it('开发宿主（`--extensionDevelopmentPath`）⇒ 弹一颗面板', async () => {
    await boot({ mode: DEV });
    expect(vscode.state.panels.length).toBe(1);
  });

  it('我们自己的二进制（Production + 扩展编在 appRoot 里）⇒ 弹', async () => {
    await boot();                                     // EXT_DIR 就在 state.appRoot 底下
    expect(vscode.state.panels.length).toBe(1);
  });

  it('被装进别人的编辑器（Production + 扩展在 appRoot 外）⇒ ⛔ 弹，但命令与 serializer 照挂', async () => {
    await boot({ appRoot: 'D:/Microsoft VS Code/resources/app' });
    expect(vscode.state.panels.length).toBe(0);
    expect([...vscode.state.commands.keys()].sort()).toEqual([
      'verilogVisualizer.refreshTrees', 'verilogVisualizer.revealProjectDir',
      'verilogViz.auditBindings', 'verilogViz.auditFlush', 'verilogViz.bindParts', 'verilogViz.checkUpdateExtension', 'verilogViz.compileAndShow',
      'verilogViz.completeBindings', 'verilogViz.copyPath', 'verilogViz.deleteFile',
      'verilogViz.duplicateFile', 'verilogViz.duplicateFolder', 'verilogViz.exportSvg',
      'verilogViz.importFiles', 'verilogViz.importSandboxFiles', 'verilogViz.importVerilogFiles',
      'verilogViz.initProject', 'verilogViz.materializeBindings', 'verilogViz.moveTo',
      'verilogViz.newSandboxFile',
      'verilogViz.newSandboxFolder', 'verilogViz.newVerilogFile',
      'verilogViz.openBindingConfig',
      'verilogViz.openDoc', 'verilogViz.openExamples', 'verilogViz.openFile',
      'verilogViz.openModuleAt', 'verilogViz.openModuleItem', 'verilogViz.renameFile',
      'verilogViz.revealInOS', 'verilogViz.sim.stepOnce', 'verilogViz.sim.togglePause', 'verilogViz.togglePartRole',
      'verilogViz.uninstallUserTool',
    ]);
    expect(vscode.state.serializerViewTypes).toEqual(['verilogVisualizer']);
  });

  it('面板标题就是 workbench 标签上那行字（真机取证的锚点）', async () => {
    await boot();
    expect(vscode.state.panels[0].title).toBe('Verilog Visualizer');
    expect(vscode.state.panels[0].viewType).toBe('verilogVisualizer');
  });

  it('⛔ 把整个 appRoot 交出去当本地资源根，只给 webview 与 dist 两处', async () => {
    await boot();
    const roots = vscode.state.panels[0].roots.map((u) => u.path.toLowerCase());
    expect(roots).toEqual([
      // 折叠形＝真宿主 joinPath 语义（台架 key/joinPath 同步贴齐后，`a/../b`≡`b`）；
      // 本格的判据不变：⛔ /d:/vv-studio/vscode 整仓（含 .git）出现在白名单里
      '/d:/vv-studio/vscode/extensions/verilog-visualizer/webview',
      '/d:/vv-studio/vscode/extensions/dist',
    ]);
    // `localResourceRoots` 是 webview 能读到的最大范围：给到仓根＝整仓上游源码（含 .git）对一个网页可读
    expect(roots).not.toContain('/d:/vv-studio/vscode');
  });
});

describe('装载前提（manifest）', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/package.json'), 'utf8'));

  it('在未信任的工作区里也要被激活（⛔ 让"打开文件夹就只看得到 Welcome"这一族回来）', () => {
    expect(manifest.capabilities?.untrustedWorkspaces?.supported).toBe('restrictedUntrustedWorkspaces');   // R161 agent 入册后：受限横幅+描述可见；⛔ true＝"全可信放行"旧形状
    // ⚠ 声明了 supported 就得给 description：VS Code 在受限模式里会把这句话显示给用户，
    //    没写等于让用户在⛔ 知道为什么放行的地方点了放行
    // i18n 起 manifest 串走 %key% → 断言必须经 nls 解析（裸 %key% 长度只有十几个字符，台架先红）。
    const rawDesc = String(manifest.capabilities.untrustedWorkspaces.description);
    const nls = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'package.nls.json'), 'utf8')) as Record<string, string>;
    const resolved = rawDesc.replace(/%([A-Za-z0-9_.]+)%/g, (_m, k: string) => {
      if (!(k in nls)) throw new Error(`manifest 引用了 nls 没有的 key：${k}`);
      return nls[k];
    });
    expect(resolved.length).toBeGreaterThan(40);
    expect(resolved).not.toMatch(/%/);   // 解析后不许残留 %（半解析＝真机裸 %key%）
  });

  it('activationEvents 收窄到 workspaceContains（X14：旧 onStartupFinished＝任意工作区启动即全量 activate＋开 MCP 管道；命令/视图/自定义编辑器激活事件由宿主按 contributes 自动生成——engines ^1.100 ≥ 1.74）', () => {
    expect(manifest.activationEvents, 'onStartupFinished 复辟＝随手开个文本工程又起七棵树＋MCP 管道（X14 正身）').not.toContain('onStartupFinished');
    expect(manifest.activationEvents, '少 .v 那条＝Verilog 工作区里该激活的也不激活了').toContain('workspaceContains:**/*.v');
    expect(manifest.activationEvents).toContain('workspaceContains:**/*.sv');
    expect(manifest.activationEvents).toContain('workspaceContains:**/*.vh');
    expect(manifest.activationEvents, '.djs 电路文档工程也认本域（树/编译历史要在场，⛔ 只靠 onCustomEditor 兜）').toContain('workspaceContains:**/*.djs');
  });

  it('main 指的是那份 esbuild 产物（改打包格式忘了同步这里＝宿主加载一颗⛔ 存在的文件）', () => {
    expect(manifest.main).toBe('./dist/extension.cjs');
    expect(fs.existsSync(path.join(ROOT, 'extension', manifest.main.replace(/^\.\//, '')))).toBe(true);
  });

  it('片 5 的四件 contribute 都在：customEditors(.djs)/menus.editor/title(.v 编译)/configuration/keybindings', () => {
    expect(manifest.contributes.customEditors?.[0]?.viewType).toBe('verilogViz.doc');
    expect(manifest.contributes.customEditors?.[0]?.selector?.[0]?.filenamePattern).toBe('*.djs');
    const editorTitle = manifest.contributes.menus?.['editor/title'] ?? [];
    // when 是颗**正则**（`resourceExtname =~ /\.(v|sv)$/`），⛔ 用字面子串 `.v` 判——那在 `\.` 转义里根本不存在
    expect(editorTitle.some((m: any) => m.command === 'verilogViz.compileAndShow'
      && /resourceExtname/.test(String(m.when)) && String(m.when).includes('v|sv'))).toBe(true);
    expect(manifest.contributes.configuration?.properties?.['verilogViz.compile.topModule']).toBeTruthy();
    // X16：ctrl+f5 是宿主「运行而不调试」核心缺省键——.v 工程里夺它＝装了 Verilog 调试器的用户
    // 按 Ctrl+F5 想跑调试、弹出来的却是画布。改绑 ctrl+alt+f5（宿主无缺省绑定），命令与 when 原样。
    expect(manifest.contributes.keybindings?.some((k: any) => k.command === 'verilogViz.compileAndShow' && k.key === 'ctrl+alt+f5' && /resourceExtname/.test(String(k.when)))).toBe(true);
    expect(manifest.contributes.keybindings?.some((k: any) => k.key === 'ctrl+f5'), 'ctrl+f5 复辟＝又去夺核心缺省键（X16 正身）').toBe(false);
    // 片 5-B 起的补面：F7 单步（画布语境）+ 资源管理器右键（新建 Verilog / 编译查看）
    expect(manifest.contributes.keybindings?.some((k: any) => k.command === 'verilogViz.sim.stepOnce' && k.key === 'f7')).toBe(true);
    expect((manifest.contributes.menus?.['explorer/context'] ?? []).some((m: any) => m.command === 'verilogViz.newVerilogFile')).toBe(true);
    expect((manifest.contributes.menus?.['editor/title'] ?? []).some((m: any) => m.command === 'verilogViz.exportSvg'
      && /activeCustomEditorId/.test(String(m.when)))).toBe(true);
    // 旧面板整开命令必须死（它的活被自动开局 + compileAndShow 接管）
    expect(manifest.contributes.commands?.some((c: any) => c.command === 'verilogVisualizer.open')).toBe(false);
  });
});

describe('扩展完备性对账（2026-11-07 调度线 Block-2：像个正经扩展 ⇔ 能跑而已——静态面全绿后落的漂移锁）', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/package.json'), 'utf8'));
  const C = manifest.contributes;
  const srcAll = fs.readdirSync(path.join(ROOT, 'extension', 'src'))
    .filter((f) => f.endsWith('.ts'))
    .map((f) => fs.readFileSync(path.join(ROOT, 'extension', 'src', f), 'utf8')).join('\n');

  it('① commands 声明⇔注册双向：声明未注册＝运行期 command not found；注册未声明只许在册豁免（auditFlush 调试枪）', () => {
    const declared = new Set<string>((C.commands ?? []).map((c: any) => c.command));
    const registered = new Set<string>();
    for (const m of srcAll.matchAll(/register(?:TextEditor)?Command\(\s*'([^']+)'/g)) registered.add(m[1]);
    const DECLARED_UNREGISTERED_EXEMPT: string[] = [];   // 空名册＝一颗都不许
    const REGISTERED_UNDECLARED_EXEMPT = ['verilogViz.auditFlush'];   // 内部调试枪（flush 审计缓冲），面板隐身是有意——台账§十二
    expect([...declared].filter((c) => !registered.has(c) && !DECLARED_UNREGISTERED_EXEMPT.includes(c)),
      '声明了但没注册（用户点了吃 command not found）').toEqual([]);
    expect([...registered].filter((c) => !declared.has(c) && !REGISTERED_UNDECLARED_EXEMPT.includes(c)),
      '注册了但没声明（隐身命令——要么补声明要么进豁免册并说明）').toEqual([]);
  });

  it('② 菜单/键绑引用零悬空（改名忘了同步＝菜单项静默死），when 里的 view id ⊆ 声明 views', () => {
    const declared = new Set<string>((C.commands ?? []).map((c: any) => c.command));
    const refs = new Set<string>();
    for (const slot of Object.values(C.menus ?? {}) as any[][]) for (const m of slot) refs.add(m.command);
    for (const k of C.keybindings ?? []) refs.add(k.command);
    expect([...refs].filter((c) => !declared.has(c)), '菜单/键绑引用了未声明的命令').toEqual([]);
    const viewIds = new Set<string>(Object.values(C.views ?? {}).flat().map((v: any) => v.id));
    const usedViews = new Set<string>();
    for (const slot of Object.values(C.menus ?? {}) as any[][]) {
      for (const m of slot) for (const mm of String(m.when ?? '').matchAll(/view == ([\w.]+)/g)) usedViews.add(mm[1]);
    }
    expect([...usedViews].filter((v) => !viewIds.has(v)), 'when 子句引用了未声明的视图（条件恒假＝菜单永不出）').toEqual([]);
  });

  it('③ viewItem contextValue 全设：菜单要的每个 viewItem，树里必有一颗字面量设值（不设＝右键菜单永远不出）', () => {
    const wanted = new Set<string>();
    for (const m of C.menus?.['view/item/context'] ?? []) {
      const mm = /viewItem == (\w+)/.exec(String(m.when ?? ''));
      if (mm) wanted.add(mm[1]);
    }
    // 值位三族（条件位 `'x' ===` ⛔ 捞——那只是比较对象）：`=/'?'/':'` 后的字面量＋ dirItemOf 的实参
    const found = new Set<string>();
    for (const line of srcAll.split('\n')) {
      if (!/contextValue|dirItemOf\(/.test(line)) continue;
      for (const mm of line.matchAll(/(?:[^=!<>]=|[?:(,])\s*'(\w+)'/g)) found.add(mm[1]);
    }
    expect([...wanted].filter((w) => !found.has(w)),
      `菜单要而树里从不设的 viewItem（设值新字形＝扩本钉的捞法）：实际在场 ${[...found].sort().join(' ')}`).toEqual([]);
  });

  it('④ 引用资产全在场（icon/grammars/schemas/媒体——缺一颗＝市场里裸图或校验静默死）', () => {
    const files: string[] = [manifest.icon, manifest.main].filter(Boolean);
    for (const g of C.grammars ?? []) files.push(g.path);
    for (const j of C.jsonValidation ?? []) files.push(j.url);
    for (const c of C.commands ?? []) if (c.icon && !String(c.icon).startsWith('$(')) files.push(c.icon);
    for (const vc of C.viewsContainers?.activitybar ?? []) files.push(vc.icon);
    const missing = files.filter((f) => !fs.existsSync(path.join(ROOT, 'extension', String(f).replace(/^\.\//, ''))));
    expect(missing, 'package.json 引用了不在盘的文件').toEqual([]);
  });

  it('⑤ 真机单注册面 ⇔ activate 注册面同一份（realSuite 抄漏＝「契约上账而 handler 未收编」在真机才响——2026-11-07 sys.exec 实锤）', () => {
    const grab = (rel: string): string[] => {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      return [...new Set([...src.matchAll(/(register\w+Tools)\(\)/g)].map((m) => m[1]))].sort();
    };
    expect(grab('extension/src/test-real/realSuite.ts'), '真机单与 activate 的注册清单分家').toEqual(grab('extension/src/extension.ts'));
  });
});

describe('webview 装载（⛔ 白屏那一族）', () => {
  const RAW = '<!doctype html><html><head><meta charset="UTF-8"><link rel="icon" href="/vite.svg">'
    + '<script src="/digitaljs.js"></script></head><body><div id="root"></div>'
    + '<script type="module" crossorigin src="/assets/index-abc.js"></script></body></html>';

  it('找得到 index.html ⇒ 资产换成 webview URI、CSP 带 nonce', async () => {
    await boot({ folders: ['D:/p'], seed: { [`${EXT_DIR}/webview/index.html`]: RAW } });
    const html = vscode.state.panels[0].html;
    expect(html).toMatch(/Content-Security-Policy/);
    expect(html).toMatch(/nonce-[A-Za-z0-9]{32}/);
    expect(html).toContain('vscode-webview://fake/D:/vv-studio/vscode/extensions/verilog-visualizer/webview/assets/index-abc.js');
    expect(html).not.toMatch(/src="\/assets\//);
  });

  it('找不到产物 ⇒ 给一句能读的补救话，⛔ 留一颗空白面板', async () => {
    await boot({ folders: ['D:/p'] });
    const html = vscode.state.panels[0].html;
    expect(html).toContain('找不到前端构建产物');
    expect(html).toContain('pnpm build');
  });

  it('仓库内开发态（产物在 `../dist`）也认——⛔ 逼人先打包', async () => {
    await boot({ folders: ['D:/p'], seed: { [`${EXT_DIR}/../dist/index.html`]: RAW } });   // 代码里就是 joinPath(ext,'..','dist')
    expect(vscode.state.panels[0].html).toMatch(/Content-Security-Policy/);
  });
});

describe('面板释放与命令：两条装载路共用同一个主人', () => {
  it('恢复出来的面板关掉后登记会清掉 ⇒ 再触发装载是**新开**而不是 reveal 一颗死面板', async () => {
    await boot();
    const first = vscode.state.panels[0];
    first.dispose();
    expect(first.disposed).toBe(true);
    await boot2Compile();                               // compileAndShow 走 ensurePanel：死面板⛔ 被复用
    expect(vscode.state.panels.length).toBe(2);
    expect(vscode.state.panels[1].revealCount).toBe(0);
  });

  /** 在非内置 appRoot 下（开局⛔ 自动弹）用 compileAndShow 触发一颗新面板 */
  async function boot2Compile() {
    const ext = await import('../../extension/src/extension');
    const topUri = vscode.Uri.file('D:/p/top.v');
    await vscode.commands.executeCommand('verilogViz.compileAndShow', topUri);
    await new Promise((r) => setTimeout(r, 0));
    return ext;
  }

  it('没面板时 compileAndShow ⇒ 开一颗（⛔ "点了没反应"）', async () => {
    await boot({
      appRoot: 'C:/elsewhere', folders: ['D:/p'],
      seed: { [`${EXT_DIR}/../dist/index.html`]: RAW_DOC, 'D:/p/top.v': 'module top; endmodule' },
    });
    expect(vscode.state.panels.length).toBe(0);
    await boot2Compile();
    expect(vscode.state.panels.length).toBe(1);
  });

  it('revealProjectDir 把当前项目根抄进剪贴板并说出来（真机点验第 4 格靠它）', async () => {
    await boot({ folders: ['D:/projects/计数器'] });
    await vscode.commands.executeCommand('verilogVisualizer.revealProjectDir');
    expect(vscode.state.clipboard).toBe('D:\\projects\\计数器');
    expect(vscode.state.infoMessages.join('|')).toContain('项目根目录');
    // ⚠ "在资源管理器里真看得见这个目录"那一格⛔ 能在桩里判，归真机点验
  });
});

const RAW_DOC = '<!doctype html><html><head><meta charset="UTF-8"></head><body></body></html>';

describe('侧边栏双容器七视图（片 5-B 编译/沙盒分家；R152 起「文件」×2 回归原生树＝真资源管理器形态；#13 P3-c 第七颗＝自建工具清单页）', () => {
  it('七棵原生树在 activate 期注册，id 与 manifest 对上（R152：webview 文件视图退役——展开/图标/右键全走 workbench 原生）', async () => {
    await boot();
    expect(Object.keys(vscode.state.treeProviders).sort()).toEqual([
      'verilogViz.codeFiles', 'verilogViz.hierarchy', 'verilogViz.modules',
      'verilogViz.sandboxFiles', 'verilogViz.sandboxHierarchy', 'verilogViz.sandboxParts',
      'verilogViz.userTools',
    ]);
    expect(Object.keys(vscode.state.webviewViews)).toEqual([]);   // R152：两颗 webview「文件」⛔ 再冒头
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/package.json'), 'utf8'));
    expect(manifest.contributes.viewsContainers?.activitybar?.map((c: any) => c.id).sort())
      .toEqual(['verilogVizCode', 'verilogVizSandbox']);
    expect(manifest.contributes.views?.verilogVizCode?.map((v: any) => v.id)).toEqual([
      'verilogViz.codeFiles', 'verilogViz.modules', 'verilogViz.hierarchy', 'verilogViz.userTools',
    ]);
    expect(manifest.contributes.views?.verilogVizSandbox?.map((v: any) => v.id)).toEqual([
      'verilogViz.sandboxFiles', 'verilogViz.sandboxParts', 'verilogViz.sandboxHierarchy',
    ]);
    // 「文件」两颗在 manifest 里以 type tree 声明（⛔ 再走 webview 自绘回潮——「与 Explorer 不符」原罪）
    expect(manifest.contributes.views?.verilogVizCode?.find((v: any) => v.id === 'verilogViz.codeFiles')?.type).toBe('tree');
    expect(manifest.contributes.views?.verilogVizSandbox?.find((v: any) => v.id === 'verilogViz.sandboxFiles')?.type).toBe('tree');
  });

  it('R160 问题B：文件树/沙盒树的**文件叶 element 带 uri**（真宿主 view/item/context 传 element，menuUri 三形吃它）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule', 'D:/p/a.djs': '{"cells":[]}' } });
    for (const id of ['verilogViz.codeFiles', 'verilogViz.sandboxFiles']) {
      const leaves = await vscode.state.treeProviders[id].getChildren();
      const fileLeaf = leaves.find((n: any) => n.name && !n.dir);
      expect(fileLeaf).toBeTruthy();
      expect(fileLeaf.uri?.fsPath?.toLowerCase().replace(/\\/g, '/')).toContain(id === 'verilogViz.codeFiles' ? 'top.v' : 'a.djs');
    }
  });

  it('模块树：文件→模块两级，空文件⛔ 上榜，点击滚到 `module <名>` 行', async () => {
    await boot({
      folders: ['D:/p'],
      seed: {
        'D:/p/top.v': 'module top;\n  sub s1();\nendmodule',
        'D:/p/lib/alu.v': 'module alu;\nendmodule',
        'D:/p/empty.v': '// 没有模块定义',
      },
    });
    const mods = vscode.state.treeProviders['verilogViz.modules'];
    const files = await mods.getChildren();
    expect(files.map((n: any) => n.label).sort()).toEqual(['alu.v', 'top.v']);
    expect(files.find((n: any) => n.label === 'alu.v').desc).toBe('lib');

    const topMods = await mods.getChildren(files.find((n: any) => n.label === 'top.v'));
    expect(topMods.map((n: any) => n.label)).toEqual(['top']);
    expect(topMods[0].kind).toBe('module');

    await vscode.commands.executeCommand('verilogViz.openModuleAt', topMods[0].uri, topMods[0].label);
    const editor = vscode.state.editors[vscode.state.editors.length - 1];
    expect(editor.document.getText()).toContain('module top;');
    expect((editor as any).revealed).toHaveLength(1);
    expect((editor as any).revealed[0].startLine).toBe(0);
  });

  it('片 C2（X8 同根）：`.sv`/`.vh` 里定义的模块在『模块』『层次结构』两块板上都亮（修前只认 .v）', async () => {
    await boot({
      folders: ['D:/p'],
      seed: {
        'D:/p/top.sv': 'module topsv;\n  invh i();\nendmodule',
        'D:/p/defs.vh': 'module invh;\nendmodule',
        'D:/p/plain.v': 'module plain;\nendmodule',
      },
    });
    // ① 模块树三颗域文件全上榜（修前＝top.sv/defs.vh 整颗隐身，用户看到的是"文件在树里、模块不在"）
    const mods = vscode.state.treeProviders['verilogViz.modules'];
    const files = await mods.getChildren();
    expect(files.map((n: any) => n.label).sort()).toEqual(['defs.vh', 'plain.v', 'top.sv']);

    // ② 层次树的根接受 `.sv`（修前＝门槛写死 extname==='.v'，打开 .sv 只给提示节点）
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file('D:/p/top.sv'));
    vscode.state.activeEditor = { document: doc, viewColumn: 1, revealRange: () => { } };
    const root = await vscode.state.treeProviders['verilogViz.hierarchy'].getChildren();
    expect(root.map((n: any) => n.label)).toEqual(['i']);   // T4 实例级：label＝实例名（类型级旧形＝'invh'）
    // ③ 定义在 `.vh` 里也找得到（修前＝定义索引只扫 *.v ⇒ 这一格报「未找到定义」）
    expect(root[0].desc).toBe('invh · defs.vh');
    expect(root[0].uri).toBeTruthy();
  });

  it('层次树：活动 .v 的实例 → 定义文件（真扫描，⛔ 只会猜 `模块名.v`）→ 递归展开；互相例化⛔ 死循环', async () => {
    await boot({
      folders: ['D:/p'],
      seed: {
        'D:/p/top.v': 'module top;\n  a a1();\n  b b1();\nendmodule',
        'D:/p/a.v': 'module a;\n  b b2();\nendmodule',
        'D:/p/b.v': 'module b;\n  a a2();\nendmodule',
        // T4 两颗真病的复现形（前端线复核移交）：ext 两颗实例（类型级压一行）＋撞名例化（类型级株连杀）
        'D:/p/dup.v': 'module ext(input a, output y); assign y = a; endmodule\nmodule dup;\n  ext u0(.a(x));\n  ext u1(.a(y));\nendmodule',
        'D:/p/collide.v': 'module counter(input clk); endmodule\nmodule collide;\n  counter counter(.clk(c));\nendmodule',
      },
    });
    const hierarchy = vscode.state.treeProviders['verilogViz.hierarchy'];

    // 没开源码文件 ⇒ 提示节点，⛔ 报错（片 C2：那颗门槛由域界主人给答案，提示语把三域都念出来）
    const hint = (await hierarchy.getChildren())[0].label as string;
    expect(hint).toContain('Verilog 源码文件');
    for (const ext of ['.v', '.sv', '.vh']) expect(hint).toContain(ext);

    // 假装用户打开了 top.v（活动编辑器是层次树的根）
    const topUri = vscode.Uri.file('D:/p/top.v');
    const topDoc = await vscode.workspace.openTextDocument(topUri);
    vscode.state.activeEditor = { document: topDoc, viewColumn: 1, revealRange: () => { } };
    const root = await hierarchy.getChildren();
    // T4 实例级：label＝实例名（类型级旧形 label＝类型＝「实例清单冒充类型清单」那颗病）
    expect(root.map((n: any) => n.label).sort()).toEqual(['a1', 'b1']);
    // 定义文件是**扫**出来的（类型在 mod 上），⛔ 靠文件名约定；desc 带「类型 · 文件」
    expect(root.find((n: any) => n.label === 'a1').desc).toBe('a · a.v');

    // 展开 a1（类型 a）→ b2（类型 b，定义在 b.v）；再展开 b2 → a 已在链上，环守卫拦下
    const aNode = root.find((n: any) => n.label === 'a1');
    expect(aNode.mod).toBe('a');
    const level2 = await hierarchy.getChildren(aNode);
    expect(level2.map((n: any) => n.label)).toEqual(['b2']);
    expect(level2[0].mod).toBe('b');
    const level3 = await hierarchy.getChildren(level2[0]);
    expect(level3).toEqual([]);

    // 点击实例 = openModuleAt：打开定义文件并滚到那一行（第二参＝类型——实例名喂进去找不到 module 头）
    await vscode.commands.executeCommand('verilogViz.openModuleAt', level2[0].uri, level2[0].mod);
    const editor = vscode.state.editors[vscode.state.editors.length - 1];
    expect(editor.document.getText()).toContain('module b;');
    expect((editor as any).revealed).toHaveLength(1);

    // T4①：ext u0/u1＝两行（旧形类型级去重只剩一行 ext）；行与类型逐颗自己的
    const dupDoc = await vscode.workspace.openTextDocument(vscode.Uri.file('D:/p/dup.v'));
    vscode.state.activeEditor = { document: dupDoc, viewColumn: 1, revealRange: () => { } };
    const dupRoot = await hierarchy.getChildren();
    expect(dupRoot.map((n: any) => n.label)).toEqual(['u0', 'u1']);
    expect(dupRoot.map((n: any) => n.mod)).toEqual(['ext', 'ext']);
    expect(dupRoot.map((n: any) => n.line)).toEqual([3, 4]);
    expect(dupRoot.map((n: any) => n.desc)).toEqual(['ext · dup.v', 'ext · dup.v']);

    // T4②：撞名例化 counter counter()＝合法实例照收（旧形 m[2] 株连滤误杀＝树里查无此人）
    const collideDoc = await vscode.workspace.openTextDocument(vscode.Uri.file('D:/p/collide.v'));
    vscode.state.activeEditor = { document: collideDoc, viewColumn: 1, revealRange: () => { } };
    const collideRoot = await hierarchy.getChildren();
    expect(collideRoot.map((n: any) => `${n.label}:${n.mod}`)).toEqual(['counter:counter']);
  });

  it('刷新时机：.v/.djs/.verilogviz.json 三颗 watcher 在册，fire 增删改不炸（树刷新+绑定回灌接线）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule' } });
    const globs = ['**/*.djs', '**/*.sv', '**/*.v', '**/*.vh', '**/.verilogviz.json'];   // X2：五域 watcher 在册（ASCII 排序位）
    expect(vscode.state.watchers.map((w) => w.glob).sort()).toEqual(globs);
    const watcherOf = (glob: string) => vscode.state.watchers.find((w) => w.glob === glob)!;
    const uri = vscode.Uri.file('D:/p/新模块.v');
    for (const w of vscode.state.watchers) {
      expect(() => w.fireCreate(uri)).not.toThrow();          // 五颗 watcher 对 .v 增删改都不炸
      expect(() => w.fireChange(uri)).not.toThrow();
      expect(() => w.fireDelete(uri)).not.toThrow();
    }
    // R137：手改 `.verilogviz.json` 存盘 ⇒ 活画布收到 bindingsChanged 推送（改完即生效的回灌链）
    const { registerWebviewSink, unregisterWebviewSink } = await import('../../extension/src/dispatch');
    const got: any[] = [];
    const sink: any = { postMessage: (m: any) => { got.push(m); return Promise.resolve(true); } };
    registerWebviewSink(sink);
    try {
      watcherOf('**/.verilogviz.json').fireChange(vscode.Uri.file('D:/p/.verilogviz.json'));
      expect(got.some((m) => m.vvh === 'push' && m.op === 'bindingsChanged')).toBe(true);
      got.length = 0;
      // ⛔ 混线：.v 那颗 watcher 的改动不广播绑定（只刷树）
      watcherOf('**/*.v').fireChange(uri);
      expect(got.filter((m) => m.op === 'bindingsChanged')).toHaveLength(0);
    } finally { unregisterWebviewSink(sink); }
    // 工作区切换与活动编辑器变化两条监听也接线了
    expect(vscode.state.workspaceFolderListeners).toHaveLength(1);
    expect(vscode.state.activeEditorListeners).toHaveLength(1);
  });

  it('publishProblems 落 DiagnosticCollection（error/warning 各归各位，line=null 落第 1 行）', async () => {
    await boot({ folders: ['D:/p'] });
    const panel = vscode.state.panels[0];
    const res = await rpc(panel, 'publishProblems', {
      items: [
        { fileName: 'top.v', line: 3, message: '重复定义', severity: 'error' },
        { fileName: 'top.v', line: null, message: '文件级问题', severity: 'warning' },
      ],
    });
    expect(res.ok).toBe(true);
    // ⚠ 内存盘的键走过 `key()` 的小写化（`/d:/...`），查的时候也要走同一遍（`has()` 助手同款教训）
    const diags = vscode.state.diagnostics.get(vscode.Uri.file('D:/p/top.v').path.toLowerCase())!;
    expect(diags).toHaveLength(2);
    expect(diags[0].severity).toBe(vscode.DiagnosticSeverity.Error);
    expect(diags[0].range.startLine).toBe(2);              // 1 起行号 → 0 起行号
    expect(diags[1].severity).toBe(vscode.DiagnosticSeverity.Warning);
    expect(diags[1].range.startLine).toBe(0);              // line=null ⇒ 第 1 行，⛔ 冒充别的行
  });

  it('appendOutput 落 OutputChannel 的累计文本', async () => {
    await boot({ folders: ['D:/p'] });
    await rpc(vscode.state.panels[0], 'appendOutput', { text: 'yosys: done.\n' });
    expect(vscode.state.outputText).toBe('yosys: done.\n');
  });
});

describe('RPC 九颗（片 5 收面后 Panel 侧的真通道形状；颗数由下面「两张表逐字相同」那格钉死，⛔ 靠标题数）', () => {
  it('getConfig：compile/sandbox 全量 + editorFontSize 跟随原生设置', async () => {
    await boot({ folders: ['D:/p'] });
    vscode.state.configValues['editor.fontSize'] = 15;
    const res = await rpc(vscode.state.panels[0], 'getConfig');
    expect(res.ok).toBe(true);
    expect(res.data.compile.autoRecompile).toBe(true);     // 默认开
    expect(res.data.sandbox.wireStyle).toBe('metro');
    expect(res.data.editorFontSize).toBe(15);
  });

  // R262／#158：`ignored` 里 `why:'unknown'` 那一档在扩展壳**从前永远不会响**——旧形状只遍历在册的那批上屏键去问宿主，
  // 而宿主的设置 API 只登记在册的键：拼错那颗它根本不说出来。补法＝问那份档的**原文**（`shared/jsonc.ts`）。
  describe('#158 拼错的键在扩展壳也点得出名（那份档的原文从此问得到，值另有权威）', () => {
    const unknownOf = (data: any): string[] => (data.ignored ?? []).filter((i: any) => i.why === 'unknown').map((i: any) => i.key);

    it('档里那颗谁也没读的键上屏了（注释＋尾逗号都读得动⇒⛔ 欠一句"读不成"）', async () => {
      await boot({
        folders: ['D:/p'],
        seed: { 'D:/p/.vscode/settings.json': '{\n  // 我打的说明\n  "verilogViz.sandbox.gridSise": 16,\n}' },
      });
      const res = await rpc(vscode.state.panels[0], 'getConfig');
      expect(res.ok).toBe(true);
      expect(unknownOf(res.data), '点名那颗＝档里写的相对名').toEqual(['sandbox.gridSise']);
      expect(res.data.sourceError, '按编辑器的规矩读得动就不该报"读不成"').toBeNull();
      expect(res.data.sourceKind, '值的出处⛔ 因此改口（还是宿主那份）').toBe('host-settings');
    });

    it('域名容器**再往里**那一层打歪也点名（R263／#158 余下半：报出来的名带域名＝面板上看到的那颗）', async () => {
      await boot({ folders: ['D:/p'], seed: { 'D:/p/.vscode/settings.json': '{\n  "verilogViz": {\n    "sandbox": { "showGrid": false, "gridSise": 8 }\n  }\n}' } });
      const res = await rpc(vscode.state.panels[0], 'getConfig');
      expect(unknownOf(res.data), '那颗错字报成裸字段名＝用户在面板上认不出它属于哪一域').toEqual(['sandbox.gridSise']);
      expect(res.data.sandbox.showGrid, '同域那颗真嵌套值⛔ 被点名牵连').toBe(false);
    });

    it('宿主答得出的那颗值⛔ 被档里同名那颗顶掉（这一刀多的只是"点得出名"）', async () => {
      await boot({ folders: ['D:/p'], seed: { 'D:/p/.vscode/settings.json': '{ "verilogViz.sandbox.gridSize": 24 }' } });
      vscode.state.configValues['verilogViz.sandbox.gridSize'] = 16;      // 宿主按作用域折好的那份（真宿主里＝用户级赢了工程级那一档）
      const res = await rpc(vscode.state.panels[0], 'getConfig');
      expect(res.data.sandbox.gridSize, '候选表最前那颗还是宿主').toBe(16);
      expect(unknownOf(res.data)).toEqual([]);
    });

    it('宿主没说而档里写了的那颗照样生效（假宿主没带 package.json 的默认值，真宿主由 cfg.get 给出＝同一张脸）', async () => {
      await boot({ folders: ['D:/p'], seed: { 'D:/p/.vscode/settings.json': '{ "verilogViz.sandbox.gridSize": 24 }' } });
      const res = await rpc(vscode.state.panels[0], 'getConfig');
      expect(res.data.sandbox.gridSize).toBe(24);
    });

    it('没那份档＝与今天同形（⛔ 因为新代码添一句噪音、也⛔ 凭空点几颗名）', async () => {
      await boot({ folders: ['D:/p'] });
      const res = await rpc(vscode.state.panels[0], 'getConfig');
      expect(unknownOf(res.data)).toEqual([]);
      expect(res.data.sourceError).toBeNull();
    });

    it('整份是注释＝没写东西：⛔ 报"读不成"、也⛔ 有点名的颗', async () => {
      await boot({ folders: ['D:/p'], seed: { 'D:/p/.vscode/settings.json': '// 只有这句说明\n/* 还有这块 */\n' } });
      const res = await rpc(vscode.state.panels[0], 'getConfig');
      expect(res.data.sourceError, '把"没写"报成"读不成"＝替用户编坏消息').toBeNull();
      expect(unknownOf(res.data)).toEqual([]);
    });

    it('真解不开＝⛔ 抛异常而值照旧，且那句说得出第几行（旧形状这一档整条线⛔ 存在）', async () => {
      await boot({ folders: ['D:/p'], seed: { 'D:/p/.vscode/settings.json': '{\n  "a": 1\n  "b": 2\n}' } });
      const res = await rpc(vscode.state.panels[0], 'getConfig');
      expect(res.ok, '那颗档坏了⛔ 等于整个 getConfig 坏了').toBe(true);
      expect(String(res.data.sourceError), `那句要说得出行号：${res.data.sourceError}`).toMatch(/line 3/);
      expect(unknownOf(res.data), '解不开就点不出名，而这⛔ 是"用户没写"').toEqual([]);
      expect(res.data.sandbox.gridSize, '值仍由宿主答').toBe(16);
    });
  });

  it('updateConfig（R203/#155 就地改一颗）：四档写前拒单＋Workspace 靶＋广播 configChanged＋回包＝getConfig 同形', async () => {
    await boot({ folders: ['D:/p'] });
    const panel = vscode.state.panels[0];
    // 写前拒单（⛔ 写进去再靠 ignored 念）：拼错键/坏类型/越上限/名单外——桩上一颗 update 都不该发生
    const refused: Array<[Record<string, unknown>, string]> = [
      [{ key: 'sandbox.gridSise', value: 8 }, 'API_NOT_FOUND'],
      [{ key: 'sandbox.gridSize', value: true }, 'API_VALUE_REJECTED'],
      [{ key: 'sandbox.simSpeedMs', value: 5000 }, 'API_VALUE_REJECTED'],
      [{ key: 'sandbox.wireStyle', value: 'fancy' }, 'API_VALUE_REJECTED'],
    ];
    for (const [args, code] of refused) {
      const bad = await rpc(panel, 'updateConfig', args);
      expect(bad.ok, `${JSON.stringify(args)} 该被拒`).toBe(false);
      expect(String(bad.error)).toContain(code);
    }
    expect(vscode.state.configUpdateCalls).toEqual([]);
    // 正臂：靶＝Workspace（`.vscode/settings.json`＝与桌面同一份店，出处故事两边同句）＋广播＋新鲜读数
    const pushesBefore = panel.messageLog.filter((m) => m.op === 'configChanged').length;
    const res = await rpc(panel, 'updateConfig', { key: 'sandbox.gridSize', value: 32 });
    expect(res.ok).toBe(true);
    expect(vscode.state.configUpdateCalls).toEqual([
      { section: 'verilogViz', key: 'sandbox.gridSize', value: 32, target: vscode.ConfigurationTarget.Workspace },
    ]);
    expect(panel.messageLog.filter((m) => m.op === 'configChanged').length).toBe(pushesBefore + 1);
    expect(res.data.sandbox.gridSize).toBe(32);
    expect(res.data.sourceKind).toBe('host-settings');
    // 空串＝没说（blankMeansUnset）：topModule 写空后回包里那颗键不在场（与折叠主人同一语义）
    const blank = await rpc(panel, 'updateConfig', { key: 'compile.topModule', value: '' });
    expect(blank.ok).toBe(true);
    expect('topModule' in (blank.data.compile ?? {})).toBe(false);
  });

  it('updateConfig 的写面名册（R236/#171）：那颗真有读者的 language 从此可写，那句颗数由名册现算', async () => {
    await boot({ folders: ['D:/p'] });
    const panel = vscode.state.panels[0];
    // 正臂：名单内那颗收得下，落的还是同一份店（Workspace 靶＝工程 .vscode/settings.json）
    const ok = await rpc(panel, 'updateConfig', { key: 'language', value: 'en' });
    expect(ok.ok, '写面名册⛔ 含它＝用户改界面语言只剩手改那份档一条路').toBe(true);
    expect(vscode.state.configUpdateCalls).toEqual([
      { section: 'verilogViz', key: 'language', value: 'en', target: vscode.ConfigurationTarget.Workspace },
    ]);
    expect(ok.data.languageRaw, '写完的回包⛔ 交出新鲜读数＝面板那一行还要再问一次').toBe('en');
    // 反臂一：名单外的语系被拒且⛔ 落盘。旧形状问的是**折叠**规则，而折叠⛔ 认这颗 ⇒ `ignored` 恒空＝什么值都放行
    vscode.state.configUpdateCalls = [];
    const bad = await rpc(panel, 'updateConfig', { key: 'language', value: 'fr' });
    expect(bad.ok).toBe(false);
    expect(String(bad.error)).toContain('API_VALUE_REJECTED');
    expect(String(bad.error), '小码要说得出是哪一维（用户看得见的就这两颗字）').toContain('（enum）');
    expect(vscode.state.configUpdateCalls, '被拒还落盘＝把⛔ 认的语系写进用户的档').toEqual([]);
    // 反臂二：名册外那颗——句子里的颗数由名册算（⛔ 手打「15 颗」：名册一变那句就谎）
    const ghost = await rpc(panel, 'updateConfig', { key: 'langauge', value: 'en' });
    expect(ghost.ok).toBe(false);
    expect(String(ghost.error)).toContain(`名册（现 ${VV_WRITEABLE.length} 颗）外的名字不能写`);
  });

  it('copyToSandbox：主电路+子部件一批落成 folder/*.djs，重名自动 (n)（B2，沙盒树靠 watcher 自刷）', async () => {
    await boot({
      folders: ['D:/p'],
      seed: { 'D:/p/top/alu_top_sandbox.djs': '{"cells":[]}' },
    });
    const panel = vscode.state.panels[0];
    const res = await rpc(panel, 'copyToSandbox', {
      files: [
        { name: 'top/alu_top_sandbox', content: '{"cells":[1]}' },      // 与盘上现有重名 → 让位
        { name: 'top/alu_core', content: '{"cells":[2]}' },
        { name: 'top/../../../逃逸', content: '{}' },                    // ⛔ 目录逃逸必须被消毒
        { name: 'a/b:c', content: '{}' },                                // Windows 非法字符消毒
      ],
    });
    expect(res.ok).toBe(true);
    const [main, part, esc, bad] = res.data;
    expect(main).toBe('top/alu_top_sandbox (2).djs');
    expect(part).toBe('top/alu_core.djs');
    expect(has('D:/p/top/alu_core.djs')).toBe(true);
    // `..` 段被滤掉，合法段保留 ⇒ 落回 `top/` 下，⛔ 越出工作区根
    expect(esc).toBe('top/逃逸.djs');
    expect(bad).toBe('a/b_c.djs');
    expect(has('D:/p/a/b_c.djs')).toBe(true);
  });

  // R233／#135 收尾：写面的**载荷形状**——「没交清单」「某颗没说正文」与「正文就是一串空的」⛔ 是同一颗东西。
  // 前三颗＝调用方打歪的枪（当场拒、⛔ 落半批），第四颗＝正当下落（照旧收）。桌面同一刀＝`protocol.rs`
  // 的 `arg_arr`／`arg_str`／`arg_str_or`，两句的关键词成对钉在 `tauriMirror.test.ts`。
  it('copyToSandbox 的载荷形状：缺 files／错类型／某颗缺正文＝整批⛔ 动盘；显式 [] 与显式空正文照旧收', async () => {
    await boot({ folders: ['D:/p'] });
    const panel = vscode.state.panels[0];
    const before = vscode.state.files.size;
    const none = await rpc(panel, 'copyToSandbox', {});
    expect(none.ok, '旧形 `args.files || []` 回 ok []＝报成功而一张也没落（#105 那一族）').toBe(false);
    expect(none.code).toBe('BAD_ARGS');
    expect(String(none.error)).toContain('缺 files');
    // 顶层错类型：扩展壳由**执行器**的②′先拦（句子由 schema 模板给），桌面由实现体拦——同一颗 BAD_ARGS、
    // 都点名那颗键，⛔ 要求两句逐字相同（这条分岔登记在 #135 的射程里；逐字配对的只有三句，见 tauriMirror）。
    const wrong = await rpc(panel, 'copyToSandbox', { files: 'abc' });
    expect(wrong.code).toBe('BAD_ARGS');
    expect(String(wrong.error), '拒单⛔ 点名是哪颗实参').toContain('files');
    const noContent = await rpc(panel, 'copyToSandbox', { files: [{ name: 'a' }] });
    expect(String(noContent.error)).toContain('缺 content');
    expect(vscode.state.files.size, '被拒的一趟⛔ 顺手落半张').toBe(before);
    const emptyBatch = await rpc(panel, 'copyToSandbox', { files: [] });
    expect(emptyBatch.ok, '显式 []＝"这批零张"是调用方说得出的真话').toBe(true);
    expect(emptyBatch.data).toEqual([]);
    const emptyCanvas = await rpc(panel, 'copyToSandbox', { files: [{ name: 'blank', content: '' }] });
    expect(emptyCanvas.ok, '显式空正文是正当下落（我就要一张空画布），⛔ 被形状闸误杀').toBe(true);
    expect(has('D:/p/blank.djs')).toBe(true);
  });

  it('importLegacyData 的载荷形状：缺 items／批里一颗没正文＝整批⛔ 落；`key` 与 `name` 缺席照旧按既有默认搬', async () => {
    await boot({ folders: ['D:/p'] });
    const panel = vscode.state.panels[0];
    vscode.state.modalChoice = '允许';                  // 这颗要点头（闸④）；闸先于形状，不点头根本走不到实现体
    const before = vscode.state.files.size;
    const none = await rpc(panel, 'importLegacyData', {});
    expect(none.ok).toBe(false);
    expect(String(none.error)).toContain('缺 items');
    const half = await rpc(panel, 'importLegacyData', {
      items: [{ name: 'ok', content: 'module ok; endmodule' }, { name: 'gone' }],
    });
    expect(String(half.error), '一颗缺正文＝整批⛔ 动盘（边验边写会留下半批迁移而回包说失败）').toContain('缺 content');
    expect(vscode.state.files.size, '半批落盘那一格现在被两段式堵住了').toBe(before);
    const noKey = await rpc(panel, 'importLegacyData', { items: [{ name: 'plain', content: 'module plain; endmodule' }] });
    expect(noKey.ok, 'key 缺席＝X18 之前那种不带身份的旧档形，照旧搬').toBe(true);
    expect(noKey.data).toEqual(['plain.v']);
    const badKey = await rpc(panel, 'importLegacyData', { items: [{ name: 'x', content: 'y', key: 7 }] });
    // R315／#200：嵌套那颗键从此由**通用闸**先答（旧口径只验顶层，这句话当时只能由实现体 `optStr` 说）。
    //   两句同码 BAD_ARGS，而闸这句更准（点名 `items[].key` 而⛔ 光一颗 `key`）；实现体那一档在**声明过的键**上
    //   从此走不到＝退成第二层防线（在场形状归闸，缺席与整批语义仍归实现体——看上面那颗「缺 content」照旧由它说）。
    expect(String(badKey.error)).toContain('实参类型不合：items[].key');
    expect(vscode.state.files.size, '被形状闸拦下的这批⛔ 半批留在工程里').toBe(before + 1);
  });

  it('importLegacyData：requiresApproval 审批桥（拒＝NOT_APPROVED 不落盘；允许才执行）+ 旧档按名落工作区（无扩展名补 .v，重名 (n)，⛔ 逃逸）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule' } });
    const legacy = {
      items: [
        { name: 'top.v', content: 'module top_v2; endmodule' },   // 重名 → (2)
        { name: 'counter', content: 'module counter; endmodule' }, // 无扩展名 → 补 .v
        { name: '沙盒/计数器.djs', content: '{"cells":[]}' },        // 带目录
        { name: '../逃逸.v', content: 'x' },                       // ⛔ 逃逸消毒
      ],
    };
    // 负臂（协议④审批桥）：用户没点「允许」（桩默认 modalChoice=undefined＝关闭弹窗）⇒ 拒，⛔ 一颗不落
    const denied = await rpc(vscode.state.panels[0], 'importLegacyData', legacy);
    expect(denied.ok).toBe(false);
    expect(String(denied.error)).toContain('API_NOT_APPROVED');
    expect(has('D:/p/counter.v')).toBe(false);
    // 正臂：允许后照常搬运
    vscode.state.modalChoice = '允许';
    const res = await rpc(vscode.state.panels[0], 'importLegacyData', legacy);
    expect(res.ok).toBe(true);
    const [top2, counter, sb, esc] = res.data;
    expect(top2).toBe('top (2).v');
    expect(counter).toBe('counter.v');
    expect(sb).toBe('沙盒/计数器.djs');
    expect(has('D:/p/沙盒/计数器.djs')).toBe(true);
    expect(esc).not.toMatch(/\.\./);
  });

  it('X18：旧档迁移把部件身份一起带走——role:part 落本层目录表、partBindings 按批内 key 连到落盘名（解不到＝只记 Output，⛔ 落一条悬空绑定）', async () => {
    // 修前的形状：`collectLegacyItems` 只交 {name, content}，旧沙盒档里的 `role:'part'` 与
    // `partBindings`（文件级绑定，值＝批内文件 id）整批丢掉 ⇒ 迁完那些部件退化成普通画布档，
    // 曾经显式录入的实现关系也无声变成"看同名兜底"。这一族正是 R152「配置里录了才算」的反面。
    await boot({ folders: ['D:/p'] });
    vscode.state.modalChoice = '允许';
    const res = await rpc(vscode.state.panels[0], 'importLegacyData', {
      // 名字逐字照前端真交的形状：`collectLegacyItems` 给沙盒那半颗统一补过 `.djs`
      //（宿主对**无扩展名**的条目补的是 `.v`——那是源码那半颗的路径，⛔ 拿它当部件档的写法）
      items: [
        { name: 'parts/adder.djs', content: '{"cells":[1]}', key: 'sb_a', role: 'part' },
        { name: 'parts/full_adder.djs', content: '{"cells":[2]}', key: 'sb_f', role: 'part' },
        { name: 'top.djs', content: '{"cells":[3]}', key: 'sb_t', bindings: { adder: 'sb_a' } },
        { name: 'orphan.djs', content: '{"cells":[4]}', key: 'sb_o', bindings: { ghost: 'sb_missing' } },
      ],
    });
    expect(res.ok).toBe(true);
    expect(res.data).toEqual(['parts/adder.djs', 'parts/full_adder.djs', 'top.djs', 'orphan.djs']);
    const readText = (abs: string) => new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file(abs).path.toLowerCase())!);
    const partsTable = JSON.parse(readText('D:/p/parts/.verilogviz.json'));
    // 两颗部件各自把"我就是 adder 这个实现"录进**所在目录**的表（值按层目录相对化，与 copyToSandbox 同源）
    expect(partsTable.bindings).toEqual({ adder: 'adder.djs', full_adder: 'full_adder.djs' });
    const rootTable = JSON.parse(readText('D:/p/.verilogviz.json'));
    // 顶层档那条显式绑定跟着搬：R158/协议 v0.4＝**文档级前缀键**（⛔ 裸键把单文档旧关系升成链上全局规则）；
    // 值＝批内那颗的**落盘名**（重名被改过也连得上，⛔ 认旧 id）
    expect(rootTable.bindings['top.djs::adder']).toBe('parts/adder.djs');
    // 负件：解不到的绑定 id⛔ 进表（进了就是永远解不开的悬空项），但必须在 Output 里说一句话
    expect(rootTable.bindings.ghost).toBeUndefined();
    expect(partsTable.bindings.ghost).toBeUndefined();
    const log = String(vscode.state.outputText || '');
    expect(log).toContain('ghost');
  });

  it('协议④端点闸：幽灵 method=NOT_REGISTERED；apiSurface 反查与 surfaces 判定与账一致', async () => {
    await boot();
    const ghost = await rpc(vscode.state.panels[0], 'notOnAnyLedger', {});
    expect(ghost.ok).toBe(false);
    expect(String(ghost.error)).toContain('API_NOT_REGISTERED');           // 未上账的方法连 switch 都进不去
    const { canSurface, toolIdForRpc } = await import('../../extension/src/apiSurface');
    expect(toolIdForRpc('getConfig')).toBe('host.getConfig');
    expect(toolIdForRpc('compileAndShow')).toBeUndefined();                 // ui-only 工具不吃 rpc 反查
    expect(canSurface('host.getConfig', 'rpc')).toBe(true);
    expect(canSurface('host.getConfig', 'mcp')).toBe(true);                 // N5（2026-11-04）起 mcp 面开（只读幂等）；此前"阶段二接线前"硬拒账已销
    expect(canSurface('fs.createFile', 'mcp')).toBe(true);
    expect(canSurface('host.updateConfig', 'mcp')).toBe(false);             // 写面未开＝硬拒（对照：getConfig 开面⛔ 连带放开兄弟颗）
    expect(canSurface('compile.compileAndShow', 'ui')).toBe(true);
    expect(canSurface('ghost.tool', 'ui')).toBe(false);
  });



  const needPanel = async () => { for (let i = 0; i < 24 && !vscode.state.panels.length; i++) await new Promise((r) => setTimeout(r, 0)); expect(vscode.state.panels.length > 0).toBe(true); };
  it('协议⑤工程覆盖臂①：.vv/api.json 端点裁光＝API_SURFACE_DENIED；未知工具忽略；未动工具照常', async () => {
    const projApi = JSON.stringify({
      surfacesGlobal: { rpc: true },
      tools: {
        'host.copyToSandbox': { surfaces: ['ui'] },
        'host.nope': { surfaces: [], perm: 'read' },               // 未知工具：忽略该条不采纳
      },
    });
    await boot({ folders: ['D:/p'], seed: { 'D:/p/.vv/api.json': projApi } });
    await needPanel();
    const cut = await rpc(vscode.state.panels[0], 'copyToSandbox', { files: [{ name: 'a', content: '{}' }] });
    expect(cut.ok).toBe(false);
    expect(String(cut.error)).toContain('API_SURFACE_DENIED');     // 报"端点关了"而非"查无此人"（文案各归各位）
    const okCfg = await rpc(vscode.state.panels[0], 'getConfig', {});
    expect(okCfg.ok).toBe(true);                                    // 没被动过的工具照常用
  });

  it('协议⑤工程覆盖臂②：固有属性（现读四颗 perm/ref/sideEffects/returns）越权＝整份拒并 warn，默认账一颗不动', async () => {
    await boot({ folders: ['D:/w'], seed: {
      'D:/w/.vv/api.json': JSON.stringify({ tools: { 'host.getConfig': { perm: 'file-write' } } }),
    } });
    await needPanel();
    expect(vscode.state.warnMessages.some((m: string) => m.includes('固有属性'))).toBe(true);
    const okCfg2 = await rpc(vscode.state.panels[0], 'getConfig', {});
    expect(okCfg2.ok).toBe(true);
    // 越权文件里的其他合法条目也随整份拒绝作废（不做半采纳——两张皮比全拒更难查）
    const other = await rpc(vscode.state.panels[0], 'copyToSandbox', { files: [{ name: 'a', content: '{}' }] });
    expect(other.ok).toBe(true);                                    // copyToSandbox 未被越权文件合法裁剪 ⇒ 默认面保留
  });

  it('协议⑤工程覆盖臂②b（R173②）：`returns` 同进固有属性——工程档改写"这颗交回什么"＝整份拒并点名那颗', async () => {
    await boot({ folders: ['D:/w2'], seed: {
      // 一句"越权＋一句合法收窄"混在同一颗条目里：判的就是"⛔ 半采纳"（整份拒才只有一张皮）
      'D:/w2/.vv/api.json': JSON.stringify({ tools: { 'host.listDocs': { returns: 'docs:string[]', surfaces: ['rpc'] } } }),
    } });
    await needPanel();
    const warn = vscode.state.warnMessages.find((m: string) => m.includes('固有属性'));
    expect(warn, '工程层写了 returns 而运行期⛔ 响亮拒绝（静默忽略＝用户以为改写成功了）').toContain('returns');
    const r = await rpc(vscode.state.panels[0], 'listDocs', {});
    expect(r.ok).toBe(true);                                    // 沿用默认账：listDocs 的 rpc 面照开
    expect(r.data.docs).toBeInstanceOf(Array);                  // 回的还是那颗结构（total/truncated 由 ⑯ 那把尺钉）
  });

  it('协议⑤工程覆盖臂③：合法关门 surfacesGlobal.rpc=false＝整条 RPC 面 DENIED；且只能关不能开', async () => {
    await boot({ folders: ['D:/m'], seed: {
      'D:/m/.vv/api.json': JSON.stringify({ surfacesGlobal: { rpc: false, mcp: true } }),
    } });
    await needPanel();
    const closed = await rpc(vscode.state.panels[0], 'getConfig', {});
    expect(closed.ok).toBe(false);
    expect(String(closed.error)).toContain('API_SURFACE_DENIED');
    const { canSurface } = await import('../../extension/src/apiSurface');
    expect(canSurface('host.updateConfig', 'mcp')).toBe(false);     // 文件里想开 mcp＝无效（只关不开；这颗默认未开 mcp。N5 起 getConfig 已合法开 mcp＝⛔ 再当本格的证人）
  });

  it('协议⑥initProject：首跑建 .vv/project.json + .gitignore 规则表；resolution 在顶层（§5 条5，#148 迁移）；二跑零新建', async () => {
    await boot({ folders: ['D:/p'], seed: {} });
    await vscode.commands.executeCommand('verilogViz.initProject');
    const raw = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.vv/project.json').path.toLowerCase())!);
    const pj = JSON.parse(raw);
    expect(pj.kind).toBe('project');
    expect(pj.schemaVersion).toBe('0.3.1');
    expect(pj.resolution.maxDepth).toBe(8);                                // #148 裁决：顶层声明值——零读者时代无实现可对齐（⛔ 镜像句）
    expect(pj.resolution.searchOrder).toEqual(['sameFolder', 'root', 'global']);
    expect(pj.bindings).toBeUndefined();                                   // 2026-10-25 迁移后新档⛔ 再写 bindings.*（老档兼容另案钉）
    expect(pj.paths.cacheDir).toBe('.vv/cache');
    expect(raw.indexOf('"schemaVersion"')).toBeLessThan(raw.indexOf('"paths"'));   // 头在前（写序契约）
    const gi = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.vv/.gitignore').path.toLowerCase())!);
    for (const line of ['env.json', 'runtime.json', 'cache/', 'agent/', 'audit/']) expect(gi).toContain(line);
    const msgs1 = vscode.state.infoMessages.length;
    await vscode.commands.executeCommand('verilogViz.initProject');    // 二跑：一颗不覆零新建
    expect(vscode.state.infoMessages.length).toBe(msgs1 + 1);
    expect(vscode.state.infoMessages[vscode.state.infoMessages.length - 1]).toContain('无需初始化');
    expect(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.vv/project.json').path.toLowerCase())!)).toBe(raw);
  });

  it('协议⑥幂等护手编：已有自定义 project.json 时 initProject ⛔ 一字不碰（夹具＝老形状 bindings.defaults.resolution，兼钉「老档兼容照验、迁移⛔ 碰已存档」）', async () => {
    const mine = JSON.stringify({ schemaVersion: '0.3.1', kind: 'project', meta: { name: 'my-board' }, paths: { outDir: 'out', cacheDir: 'tmp' }, bindings: { defaults: { resolution: { searchOrder: ['sameFolder', 'root', 'global'], maxDepth: 6, allowSelfReference: false } } } }, null, 2) + '\n';
    await boot({ folders: ['D:/p'], seed: { 'D:/p/.vv/project.json': mine } });
    await vscode.commands.executeCommand('verilogViz.initProject');
    expect(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.vv/project.json').path.toLowerCase())!)).toBe(mine);
  });

  it('协议⑥#148 裁决钉：project.json＝声明档——两壳运行期零读者（新读者＝同批改 CONFIG_PROTOCOL 三处口径并撤这把尺）', () => {
    // #148 裁决（GATE_LAYERS ⑤-补45）：.vv/project.json 由 initProject 首跑写出，src/·extension/src/·src-tauri/src
    // 三棵树零读者＝设计现况。在场白名单＝写出点两处（扩展壳 vvProject.ts 命令＋桌面壳 protocol.rs 的
    // init_project_at 臂——W3／R409 起两壳各有首跑写出腿，⇔ 状态文案 extension.ts／i18n.en.ts）。
    // 阶段二接线那天这把尺会红——红＝提醒同批改 §B 行／§5 条5／§9.1 那三处口径，并把它撤掉。
    const allowFile = /[/\\](vvProject\.ts|extension\.ts|i18n\.en\.ts|protocol\.rs)$/;
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { if (!/node_modules|dist/.test(p)) walk(p); continue; }
        if (!/\.(ts|tsx|rs)$/.test(e.name)) continue;
        const rel = p.split(path.sep).join('/');
        if (!allowFile.test(rel)) {
          for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
            if (line.includes('project.json') && !line.includes('last-project.json')) { offenders.push(rel + ': ' + line.trim().slice(0, 90)); break; }
          }
        }
      }
    };
    walk(path.resolve(__dirname, '../../src'));
    walk(path.resolve(__dirname, '../../extension/src'));
    walk(path.resolve(__dirname, '../../src-tauri/src'));
    expect(offenders, '#148：project.json 出现白名单外读者/提及——若这是阶段二接线，同批改口径三处并撤本尺：\n' + offenders.join('\n')).toEqual([]);
  });

  it('协议⑨闸③臂①：api.grants.json 白名单语义——只在册的工具放行，档案外＝API_NOT_GRANTED 且审计记 not-granted', async () => {
    const grants = JSON.stringify({
      schemaVersion: '0.3.1',
      subjects: { ui: 'builder' },
      profiles: { builder: ['host.getConfig', 'host.getAllBindings'] },
    });
    await boot({ folders: ['D:/g1'], seed: {
      'D:/g1/.vv/project.json': '{"kind":"project"}',
      'D:/g1/.vv/api.grants.json': grants,
    } });
    await needPanel();
    expect((await rpc(vscode.state.panels[0], 'getConfig', {})).ok).toBe(true);
    expect((await rpc(vscode.state.panels[0], 'getAllBindings', { doc: 'x.v' })).ok).toBe(true);
    const cut = await rpc(vscode.state.panels[0], 'copyToSandbox', { files: [{ name: 'a', content: '{}' }] });
    expect(cut.ok).toBe(false);
    expect(String(cut.error)).toContain('API_NOT_GRANTED');       // 档案没给＝拒（与 SURFACE_DENIED 各归各位）
    await new Promise((r) => setTimeout(r, 5));                   // 审计 fire-and-forget：等它入缓冲再催收
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const day = auditDay();
    const raw = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/g1/.vv/audit/trace-' + day + '.jsonl').path.toLowerCase())!);
    const deny = raw.split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((v: any) => v.ref === 'copyToSandbox').pop();
    expect(deny?.verdict).toBe('not-granted');                    // 账本也记被拒（§9.5 不变量）
    expect(String(deny?.note)).toContain('API_NOT_GRANTED');
  });

  it('协议⑨闸③读盘边界：字节解码与折叠均不能解除已有绑定', async () => {
    const fixtures = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/apiGrantsFixtures.json'), 'utf8'));
    const cases = fixtures.cases.filter((c: { diskDeny?: boolean }) => c.diskDeny);
    expect(cases.length).toBeGreaterThan(0);
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { grantsSnapshot } = await import('../../extension/src/apiGrants');
    for (const c of cases) {
      // ⚠ R240 起这里⛔ 再手动"先载一次档案"：折结果由 `executeTool` 头上那一发 `freshGrants` 现读，
      //   旧的 `loadProjectGrants` 已经没了。这一格因此同时是"读盘→折叠"那条路（#129 欠的那一半）。
      await boot({ folders: ['D:/gb'], seed: { 'D:/gb/.vv/api.grants.json': c.grantsText } });
      expect(grantsSnapshot().active, c.name).toBe(true);
      await expect(executeTool({ extensionUri: vscode.Uri.file(EXT_DIR) } as any,
        { surface: 'mcp', subject: 'agent', interactive: false }, 'bindings.get', {}), c.name)
        .rejects.toMatchObject({ code: 'NOT_GRANTED' });
    }
  });

  it('协议⑨闸③臂②：档案拒绝走得比审批弹窗早——requiresApproval 工具未获授权⛔ 默不进弹窗', async () => {
    const grants = JSON.stringify({ subjects: { ui: 'reviewer' }, profiles: { reviewer: ['host.getConfig'] } });
    await boot({ folders: ['D:/g2'], seed: { 'D:/g2/.vv/api.grants.json': grants } });
    await needPanel();
    vscode.state.modalChoice = '允许';                            // 逆预设：若闸序错了，这一拍就把工具放行了
    const cut = await rpc(vscode.state.panels[0], 'importLegacyData', { items: [] });
    expect(cut.ok).toBe(false);
    expect(String(cut.error)).toContain('API_NOT_GRANTED');
    expect(String(cut.error)).not.toContain('API_NOT_APPROVED');  // 拒在闸③＝审批从未发生
  });

  it('协议⑨闸③臂③：绑了个查无档案的 profile＝fail-closed（白名单清空），⛔ 当成"忘绑"放行', async () => {
    const grants = JSON.stringify({ subjects: { ui: 'ghost' }, profiles: { reviewer: ['host.getConfig'] } });
    await boot({ folders: ['D:/g3'], seed: { 'D:/g3/.vv/api.grants.json': grants } });
    await needPanel();
    const cut = await rpc(vscode.state.panels[0], 'getConfig', {});
    expect(cut.ok).toBe(false);
    expect(String(cut.error)).toContain('API_NOT_GRANTED');
  });

  it('协议⑨闸③臂④：档案只收窄它绑定过的调用方——ui 未绑＝不受闸；agent 绑了＝同文件同闸拦住（#130：身份名册＝ui/agent/desktop）', async () => {
    const { freshGrants } = await import('../../extension/src/apiGrants');
    const { grantAllows } = await import('../../shared/apiGrants');
    const grants = JSON.stringify({ subjects: { agent: 'reviewer' }, profiles: { reviewer: ['host.getAllBindings'] } });
    await boot({ folders: ['D:/g4'], seed: { 'D:/g4/.vv/api.grants.json': grants } });
    await needPanel();
    const foldNow = await freshGrants({ extensionUri: vscode.Uri.file(EXT_DIR) } as any);   // 现读一份（R240 起这就是判定的唯一来路）
    expect((await rpc(vscode.state.panels[0], 'getConfig', {})).ok).toBe(true);   // ui 没绑＝闸对它没话
    expect(grantAllows(foldNow, 'agent', 'host.getConfig')).toBe(false);                     // agent 绑了：不在白名单＝拒
    expect(grantAllows(foldNow, 'agent', 'host.getAllBindings')).toBe(true);                 // 在册＝放
    expect(grantAllows(foldNow, 'desktop', 'host.getConfig')).toBe(true);                    // 没绑的身份＝同 ui 没话（⛔ 把"档案里没写我"读成"关着"）
    expect(grantAllows(foldNow, 'mcp', 'host.getConfig')).toBe(true);                        // #130 哨兵：词表外的名字⛔ 是任何运行期身份＝那条自设的闸其实没人取到
  });

  it('协议⑨闸③臂⑦（R240／#116 余下半）：改完档案**下一枪就按新档判**——⛔ 重启窗口、⛔ 重新 activate，而预演读的是同一份', async () => {
    // 旧形状：档案在 activate 折一次＋模块级缓存 ⇒ 桌面（`gates::grants_effective` 逐枪读盘）改完即生效、
    // VS Code 里照旧拿旧白名单拦人＝同一份工程两壳两张脸，而告警只好写"请修好后再重启窗口"
    // （卷首禁项：叫用户重启算缺陷）。这一格量的是**反过来那一半**：先前那批闸③格子每案的期望都是"拒"，
    // 缓存了第一份也照绿（名册 411 那一族恒真），量不到"改档之后放行"这一维。
    await boot({ folders: ['D:/g7'], seed: { 'D:/g7/.vv/api.grants.json': JSON.stringify({ subjects: { ui: 'reviewer' }, profiles: { reviewer: ['host.getConfig'] } }) } });
    await needPanel();
    const first = await rpc(vscode.state.panels[0], 'getAllBindings', { doc: 'x.v' });
    expect(first.ok, '档案只给了 getConfig＝这颗该先被拦（否则下面"改档后放行"量不到东西）').toBe(false);
    expect(String(first.error)).toContain('API_NOT_GRANTED');
    // 用户就地改档（⛔ 换窗口、⛔ 重启）：把那颗放进白名单
    vscode.seedText('D:/g7/.vv/api.grants.json', JSON.stringify({ subjects: { ui: 'reviewer' }, profiles: { reviewer: ['host.getConfig', 'host.getAllBindings'] } }));
    const second = await rpc(vscode.state.panels[0], 'getAllBindings', { doc: 'x.v' });
    expect(second.ok, `改档后下一枪仍被拦＝白名单被 cache 在 activate 那一拍：${JSON.stringify(second)}`).toBe(true);
    // 收窄方向也要立即生效（⛔ 只测放宽那一半＝把"缓存"读成"只影响加人"）：绑到一颗查无此名的 profile＝fail-closed
    vscode.seedText('D:/g7/.vv/api.grants.json', JSON.stringify({ subjects: { ui: 'ghost' }, profiles: {} }));
    const third = await rpc(vscode.state.panels[0], 'getConfig', {});
    expect(String(third.error), '摘掉绑定后下一枪照旧放行＝旧白名单还在生效').toContain('API_NOT_GRANTED');
    // 预演读同一份档（#146 那条纪律的时间版）：⛔ 出现"sys.describeTool 说能打、真打被拦"两张脸
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const probe: any = await executeTool({ extensionUri: vscode.Uri.file(EXT_DIR) } as any,
      { surface: 'mcp', subject: 'agent', interactive: false }, 'sys.describeTool', { tool: 'host.getConfig', subject: 'ui' });
    expect(probe.gates.granted, '档案已把 ui 收窄成查无此档＝预演也要说 granted:false').toBe(false);
  });

  it('R243（#174 行为格）：工程 `.vv/api.json` 收窄/摘档，**下一枪就按新账判**——两方向都归一发，⛔ 重启也⛔ 重新 activate', async () => {
    // 代码腿（executeTool 头上＋文档通道写前 refreshApiContract）随 R242 合束在场；本格补的是它自己的行为证人
    // ——apiGrants 臂⑦同款（那颗管 grants，这颗管契约覆盖；两半凑齐 R240 立的"时机＝安全档"口径）。
    await boot({ folders: ['D:/c1'], seed: { 'D:/c1/.vv/api.json': JSON.stringify({ surfacesGlobal: { mcp: false } }) } });
    await needPanel();
    const first = await rpc(vscode.state.panels[0], 'getConfig', {});
    expect(first.ok, '只关了 mcp 总线，rpc 面该照打（否则下面收窄那一步量不到变化）：' + JSON.stringify(first)).toBe(true);
    // 收窄：关掉 rpc 总线——下一发 rpc 必被闸②拒
    vscode.seedText('D:/c1/.vv/api.json', JSON.stringify({ surfacesGlobal: { rpc: false } }));
    const second = await rpc(vscode.state.panels[0], 'getConfig', {});
    expect(String(second.error), '关 rpc 总线后下一枪照打＝生效账停在开档那一拍').toContain('API_SURFACE_DENIED');
    // 放宽回默认：摘掉收窄（折成 {}＝从默认账重算）——下一发又放行；⛔ 让上一次的收窄留在身上
    vscode.seedText('D:/c1/.vv/api.json', '{}');
    const third = await rpc(vscode.state.panels[0], 'getConfig', {});
    expect(third.ok, '摘掉收窄后下一枪仍被拦＝旧收窄还生效（⛔ 每次从默认账重算的前提破了）：' + JSON.stringify(third)).toBe(true);
    // 预演读同一刻的账（⛔ "预演说能打、真打被拦"两张脸）：再关 rpc，sys.describeTool 按 surface:'rpc' 的预演要跟真闸同步
    vscode.seedText('D:/c1/.vv/api.json', JSON.stringify({ surfacesGlobal: { rpc: false } }));
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const probe: any = await executeTool({ extensionUri: vscode.Uri.file(EXT_DIR) } as any,
      { surface: 'mcp', subject: 'agent', interactive: false }, 'sys.describeTool', { tool: 'host.getConfig', surface: 'rpc' });
    expect(probe.gates.surfaceGlobalOpen, '契约关了 rpc 总线而预演还说这条线开着＝两张脸').toBe(false);
    // 补两颗分支（R255 并刀：qoder 原另立一格「R241／#174」与本格同判据，现收进本格＝一道判据一份证人）：
    // ① **整份覆盖档撤掉**（读盘失败那一支，⛔ 上面那颗 `{}` 走的是"读到但没内容"）；
    vscode.state.files.delete(vscode.Uri.file('D:/c1/.vv/api.json').path.toLowerCase());
    const fourth = await rpc(vscode.state.panels[0], 'getConfig', {});
    expect(fourth.ok, `撤掉整份覆盖档后下一枪仍被拦＝读盘失败那一支没走重折：${JSON.stringify(fourth)}`).toBe(true);
    // ② 预演的**工具级**那一维（上面那颗问的是总闸 `surfaceGlobalOpen`）：把一颗工具的端点裁光，
    //    `surfaceOpen`（＝总开关 ∧ 那颗自己的集合）要跟着翻，而别的工具⛔ 被连坐。
    vscode.seedText('D:/c1/.vv/api.json', JSON.stringify({ tools: { 'host.getConfig': { surfaces: [] } } }));
    const probe2: any = await executeTool({ extensionUri: vscode.Uri.file(EXT_DIR) } as any,
      { surface: 'mcp', subject: 'agent', interactive: false }, 'sys.describeTool', { tool: 'host.getConfig', surface: 'rpc' });
    expect(probe2.gates.surfaceOpen, '这颗被裁光 rpc 而预演还说这条线通＝预演读的是上一发的账').toBe(false);
    const probe3: any = await executeTool({ extensionUri: vscode.Uri.file(EXT_DIR) } as any,
      { surface: 'mcp', subject: 'agent', interactive: false }, 'sys.describeTool', { tool: 'host.getAllBindings', surface: 'rpc' });
    expect(probe3.gates.surfaceOpen, '⛔ 一颗裁光就连坐别颗（预演也要说这条线还通）').toBe(true);
  });

  it('协议⑨闸③臂⑤b（R181）：白名单里的野名字与错拼 subject＝当场点名（⛔ 静默收下＝用户以为给了 agent 而其实一条没给）', async () => {
    await boot({ folders: ['D:/g6'], seed: {
      'D:/g6/.vv/api.grants.json': JSON.stringify({
        subjects: { ui: 'builder', mcp: 'builder' },                 // 后者⛔ 是任何端点身份的形状（缺 `:<serverId>`）
        profiles: { builder: ['host.getConfig', 'fs.renames', 'sys.pinng'] },   // 后两颗契约里查无＝永不命中
      }),
    } });
    await needPanel();
    await new Promise((r) => setTimeout(r, 5));
    const notes = vscode.state.warnMessages.filter((m: string) => m.includes('契约无此登记') || m.includes('不像任何端点身份')).join(' | ');
    expect(notes, `告警没点名那两颗野名字（现有告警：${vscode.state.warnMessages.join(' | ')}）`).toContain('fs.renames');
    expect(notes).toContain('sys.pinng');
    expect(notes).toContain('mcp');
    // 紧告警宽运行：档案里有死条目⛔ 让整颗闸失效或砖死——合法那颗照旧放行
    expect((await rpc(vscode.state.panels[0], 'getConfig', {})).ok).toBe(true);
  });

  it('协议⑨闸③臂⑤：档案解析失败＝紧告警宽运行（收窄器坏了⛔ 砖死全 UI）', async () => {
    await boot({ folders: ['D:/g5'], seed: { 'D:/g5/.vv/api.grants.json': '{ not-json' } });
    await needPanel();
    await new Promise((r) => setTimeout(r, 5));
    expect(vscode.state.warnMessages.some((m: string) => m.includes('解析失败'))).toBe(true);
    expect((await rpc(vscode.state.panels[0], 'getConfig', {})).ok).toBe(true);    // 闸不生效，闸 1/2 照办
  });

  it('协议⑨闸③臂⑥：vv-grants schema 挂进 jsonValidation + 词表要用对（⛔ 说书两张皮）', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/package.json'), 'utf8'));
    const hit = (manifest.contributes.jsonValidation || []).find((x: any) => x.fileMatch === '**/.vv/api.grants.json');
    expect(hit?.url).toBe('./schemas/vv-grants.schema.json');
    const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/schemas/vv-grants.schema.json'), 'utf8'));
    const subjRe = new RegExp(schema.properties.subjects.propertyNames.pattern);
    // #130 的口径：词表＝**运行期真交回的调用方身份**（`shared/apiGrants.ts::SUBJECTS`），⛔ 端点名。
    // 上一版这里写的是 `ui|mcp:<serverId>|cli:<proc>`——后两种全仓⛔ 生产者，而真身份 `agent`/`desktop`
    // 反被判非法：照文档写 ⇒ schema 绿、闸③⛔ 会去查那条＝静默 fail-open（这颗尺当时正指反方向）。
    expect(subjRe.test('ui')).toBe(true);
    expect(subjRe.test('agent')).toBe(true);
    expect(subjRe.test('desktop')).toBe(true);
    expect(subjRe.test('mcp:probe-server')).toBe(false);
    expect(subjRe.test('mcp')).toBe(false);                    // 端点名⛔ 是身份（闸②按它放行的那一维）
    expect(subjRe.test('mcp:')).toBe(false);
    const profRe = new RegExp(schema.properties.profiles.propertyNames.pattern);
    expect(profRe.test('builder')).toBe(true);
    expect(profRe.test('config.write') || profRe.test('9bad')).toBe(false);         // 域词表封闭 ⛔ config.*（§9.6）
    const idRe = new RegExp(schema.properties.profiles.additionalProperties.items.pattern);
    expect(idRe.test('host.getConfig')).toBe(true);
    expect(idRe.test('config.writeAll') || idRe.test('unknown.tool')).toBe(false);  // ⛔ 起野域 / 查账外工具
  });

  // 束2 的闸序两颗证人。为什么值得单钉：`docs/API_REFERENCE.md` 卷首那句硬序一直写的是
  // ①登记→②surfaces→③档案→④审批，而 `executeTool` **实际**先查必填实参，桌面两档又各自另一种顺序
  // ⇒ 同一颗"没授权/没端点 且 缺实参"的调用在两壳交回不同首拒码（agent 据此决定下一枪怎么改）。
  // 顺序这种东西⛔ 长在注释里，要长在证人身上——这两颗就是"什么输入会让它响"的那一问。
  it('协议⑨闸序臂一（R200 束2）：端点闸排在实参之前——两壳交回同一颗首拒码', async () => {
    // 缺 file 且端点交集为空，必须先报端点拒绝。
    await boot({ folders: ['D:/g7'], seed: { 'D:/g7/.vv/api.json': JSON.stringify({ tools: { 'host.jumpToSource': { surfaces: ['mcp'] } } }) } });
    await needPanel();
    const cut = await rpc(vscode.state.panels[0], 'jumpToSource', {});
    expect(cut.ok).toBe(false);
    expect(String(cut.error)).toContain('API_SURFACE_DENIED');
    expect(String(cut.error)).not.toContain('API_BAD_ARGS');   // ⛔ 把用户支去补一颗本来轮不到的实参
  });

  it('协议⑨闸序臂二（R200 束2）：档案闸同样排在实参之前（NOT_GRANTED 先于 BAD_ARGS）', async () => {
    await boot({ folders: ['D:/g8'], seed: {
      'D:/g8/.vv/api.grants.json': JSON.stringify({ subjects: { ui: 'readonly' }, profiles: { readonly: ['host.getConfig'] } }),
    } });
    await needPanel();
    const cut = await rpc(vscode.state.panels[0], 'jumpToSource', {});
    expect(cut.ok).toBe(false);
    expect(String(cut.error)).toContain('API_NOT_GRANTED');
    expect(String(cut.error)).not.toContain('API_BAD_ARGS');
  });

  it('jumpToSource：打开文件并滚到那一行（画布双击器件 → 源码）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'line0\nline1\nmodule top; endmodule' } });
    const res = await rpc(vscode.state.panels[0], 'jumpToSource', { file: 'top.v', line: 2 });
    expect(res.ok).toBe(true);
    const editor = vscode.state.editors[vscode.state.editors.length - 1];
    expect(editor.document.getText()).toContain('module top;');
    expect((editor as any).revealed[0].startLine).toBe(2);
  });

  it('⛔ 没人应答的方法名：dispatch 落到 default 必须回错误（⛔ 挂着等超时）', async () => {
    await boot({ folders: ['D:/p'] });
    const res = await rpc(vscode.state.panels[0], 'saveProjectFile', { name: 'x.v', content: 'x' });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/API_NOT_REGISTERED|不认识的调用/);   // 协议④后由契约闸先拦（更前更早拒），语义不变：⛔ 挂着等超时
  });

  it('另存为：取消＝`cancelled:true`＋落点 `null`（⛔ 报错，也⛔ 与"落点是假值"共用一颗值），确认＝回**落点**并按 base64 解出的字节写到用户选的那个位置', async () => {
    await boot({ folders: ['D:/p'] });
    const panel = vscode.state.panels[0];
    const b64 = Buffer.from(new TextEncoder().encode('<svg/>')).toString('base64');
    const cancel = await rpc(panel, 'saveExportFile', { base64: b64, defaultName: 'a.svg' });
    expect(cancel.ok).toBe(true);
    // R299／#192：旧形状那一颗 `false` 拆成三颗各说一件事；整颗对账＝少一颗键／多一颗键都当场红
    expect(cancel.data, '取消＝正常下落（⛔ 报错、⛔ 动盘、⛔ 留版），三颗的形状逐字对上').toEqual({ savedAs: null, cancelled: true, snapshot: null });

    // 对话框结果宿主每次现读 ⇒ ⛔ 重新 activate，也 ⛔ 整台机器重设（那会连内存盘一起清）
    // R166 改的就是这颗回值：⛔ 再回 `true`——写面要说它动了哪颗文件（桌面壳不弹对话框，画布那句落点是唯一线索）
    vscode.state.saveDialogResult = vscode.Uri.file('D:/p/out/a.svg');
    const inside = await rpc(panel, 'saveExportFile', { base64: b64, defaultName: 'a.svg' });
    expect(inside.data, '工程根以内＝根相对（与名册上其余路径同一口径）；那颗档本来不存在⇒没有上一版可留')
      .toEqual({ savedAs: 'out/a.svg', cancelled: false, snapshot: null });
    expect(new TextDecoder().decode(vscode.state.files.get('/d:/p/out/a.svg')!)).toBe('<svg/>');

    vscode.state.saveDialogResult = vscode.Uri.file('D:/out2/a.svg');
    const outside = await rpc(panel, 'saveExportFile', { base64: b64, defaultName: 'a.svg' });
    // 存到工程外⇒ 根相对拼不出来，按 `verilogDomain.rootRel` 的既有裁量交回绝对路径（⛔ 交回 null／一颗假相对名）
    expect(String((outside.data as any).savedAs).replace(/\\/g, '/').toLowerCase()).toBe('d:/out2/a.svg');
    expect((outside.data as any).cancelled, '人按了保存⛔ 被回包说成取消').toBe(false);
    expect(new TextDecoder().decode(vscode.state.files.get('/d:/out2/a.svg')!)).toBe('<svg/>');
  });

  // R250／#176：T3 逃生舱 `sys.exec` 的行为格（Windows 本机跑真 echo——非 win CI ⛔ 有这颗，本仓现状即 win-only）。
  // R252／#177：开关臂零——没开＝⛔ 弹票（结构性拒绝在审批之前，§10.3 开关语义的唯一强制面）
  it('sys.exec 开关关着＝ALLOW_CLOSED 且审批零票（不让人对注定锁着的枪点头）', async () => {
    await boot({ folders: ['D:/p'] });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const ctx0 = { extensionUri: vscode.Uri.file(EXT_DIR) } as any;
    const beforeWarn = vscode.state.warnMessages.length;
    // 开关默认关（configValues 没这颗）⇒ ALLOW_CLOSED；modalChoice 预置"允许"也轮不到被问
    vscode.state.modalChoice = '允许';
    await expect(executeTool(ctx0, { surface: 'mcp' as const, subject: 'agent', interactive: false }, 'sys.exec', { command: 'echo gated' })).rejects.toThrow(/ALLOW_CLOSED/);
    expect(vscode.state.warnMessages.length, '开关关着却弹了审批票＝点头疲劳').toBe(beforeWarn);
    // 现读口径（R242/#174 同款）：开了开关，下一枪就走得到审批（⛔ 换工程/重启都不必）
    (vscode.state as any).configValues['verilogViz.agent.allowShell'] = true;
    const r = await executeTool(ctx0, { surface: 'mcp' as const, subject: 'agent', interactive: false }, 'sys.exec', { command: 'echo gated' }).catch((e) => e);
    expect(String((r && (r as Error).message) ?? r)).not.toContain('ALLOW_CLOSED');
    vscode.state.modalChoice = undefined as unknown as string;
    (vscode.state as any).configValues['verilogViz.agent.allowShell'] = undefined;
  });


  it('sys.exec 逃生舱三臂：非交互拒＝NOT_APPROVED・rpc 面＝SURFACE_DENIED・点头后工程根真跑且回包七键齐', async () => {
    // 臂三用真临时目录当工程根——假盘 D:/p 喂给真 spawn＝cwd ENOENT（护栏"工程根起步"测的是真起步）
    const os = await import('os');
    const nfa = await import('fs');
    const realRoot = nfa.mkdtempSync(os.tmpdir().replace(/\\/g, '/') + '/vv-exec-');
    await boot({ folders: [realRoot] });
    // R252／#177：下面三臂都建立在"开关开了、拦在审批那一层"上；开关自身归臂零那格。
    (vscode.state as any).configValues['verilogViz.agent.allowShell'] = true;
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const ctx = { extensionUri: vscode.Uri.file(EXT_DIR) } as any;
    const agent = { surface: 'mcp' as const, subject: 'agent', interactive: false };
    // 臂一：人没点头＝⛔ 起进程（执行器对未批准直接 throw ToolError——现形口径同 fs.delete 格）
    vscode.state.modalChoice = undefined as unknown as string;
    await expect(executeTool(ctx, agent, 'sys.exec', { command: 'echo hi' })).rejects.toThrow(/NOT_APPROVED/);
    // 臂二：契约 surfaces 只有 mcp——rpc 面当场被闸②拦（逃生舱⛔ 长进 UI 的脸）
    await expect(executeTool(ctx, { surface: 'rpc' as any, subject: 'ui', interactive: true }, 'sys.exec', { command: 'echo hi' })).rejects.toThrow(/SURFACE_DENIED/);
    // 臂三：点头后真跑——工程根 cwd・回包七键（与契约 returns 声明逐字同名；第七颗＝#178 的回退点）；executeTool 交回 handler 值本体
    vscode.state.modalChoice = '允许';
    const ok = await executeTool(ctx, agent, 'sys.exec', { command: 'echo vv-r250-probe' });
    const v = ok as Record<string, unknown>;
    expect(v.exitCode).toBe(0);
    expect(v.timedOut).toBe(false);
    expect(String(v.stdout)).toContain('vv-r250-probe');
    expect(['exitCode', 'timedOut', 'exitMs', 'stdout', 'truncated', 'tail', 'rollback'].every((k) => k in v), '回包键不齐: ' + JSON.stringify(Object.keys(v))).toBe(true);
    // 空串枪：闸④形状放得住（command 在场）但实现体自拒——跑＝骗票
    await expect(executeTool(ctx, agent, 'sys.exec', { command: '   ' })).rejects.toThrow(/API_BAD_ARGS/);
    // R515 M2：RT-08 浅防线补 `.vv/api` 那串（旧形 `type .vv\api\api.grants.json` 裸过＝接口面可被 shell 碰）
    await expect(executeTool(ctx, agent, 'sys.exec', { command: 'type .vv\\api\\api.grants.json' }), '反斜杠归一后照咬').rejects.toThrow(/API_BAD_REQUEST/);
    await expect(executeTool(ctx, agent, 'sys.exec', { command: 'echo x > .vv/api/api.json' }), '正斜杠原样咬').rejects.toThrow(/API_BAD_REQUEST/);
    vscode.state.modalChoice = undefined as unknown as string;
  });

  // R492（§8.4-1）：sys.reloadHost 的行为格——回包先走、重启垫后（400ms 垫片让 write 管先把回包刷出去），
  // 摇头＝NOT_APPROVED 且 restartHostCalls 零发（未批准的重启连垫片都不许挂上）。
  it('sys.reloadHost 三臂：摇头＝NOT_APPROVED 且零重启・点头后回包 {restarting:true} 先交・restartExtensionHost 垫后到点', async () => {
    await boot({ folders: ['D:/p'] });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const ctx = { extensionUri: vscode.Uri.file(EXT_DIR) } as any;
    const agent = { surface: 'mcp' as const, subject: 'agent', interactive: false };
    // 臂一：人没点头＝拒，重启更不许挂上
    vscode.state.modalChoice = undefined as unknown as string;
    await expect(executeTool(ctx, agent, 'sys.reloadHost', {})).rejects.toThrow(/NOT_APPROVED/);
    expect(vscode.state.restartHostCalls, '摇头也按下重启＝未批准的动作').toEqual([]);
    // 臂二：点头后回包 {restarting:true} 先交——那一拍 restartExtensionHost 还没被按（垫片 400ms）
    vscode.state.modalChoice = '允许';
    const ok = await executeTool(ctx, agent, 'sys.reloadHost', {});
    expect(ok, '回包形状＝契约 returns 那一颗').toEqual({ restarting: true });
    expect(vscode.state.restartHostCalls, '回包还没交就先按了重启＝写管可能被宿主拆在回包前面').toEqual([]);
    // 臂三：垫片到点，工作台那颗命令真被按下一发
    await new Promise((r) => setTimeout(r, 500));
    expect(vscode.state.restartHostCalls.length, '400ms 垫片到点没按 restartExtensionHost＝重启这刀只剩半截').toBe(1);
    vscode.state.modalChoice = undefined as unknown as string;
  });

  // R493（§8.4-2）：sys.runTests 的行为格——窄门三闸（suite 白名单／filter 旗注入与字符集／无测试面）
  // 全部在 spawn **之前**拒；approved 支＝真跑 pnpm test/cargo test（分钟级）⛔ 在单测里打
  // （desktopReplyFaces 的 sys.runTests 条目与 contractReturns 的 EXCLUDED 同认这条分工）。
  it('sys.runTests 行为格：摇头＝NOT_APPROVED 且零跑・suite 白名单外/旗注入/字符集/RT-08/无测试面五拒全在 spawn 前', async () => {
    await boot({ folders: ['D:/p'] });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const ctx = { extensionUri: vscode.Uri.file(EXT_DIR) } as any;
    const agent = { surface: 'mcp' as const, subject: 'agent', interactive: false };
    // 臂一：人没点头＝拒——点头之前的闸，后面五拒根本轮不到验（顺序即证据）
    vscode.state.modalChoice = undefined as unknown as string;
    await expect(executeTool(ctx, agent, 'sys.runTests', { suite: 'vitest' })).rejects.toThrow(/NOT_APPROVED/);
    // 臂二起：人已点头——五拒全是 spawn 之前的实现体自拒（D:/p 是桩工作区，真 spawn 一发就是漏闸）
    vscode.state.modalChoice = '允许';
    await expect(executeTool(ctx, agent, 'sys.runTests', { suite: 'shell' }), '白名单外＝⛔ 自由命令').rejects.toThrow(/API_BAD_ARGS/);
    await expect(executeTool(ctx, agent, 'sys.runTests', { suite: 'vitest', filter: '-x' }), '首字符 - ＝旗注入').rejects.toThrow(/API_BAD_ARGS/);
    await expect(executeTool(ctx, agent, 'sys.runTests', { suite: 'vitest', filter: 'ok.js;del x' }), '字符集外的 ; ＝cmd 元字符').rejects.toThrow(/API_BAD_ARGS/);
    await expect(executeTool(ctx, agent, 'sys.runTests', { suite: 'cargo', filter: '.vv/audit' }), 'RT-08 浅防线照搬（⛔ 被「无测试面」同码误配——拒单要带 .vv 那串）').rejects.toThrow(/API_BAD_REQUEST.*\.vv\/audit/);
    await expect(executeTool(ctx, agent, 'sys.runTests', { suite: 'cargo', filter: '.vv/api' }), 'RT-08 浅防线 api 那串（R515 M2 补位；同上⛔ 同码误配）').rejects.toThrow(/API_BAD_REQUEST.*\.vv\/api/);
    await expect(executeTool(ctx, agent, 'sys.runTests', { suite: 'vitest' }), '桩工作区无 package.json＝无测试面（真 spawn 前拒）').rejects.toThrow(/API_BAD_REQUEST.*无测试面/);
    vscode.state.modalChoice = undefined as unknown as string;
  });

  // #178 第一件：回退点探针本体走**真 git**（两颗下落都摆得出来：这颗仓的根＝拿得到；坏 `.git`＝拿不到）。
  it('sys.exec 回退点探针：真仓根报得出 40 位 sha・坏 .git 两颗都⛔ 得并带一句 why（⛔ 把"查不到"说成"干净"）', async () => {
    const os = await import('os'); const nfa = await import('fs'); const pth = await import('path');
    const { probeRollback } = await import('../../extension/src/toolsShell');
    const inRepo = await probeRollback(ROOT);
    expect(inRepo.head, '本仓就是 git 仓，探针⛔ 报出 sha＝它没走通（那句 unknown 会永远是真的）').toMatch(/^[0-9a-f]{40}$/);
    expect(typeof inRepo.dirty, '脏位⛔ 是布尔＝折成字符串/未知都算这颗没量到').toBe('boolean');
    expect(inRepo.why, '两颗都拿到了还带一句 why＝why 被当成随手写话的地方').toBeNull();
    // 一颗 `.git` 在场而解不开：两问都失败＝两颗 unknown＋一句为什么（本机没 git 时＝spawn 失败，下落相同）
    const bogus = nfa.mkdtempSync(os.tmpdir().replace(/\\/g, '/') + '/vv-rb-');
    nfa.writeFileSync(pth.join(bogus, '.git').replace(/\\/g, '/'), 'this is not a gitdir line');
    const broken = await probeRollback(bogus.replace(/\\/g, '/'));
    expect(broken.head, '坏 .git 却报出 sha＝那颗数来路不明').toBeNull();
    expect(broken.dirty, '坏 .git 却答得出脏不脏＝把"没看见"说成"干净"').toBeNull();
    expect(broken.why ?? '', '两颗都拿不到而⛔ 一句 why＝账上那句 unknown 成了哑巴').toBeTruthy();
  });

  // ⚠ 这一格量的是**结构**：两枪 git 的拒在**创建那一拍**就有人接（那颗 `.then` 带第二颗参数，或就地 `.catch`）。
  //   为什么⛔ 拿"事件响没响"当判据：`unhandledRejection` 只在"第二颗已拒而第一颗还没 await 完"那一拍才浮出来＝
  //   **跑批负载决定它响不响**（R297 那次全量 vitest 真响了：887 颗全过而 rc=1，stderr 那句
  //   `fatal: invalid gitfile format …/vv-rb-…/.git`＝这颗；同一份代码轻负载时一声不响）。
  //   拿它当断言＝养一颗平时恒绿、偶尔把整档染红的尺（#160 那族的反版）⇒ 判据钉在"没有无主窗口"这件事本身，
  //   行为那一维的读数记在上面那句实况里（⛔ 假装我这把尺演到了那条事件）。
  it('sys.exec 回退点探针：两枪 git 的拒在创建那一拍就接住（⛔ 留"没人接"的窗口＝宿主里多一条假故障）', async () => {
    const pth = await import('path');
    const src = readLf(pth.join(ROOT, 'extension/src/toolsShell.ts'));   // R443／#210：读时统一行尾（下方 `;\n`／`\n}` 抽取只假设 LF）
    const at = src.indexOf('export async function probeRollback');
    expect(at, '找不到 probeRollback＝本格的锚要跟着那颗主人改').toBeGreaterThan(-1);
    const body = src.slice(at, src.indexOf('\n}', at));
    const shots = [...body.matchAll(/const (\w+) = git\([\s\S]*?;\n/g)];
    expect(shots.length, '两枪 git⛔ 各自存成一颗 promise＝这格要问的东西变了').toBe(2);
    for (const s of shots) {
      const text = s[0];
      const held = /,\s*\(\s*\w+\s*\)\s*=>/.test(text) || /\.catch\(/.test(text);
      expect(held, `${s[1]} 的拒没在创建那一拍接住（单参数 .then ＋后面才 await＝中间那拍无人认领）`).toBe(true);
    }
    // 反钉：那颗 promise⛔ 被"一句一句 await"（那是无主窗口的那副写法），两维要由同一句 `Promise.all` 一起收
    expect(/await\s+(headP|dirtyP)\b/.test(body), '又回到"先 await 这一颗、再 await 那一颗"＝无主窗口回来了').toBe(false);
  });

  it('sys.exec #178：回退点跟着成功那行进账・摇头那一行⛔ 带（回包第七颗与账上那句同发数）', async () => {
    const os = await import('os'); const nfa = await import('fs');
    const realRoot = nfa.mkdtempSync(os.tmpdir().replace(/\\/g, '/') + '/vv-exec-rb-');
    // `.vv/` 得先铺上：未开户的工程扩展壳一律⛔ 落账（`vvReady` 那颗 stat 缓存），下面读日档才有的读
    await boot({ folders: [realRoot], seed: { [realRoot + '/.vv/project.json']: '{"kind":"project"}' } });
    (vscode.state as any).configValues['verilogViz.agent.allowShell'] = true;
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const ec = { extensionUri: vscode.Uri.file(EXT_DIR) } as any;
    const agent = { surface: 'mcp' as const, subject: 'agent', interactive: false };
    // 反向那一档先摆：⛔ 起进程的那一枪⛔ 许记回退点（记了＝把没打的枪说成打过，账本多一条假位置）
    vscode.state.modalChoice = undefined as unknown as string;
    await expect(executeTool(ec, agent, 'sys.exec', { command: 'echo rb-denied' })).rejects.toThrow(/NOT_APPROVED/);
    // 正件：点头后回包三颗各自说话（head 拿到＝40 位，没拿到必带 why；dirty 只许 true/false/null）
    vscode.state.modalChoice = '允许';
    const ok = await executeTool(ec, agent, 'sys.exec', { command: 'echo vv-rb-probe' });
    const rb = (ok as Record<string, unknown>).rollback as { head: string | null; dirty: boolean | null; why: string | null };
    expect(Object.keys(rb).sort(), '回退点三颗不齐').toEqual(['dirty', 'head', 'why']);
    if (rb.head === null) expect(rb.why ?? '', 'head⛔ 得而 why 空＝unknown 说不出为什么').toBeTruthy();
    else expect(rb.head).toMatch(/^[0-9a-f]{40}$/);
    expect([true, false, null], 'dirty 折成了字符串: ' + String(rb.dirty)).toContain(rb.dirty);
    await new Promise((r) => setTimeout(r, 5));
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const day = auditDay();
    // ⚠ 取档按**当场现读的键**（这颗桩存键只把盘符折小写，目录名原样留着）：拿 `.toLowerCase()` 造键
    //   在 `D:/p` 那种小写根上凑巧对得上，一到带大写字母的根（这里是真临时目录）就取不到——
    //   而 `TextDecoder.decode(undefined)` 交回空串＝"账上零行"，把尺聋读成产品坏（名册 483 那一族）。
    const key = [...vscode.state.files.keys()].find((k) => k.endsWith('/.vv/audit/trace-' + day + '.jsonl'));
    expect(key, '日档整颗没在场＝这一跑根本没落账（先量尺再归责产品）').toBeTruthy();
    const raw = new TextDecoder().decode(vscode.state.files.get(key!));
    const rows = raw.split('\n').filter(Boolean).map((l: string) => JSON.parse(l));
    const denied = rows.filter((r: any) => r.verdict === 'denied').pop();
    expect(denied, '摇头那一枪要有一行账｜这跑账上的下落: ' + rows.map((r: any) => r.verdict).join(',')).toBeTruthy();
    expect(String(denied.note), '没起进程的枪记了回退点＝两下落同一句话').not.toContain('rollback head=');
    const done = rows.filter((r: any) => r.verdict === 'approved').pop();
    expect(done, '点头那一枪要有一行 approved').toBeTruthy();
    expect(String(done.note), '成功那行没念回退点＝主人接了而调用点没喂').toMatch(/^rollback head=/);
    expect(String(done.note), '进账句被换行劈开＝一行账变两行').not.toMatch(/[\r\n]/);
    vscode.state.modalChoice = undefined as unknown as string;
    (vscode.state as any).configValues['verilogViz.agent.allowShell'] = undefined;
  });
  it('R167d：非交互调用方＝⛔ 一颗弹窗；落点照桌面壳走工程根＋(n) 让位＋消毒', async () => {
    await boot({ folders: ['D:/p'] });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const AGENT = { surface: 'mcp' as const, subject: 'mcp:agent', interactive: false };
    const HUMAN = { surface: 'rpc' as const, subject: 'ui', interactive: true };
    const b64 = Buffer.from(new TextEncoder().encode('<svg/>')).toString('base64');
    const read = (p: string) => new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file(p).path.toLowerCase())!);

    const first = await executeTool(ctx(PROD) as never, AGENT, 'host.saveExportFile', { base64: b64, defaultName: 'r167d.svg' }) as any;
    expect(first.savedAs, '非交互那一发要回落点名（⛔ true／undefined／没有落点的那颗对象）').toBe('r167d.svg');
    expect(first.cancelled, 'agent 面没有对话框可取消＝这颗恒 false（⛔ 把"没弹框"报成"用户放弃了"）').toBe(false);
    expect(first.snapshot, '让位那一支根本没盖过谁＝snapshot 只能是 null（⛔ 为形状齐编一颗版号）').toBe(null);
    expect(read('D:/p/r167d.svg')).toBe('<svg/>');
    expect(vscode.state.saveDialogCalls.length, 'agent 那一发不许在用户脸上弹原生对话框').toBe(0);

    // 同名第二发＝让位而⛔ 静默覆盖上一发（`naming.uniqueName` 一颗主人，与桌面壳 `unique_name` 同形）
    const second = await executeTool(ctx(PROD) as never, AGENT, 'host.saveExportFile', { base64: b64, defaultName: 'r167d.svg' }) as any;
    expect(second.savedAs).toBe('r167d (2).svg');
    expect(read('D:/p/r167d (2).svg')).toBe('<svg/>');
    expect(read('D:/p/r167d.svg'), '让位⛔ 动第一发的字节').toBe('<svg/>');

    // 实参逃逸：`../evil.svg` 消毒后仍留在工程根内（Rust `save_export` 那条 `sanitize_rel` 的对应物）
    const escape = await executeTool(ctx(PROD) as never, AGENT, 'host.saveExportFile', { base64: b64, defaultName: '../evil.svg' }) as any;
    expect(String(escape.savedAs)).toBe('evil.svg');
    expect(vscode.state.files.has('/d:/evil.svg'), '⛔ 写到工程外').toBe(false);

    // 对照臂：交互调用方（画布＝人坐在屏幕前）那颗弹窗照旧出，且只出一次
    vscode.state.saveDialogCalls = [];
    vscode.state.saveDialogResult = vscode.Uri.file('D:/p/h.svg');
    const human = await executeTool(ctx(PROD) as never, HUMAN, 'host.saveExportFile', { base64: b64, defaultName: 'h.svg' }) as any;
    expect(human.savedAs).toBe('h.svg');
    expect(human.cancelled, '人那一点了「保存」⛔ 被回包说成取消').toBe(false);
    expect(vscode.state.saveDialogCalls.length, '人那一发⛔ 被顺手改成不落对话框（那是把功能改掉）').toBe(1);
  });

  it('R515 M1/X1：免卡导出臂三牙（完整性目录／2MB 帽／junction）＋base64 强校验两脸同牙', async () => {
    // 真临时根：junction 牙要真链接才咬得动（内存桩根 realOf 失败＝闸自动放行，那是给既有桩用例的兼容道）。
    const os = await import('os');
    const nfa = await import('fs');
    const base = nfa.mkdtempSync(os.tmpdir().replace(/\\/g, '/') + '/vv-r515m1-');
    const realRoot = base + '/root';
    const outside = base + '/outside';
    nfa.mkdirSync(realRoot, { recursive: true });
    nfa.mkdirSync(outside, { recursive: true });
    nfa.writeFileSync(outside + '/evil.svg', 'OUTSIDE-R515');
    let hasJunction = true;
    try { nfa.symlinkSync(outside, realRoot + '/linkdir', 'junction'); }
    catch { hasJunction = false; }
    await boot({ folders: [realRoot] });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { TEXT_WRITE_CAP } = await import('../../extension/src/toolsFs');
    const agent = { surface: 'mcp' as const, subject: 'mcp:agent', interactive: false };
    const b64 = Buffer.from(new TextEncoder().encode('<svg/>')).toString('base64');
    const panel = vscode.state.panels[0];

    // X1：坏载荷（截断/双 padding/非法字符/单字符）拒——旧形 Node 解码跳过非法字符，半截档照写还报成功
    for (const bad of ['SGVsbG8', 'SGVsbG8==', 'SGVs!G8=', 'A']) {
      await expect(executeTool(ctx(PROD) as never, agent, 'host.saveExportFile', { base64: bad, defaultName: 'x.svg' }), `坏载荷 ${bad} 要拒`).rejects.toThrow(/padded standard 形/);
    }
    // X1 两脸同牙：人面（rpc 通道直达 handler）同一发同拒——X1 判在分脸之前（⇔ 桌面 export_args）
    const humanBad = await rpc(panel, 'saveExportFile', { base64: 'SGVsbG8', defaultName: 'x.svg' });
    expect(humanBad.ok, '人面同一发同牙拒').toBe(false);
    expect(String(humanBad.error)).toContain('padded standard 形');
    // X1：缺键拒（旧形 `String(base64||'')` 折成 0 字节静默写还报成功；executor 必填闸先拒，
    // X1 的 typeof 判是纵深第二层——两层同一码 BAD_ARGS，差分语料 host.saveExportFile.missing 同口径）
    const miss = await rpc(panel, 'saveExportFile', { defaultName: 'x.svg' });
    expect(miss.ok).toBe(false);
    expect(String(miss.error)).toContain('API_BAD_ARGS');
    expect(String(miss.error), '拒单要点名 base64（⛔ 泛话）').toContain('base64');
    expect(has(realRoot + '/x.svg'), '缺键⛔ 折成 0 字节静默写').toBe(false);

    // M1①：完整性目录拒——种仓正主＋伪账（免卡链上此前唯一没戴帽的写通道）
    await expect(executeTool(ctx(PROD) as never, agent, 'host.saveExportFile', { base64: b64, defaultName: '.git/hooks/pre-commit' }), '种 .git/pre-commit 要拒').rejects.toThrow(/完整性目录/);
    await expect(executeTool(ctx(PROD) as never, agent, 'host.saveExportFile', { base64: b64, defaultName: '.vv/audit/fake.jsonl' }), '种 .vv 伪账要拒').rejects.toThrow(/完整性目录/);
    // M1②：2MB 帽（TEXT_WRITE_CAP＝fs 写族同一颗帽值单源）
    const over = Buffer.alloc(TEXT_WRITE_CAP + 1, 0x61).toString('base64');
    await expect(executeTool(ctx(PROD) as never, agent, 'host.saveExportFile', { base64: over, defaultName: 'over.bin' }), '超帽载荷要拒').rejects.toThrow(/API_TOO_LARGE/);
    const edge = Buffer.alloc(TEXT_WRITE_CAP, 0x61).toString('base64');
    const edgeOk = await executeTool(ctx(PROD) as never, agent, 'host.saveExportFile', { base64: edge, defaultName: 'edge.bin' }) as any;
    expect(edgeOk.savedAs, '恰在帽上（2MB 整）照过——off-by-one 当场红').toBe('edge.bin');
    // M1③：junction 牙（真链接→工程外；写面 detectLinkEscape 与 fs 写族同判）
    if (hasJunction) {
      await expect(executeTool(ctx(PROD) as never, agent, 'host.saveExportFile', { base64: b64, defaultName: 'linkdir/evil.svg' }), '经 junction 写工程外要拒').rejects.toThrow(/工程外/);
    }
    // 对照：正常名照过
    const ok = await executeTool(ctx(PROD) as never, agent, 'host.saveExportFile', { base64: b64, defaultName: 'm1-ok.svg' }) as any;
    expect(ok.savedAs).toBe('m1-ok.svg');
  });

  it('R171：listDocs / listSources 交出的清单由 shared 那颗主人决定（排除集·深度·字节序）', async () => {
    // 走**真 RPC 通道**（webview → dispatch → dispatchCore）：这两颗在契约名册上只开 rpc 面（现读
    // `docs/API_REFERENCE.md` 的 surfaces 列＝rpc），所以证人从面板那一头发，⛔ 用 mcp  caller 打（会被面闸拦下）。
    // 旧形状：dispatch 里另写了一份**不排序**的递归 ⇒ 首页列表在两壳两种顺序（桌面壳排序后截 200）。
    // 夹具取真实规模：多层＋中文目录＋总线命名＋构建产物树＋深度边界两颗（玩具夹具三颗文件全绿＝没测）。
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/main.djs': '{"cells":[]}',
      'D:/p/alu_top/fsm_controller.djs': '{"cells":[]}',
      'D:/p/部件库/counter.djs': '{"cells":[]}',
      'D:/p/dist/build/打包产物.djs': '{"cells":[]}',            // 旧形状（findFiles 只排 node_modules）会把它当部件列出来
      'D:/p/node_modules/pkg/x.djs': '{"cells":[]}',
      'D:/p/.cache/tmp.djs': '{"cells":[]}',
      'D:/p/top.v': 'module top; endmodule',
      'D:/p/alu_top/ALU_4bit.sv': 'module alu; endmodule',       // .sv 家族（X8 那族坏形状的老家）
      'D:/p/bus/BusRegroup.vh': '`define BUS 1',
      'D:/p/控制/alu.v': 'module alu; endmodule',
      'D:/p/dist/gen/top.v': 'module gen; endmodule',
      'D:/p/target/fb/x.v': 'module fb; endmodule',
      'D:/p/a/b/c/d/e/f/g/h/i.v': 'module deep9; endmodule',     // 第 9 层＝SCAN_DEPTH，进
      'D:/p/a/b/c/d/e/f/g/h/i/j.v': 'module deep10; endmodule',  // 第 10 层，跳
    } });
    const panel = vscode.state.panels[0];

    const docs = await rpc(panel, 'listDocs', {});
    expect(docs.data, '文档清单：产物/依赖/点目录里的那三颗又混进来了').toEqual({ docs: ['alu_top/fsm_controller.djs', 'main.djs', '部件库/counter.djs'], total: 3, truncated: false });
    const sources = await rpc(panel, 'listSources', {});
    expect(sources.data, '源码清单：字节序或深度帽变了（与桌面壳两份顺序＝首页两壳各排各的）').toEqual({
      sources: ['a/b/c/d/e/f/g/h/i.v', 'alu_top/ALU_4bit.sv', 'bus/BusRegroup.vh', 'top.v', '控制/alu.v'], total: 5, truncated: false,
    });
    // R172：首页那两句真话要有料可读——total/truncated 缺一颗，页面就只能"数自己画了几张卡"
    expect(Object.keys(docs.data).sort(), 'listDocs 的回包键变了＝Home 与桌面壳两头都要跟着改').toEqual(['docs', 'total', 'truncated']);
    expect(Object.keys(sources.data).sort(), 'listSources 同上').toEqual(['sources', 'total', 'truncated']);
    expect((docs.data as any).docs.every((d: string) => d.endsWith('.djs')), '把非文档混进部件清单').toBe(true);
  });

  it('R171b：契约那句 description 真的走到 agent 面前（host.* 那九颗此前把标题当说明）', async () => {
    // 现读的坏形状：`registerRpcTools` 写 `description: meta.title`，而 `sys.listTools`/`sys.describeTool` 的 card/
    // `apiDoc` 三处**一律读 registry 那颗** ⇒ 往契约 description 里写的"两条下落""帽的口径"没有一位读者
    // （契约 description 只出现在审批文案里，而 read/none 的工具永不审批）。R166/R170 那两次写契约说明＝白写，本批更正。
    await boot({ folders: ['D:/p'] });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const contract = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/api/vv-api.defaults.json'), 'utf8')).tools as Record<string, { description?: string }>;
    const list: any = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.listTools', {});
    const host = list.tools.filter((t: any) => String(t.id).startsWith('host.'));
    expect(host.length, 'host.* 一颗都没登记＝这条装载线断了').toBeGreaterThanOrEqual(9);
    const compared = host.filter((t: any) => contract[t.id]?.description);
    expect(compared.length, '契约里带 description 的 host.* 少于 8 颗＝这份对照空跑').toBeGreaterThanOrEqual(8);
    for (const t of compared) {
      expect(t.description, `${t.id} 交回 agent 的那句⛔ 是契约那颗（写了两遍而读的是标题）`).toBe(contract[t.id]!.description);
      expect(t.description, `${t.id} 的说明⛔ 等于标题（标题是给 UI 看的那一颗短词）`).not.toBe(t.title);
    }
    // describeTool 那张卡同一颗尺（agent 问"这颗干什么"走的是这一路）
    const card: any = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.describeTool', { tool: 'host.listSources' });
    expect(card.card.description).toBe(contract['host.listSources']!.description);
  });

  it('R167d：agent 打得到的每一层里，"会等人回答"的弹窗都必须归 caller.interactive 看守', async () => {
    // 射程＝mcp/cli 面真能进到的三处实现体（现读：`toolsFs`/`toolsDomain` 里 window.show* 零颗，两颗都在 dispatch）。
    // 逐档报颗数＝换文件/改名这把尺不会静默缩射程（名册 485：数东西的尺要配 >0 断言）。
    const FILES = ['extension/src/dispatch.ts', 'extension/src/toolsFs.ts', 'extension/src/toolsDomain.ts'];
    const HANGS = ['showSaveDialog', 'showOpenDialog', 'showQuickPick', 'showInputBox', 'showWarningMessage'];
    const NOHANG = ['showTextDocument', 'showInformationMessage', 'showErrorMessage'];
    const offenders: string[] = [];
    const kinds: string[] = [];
    let sites = 0;
    for (const rel of FILES) {
      const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split(/\r?\n/);
      expect(lines.length > 20, `${rel} 读不到正文（这把尺的射程空了）`).toBe(true);
      lines.forEach((l, i) => {
        const name = /vscode\.window\.(show\w+)/.exec(l)?.[1];
        if (!name) return;
        sites++;
        kinds.push(name);
        if (!HANGS.includes(name) && !NOHANG.includes(name)) { offenders.push(`${rel}:${i + 1} ${name}＝没归类`); return; }
        // R515：X1 两判＋M1 三牙插进 saveExportFile 的分脸前后，`if (!caller.interactive)` 到人面
        // showSaveDialog 的实距撑到 32 行——看守窗按现读实距校准（25→40），射程（在前 40 行内找到那颗 if）不变。
        if (HANGS.includes(name) && !lines.slice(Math.max(0, i - 40), i).join('\n').includes('if (!caller.interactive)')) {
          offenders.push(`${rel}:${i + 1} ${name}＝没被 caller.interactive 看守`);
        }
      });
    }
    expect(sites, '三档实现体里 window.show* 一颗都没有＝要么功能被删要么射程瞎了').toBeGreaterThanOrEqual(2);
    // 归类的两堆要**恰好**盖住现读到的种类（新加一颗没归类 ⇒ 上面先红；把种类删了也要回这里改口径）
    expect([...new Set(kinds)].sort(), 'dispatch 层的弹窗种类（现读：保存对话框＋开编辑器）').toEqual(['showSaveDialog', 'showTextDocument']);
    expect(offenders, '这些会挂人的弹窗没看守＝agent 一发就在用户脸上弹模态，桥那头 30s 超时而弹窗留在屏幕上').toEqual([]);
  });
});

describe('`.djs` custom editor（片 5-A2：沙盒真源从 localStorage 迁到工作区文件）', () => {
  /** 起一台带 doc.html 产物的机器并拿 provider */
  async function bootDoc(seedExtra: Record<string, string> = {}) {
    await boot({
      folders: ['D:/p'],
      seed: {
        [`${EXT_DIR}/webview/doc.html`]: RAW_DOC,
        'D:/p/画布甲.djs': '{"cells":[0]}',
        'D:/p/画布乙.djs': '{"cells":[1]}',
        ...seedExtra,
      },
    });
    const reg = vscode.state.customEditorProviders['verilogViz.doc'];
    expect(reg).toBeTruthy();
    return reg!;
  }

  /** 双击 `.djs` 的宿主半段：openCustomDocument → resolveCustomEditor（自带起机）。
   *  ⚠ init 是 **ready 握手**后才发的（webview 没装载完时 postMessage 会被丢，真机实测）——
   *  所以这里要替 webview 补发那颗 ready。 */
  async function openDoc(absPath: string, seedExtra: Record<string, string> = {}) {
    await bootDoc(seedExtra);
    const uri = vscode.Uri.file(absPath);
    const reg = vscode.state.customEditorProviders['verilogViz.doc'];
    const doc = await reg.provider.openCustomDocument(uri);
    const panel = vscode.window.createWebviewPanel('docTest', uri.fsPath, 1, {});
    await reg.provider.resolveCustomEditor(doc, panel);
    await new Promise((r) => setTimeout(r, 0));        // resolve 里那颗 async 装载
    panel.fired[0]({ vvh: 'doc', op: 'ready' });
    await new Promise((r) => setTimeout(r, 0));
    return { doc, panel };
  }

  it('activate 期注册，且 webviewOptions 带 retainContextWhenHidden（切走⛔ 停表）', async () => {
    await bootDoc();
    expect(vscode.state.customEditorProviders['verilogViz.doc'].options?.webviewOptions?.retainContextWhenHidden).toBe(true);
  });

  it('就绪握手：ready 之前 init ⛔ 抢跑（webview 没装载完时 postMessage 会丢＝真机黑屏那一族）', async () => {
    await bootDoc();
    const reg = vscode.state.customEditorProviders['verilogViz.doc'];
    const doc = await reg.provider.openCustomDocument(vscode.Uri.file('D:/p/画布甲.djs'));
    const panel = vscode.window.createWebviewPanel('docTest', '画布甲.djs', 1, {});
    await reg.provider.resolveCustomEditor(doc, panel);
    await new Promise((r) => setTimeout(r, 0));
    expect(panel.messageLog.filter((m: any) => m.vvh === 'doc')).toEqual([]);   // ⛔ 抢跑
    panel.fired[0]({ vvh: 'doc', op: 'ready' });
    await new Promise((r) => setTimeout(r, 0));
    expect(panel.messageLog.some((m: any) => m.vvh === 'doc' && m.op === 'init')).toBe(true);
  });

  it('init 推送：content + 同文件夹兄弟文档（部件源，顶替 localStorage）；html 装载带 CSP', async () => {
    const { doc, panel } = await openDoc('D:/p/画布甲.djs');
    expect(panel.html).toMatch(/Content-Security-Policy/);
    const init = panel.messageLog.find((m: any) => m.vvh === 'doc' && m.op === 'init');
    expect(init).toBeTruthy();
    expect(init.content).toBe('{"cells":[0]}');
    expect(init.docName).toBe('画布甲.djs');
    expect(init.siblings.map((s: any) => s.name).sort()).toEqual(['画布乙.djs']);   // 自己⛔ 在 siblings 里
    expect(doc.content).toBe('{"cells":[0]}');
  });

  it('edit → 脏标（onDidChangeCustomDocument）→ save 落工作区真文件；undo 把 webview 拉回去', async () => {
    const { doc, panel } = await openDoc('D:/p/画布甲.djs');
    const edits: any[] = [];
    const reg = vscode.state.customEditorProviders['verilogViz.doc'];
    reg.provider.onDidChangeCustomDocument!((e: any) => edits.push(e));

    panel.fired[0]({ vvh: 'doc', op: 'edit', content: '{"cells":[9]}' });
    await new Promise((r) => setTimeout(r, 0));   // R242／#174：这一发现在**先问盘**（闸②之前重折生效账）⇒ 落定晚一拍
    expect(doc.content).toBe('{"cells":[9]}');
    expect(edits.length).toBe(1);                      // 脏标来自 edit 事件（⛔ 靠 backup 差异猜）

    await reg.provider.saveCustomDocument(doc, vscode.CancellationToken.None);
    expect(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/画布甲.djs').path.toLowerCase())!)).toBe('{"cells":[9]}');

    // undo：快照栈退回上一版，并通知 webview（画布要跟着变）
    await edits[0].undo();
    expect(doc.content).toBe('{"cells":[0]}');
    const revert = panel.messageLog.filter((m: any) => m.vvh === 'doc' && m.op === 'revert');
    expect(revert.length).toBeGreaterThanOrEqual(1);
    expect(revert[revert.length - 1].content).toBe('{"cells":[0]}');
    await edits[0].redo();
    expect(doc.content).toBe('{"cells":[9]}');
  });

  it('#134：edit 缺正文＝拒这一枪（⛔ 清空文档、⛔ 标脏），显式空串仍照写', async () => {
    // R316：这颗格现在也要读账 ⇒ 得给工程**开户**（`apiAudit.auditToolCall` 头上那句 `vvReady` 在没有 `.vv/` 的
    //   工程里直接把行丢掉，旧版这颗格只读屏幕与盘、从没读账所以没碰到这一层）。那颗 seed 把这条线显式开着，
    //   ⇒ 这发被拦下的唯一理由就是坏信封本身（⛔ 借端点拒那一支来凑数）。
    const { doc, panel } = await openDoc('D:/p/画布甲.djs', { 'D:/p/.vv/api.json': '{"surfacesGlobal":{"doc":true}}' });
    const reg = vscode.state.customEditorProviders['verilogViz.doc'];
    const edits: any[] = [];
    reg.provider.onDidChangeCustomDocument!((e: any) => edits.push(e));
    const before = doc.content;
    const errsBefore = vscode.state.errorMessages.length;
    expect(before).toBe('{"cells":[0]}');                      // 夹具本身非空，否则"没被清空"这句话证不了

    panel.fired[0]({ vvh: 'doc', op: 'edit' });                // 缺字段
    panel.fired[0]({ vvh: 'doc', op: 'edit', content: 42 });   // 类型不合
    await new Promise((r) => setTimeout(r, 0));
    expect(doc.content, '坏信封被折成空串＝用户那份 .djs 被清空').toBe(before);
    expect(edits, '⛔ 标脏：一份谁都没画过的空档不许挂着"未保存"').toHaveLength(0);
    const reverts = panel.messageLog.filter((m: any) => m.vvh === 'doc' && m.op === 'revert');
    expect(reverts.map((m: any) => m.reason)).toEqual(['missingContent', 'missingContent']);
    expect(reverts[0].content).toBe(before);                   // 交回的是磁盘真值
    expect(vscode.state.errorMessages.slice(errsBefore).filter((m: string) => /没带正文/.test(m))).toHaveLength(2);

    // R316：这两发坏信封从此**各有一行账**——桌面同拍记的是 `verdict_for(BAD_ARGS)`（＝`error`）＋那句 why，
    //   而扩展壳旧形只弹 toast（＝#140 那一族最后一张哑着的脸：成功与端点拒都进账了，坏信封没进）。
    //   颗数按**这两发**数，⛔ 写"有任何一行"（那会把成功那发也认成拒单＝一颗恒真判据）。
    await new Promise((r) => setTimeout(r, 5));                       // 审计是 fire-and-forget：先等入缓冲再收（与邻那颗格同一拍）
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const dayR316 = auditDay();
    const rawR316 = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.vv/audit/trace-' + dayR316 + '.jsonl').path.toLowerCase())!);
    const rowsR316 = (rawR316.split('\n').filter(Boolean).map((l: string) => JSON.parse(l) as any) as any[])
      .filter((r: any) => r.ref === 'doc:edit' && String(r.note ?? '').includes('信封没带正文'));
    expect(rowsR316.length, '两发坏信封＝账上两行（旧形这两行都⛔ 存在＝桌面记了、屏幕也喊了，而账上零行）').toBe(2);
    for (const r of rowsR316) {
      expect(r.verdict, '坏信封那行⛔ 许折成 auto（＝调用方的枪被记成成功，#134 那张脸的账上半边）').toBe('error');
      expect(r.channel, '这条线的下落要答得出走的哪条端点（#140：旧形记 ui）').toBe('doc');
      expect(r.subject, '扩展壳这条线的身份＝用户自己在屏幕上点的那一发').toBe('ui');
    }

    panel.fired[0]({ vvh: 'doc', op: 'edit', content: '' });   // 显式空串＝合法的清空，另一形（⛔ 一起拒）
    await new Promise((r) => setTimeout(r, 0));                // R242／#174：这一支现在先问盘（闸②）⇒ 落定晚一拍
    expect(doc.content).toBe('');
    expect(edits).toHaveLength(1);
  });

  // R200／#140：文档通道那条线此前**两壳都⛔ 过闸**——工程写 `surfacesGlobal:{rpc:false}` 裁掉画布问宿主的
  // RPC 之后，画布照旧经 `doc:edit` 写盘。这两格把两侧的三件事钉住：⛔ 动盘・⛔ 盖回磁盘真值（那是
  // **写失败**那一支的修法，策略拒时用户画布上那份还在）・账要说得出 `surface-denied` 与那条线叫什么。
  it('#140：工程关掉文档通道＝画布那一枪被闸②前半拒，⛔ 动盘也⛔ 盖回盘上那一版', async () => {
    const { doc, panel } = await openDoc('D:/p/画布甲.djs', { 'D:/p/.vv/api.json': '{"surfacesGlobal":{"doc":false}}' });
    const reg = vscode.state.customEditorProviders['verilogViz.doc'];
    const edits: any[] = [];
    reg.provider.onDidChangeCustomDocument!((e: any) => edits.push(e));
    const before = doc.content;
    expect(before, '夹具本身非空＝"没被盖掉／没被写脏"这句话证得了').toBe('{"cells":[0]}');

    panel.fired[0]({ vvh: 'doc', op: 'edit', content: '{"cells":[9]}' });
    panel.fired[0]({ vvh: 'doc', op: 'completeBindings', docName: '画布甲.djs', hits: [] });
    await new Promise((r) => setTimeout(r, 0));
    expect(doc.content, '策略拒⛔ 顺手盖回磁盘真值＝替用户把工作删了').toBe(before);
    expect(edits, '被拒那一枪⛔ 标脏（一份谁都没存进去的档挂着"未保存"）').toHaveLength(0);
    const refused = panel.messageLog.filter((m: any) => m.vvh === 'doc' && m.op === 'editRefused');
    expect(refused.map((m: any) => m.refused), '两颗写面都要说得出是哪一条被拒').toEqual(['edit', 'completeBindings']);
    expect(refused[0].reason, '得交出可上屏的 reason（话由前端说＝#143 那条口径）').toBe('surfaceDenied');
    expect(panel.messageLog.some((m: any) => m.op === 'revert'), '⛔ 混用 revert 传"被拒"＝画布自己回到盘上那一版').toBe(false);

    await new Promise((r) => setTimeout(r, 5));                     // 审计 fire-and-forget：等入缓冲再收
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const day = auditDay();
    const raw = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.vv/audit/trace-' + day + '.jsonl').path.toLowerCase())!);
    const rows = raw.split('\n').filter(Boolean).map((l: string) => JSON.parse(l));
    for (const ref of ['doc:edit', 'doc:completeBindings']) {
      const row = rows.filter((v: any) => v.ref === ref).pop();
      expect(row, `这条线的拒也要进账（旧版扩展壳对 ${ref} **连一行账都⛔ 写**，桌面却记一颗 auto）`).toBeTruthy();
      expect(row?.verdict, `${ref} 的下落＝闸算出来的，⛔ 写死`).toBe('surface-denied');
      expect(row?.channel, `${ref} 要说得出自己走的是哪条线`).toBe('doc');
    }
  });

  it('#140 正件：显式开着这条线时画布照写并记 auto（与上一格只差那颗字——恒拒的守卫与缺席的守卫同一张脸）', async () => {
    const { doc, panel } = await openDoc('D:/p/画布甲.djs', { 'D:/p/.vv/api.json': '{"surfacesGlobal":{"doc":true}}' });
    panel.fired[0]({ vvh: 'doc', op: 'edit', content: '{"cells":[5]}' });
    await new Promise((r) => setTimeout(r, 0));
    expect(doc.content, '默认账里 `doc` 是开的＝这一枪照落').toBe('{"cells":[5]}');
    expect(panel.messageLog.some((m: any) => m.op === 'editRefused'), '没关的线⛔ 报被拒').toBe(false);

    await new Promise((r) => setTimeout(r, 5));
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const day = auditDay();
    const raw = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.vv/audit/trace-' + day + '.jsonl').path.toLowerCase())!);
    const row = raw.split('\n').filter(Boolean).map((l: string) => JSON.parse(l)).filter((v: any) => v.ref === 'doc:edit').pop();
    expect(row?.verdict, '放行那一枪进账＝auto（与桌面同款，两壳同一次写盘⛔ 许一种账）').toBe('auto');
    expect(row?.channel).toBe('doc');
  });

  // R273／#188：绑定表**落盘失败**那张画布上的脸。旧形＝只有一颗原生 toast，提示条既⛔ 收到成功回执也⛔ 收到
  // 失败回执（用户视角"按了没反应"），而桌面壳连 toast 都⛔ 有＝同一次失败两壳两种下落。
  it('#188：写全配置落不下去＝画布收到失败回执、⛔ 收到成功回执、账记 error', async () => {
    // ⚠ 那份 `.vv/api.json` 是**账的在场条件**（`vvReady` 既有口径：没开过户的工程连一行账都⛔ 写），
    //   也是这条线的默认账（`doc:true`）——少了它下面那颗 verdict 读数会是"没那颗行"而⛔"下落不对"。
    const { panel } = await openDoc('D:/p/画布甲.djs', { 'D:/p/.vv/api.json': '{"surfacesGlobal":{"doc":true}}' });
    vscode.state.failWrites = ['.verilogviz.json'];                 // 桩上的钉子：那颗表那一发当场抛
    panel.fired[0]({ vvh: 'doc', op: 'completeBindings', docName: '画布甲.djs', hits: [{ ctx: '', name: 'u1', file: '部件甲.djs' }] });
    await new Promise((r) => setTimeout(r, 10));
    const failed = panel.messageLog.filter((m: any) => m.vvh === 'doc' && m.op === 'bindingsWriteFailed');
    expect(failed, '失败回执没交到画布＝屏幕上那句话永远⛔ 被量到').toHaveLength(1);
    expect(failed[0].reason, '得交出可上屏的 reason（话由前端说＝#143 那条口径）').toBe('writeFailed');
    expect(String(failed[0].why ?? '').length, '那句系统原话要带上来（⛔ 让前端编一颗）').toBeGreaterThan(3);
    expect(panel.messageLog.some((m: any) => m.op === 'bindingsWritten'), '⛔ 一句成功回执把提示条自灭＝R272 那颗谎的另一半').toBe(false);
    expect(panel.messageLog.some((m: any) => m.op === 'revert'), '⛔ 复用 revert（那是"盖回磁盘真值"那张脸，这里盘⛔ 动过）').toBe(false);

    await new Promise((r) => setTimeout(r, 5));
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const day = auditDay();
    const raw = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.vv/audit/trace-' + day + '.jsonl').path.toLowerCase())!);
    const row = raw.split('\n').filter(Boolean).map((l: string) => JSON.parse(l)).filter((v: any) => v.ref === 'doc:completeBindings').pop();
    expect(row?.verdict, '这一跑的下落由**这一跑**算（⛔ 写死 auto）').toBe('error');
    vscode.state.failWrites = [];
  });

  it('#188 正件：那颗钉子拔掉后照写、照发成功回执、⛔ 发失败回执（与上一格只差那颗钉子＝恒拒的守卫与缺席的守卫同一张脸）', async () => {
    const { panel } = await openDoc('D:/p/画布乙.djs', { 'D:/p/.vv/api.json': '{"surfacesGlobal":{"doc":true}}' });
    panel.fired[0]({ vvh: 'doc', op: 'completeBindings', docName: '画布乙.djs', hits: [{ ctx: '', name: 'u2', file: '部件甲.djs' }] });
    await new Promise((r) => setTimeout(r, 10));
    expect(panel.messageLog.some((m: any) => m.op === 'bindingsWritten'), '拔了钉子还⛔ 回执＝那颗失败闸把成功那一支也吞了').toBe(true);
    expect(panel.messageLog.some((m: any) => m.op === 'bindingsWriteFailed'), '没坏⛔ 报坏').toBe(false);
    expect(panel.messageLog.some((m: any) => m.op === 'editRefused'), '这条线开着就⛔ 报被拒').toBe(false);

    await new Promise((r) => setTimeout(r, 5));
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const day = auditDay();
    const raw = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.vv/audit/trace-' + day + '.jsonl').path.toLowerCase())!);
    const row = raw.split('\n').filter(Boolean).map((l: string) => JSON.parse(l)).filter((v: any) => v.ref === 'doc:completeBindings').pop();
    expect(row?.verdict, '放行那一枪进账＝auto（两壳同一次写盘⛔ 许一种账）').toBe('auto');
  });

  // R323／#201：写全配置那颗信封的两支形状闸。旧形两支都折成没给：`docName` 非字符串被 `String()` 消毒成
  // 怪名并把表写进那层（桌面却退回当前文档＝同一份坏信封两种下落）；`hits` 缺失或非数组两壳都折成空批
  // ＝回 `bindingsWritten:0` 而账记 auto（#178 那族「报成功而零行」的 doc 线版本）。新形：拒单＝
  // `editRefused` 上屏＋`BAD_REQUEST` 上账（⛔ 静默 no-op、⛔ 让用户猜哪颗键打错），显式 `[]` 照收＝零张零写。
  it('#201：docName 类型不合与 hits 缺失/非数组＝当场拒（editRefused＋账记 error）；显式 [] 照收且回执 written:0、盘上零写', async () => {
    const { doc, panel } = await openDoc('D:/p/画布甲.djs', { 'D:/p/.vv/api.json': '{"surfacesGlobal":{"doc":true}}' });
    const before = doc.content;
    // 开画布本身会 ensureDirsMeta 建那颗空根表（customEditors 那行「建表失败不拦装载」）——所以「⛔ 动盘」
    // 证的是**表内容一颗键都没多**，⛔ 是文件存在性。
    const rootTable = vscode.Uri.file('D:/p/.verilogviz.json').path.toLowerCase();
    const rootBindings = (): string[] => Object.keys((JSON.parse(new TextDecoder().decode(vscode.state.files.get(rootTable)!)) as any).bindings ?? {});
    expect(rootBindings(), '起手那颗根表是空的＝下面「一颗键都没多」证得了').toEqual([]);
    panel.fired[0]({ vvh: 'doc', op: 'completeBindings', docName: 123, hits: [{ ctx: '', name: 'u1', file: '部件甲.djs' }] });   // 数字消毒成怪名那一形（旧形会真写表）
    panel.fired[0]({ vvh: 'doc', op: 'completeBindings', docName: '画布甲.djs' });                                               // hits 缺键
    panel.fired[0]({ vvh: 'doc', op: 'completeBindings', docName: '画布甲.djs', hits: 'nope' });                                  // 非数组
    await new Promise((r) => setTimeout(r, 10));
    const refused = panel.messageLog.filter((m: any) => m.vvh === 'doc' && m.op === 'editRefused' && m.refused === 'completeBindings');
    expect(refused.map((m: any) => m.reason), '三发坏信封各有一张拒单脸，reason 分得出哪颗键错').toEqual(['badDocName', 'badHits', 'badHits']);
    expect(panel.messageLog.some((m: any) => m.op === 'bindingsWritten'), '⛔ 一句成功回执＝把坏信封记成「写成了零行」').toBe(false);
    expect(doc.content).toBe(before);
    expect(rootBindings(), '怪名那一发旧形会把绑定写进根层表（String(123) → 同层怪名写表）——新形一颗键⛔ 多').toEqual([]);

    // 三发各有一行账：verdict＝error（BAD_REQUEST）、channel＝doc、subject＝ui；note 与桌面逐字同串。
    await new Promise((r) => setTimeout(r, 5));
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const day = auditDay();
    const raw = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.vv/audit/trace-' + day + '.jsonl').path.toLowerCase())!);
    const rows = (raw.split('\n').filter(Boolean).map((l: string) => JSON.parse(l) as any) as any[])
      .filter((r: any) => r.ref === 'doc:completeBindings' && r.verdict === 'error');
    expect(rows.length, '三发坏信封＝账上三行 error（旧形 hits 两支记 auto＝「报成功而零行」的账上半边）').toBe(3);
    for (const r of rows) {
      expect(r.channel, '这条线的下落要答得出走的哪条线').toBe('doc');
      expect(r.subject).toBe('ui');
    }
    expect(rows.filter((r: any) => String(r.note ?? '').includes('docName 给了但不是字符串'))).toHaveLength(1);
    expect(rows.filter((r: any) => String(r.note ?? '').includes('hits 缺失或不是数组'))).toHaveLength(2);

    // 正形照收：显式 [] ＝「这批就是零张」是真话——回执 written:0（画布据此清账＝提示条自灭）、账 auto、
    // 盘上零写（⛔ 像旧形那样无条件落一颗空 `.verilogviz.json`；桌面同支 `if !plan.is_empty()` 同判）。
    panel.fired[0]({ vvh: 'doc', op: 'completeBindings', hits: [] });   // docName 缺＝没指名（当前文档），零张照收
    await new Promise((r) => setTimeout(r, 10));
    const written = panel.messageLog.filter((m: any) => m.vvh === 'doc' && m.op === 'bindingsWritten');
    expect(written, '零张也要有回执＝画布据此清账（提示条自灭）').toHaveLength(1);
    expect(written[0].written).toBe(0);
    expect(rootBindings(), '零张＝零写：根层表照开画布时那颗空表原样').toEqual([]);

    await new Promise((r) => setTimeout(r, 5));
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const raw2 = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.vv/audit/trace-' + day + '.jsonl').path.toLowerCase())!);
    const autoRow = (raw2.split('\n').filter(Boolean).map((l: string) => JSON.parse(l) as any) as any[])
      .filter((r: any) => r.ref === 'doc:completeBindings' && r.verdict === 'auto').pop();
    expect(autoRow, '零张照收那一发照旧进账（⛔ 与拒单混同一种 verdict）').toBeTruthy();
  });

  // H2（账本卷七十九）：doc:completeBindings 的 hits **逐颗**形状闸。旧形三张脸：数字 ctx 折进
  // completePlan 炸 TypeError ⇒ bindingsWriteFailed（error 账——错归因到「写失败」）；name 含 `::`
  // ⇒ 三段键真落表；绝对 file 照收。新形：坏一颗＝整枪 editRefused badHits（⛔ 静默跳过、不能报成
  // 写失败），why 与桌面 doc 通道逐字同串。合法 hit 照写。
  it('H2：hits 逐颗形状闸——数字 ctx／name 含::／绝对 file＝editRefused badHits（⛔ bindingsWriteFailed、⛔ 落表），合法 hit 照写', async () => {
    const { panel } = await openDoc('D:/p/画布甲.djs', { 'D:/p/.vv/api.json': '{"surfacesGlobal":{"doc":true}}' });
    const rootTable = vscode.Uri.file('D:/p/.verilogviz.json').path.toLowerCase();
    const rootBindings = (): string[] => Object.keys((JSON.parse(new TextDecoder().decode(vscode.state.files.get(rootTable)!)) as { bindings?: Record<string, string> }).bindings ?? {});
    expect(rootBindings(), '起手那颗根表是空的＝下面「一颗键都没多」证得了').toEqual([]);
    panel.fired[0]({ vvh: 'doc', op: 'completeBindings', docName: '画布甲.djs', hits: [{ ctx: 42, name: 'u1', file: '部件甲.djs' }] });            // 数字 ctx（旧形炸 TypeError 报写失败）
    panel.fired[0]({ vvh: 'doc', op: 'completeBindings', docName: '画布甲.djs', hits: [{ ctx: '画布甲.djs', name: 'a::b', file: '部件甲.djs' }] });  // name 含 ::（旧形三段键落表）
    panel.fired[0]({ vvh: 'doc', op: 'completeBindings', docName: '画布甲.djs', hits: [{ ctx: '画布甲.djs', name: 'u1', file: 'C:/evil.djs' }] });   // 绝对 file（旧形照收）
    await new Promise((r) => setTimeout(r, 10));
    const refused = panel.messageLog.filter((m: any) => m.vvh === 'doc' && m.op === 'editRefused' && m.refused === 'completeBindings');
    expect(refused.map((m: any) => m.reason), '三发坏 hit 各有一张 badHits 拒单脸').toEqual(['badHits', 'badHits', 'badHits']);
    expect(panel.messageLog.some((m: any) => m.op === 'bindingsWritten'), '⛔ 成功回执＝把坏 hit 记成「写成了零行」').toBe(false);
    expect(panel.messageLog.some((m: any) => m.op === 'bindingsWriteFailed'), '不能报成写失败（旧形数字 ctx 炸 TypeError 的错归因）').toBe(false);
    expect(rootBindings(), '三发坏 hit 一颗键都没落').toEqual([]);

    // 三发各有一行账：verdict＝error（BAD_REQUEST）、channel＝doc、note 与桌面逐字同串。
    await new Promise((r) => setTimeout(r, 5));
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const day = auditDay();
    const raw = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.vv/audit/trace-' + day + '.jsonl').path.toLowerCase())!);
    const rows = (raw.split('\n').filter(Boolean).map((l: string) => JSON.parse(l) as any) as any[])
      .filter((r: any) => r.ref === 'doc:completeBindings' && r.verdict === 'error');
    expect(rows.length, '三发坏 hit＝账上三行 error').toBe(3);
    for (const r of rows) {
      expect(r.channel, '这条线的下落要答得出走的哪条线').toBe('doc');
      expect(String(r.note ?? '').length, 'why 要带上来（与桌面逐字同串）').toBeGreaterThan(3);
    }

    // 正件：合法 hit 照写（ctx ''＝本文档那形也在此过——闸⛔ 误伤）
    panel.fired[0]({ vvh: 'doc', op: 'completeBindings', hits: [{ ctx: '', name: 'u1', file: '部件甲.djs' }] });
    await new Promise((r) => setTimeout(r, 10));
    expect(panel.messageLog.some((m: any) => m.op === 'bindingsWritten'), '合法 hit 被闸误伤').toBe(true);
    expect(rootBindings()).toContain('画布甲.djs::u1');
  });

  it('#174（R243）：画布那条线也**每一发现读生效账**——中途关掉 `doc` 后下一发保存即被拒，撤掉覆盖档后照旧落盘', async () => {
    // 这一格补的是 #140 那两格的射程外一维：它们各自摆一份**开机就在场**的档（⛔ 重启那一拍⛔ 有证人）。
    // 桌面同一条线每一发重折（`protocol.rs::doc_line_closed` 调 `gates::effective(&root)`），
    // 扩展壳此前只在 activate 折一次 ⇒ 工程写下 `surfacesGlobal.doc=false` 之后，桌面下一发拒、这边照让用户写盘。
    const { doc, panel } = await openDoc('D:/p/画布甲.djs');                 // 没那份档＝默认账（`doc` 是开的）
    panel.fired[0]({ vvh: 'doc', op: 'edit', content: '{"cells":[1]}' });
    await new Promise((r) => setTimeout(r, 0));
    expect(doc.content, '起手要真落一次（否则下面"改档后被拒"量不到东西）').toBe('{"cells":[1]}');

    vscode.seedText('D:/p/.vv/api.json', '{"surfacesGlobal":{"doc":false}}');   // 用户就地关线：⛔ 重启、⛔ 重开画布
    panel.fired[0]({ vvh: 'doc', op: 'edit', content: '{"cells":[2]}' });
    await new Promise((r) => setTimeout(r, 0));
    expect(doc.content, '关掉这条线之后那一发照落盘＝生效账还停在开机那一拍').toBe('{"cells":[1]}');
    expect(panel.messageLog.some((m: any) => m.op === 'editRefused' && m.refused === 'edit'), '被拒那一发要说得出哪条线被拒').toBe(true);

    // 反向那一向（⛔ 只测"关"＝把缓存读成"只影响关闸"，名册 939）：撤掉整份覆盖档＝下一发照写
    vscode.state.files.delete(vscode.Uri.file('D:/p/.vv/api.json').path.toLowerCase());
    panel.fired[0]({ vvh: 'doc', op: 'edit', content: '{"cells":[3]}' });
    await new Promise((r) => setTimeout(r, 0));
    expect(doc.content, '撤掉覆盖档后那一发仍被拒＝旧那份收窄被 cache 住了').toBe('{"cells":[3]}');
  });

  it('backup 写宿主指的destination；revert 重读盘并重推 init 内容（外部改盘的那条路）', async () => {
    const uri = vscode.Uri.file('D:/p/画布甲.djs');
    const { doc, panel } = await openDoc('D:/p/画布甲.djs');
    const reg = vscode.state.customEditorProviders['verilogViz.doc'];

    panel.fired[0]({ vvh: 'doc', op: 'edit', content: '{"cells":[7]}' });
    await new Promise((r) => setTimeout(r, 0));   // R242／#174：这一发现在先问盘再决定⇒落定晚一拍（backup 读的是文档现值）
    const dest = vscode.Uri.file('D:/backup/画布甲.djs');
    const backup = await reg.provider.backupCustomDocument(doc, { destination: dest }, vscode.CancellationToken.None);
    expect(backup.id).toBe(dest.toString());
    expect(new TextDecoder().decode(vscode.state.files.get(dest.path.toLowerCase())!)).toBe('{"cells":[7]}');
    await backup.delete();
    expect(has('D:/backup/画布甲.djs')).toBe(false);

    // 外部把盘改了 → revert 必须以**盘上**为准（webview 手里的那版作废）
    await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode('{"cells":[99]}'));
    await reg.provider.revertCustomDocument(doc, vscode.CancellationToken.None);
    expect(doc.content).toBe('{"cells":[99]}');
    const revert = panel.messageLog.filter((m: any) => m.vvh === 'doc' && m.op === 'revert');
    expect(revert[revert.length - 1].content).toBe('{"cells":[99]}');
  });

  it('doc webview 也能走 RPC：同一份 dispatch（6 颗）在两条装载线上共用', async () => {
    const { panel } = await openDoc('D:/p/画布甲.djs');
    const res = await rpc(panel, 'getConfig');
    expect(res.ok).toBe(true);
    expect(res.data.sandbox.gridSize).toBe(16);
  });
});

describe('verilogViz.compileAndShow（片 5-A3：.v 归原生编辑器，画布收推单）', () => {
  // ⚠ 夹具模块名⛔ 用 `sub`/`and` 这类**原语门名**——parseVerilogInstances 会把它们当原语过滤掉
  const SEED = {
    [`${EXT_DIR}/../dist/index.html`]: RAW_DOC,
    'D:/p/top.v': 'module top;\n  adder a1();\nendmodule',
    'D:/p/lib/adder.v': 'module adder;\n  and g1();\nendmodule',
    'D:/p/orphan.v': 'module orphan; endmodule',
    // R152：所有被例化模块须显式绑定（⛔ 同名兜底）——adder 录到 lib/adder.v
    'D:/p/.verilogviz.json': JSON.stringify({ bindings: { adder: 'lib/adder.v' } }),
  };

  it('依赖闭包：从入口出发拉到 adder 为止，⛔ 把全工作区文件都塞进编译单', async () => {
    await boot({ appRoot: 'C:/elsewhere', folders: ['D:/p'], seed: SEED });
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.v'));
    await new Promise((r) => setTimeout(r, 0));
    const push = vscode.state.panels[0].messageLog.find((m: any) => m.vvh === 'push' && m.op === 'compile');
    expect(push).toBeTruthy();
    expect(push.files.map((f: any) => f.name).sort()).toEqual(['lib/adder.v', 'top.v']);
    expect(push.topModule).toBe('top');                // 设置没配 ⇒ 入口文件的第一个模块
    expect(push.entryName).toBe('top.v');
  });

  it('没开 .v 也不给参数 ⇒ 说一句人话，⛔ 报错栈', async () => {
    await boot({ appRoot: 'C:/elsewhere', folders: ['D:/p'], seed: SEED });
    await vscode.commands.executeCommand('verilogViz.compileAndShow');
    expect(vscode.state.infoMessages.join('|')).toContain('先打开一个');
  });

  it('X8 结案（片 C2）：`.vh` 能当编译入口，且绑定表指到 `.vh` 的定义被采纳（修前两道门各写死 v|sv）', async () => {
    await boot({
      appRoot: 'C:/elsewhere', folders: ['D:/p'],
      seed: {
        [`${EXT_DIR}/../dist/index.html`]: RAW_DOC,
        'D:/p/top.vh': 'module toph;\n  hdr h1();\nendmodule',
        'D:/p/defs.vh': 'module hdr;\nendmodule',
        'D:/p/.verilogviz.json': JSON.stringify({ bindings: { hdr: 'defs.vh' } }),
      },
    });
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.vh'));
    await new Promise((r) => setTimeout(r, 0));
    const push = vscode.state.panels[0].messageLog.find((m: any) => m.vvh === 'push' && m.op === 'compile');
    expect(push).toBeTruthy();                                  // 修前：门槛把 .vh 挡回，这里根本没有推单
    expect(push.files.map((f: any) => f.name).sort()).toEqual(['defs.vh', 'top.vh']);
    expect(push.topModule).toBe('toph');
    expect(push.bindingErrors).toBeUndefined();                 // 修前：.vh 目标落进"不支持的绑定目标"
  });

  it('入口文件里⛔ 有模块定义时，兜底 topModule 是**去扩展名**的名字（那颗读反的 .sv? 曾交回 `x.vh`）', async () => {
    await boot({
      appRoot: 'C:/elsewhere', folders: ['D:/p'],
      seed: {
        [`${EXT_DIR}/../dist/index.html`]: RAW_DOC,
        'D:/p/hdr_only.vh': '`define W 8',                     // 纯头文件：没有 module
      },
    });
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/hdr_only.vh'));
    await new Promise((r) => setTimeout(r, 0));
    const push = vscode.state.panels[0].messageLog.find((m: any) => m.vvh === 'push' && m.op === 'compile');
    expect(push.topModule).toBe('hdr_only');                    // ⛔ 'hdr_only.vh'（yosys 会报找不到顶层）
  });

  it('保存闭包内的文件 ⇒ 自动重编译（autoRecompile 默认开）；闭包外⛔ 扰民', async () => {
    await boot({ appRoot: 'C:/elsewhere', folders: ['D:/p'], seed: SEED });
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.v'));
    await new Promise((r) => setTimeout(r, 0));
    const pushes = () => vscode.state.panels[0].messageLog.filter((m: any) => m.vvh === 'push' && m.op === 'compile');
    expect(pushes().length).toBe(1);

    // 闭包内（lib/adder.v 是 top 的依赖）⇒ 重推。X17（20 号档·R530）指纹闸翻新口径：
    // 「保存」判据从「事件发生」改成「内容真变了」——先把盘上正文改掉再保存（新指纹＝必重推）；
    // 未改内容的 Ctrl+S＝同指纹零重推（compilePump.test.ts X17 案的宿主级对位）。
    vscode.seedText('D:/p/lib/adder.v', 'module adder(input wire a, input wire b, output wire s); assign s = a ^ b; endmodule\n');
    const adderDoc = await vscode.workspace.openTextDocument(vscode.Uri.file('D:/p/lib/adder.v'));
    for (const fn of [...vscode.state.saveListeners]) fn(adderDoc);
    await new Promise((r) => setTimeout(r, 0));
    expect(pushes().length).toBe(2);

    // 闭包外（orphan.v 谁也没例化它）⇒ ⛔ 重推
    const orphanDoc = await vscode.workspace.openTextDocument(vscode.Uri.file('D:/p/orphan.v'));
    for (const fn of [...vscode.state.saveListeners]) fn(orphanDoc);
    await new Promise((r) => setTimeout(r, 0));
    expect(pushes().length).toBe(2);

    // 设置关掉 ⇒ 同样⛔ 重推
    await vscode.workspace.getConfiguration('verilogViz').update('compile.autoRecompile', false);
    vscode.seedText('D:/p/lib/adder.v', 'module adder(input wire a, input wire b, output wire s); assign s = a | b; endmodule\n');   // 内容再变：闸关＝连重算都不进
    for (const fn of [...vscode.state.saveListeners]) fn(adderDoc);
    await new Promise((r) => setTimeout(r, 0));
    expect(pushes().length).toBe(2);
  });

  it('sim/export 三颗命令打进活画布（没人听就静默落空，⛔ 报错）', async () => {
    await boot({ appRoot: 'C:/elsewhere', folders: ['D:/p'], seed: SEED });
    // 没画布：三颗都不炸
    await vscode.commands.executeCommand('verilogViz.sim.togglePause');
    await vscode.commands.executeCommand('verilogViz.sim.stepOnce');
    await vscode.commands.executeCommand('verilogViz.exportSvg');
    // 开了画布：进它的消息流水账
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.v'));
    await new Promise((r) => setTimeout(r, 0));
    await vscode.commands.executeCommand('verilogViz.sim.togglePause');
    await vscode.commands.executeCommand('verilogViz.exportSvg');
    const ops = vscode.state.panels[0].messageLog.filter((m: any) => m.vvh === 'push').map((m: any) => m.op);
    expect(ops).toContain('sim');
    expect(ops).toContain('export');
  });

  it('openExamples：QuickPick 选中 → examples/ 落盘 → 开编辑器 → 自动编译；取消⛔ 落盘', async () => {
    await boot({ appRoot: 'C:/elsewhere', folders: ['D:/p'], seed: SEED });
    vscode.state.quickPickResult = undefined;          // 用户取消
    await vscode.commands.executeCommand('verilogViz.openExamples');
    expect([...vscode.state.files.keys()].some((k) => k.includes('/examples/'))).toBe(false);

    const examples = await import('../../shared/examples');
    // 带真 label＝items 里的同一颗对象（桩收紧后：无 label＝列表外＝选中不了）
    vscode.state.quickPickResult = { label: examples.VERILOG_EXAMPLES[0].title, example: examples.VERILOG_EXAMPLES[0] };
    await vscode.commands.executeCommand('verilogViz.openExamples');
    await new Promise((r) => setTimeout(r, 0));
    const exampleFile = [...vscode.state.files.keys()].find((k) => k.includes('/examples/'));
    expect(exampleFile).toBeTruthy();
    // 示例落盘后自动编译：面板收到 compile 推单
    const push = vscode.state.panels[0]?.messageLog?.find((m: any) => m.vvh === 'push' && m.op === 'compile');
    expect(push).toBeTruthy();
  });

  it('newVerilogFile：输入框拿名字（自动补 .v）→ 萈最小模板并打开', async () => {
    await boot({ appRoot: 'C:/elsewhere', folders: ['D:/p'], seed: SEED });
    vscode.state.inputBoxResult = 'counter';
    await vscode.commands.executeCommand('verilogViz.newVerilogFile');
    expect(has('D:/p/counter.v')).toBe(true);
    const content = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/counter.v').path.toLowerCase())!);
    expect(content).toContain('module counter');
    expect(vscode.state.editors.at(-1)!.document.fileName).toContain('counter.v');
    vscode.state.inputBoxResult = undefined;           // 取消 ⇒ ⛔ 落盘
    await vscode.commands.executeCommand('verilogViz.newVerilogFile');
    expect([...vscode.state.files.keys()].filter((k) => k.endsWith('.v')).length).toBe(4); // seed 三颗 + counter.v
  });
});

describe('双容器六树的台架驱动（片 5-B）', () => {
  const SEED = {
    'D:/p/top.v': 'module top;\n  adder a1();\nendmodule',
    'D:/p/lib/adder.v': 'module adder; endmodule',
    'D:/p/main.djs': '{"cells":[{"type":"Subcircuit","celltype":"adder"},{"type":"Subcircuit","celltype":"counter"}]}',
    'D:/p/parts/adder.djs': '{"cells":[]}',
  };

  it('codeFiles（原生树）：目录层级报告 + 分域（⛔ 收 .djs）；右键菜单全部住在 view/item/context', async () => {
    await boot({ folders: ['D:/p'], seed: { ...SEED, 'D:/p/x.djs': '{}' } });
    const tree = vscode.state.treeProviders['verilogViz.codeFiles'];
    const root = (await tree.getChildren()) as any[];
    // 顶层 = lib/top.v 必在；目录**全量上报**（真资源管理器形态：空目录/只有 .djs 的目录也亮——
    // 这是用户裁决的「完整文件系统」，分域只管文件）；⛔ .djs 文件本身上榜
    const rootLabels = root.map((n) => n.label);
    expect(['lib', 'parts', 'top.v'].every((k) => rootLabels.includes(k))).toBe(true);
    expect(rootLabels.filter((k) => k === 'main.djs' || k === 'x.djs')).toEqual([]);
    const lib = root[0];
    const kids = (await tree.getChildren(lib)) as any[];
    expect(kids.map((n) => n.label)).toEqual(['adder.v']);
    const item = await tree.getTreeItem(kids[0]);
    expect(item.contextValue).toBe('codeFile');
    expect(String(item.resourceUri!.fsPath).toLowerCase()).toContain('lib\\adder.v');
    const libItem = await tree.getTreeItem(lib);
    expect(libItem.contextValue).toBe('codeDir');
    expect(String(libItem.resourceUri!.fsPath).toLowerCase()).toContain('\\lib');
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/package.json'), 'utf8'));
    const vic = manifest.contributes.menus['view/item/context'];
    // 文件行：编译/重命名/副本/删除/绑定全家
    for (const cmd of ['verilogViz.compileAndShow', 'verilogViz.renameFile', 'verilogViz.duplicateFile', 'verilogViz.deleteFile', 'verilogViz.bindParts', 'verilogViz.openBindingConfig'])
      expect(vic.some((m: any) => m.when === 'view == verilogViz.codeFiles && viewItem == codeFile' && m.command === cmd)).toBe(true);
    // 目录行：在此新建两族 + 导入（X6 域设防：codeFiles 只吃编译域命令）+ 复制/删除
    for (const cmd of ['verilogViz.newVerilogFile', 'verilogViz.newSandboxFolder', 'verilogViz.importVerilogFiles', 'verilogViz.duplicateFolder', 'verilogViz.deleteFile'])
      expect(vic.some((m: any) => m.when === 'view == verilogViz.codeFiles && viewItem == codeDir' && m.command === cmd)).toBe(true);
    expect(manifest.contributes.menus['webview/context']).toBeUndefined();     // R152：webview 通道整档退场
    expect(manifest.contributes.menus['explorer/context'].some((m: any) => String(m.when).includes('!resourceScheme'))).toBe(true); // 空白族在
  });

  it('sandboxFiles（原生树）：层级 + 点击进画布编辑器（openWith）；目录项挂 resourceUri 供「在此新建」', async () => {
    await boot({ folders: ['D:/p'], seed: { ...SEED, 'D:/p/gates/and.djs': '{"cells":[]}' } });
    const tree = vscode.state.treeProviders['verilogViz.sandboxFiles'];
    const root = (await tree.getChildren()) as any[];
    expect(root.map((n) => [n.label, n.dir !== undefined ? 'dir' : 'file']).filter((x) => x[0] === 'gates' || x[0] === 'main.djs' || x[0] === 'parts'))
      .toEqual([['gates', 'dir'], ['parts', 'dir'], ['main.djs', 'file']]);
    const f = (await tree.getChildren(root.find((n: any) => n.label === 'gates'))) as any[];
    expect(f.map((n) => n.label)).toEqual(['and.djs']);
    const item = await tree.getTreeItem(f[0]);
    expect(item.contextValue).toBe('sandboxFile');
    expect(item.command?.command).toBe('vscode.openWith');                    // 点树项 = 进画布，⛔ openFile 文本
    const dirItem = await tree.getTreeItem(root.find((n: any) => n.label === 'gates'));
    expect(dirItem.contextValue).toBe('sandboxDir');
    expect(dirItem.resourceUri).toBeTruthy();                                 // 「在此新建」的命脉（menuUri 取它）
  });

  it('sandboxParts：circuits 名单外的全部 .djs（缺省部件，与画布 refreshGates 同口径）', async () => {
    await boot({
      folders: ['D:/p'],
      seed: { ...SEED, [`${EXT_DIR}/webview/doc.html`]: RAW_DOC, 'D:/p/parts/counter.djs': '{"cells":[]}' },
    });
    // 把 adder.djs 显式取消部件（circuits 名单）
    await vscode.commands.executeCommand('verilogViz.togglePartRole', vscode.Uri.file('D:/p/parts/adder.djs'));
    const nodes = await vscode.state.treeProviders['verilogViz.sandboxParts'].getChildren();
    expect(nodes.map((n: any) => n.label).sort()).toEqual(['counter.djs', 'main.djs']);  // adder 已被取消
  });

  it('sandboxHierarchy：数据源＝活动 .djs 文档的子电路实例（打开/编辑上报，无文档给引导）', async () => {
    await boot({ folders: ['D:/p'], seed: SEED });
    const trees = await import('../../extension/src/trees');
    const hierarchy = vscode.state.treeProviders['verilogViz.sandboxHierarchy'];
    expect((await hierarchy.getChildren())[0].label).toContain('打开一个 .djs');
    trees.setActiveSandboxDoc('main.djs', ['adder', 'counter']);   // customEditors init/edit 时就是这么上报的
    expect((await hierarchy.getChildren()).map((n: any) => n.label).sort()).toEqual(['adder', 'counter']);
    // 点击树项 = 直奔该子电路的部件绑定（带活动文档 uri）
    const item = await hierarchy.getTreeItem((await hierarchy.getChildren())[0]);
    expect(item.command?.command).toBe('verilogViz.bindParts');
    expect(String(item.command?.arguments?.[0])).toContain('main.djs');
  });

  it('bindParts（.djs 形状）：解析子电路实例 → 弹窗会话（一级实例→二级部件）→ 写文档所在目录表（R157⑥：⛔ 标签页面板）', async () => {
    await boot({ folders: ['D:/p'], seed: SEED });
    await vscode.commands.executeCommand('verilogViz.bindParts', vscode.Uri.file('D:/p/main.djs'));
    const qp = vscode.state.quickPicks[0];
    expect(qp).toBeTruthy();
    expect(qp.shown).toBe(true);
    expect(qp.title).toContain('main.djs');
    // ⛔ 再开 WebviewPanel 页签（用户实锤"像加文件一样的内部页面"）
    expect(vscode.state.panels.some((p: any) => p.viewType === 'verilogViz.binding')).toBe(false);
    const rows = qp.items.filter((i: any) => i.key);
    expect(rows.map((i: any) => i.label).sort()).toEqual(['adder', 'counter']);
    // 开局即喂数据（bindingDataFor 直进 items，⛔ 等 webview ready 那套）
    // 用户选 counter → 二级清单（部件候选）→ 选 parts/adder.djs
    qp.activeItems = [rows.find((i: any) => i.label === 'counter')];
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    // **单颗弹窗两级导航**（真宿主实锤：叠第二颗会把第一颗顶没）——二级清单＝同一颗 picker 换 items
    expect(vscode.state.quickPicks.length).toBe(1);
    expect(qp.title).toContain('「counter」绑定到部件');
    expect(qp.items.map((i: any) => i.label)).toContain('parts/adder.djs');
    qp.activeItems = [qp.items.find((i: any) => i.label === 'parts/adder.djs')];
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    const meta = JSON.parse(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.verilogviz.json').path.toLowerCase())!));
    expect(meta.bindings).toEqual({ 'main.djs::counter': 'parts/adder.djs' });   // R158 机器写＝前缀键（宿主段相对本层）
    // 写后**回到一级清单**并保持选中（同一颗 picker，⛔ 弹窗死掉）
    expect(qp.hidden).toBe(false);
    expect(qp.title).toContain('部件绑定：main.djs');
    expect(qp.items.find((i: any) => i.label === 'counter').detail).toContain('已录（本文件） → parts/adder.djs');
    // Esc 主弹窗＝会话收；再调命令＝新会话（singleton：旧颗先 dispose，⛔ 叠第二颗）
    qp.hide();
    expect(qp.disposed).toBe(true);
    await vscode.commands.executeCommand('verilogViz.bindParts', vscode.Uri.file('D:/p/main.djs'));
    expect(vscode.state.quickPicks[1].shown).toBe(true);
  });

  it('bindParts（.v 形状）：候选清单＝工作区 Verilog 文件（⛔ .djs 清单——录进去就是编译侧不认的死值）', async () => {
    await boot({ folders: ['D:/p'], seed: SEED });
    await vscode.commands.executeCommand('verilogViz.bindParts', vscode.Uri.file('D:/p/top.v'));
    const qp = vscode.state.quickPicks[0];
    const rows = qp.items.filter((i: any) => i.key);
    expect(rows.map((i: any) => i.label).sort()).toEqual(['adder']);
    qp.activeItems = [rows.find((i: any) => i.label === 'adder')];
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    expect(qp.title).toContain('「adder」绑定到部件');                              // 单颗两级导航
    expect(qp.items.map((i: any) => i.label)).toContain('lib/adder.v');           // Verilog 文件在候选里
    expect(qp.items.map((i: any) => i.label)).not.toContain('top.v');              // ⛔ 把自己列成部件
    qp.activeItems = [qp.items.find((i: any) => i.label === 'lib/adder.v')];
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    const meta = JSON.parse(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.verilogviz.json').path.toLowerCase())!));
    expect(meta.bindings).toEqual({ 'top.v::adder': 'lib/adder.v' });   // R158 机器写＝前缀键；⛔ 强加 .djs 尾，也⛔ 只有 .djs 可挑
    expect(meta.bindings['top.v::top']).toBeUndefined();                // 顶层模块⛔ 进绑定表
  });

  it('深度自检新增（R153）：未录入实例那一行亮得出「自动同名 → lib/adder.v」（修前恒 null；R157⑥ 迁进弹窗 detail）', async () => {
    // 这颗臂测的是**那一半**：修前的索引建在闭包 job.files 上，而闭包只含"已录入绑定"的文件
    // ⇒ 未录入实例按构造永远命不中，清单对每个这样的实例一直报"未绑定"（盘上有实现看不见）。
    await boot({ folders: ['D:/p'], seed: SEED });
    await vscode.commands.executeCommand('verilogViz.bindParts', vscode.Uri.file('D:/p/top.v'));
    const qp = vscode.state.quickPicks[0];
    const adder = qp.items.find((i: any) => i.label === 'adder');
    expect(adder.detail).toContain('自动同名 → lib/adder.v');   // 定义文件在**子目录**里也要看得见
  });

  it('sibling role：circuits 名单里→circuit，其余→part（⛔ 再回到"全 circuit"把部件清空）', async () => {
    await boot({
      folders: ['D:/p'],
      seed: { [`${EXT_DIR}/webview/doc.html`]: RAW_DOC, 'D:/p/画布甲.djs': '{"cells":[0]}', 'D:/p/画布乙.djs': '{"cells":[1]}' },
    });
    await vscode.commands.executeCommand('verilogViz.togglePartRole', vscode.Uri.file('D:/p/画布乙.djs'));
    const reg = vscode.state.customEditorProviders['verilogViz.doc'];
    const doc = await reg.provider.openCustomDocument(vscode.Uri.file('D:/p/画布甲.djs'));
    const panel = vscode.window.createWebviewPanel('docTest', 'x', 1, {});
    await reg.provider.resolveCustomEditor(doc, panel);
    panel.fired[0]({ vvh: 'doc', op: 'ready' });
    await new Promise((r) => setTimeout(r, 0));
    const init = panel.messageLog.find((m: any) => m.vvh === 'doc' && m.op === 'init');
    const roles = Object.fromEntries(init.siblings.map((s: any) => [s.name, s.role]));
    expect(roles).toEqual({ '画布乙.djs': 'circuit' });  // 画布甲是打开中的文档⛔ 在 siblings
  });
});

describe('树右键菜单与视图标题按钮、Verilog 高亮（真机"全无"那一族的回归）', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/package.json'), 'utf8'));

  it('view/item/context 的 when 全是单条件且键名是 viewItem（基座 treeView.ts:1806 的真键名；写成 contextValue＝真机右键全无）', () => {
    const entries = manifest.contributes.menus?.['view/item/context'] ?? [];
    // R152 口径：webview/context 整档退役，view/item/context 全量收回（菜单搬家不是裁剪）
    // ——HEAD 原生 17 + 文件树文件/目录两态新菜单 27 ＝ 44；再砍任何一条都算倒退
    expect(entries.length).toBeGreaterThanOrEqual(44);
    expect(manifest.contributes.menus?.['webview/context']).toBeUndefined();
    for (const m of entries) expect(String(m.when)).toMatch(/^view == [\w.]+ && viewItem == \w+$/);
    // 回归钉子：⛔ 再让 contextValue 这个想当然的键名回来（它永假＝菜单永远不亮）
    expect(entries.some((m: any) => String(m.when).includes('contextValue'))).toBe(false);
    // 原生侧七种树项都有菜单：模块文件/模块/层次实例/部件文件/沙盒层次实例/文件树文件/文件树目录
    const kinds = new Set(entries.map((m: any) => String(m.when).split('viewItem == ')[1]));
    for (const k of ['sandboxFile', 'sandboxDir', 'codeFile', 'codeDir', 'module', 'moduleFile', 'hierarchyItem', 'sandboxHierarchyItem'])
      expect(kinds.has(k)).toBe(true);
    // 两颗文件树按视图分家（同名暗号交叉时靠 view == 圈死管辖；⛔ 无 view 限定的裸 viewItem）
    expect(entries.some((m: any) => String(m.when).includes('viewItem == codeFile') && !String(m.when).includes('verilogViz.codeFiles'))).toBe(false);
    expect(entries.some((m: any) => String(m.when).includes('viewItem == sandboxDir') && !String(m.when).includes('verilogViz.sandboxFiles'))).toBe(false);
  });

  it('视图标题按钮组：新建/刷新七视图全配，命令带 codicon 图标（⛔ 无图标＝埋进 … 溢出菜单看不见）', () => {
    const title = manifest.contributes.menus?.['view/title'] ?? [];
    const views = ['verilogViz.codeFiles', 'verilogViz.modules', 'verilogViz.hierarchy',
      'verilogViz.sandboxFiles', 'verilogViz.sandboxParts', 'verilogViz.sandboxHierarchy', 'verilogViz.userTools'];
    for (const v of views) {
      expect(title.some((m: any) => m.when === `view == ${v}` && m.command === 'verilogVisualizer.refreshTrees')).toBe(true);
    }
    expect(title.some((m: any) => m.when === 'view == verilogViz.codeFiles' && m.command === 'verilogViz.newVerilogFile')).toBe(true);
    expect(title.some((m: any) => m.when === 'view == verilogViz.sandboxFiles' && m.command === 'verilogViz.newSandboxFile')).toBe(true);
    expect(title.some((m: any) => m.when === 'view == verilogViz.sandboxFiles' && m.command === 'verilogViz.newSandboxFolder')).toBe(true);
    // 折叠按钮归基座自带（createTreeView 的 showCollapseAll 点亮）；⛔ 再引用本基座不存在的死命令 id
    expect(title.some((m: any) => String(m.command).includes('collapseAll'))).toBe(false);
    const iconOf = (cmd: string) => manifest.contributes.commands?.find((c: any) => c.command === cmd)?.icon;
    expect(iconOf('verilogVisualizer.refreshTrees')).toBe('$(refresh)');
    expect(iconOf('verilogViz.newVerilogFile')).toBe('$(new-file)');
    expect(iconOf('verilogViz.newSandboxFile')).toBe('$(new-file)');
    expect(iconOf('verilogViz.newSandboxFolder')).toBe('$(new-folder)');
  });

  it('Verilog 高亮：languages(.v/.sv) + grammars 声明齐全，grammar 文件真实存在且分色层够厚', () => {
    const langs = manifest.contributes.languages ?? [];
    expect(langs.find((l: any) => l.id === 'verilog')?.extensions).toContain('.v');
    expect(langs.find((l: any) => l.id === 'systemverilog')?.extensions).toContain('.sv');
    const grammars = manifest.contributes.grammars ?? [];
    expect(grammars.find((g: any) => g.language === 'verilog')?.scopeName).toBe('source.verilog');
    expect(grammars).toHaveLength(2);
    for (const g of grammars) expect(fs.existsSync(path.join(ROOT, 'extension', String(g.path).replace(/^\.\//, '')))).toBe(true);
    // 分色层厚度：类型/端口方向/例化名/位宽字面量各有自己的 scope（"只亮一小部分关键字"那一族）
    const grammar = fs.readFileSync(path.join(ROOT, 'extension/grammars/verilog.tmLanguage.json'), 'utf8');
    for (const scope of ['storage.type.verilog', 'storage.modifier.verilog', 'entity.name.function.verilog',
      'entity.name.type.verilog', 'constant.numeric.sized.verilog', 'support.function.system.verilog'])
      expect(grammar).toContain(scope);
  });

  it('七棵树全走 createTreeView 且 showCollapseAll: true（基座折叠钮开关）；R152：禁止任何 webview 型视图回潮', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule' } });
    expect([...vscode.state.treeViews].map((t) => ({ id: t.id, showCollapseAll: t.showCollapseAll })).sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: 'verilogViz.codeFiles', showCollapseAll: true },
      { id: 'verilogViz.hierarchy', showCollapseAll: true },
      { id: 'verilogViz.modules', showCollapseAll: true },
      { id: 'verilogViz.sandboxFiles', showCollapseAll: true },
      { id: 'verilogViz.sandboxHierarchy', showCollapseAll: true },
      { id: 'verilogViz.sandboxParts', showCollapseAll: true },
      { id: 'verilogViz.userTools', showCollapseAll: true },
    ]);
    expect(vscode.state.webviewViews['verilogViz.codeFiles']).toBeUndefined();    // R148 webview 形态退役（用户裁决 2026-10-17）
    expect(vscode.state.webviewViews['verilogViz.sandboxFiles']).toBeUndefined();
  });

  it('六树的 contextValue 与 when 的暗号对上；提示节点⛔ 冒充可右键项（菜单会把 TreeItem 当 Uri 传进命令）', async () => {
    await boot({
      folders: ['D:/p'],
      seed: {
        'D:/p/top.v': 'module top;\n  adder a1();\nendmodule',
        'D:/p/lib/adder.v': 'module adder; endmodule',
        'D:/p/main.djs': '{"cells":[{"type":"Subcircuit","celltype":"adder"}]}',
      },
    });
    const mods = vscode.state.treeProviders['verilogViz.modules'];
    const mFiles = await mods.getChildren();
    expect((await mods.getTreeItem(mFiles[0])).contextValue).toBe('moduleFile');
    const mMods = await mods.getChildren(mFiles[0]);
    expect((await mods.getTreeItem(mMods[0])).contextValue).toBe('module');

    const hierarchy = vscode.state.treeProviders['verilogViz.hierarchy'];
    expect((await hierarchy.getTreeItem((await hierarchy.getChildren())[0])).contextValue).toBeUndefined();   // 提示节点
    vscode.state.activeEditor = { document: await vscode.workspace.openTextDocument(vscode.Uri.file('D:/p/top.v')), viewColumn: 1, revealRange: () => { } };
    const inst = (await hierarchy.getChildren())[0];
    expect((await hierarchy.getTreeItem(inst)).contextValue).toBe('hierarchyItem');

    const parts = vscode.state.treeProviders['verilogViz.sandboxParts'];
    const pNodes = await parts.getChildren();
    expect(pNodes.map((n: any) => n.label)).toEqual(['main.djs']);   // 无 circuits 名单 ⇒ 缺省全是部件
    expect((await parts.getTreeItem(pNodes[0])).contextValue).toBe('sandboxFile');

    const trees = await import('../../extension/src/trees');
    trees.setActiveSandboxDoc('main.djs', ['adder']);
    const sbH = vscode.state.treeProviders['verilogViz.sandboxHierarchy'];
    const sbNodes = await sbH.getChildren();
    expect((await sbH.getTreeItem(sbNodes[0])).contextValue).toBe('sandboxHierarchyItem');
  });

  it('newSandboxFile/newSandboxFolder：输入框拿名字 → 空画布/目录落盘；取消⛔ 动作、`..` 段⛔ 逃逸', async () => {
    await boot({ appRoot: 'C:/elsewhere', folders: ['D:/p'] });
    vscode.state.inputBoxResult = 'adder';
    await vscode.commands.executeCommand('verilogViz.newSandboxFile');
    expect(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/adder.djs').path.toLowerCase())!)).toBe('{"cells":[]}');
    vscode.state.inputBoxResult = undefined;           // 取消 ⇒ ⛔ 落盘
    await vscode.commands.executeCommand('verilogViz.newSandboxFile');
    expect([...vscode.state.files.keys()].filter((k) => k.endsWith('.djs'))).toHaveLength(1);

    vscode.state.inputBoxResult = 'parts/gates';
    await vscode.commands.executeCommand('verilogViz.newSandboxFolder');
    expect(vscode.state.dirs.has(vscode.Uri.file('D:/p/parts/gates').path.toLowerCase())).toBe(true);
    vscode.state.inputBoxResult = '../逃逸';           // `..` 段被滤掉 ⇒ 落回项目根，⛔ 越出工作区
    await vscode.commands.executeCommand('verilogViz.newSandboxFolder');
    expect(vscode.state.dirs.has(vscode.Uri.file('D:/p/逃逸').path.toLowerCase())).toBe(true);
  });
});

describe('R137 目录级显式绑定（`.verilogviz.json` 在盘可见、仿 settings.json 分层合并、可手改即生效）', () => {
  const readMetaFile = (p: string) => {
    const b = vscode.state.files.get(vscode.Uri.file(p).path.toLowerCase());
    return b ? JSON.parse(new TextDecoder().decode(b)) : undefined;
  };

  it('bindParts 写「文档所在目录」的表（缺表即建；⛔ 污染根表）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/lib/top.djs': '{"cells":[{"type":"Subcircuit","celltype":"half"}]}',
      'D:/p/lib/full.djs': '{"cells":[]}',
    } });
    await vscode.commands.executeCommand('verilogViz.bindParts', vscode.Uri.file('D:/p/lib/top.djs'));
    const qp = vscode.state.quickPicks[0];
    qp.activeItems = [qp.items.find((i: any) => i.label === 'half')];
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    qp.activeItems = [qp.items.find((i: any) => i.label === 'lib/full.djs')];   // 根相对写入，表逻辑折成同目录裸名
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    expect(readMetaFile('D:/p/lib/.verilogviz.json').bindings).toEqual({ 'top.djs::half': 'full.djs' });  // 前缀键宿主段＋同目录部件裸名值（均相对本层）
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/.verilogviz.json').path.toLowerCase())).toBe(false);
  });

  it('getAllBindings(doc) 链合并：近层覆盖远层、各层值按本层目录解析；不带 doc＝根表（兼容）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { counter: 'shared/counter.djs', adder: 'shared/adder.djs' } }),
      'D:/p/sub/.verilogviz.json': JSON.stringify({ bindings: { counter: 'local_counter.djs' } }),
      'D:/p/sub/top.djs': '{"cells":[]}',
    } });
    const panel = vscode.state.panels[0];
    expect((await rpc(panel, 'getAllBindings', { doc: 'sub/top.djs' })).data)
      .toEqual({ counter: 'sub/local_counter.djs', adder: 'shared/adder.djs' });   // sub 层盖根层
    expect((await rpc(panel, 'getAllBindings', {})).data)
      .toEqual({ counter: 'shared/counter.djs', adder: 'shared/adder.djs' });      // 旧调用＝根表语义
  });

  it('setDocBindings 落文档目录层：⛔ 整表替换只覆本档条目、值相对化，读回 round-trip 一致', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/sub/top.djs': '{"cells":[]}',
      'D:/p/sub/.verilogviz.json': JSON.stringify({ bindings: { 'other.djs::z': 'z.djs', g: 'shared/g.djs', 'top.djs::old': 'gone.djs' } }),
    } });
    const panel = vscode.state.panels[0];
    const wrote = await rpc(panel, 'setDocBindings', { docName: 'sub/top.djs', bindings: { a: 'shared/x.djs', b: 'sub/y.djs' } });
    expect(wrote.data).toBe('sub/.verilogviz.json');   // R166：回**写的是哪张表**（⛔ 回 null 让用户猜目录）
    // R158/协议 v0.4：⛔ 整表替换——只覆写**本档被重写的实例**条目（前缀键、宿主段相对本层）；
    // 别档键、全局裸键、本档未涉及的旧条目（`top.djs::old`）一颗不碰
    expect(readMetaFile('D:/p/sub/.verilogviz.json').bindings).toEqual({
      'other.djs::z': 'z.djs', g: 'shared/g.djs', 'top.djs::old': 'gone.djs',
      'top.djs::a': '../shared/x.djs', 'top.djs::b': 'y.djs',   // 本档新条目（值按层相对）
    });
    const back = await rpc(panel, 'getAllBindings', { doc: 'sub/top.djs' });
    expect(back.data).toEqual({                            // 读回＝折叠视图（前缀宿主按层折回根相对；裸值按层折回根相对）
      'sub/other.djs::z': 'sub/z.djs', g: 'sub/shared/g.djs', 'sub/top.djs::old': 'sub/gone.djs',
      'sub/top.djs::a': 'shared/x.djs', 'sub/top.djs::b': 'sub/y.djs',
    });                                                    // `../` 折回根相对
  });

  it('setDocBindings 无名文档：回 `\'\'` 且在工程里一颗字节不动（旧形状在这里静默建根表）', async () => {
    await boot({ folders: ['D:/p'] });
    const panel = vscode.state.panels[0];
    const wrote = await rpc(panel, 'setDocBindings', { docName: '', bindings: { a: 'x.djs' } });
    expect(wrote.data).toBe('');                            // 回值说"什么都没写"（⛔ 回 null 让人猜）
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/.verilogviz.json').path.toLowerCase())).toBe(false);
  });

  it('R274／#189 宿主面：那颗表写不下去时 `setDocBindings` 交回带码错误（⛔ 静默"成功"，画布那头才接得住）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/sub/top.djs': '{"cells":[]}',
      'D:/p/sub/.verilogviz.json': JSON.stringify({ bindings: { 'top.djs::keep': 'kept.djs' } }),
    } });
    const panel = vscode.state.panels[0];
    vscode.state.failWrites = ['.verilogviz.json'];                 // 桩上的钉子：那颗表那一发当场抛
    const bad = await rpc(panel, 'setDocBindings', { docName: 'sub/top.djs', bindings: { a: 'shared/x.djs' } });
    expect(bad.error, '写不成而回包还是 `data`＝对话框读到"写好了"（R272 桌面那颗谎的扩展壳对照）').toBeTruthy();
    expect(String(bad.code ?? bad.error), '失败⛔ 带机读码（前端按那颗挂 Error／上屏）').toContain('HANDLER_ERROR');
    expect(bad.data ?? null, '⛔ 一边报错一边交回表名').toBe(null);
    expect(readMetaFile('D:/p/sub/.verilogviz.json').bindings, '报错了还顺手把原表改一半＝指控我替程序做了写')
      .toEqual({ 'top.djs::keep': 'kept.djs' });
    vscode.state.failWrites = [];
    const okRow = await rpc(panel, 'setDocBindings', { docName: 'sub/top.djs', bindings: { a: 'shared/x.djs' } });
    expect(okRow.data, '拔掉钉子该照写（正件：防"永远拒"那种假绿）').toBe('sub/.verilogviz.json');
  });

  it('normalizePartName：剥双 `.djs` 扩展 ⇒ 单尾；⛔ 给 .v/.gate 部件强加 `.djs` 尾（"绑了没反应"真根源）', async () => {
    const { normalizePartName } = await import('../../extension/src/sandboxFiles');
    expect(normalizePartName('fsm_controller.djs.djs')).toBe('fsm_controller.djs');  // test_files 实证脏形
    expect(normalizePartName('counter')).toBe('counter.djs');                        // 无扩展补沙盒主形
    expect(normalizePartName('parts/adder.v')).toBe('parts/adder.v');                // .v 原样（⛔ v.djs）
    expect(normalizePartName('gates/nand.gate')).toBe('gates/nand.gate');            // .gate 原样
  });

  it('openBindingConfig：有表直开⛔ 覆盖（用户手编内容珍贵）、无表先建再开', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/lib/.verilogviz.json': '{"circuits":[],"bindings":{"half":"full.djs"}}',
      'D:/p/lib/top.djs': '{"cells":[]}', 'D:/p/fresh/new.djs': '{"cells":[]}',
    } });
    await vscode.commands.executeCommand('verilogViz.openBindingConfig', vscode.Uri.file('D:/p/lib/top.djs'));
    expect(readMetaFile('D:/p/lib/.verilogviz.json').bindings).toEqual({ half: 'full.djs' });
    expect(vscode.state.editors.some((e: any) => String(e?.document?.uri?.path || '').includes('lib/.verilogviz.json'))).toBe(true);
    await vscode.commands.executeCommand('verilogViz.openBindingConfig', vscode.Uri.file('D:/p/fresh/new.djs'));
    expect(readMetaFile('D:/p/fresh/.verilogviz.json')).toMatchObject({ bindings: {} });   // 目录有部件缺表⇒建
  });

  it('重命名迁移：部件改名各层绑定与 circuits 同步改指（⛔ 悬空旧路径）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: ['parts/counter.djs'], bindings: { counter: 'parts/counter.djs' } }),
      'D:/p/parts/counter.djs': '{"cells":[]}', 'D:/p/main.djs': '{"cells":[]}',
    } });
    vscode.state.inputBoxResult = 'count2.djs';
    await vscode.commands.executeCommand('verilogViz.renameFile', vscode.Uri.file('D:/p/parts/counter.djs'));
    const meta = readMetaFile('D:/p/.verilogviz.json');
    expect(meta.bindings.counter).toBe('parts/count2.djs');
    expect(meta.circuits).toEqual(['parts/count2.djs']);
  });

  it('删除清绑：删掉被绑定的部件文件 ⇒ 各层指向它的绑定同删（⛔ 留下解不开的悬空项）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { counter: 'parts/counter.djs', other: 'parts/other.djs' } }),
      'D:/p/parts/counter.djs': '{"cells":[]}',
    } });
    vscode.state.modalChoice = '删除';
    await vscode.commands.executeCommand('verilogViz.deleteFile', vscode.Uri.file('D:/p/parts/counter.djs'));
    expect(readMetaFile('D:/p/.verilogviz.json').bindings).toEqual({ other: 'parts/other.djs' });
  });

  it('X1/G6：删目录＝recursive+useTrash 双真（真机"非空目录删不掉"的根因）＋确认弹窗报子件数', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/lib/a.v': 'module a; endmodule',
      'D:/p/lib/sub/b.djs': '{"cells":[]}',
    } });
    vscode.state.modalChoice = '删除';
    await vscode.commands.executeCommand('verilogViz.deleteFile', vscode.Uri.file('D:/p/lib'));
    const call = vscode.state.deleteCalls.find((c) => c.path.toLowerCase().endsWith('lib'));
    expect(call?.recursive).toBe(true);                 // ⛔ 不带 recursive＝真宿主抛"目录非空"
    expect(call?.useTrash).toBe(true);                  // G5：永远回收站
    expect(vscode.state.warnMessages.join()).toContain('2 个文件');   // X7：确认里亮出规模（a.v + sub/b.djs）
    expect(vscode.state.files.has('d:/p/lib/a.v')).toBe(false);       // 孩子真没了
    expect(vscode.state.files.has('d:/p/lib/sub/b.djs')).toBe(false);
  });

  it('X6：importFromUris 域设防——跨界文件不落盘、skipped 计数（fs.import 工具机械体）', async () => {
    await boot({ folders: ['D:/p'] });
    const { importFromUris } = await import('../../extension/src/sandboxFiles');
    const out = await importFromUris(
      { } as never,
      vscode.Uri.file('D:/p/lib'),
      [vscode.Uri.file('C:/tmp/want.v'), vscode.Uri.file('C:/tmp/board.json')],   // board.json ⛔ 域外
      ['v', 'sv', 'vh'],
    );
    expect(out.written).toEqual(['lib/want.v']);
    expect(out.skipped).toBe(1);
    expect(vscode.state.files.has('d:/p/lib/board.json')).toBe(false);
  });

  it('审计臂①-a 未开户（无 .vv/）＝通道静默：rpc 照常走，audit/ 目录一颗不落地', async () => {
    await boot({ folders: ['D:/a'], seed: { 'D:/a/top.v': 'module top; endmodule' } });
    await new Promise((r) => setTimeout(r, 5));                                           // 面板异步创建（activate 内多拍 await）
    expect((await rpc(vscode.state.panels[0], 'getConfig', {})).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 5));                                           // fire-and-forget 记账先入缓冲再催收
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    expect([...vscode.state.files.keys()].some((k) => k.includes('/.vv/'))).toBe(false);
  });

  it('审计臂①-b 开户即记账：rpc 各调一行 JSONL（verdict auto/六域字段全）', async () => {
    await boot({ folders: ['D:/b'], seed: { 'D:/b/.vv/project.json': '{"kind":"project"}', 'D:/b/top.v': 'module top; endmodule' } });
    await new Promise((r) => setTimeout(r, 5));
    const okRes = await rpc(vscode.state.panels[0], 'getAllBindings', { doc: 'top.v' });
    expect(okRes.ok).toBe(true);
    await new Promise((r) => setTimeout(r, 5));                                           // 审计是 fire-and-forget：等它入缓冲
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const day = auditDay();
    const raw = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/b/.vv/audit/trace-' + day + '.jsonl').path.toLowerCase())!);
    const lines = raw.split('\n').filter(Boolean);
    expect(lines.length).toBeGreaterThanOrEqual(1);
    const last = JSON.parse(lines[lines.length - 1]);
    expect(last.verdict).toBe('auto');
    expect(last.ref).toBe('getAllBindings');
    expect(last.tool).toBe('host.getAllBindings');
    // R154 起两颗槽分开：`subject`＝**身份**（闸 3 grants 按它放行）、`channel`＝**端点**（闸 2 按它放行）。
    // 修前这条 RPC 账把通道名 "rpc" 塞进了 subject，而授权检查实际按 'ui' 算（dispatch 自己那句头注写着）
    // ⇒ 拿这份账反推"谁能调用"必然推出错的结论。
    expect(last.subject).toBe('ui');
    expect(last.channel).toBe('rpc');
    expect(String(last.configHash)).toMatch(/^[0-9a-f]{64}$/);
    expect(last.traceId && last.ts && typeof last.ms === 'number').toBeTruthy();
  });

  it('Workspace Trust 受限模式＝「只读＋不执行」（2026-11-08 深测续扫）：写面/执行面按契约 perm 税目全拦，只读面照开，M7 激活清扫整颗跳过', async () => {
    await boot({ folders: ['D:/a'], seed: { 'D:/a/top.v': 'module top; endmodule' } });
    (vscode.state.workspace as { trusted?: boolean }).trusted = false;   // 桩缺省 true＝受信任；这里进受限模式
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const deny = async (id: string, args: Record<string, unknown>) => {
      const e = await executeTool(ctx(PROD) as never, CALLER_UI, id, args).catch((x: unknown) => x) as { code?: string; message?: string; hint?: string };
      expect(e.code, `${id} 的码（受限模式拦）`).toBe('BAD_REQUEST');
      expect(String(e.message), `${id} 要说清是受限模式`).toContain('受限模式');
      expect(String(e.hint), `${id} 要指路解锁`).toContain('工作区信任');
    };
    // ① file-write 拦（写面正犯）② config-write 拦（配置面）③ sys.exec 拦（执行面——信任闸在 allowShell 臂之前）
    await deny('fs.writeTextFile', { uri: 'top.v', content: 'module x; endmodule' });
    await deny('bindings.set', { celltype: 'foo', part: 'foo.djs' });
    await deny('sys.exec', { command: 'echo hi' });
    // ④ user.runTool 显式拦（read 皮执行心——vm 沙箱跑工程里来的脚本；⛔ 拿 perm=read 当放行票）
    await deny('user.runTool', { tool: 'user.evil' });
    await deny('user.installTool', { script: 'export function run(){return 1}', manifest: {} });
    // ④+ 首拦通知每会话一次（可见性①：五枪被拦只亮一次——⛔ 每枪一条＝通知变噪音）
    const notices = vscode.state.infoMessages.filter((m) => m.includes('未受信任'));
    expect(notices.length, '五枪被拦只亮一次通知（⛔ 骚扰）').toBe(1);
    expect(notices[0], '通知要说清怎么解').toContain('信任此工作区后重试');
    // ⑤ 只读面照开：res.listProject 走通（⛔ 把受限模式做成「全功能死亡」；mcp 面工具用 agent 身份）
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const list = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'res.listProject', {}) as { files: Array<{ name: string }> };
    expect(list.files.map((f) => f.name), '受限模式读面要活').toContain('top.v');
    // ⑥ compile.compileAndShow 放行（process 皮分析心——解析⛔ 执行工程代码，「只读」的题中之义）
    const comp = await executeTool(ctx(PROD) as never, CALLER_UI, 'compile.compileAndShow', { path: 'top.v' }) as { via?: string };
    expect(comp.via, '编译查看＝只读分析，受限模式照开').toBe('path');
    // ⑥b 预演与执行同一张脸（2026-11-08 hunt）：describeTool 的 gates ⛔ 在受限模式照报 ready＝「预演说能打、真打被拦」分叉
    const gWrite = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.describeTool', { tool: 'fs.delete' }) as { gates?: { blockers?: string[]; verdict?: string } };
    expect(String(gWrite.gates?.blockers?.[0]), '写面预演要报受限模式').toContain('未受信任');
    expect(gWrite.gates?.verdict, '写面预演要 blocked').toBe('blocked');
    const gRead = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.describeTool', { tool: 'res.listProject' }) as { gates?: { blockers?: string[]; verdict?: string } };
    expect((gRead.gates?.blockers ?? []).join(), '只读面预演⛔ 挂信任 blocker').not.toContain('未受信任');
    expect(gRead.gates?.verdict, '只读面预演 ready').toBe('ready');
    // ⑥c selfCheck 的 D2 面：受限模式 verdict attention＋findings 点名（报 ready＝把「写不了」说成没事，R184 同族谎）
    vscode.seedText('D:/a/.vv/project.json', '{"kind":"project"}');
    // ⚠ 夹具资格：前面几枪的审计流已把 dirState 缓存成 false（开户判定只判一次的刻意保守）——不重置的话
    //   !ch.ready 会把 attention 顶包，信任维真不真就量不出来（摘维反向自证曾在这里假绿过一次）。
    (await import('../../extension/src/apiAudit')).__resetAuditForTest();
    const sc = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.selfCheck', {}) as { verdict?: string; findings?: string[]; audit?: { ready?: boolean } };
    expect(sc.audit?.ready, '夹具：.vv 已种且 dirState 已重置⇒审计面要 ready（attention 只能来自信任维）').toBe(true);
    expect(sc.verdict, '受限模式自检要 attention').toBe('attention');
    expect((sc.findings ?? []).join('\n'), 'findings 要点名受限模式').toContain('受限模式');
    // ⑦ M7 激活清扫整颗跳过（它会写绑定表）：直调也一颗不动
    vscode.seedText('D:/a/legacy.djs.djs', '{"cells":[]}');
    const { normalizeBindingsDisk } = await import('../../extension/src/sandboxFiles');
    expect(typeof (normalizeBindingsDisk as unknown), 'M7 本体还在').toBe('function');
    expect(vscode.workspace.isTrusted, '桩此刻在受限模式').toBe(false);
    // ⑧ 回受信任：写面照走（闸⛔ 误杀常态）
    (vscode.state.workspace as { trusted?: boolean }).trusted = true;
    const ok = await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.writeTextFile', { uri: 'ok.v', content: 'module ok; endmodule' });
    expect((ok as { bytes?: number }).bytes, '回受信任写面照走').toBeGreaterThan(0);
  });

  it('受限模式状态栏常驻牌（可见性②）：activate 即挂「受限模式」牌且点击直达管理工作区信任；受信任常态不挂（⛔ 常态噪音）', async () => {
    // boot 助手内 resetMachine 会抹信任位——本格自举（与 boot 同序列，信任设在 reset 后 activate 前）
    process.env.VV_MCP = 'off';
    const ext = await import('../../extension/src/extension');
    (await import('../../extension/src/apiAudit')).__resetAuditForTest();
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/t'), name: 't', index: 0 }] });
    (vscode.state.workspace as { trusted?: boolean }).trusted = false;
    ext.activate(ctx(PROD) as never);
    await new Promise((r) => setTimeout(r, 0));
    const bar = vscode.state.statusBarItems.find((b) => b.text.includes('受限模式'));
    expect(bar, '受限模式 activate 要挂状态牌').toBeTruthy();
    expect(bar!.shown, '牌要亮出来').toBe(true);
    expect(bar!.command, '点击直达').toBe('workbench.trust.manage');
    expect(String(bar!.tooltip), 'tooltip 要说清为什么').toContain('未受信任');
  });

  it('受信任常态＝activate 不挂状态牌（⛔ 常态噪音）', async () => {
    await boot({ folders: ['D:/t2'] });
    expect(vscode.state.statusBarItems.filter((b) => b.text.includes('受限模式')).length, '受信任不许挂牌').toBe(0);
  });

  it('审计臂②拒绝也进账：未登记（not-registered）与审批拒（denied）两格 verdict+note 齐，批准那格记 approved（⛔ auto）', async () => {
    await boot({ folders: ['D:/c'], seed: { 'D:/c/.vv/project.json': '{"kind":"project"}' } });
    await new Promise((r) => setTimeout(r, 5));
    const ghost = await rpc(vscode.state.panels[0], 'noSuchTool', {});
    expect(ghost.ok).toBe(false);
    const denied = await rpc(vscode.state.panels[0], 'importLegacyData', { items: [] });   // 没预批＝拒
    expect(denied.ok).toBe(false);
    await new Promise((r) => setTimeout(r, 5));
    vscode.state.modalChoice = '允许';
    const passed = await rpc(vscode.state.panels[0], 'importLegacyData', { items: [] });
    expect(passed.ok).toBe(true);
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const day = auditDay();
    const raw = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/c/.vv/audit/trace-' + day + '.jsonl').path.toLowerCase())!);
    const vs = raw.split('\n').filter(Boolean).map((l) => JSON.parse(l));
    // 阶段三后 RPC 与树命令走**同一执行器** ⇒ 幽灵行记的是完整 id（`host.noSuchTool`），
    // ⛔ 旧的裸 method 名（那是 dispatch 自己那层壳的产物：它把 `host.` 前缀在门外抹掉，
    // 于是同一颗工具在账上有两种拼法，按 ref 聚合必然漏）。
    const g = vs.find((v: any) => v.ref === 'host.noSuchTool');
    expect(g?.verdict).toBe('not-registered');
    expect(g?.tool).toBeNull();                                  // ⛔ 存在的工具⛔ 进 `tool` 槽（账本形状定死 null，否则"没登记"被读成"调用过"）
    expect(String(g?.note)).toContain('API_NOT_REGISTERED');      // verdict 与 code 不是一一对应，note 必须自带机读码
    expect(vs.find((v: any) => v.ref === 'importLegacyData' && v.verdict === 'denied')).toBeTruthy();
    const ap = vs.find((v: any) => v.verdict === 'approved');                                 // 批准正臂＝approved（审批过≠auto）
    expect(ap).toBeTruthy();
    const dLine = vs.find((v: any) => v.verdict === 'denied');
    expect(dLine.note).toContain('API_NOT_APPROVED');
  });

  it('审计臂③隐私边界：argsDigest 只记形状（键名+类型+字节数，…NB 收尾）⛔ 整段电路一字不进账本', async () => {
    const big = 'x'.repeat(4000);
    await boot({ folders: ['D:/d'], seed: { 'D:/d/.vv/project.json': '{"kind":"project"}' } });
    await new Promise((r) => setTimeout(r, 5));
    const res = await rpc(vscode.state.panels[0], 'copyToSandbox', { files: [{ name: 'huge', content: big }] });
    expect(res.ok).toBe(true);
    await new Promise((r) => setTimeout(r, 5));
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const day = auditDay();
    const raw = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/d/.vv/audit/trace-' + day + '.jsonl').path.toLowerCase())!);
    const line = JSON.parse(raw.split('\n').filter(Boolean).pop()!);
    expect(line.tool).toBe('host.copyToSandbox');
    expect(line.argsDigest.length).toBeLessThanOrEqual(260);
    expect(/[0-9]+B$/.test(line.argsDigest)).toBe(true);                                  // 总字节标注（…NB）收尾在位
    expect(line.argsDigest).toContain('files:array');                                     // 键名+形状在账（排障价值）
    expect(raw).not.toContain('xxxxxx');                                                  // 电路内容零字符落地（脱敏红线）
  });

  it('R195 host.status 真打（扩展壳报 vscode 档＋桥活体读数在形状里）', async () => {
    await boot({ folders: ['D:/st'], seed: { 'D:/st/.vv/project.json': '{"kind":"project"}' } });
    await new Promise((r) => setTimeout(r, 5));
    const r = await rpc(vscode.state.panels[0], 'status', {});
    expect(r.ok, 'status 该成功：' + JSON.stringify(r)).toBe(true);
    expect(r.data.shell).toBe('vscode');
    expect(r.data.gatesPresent).toBe(true);
    expect(typeof r.data.bridgeListening).toBe('boolean');
    expect(r.data.pendingApprovals).toBe(0);
    expect(r.data.override).toMatchObject({ present: false });
    expect(r.data.grants).toMatchObject({ present: false, active: false, boundSubjects: [] });
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const day = auditDay();
    const raw = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/st/.vv/audit/trace-' + day + '.jsonl').path.toLowerCase())!);
    expect(raw).toContain('host.status');      // 每读必进账——角标⛔ 轮询的自家防线就在这行账上
  });

  it('R200 status 区分档案解析失败与内置闸门在场', async () => {
    await boot({ folders: ['D:/gp'], seed: { 'D:/gp/.vv/api.grants.json': '{ not-json' } });
    const r = await rpc(vscode.state.panels[0], 'status', {});
    expect(r.ok).toBe(true);
    expect(r.data.grants.present).toBe(true);
    expect(r.data.grants.active).toBe(false);
    expect(r.data.grants.notes).toHaveLength(1);
    expect(r.data.gatesPresent).toBe(true);
  });

  it.each(['allow', 'dismiss', 'reject', 'throw'] as const)('R200 pendingApprovals：审批 %s 后归零，等待时不执行写盘', async (outcome) => {
    await boot({ folders: ['D:/pa'], seed: { 'D:/pa/.vv/project.json': '{"kind":"project"}' } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    let settle!: (choice: string | undefined) => void;
    let reject!: (reason: Error) => void;
    const modal = vi.spyOn(vscode.window, 'showWarningMessage').mockImplementation(() => {
      if (outcome === 'throw') throw new Error('modal unavailable');
      return new Promise<string | undefined>((yes, no) => { settle = yes; reject = no; });
    });
    const run = executeTool(ctx(PROD) as any, { subject: 'agent', surface: 'mcp', interactive: false },
      'fs.writeTextFile', { uri: 'pending.v', content: 'module pending; endmodule' })
      .then((data) => ({ ok: true, data }), (error) => ({ ok: false, error }));
    try {
      const during = await rpc(vscode.state.panels[0], 'status');
      expect(during.data.pendingApprovals).toBe(outcome === 'throw' ? 0 : 1);
      expect(modal).toHaveBeenCalledTimes(1);
      expect(has('D:/pa/pending.v')).toBe(false);
      if (outcome === 'reject') reject(new Error('modal unavailable'));
      else if (outcome !== 'throw') settle(outcome === 'allow' ? String(modal.mock.calls[0][2]) : undefined);
      const result = await run;
      expect(result.ok).toBe(outcome === 'allow');
      if ('error' in result) expect(result.error.code).toBe(outcome === 'dismiss' ? 'NOT_APPROVED' : 'HANDLER_ERROR');
      expect(has('D:/pa/pending.v')).toBe(outcome === 'allow');
      expect((await rpc(vscode.state.panels[0], 'status')).data.pendingApprovals).toBe(0);
    } finally {
      settle?.(undefined);
      await run;
      modal.mockRestore();
    }
  });

  it('R200 pendingApprovals：两条并发审批按各自完成时刻从 2→1→0', async () => {
    await boot({ folders: ['D:/pc'] });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const settle: Array<(choice: string | undefined) => void> = [];
    const modal = vi.spyOn(vscode.window, 'showWarningMessage').mockImplementation(() =>
      new Promise<string | undefined>((resolve) => { settle.push(resolve); }));
    const runs = ['a.v', 'b.v'].map((uri) => executeTool(ctx(PROD) as any,
      { subject: 'agent', surface: 'mcp', interactive: false }, 'fs.writeTextFile', { uri, content: 'x' })
      .then(() => 'executed', (e) => e.code));
    try {
      expect((await rpc(vscode.state.panels[0], 'status')).data.pendingApprovals).toBe(2);
      settle[1](undefined);
      expect(await runs[1]).toBe('NOT_APPROVED');
      expect((await rpc(vscode.state.panels[0], 'status')).data.pendingApprovals).toBe(1);
      settle[0](undefined);
      expect(await runs[0]).toBe('NOT_APPROVED');
      expect((await rpc(vscode.state.panels[0], 'status')).data.pendingApprovals).toBe(0);
      expect(has('D:/pc/a.v') || has('D:/pc/b.v')).toBe(false);
    } finally {
      settle.forEach((resolve) => resolve(undefined));
      await Promise.all(runs);
      modal.mockRestore();
    }
  });

  it('R163-C agentApproval 在扩展壳＝恒 NOT_FOUND 真话（本壳审批走原生弹窗，⛔ 假装结算成功）', async () => {
    await boot({ folders: ['D:/aa'], seed: { 'D:/aa/.vv/project.json': '{"kind":"project"}' } });
    await new Promise((r) => setTimeout(r, 5));
    const r = await rpc(vscode.state.panels[0], 'agentApproval', { approvalId: 'deadbeef', approved: true });
    expect(r.ok).toBe(false);
    expect(String(r.error ?? JSON.stringify(r))).toContain('NOT_FOUND');
    expect(String(r.error ?? '')).toContain('原生弹窗');            // 真话说"为什么这里没有在途"
  });

  it('R163-A host.writeTextFile 真打（桥的写面走闸走账；拒单不落盘、成功落盘逐字读回）', async () => {
    await boot({ folders: ['D:/wt'], seed: { 'D:/wt/.vv/project.json': '{"kind":"project"}' } });
    await new Promise((r) => setTimeout(r, 5));
    const p = vscode.state.panels[0];
    const miss = await rpc(p, 'writeTextFile', { content: 'x' });                          // 缺 path＝必填在册（fixture 同颗），执行器检查先拦
    expect(miss.ok).toBe(false);
    expect(String(miss.error)).toContain('path');
    const big = await rpc(p, 'writeTextFile', { path: 'a.djs', content: '{"cells":[]}' }); // ⛔ 射程：结构化那份走自己的保存路
    expect(big.ok).toBe(false);
    expect(JSON.stringify([...vscode.state.files.keys()]).includes('a.djs')).toBe(false);   // 拒单不落盘
    const ok = await rpc(p, 'writeTextFile', { path: 'top.v', content: 'module top; endmodule\n' });
    expect(ok.ok).toBe(true);
    const got = vscode.state.files.get(vscode.Uri.file('D:/wt/top.v').path.toLowerCase());
    expect(got && new TextDecoder().decode(got)).toBe('module top; endmodule\n');          // 盘上读回逐字（写面真打＝读回为准）
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const day = auditDay();
    const raw = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/wt/.vv/audit/trace-' + day + '.jsonl').path.toLowerCase())!);
    expect(raw).toContain('host.writeTextFile');                                           // §9.5：成功与拒单都进账
  });

  it('审计臂④configHash 随契约热更新走：合同重合流后同方法记账的 hash 必换（⛔ 冻结旧 hash 骗账本）', async () => {
    await boot({ folders: ['D:/e'], seed: { 'D:/e/.vv/project.json': '{"kind":"project"}' } });
    await new Promise((r) => setTimeout(r, 5));                                            // activate 里那份 async 默认合并先用掉
    const ok1 = await rpc(vscode.state.panels[0], 'getAllBindings', { doc: 'x' });
    expect(ok1.ok).toBe(true);                                                             // 默认账：getAllBindings 放行
    // R242／#174：这里⛔ 再手动"重折一次"（旧那颗 `loadProjectApiOverride` 已摘）——生效账由 `executeTool`
    // 每一枪头上现读，改完 `.vv/api.json` 下一枪即按新账判＝与桌面同一口径（`gates::effective` 逐发重折）。
    vscode.seedText('D:/e/.vv/api.json', JSON.stringify({ tools: { 'host.getAllBindings': { surfaces: [] } } }));
    const ok2 = await rpc(vscode.state.panels[0], 'getAllBindings', { doc: 'x' });
    expect(ok2.ok, '改档后下一枪照旧放行＝生效账还停在开机那一拍').toBe(false);            // 收窄后同一方法＝拒
    await new Promise((r) => setTimeout(r, 5));
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const day = auditDay();
    const raw = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/e/.vv/audit/trace-' + day + '.jsonl').path.toLowerCase())!);
    const vs = raw.split('\n').filter(Boolean).filter((l) => l.includes('"ref":"getAllBindings"')).map((l) => JSON.parse(l));
    expect(vs.length).toBe(2);
    expect(vs[1].verdict).toBe('surface-denied');
    expect(vs[1].note).toContain('API_SURFACE_DENIED');
    expect(vs[1].configHash).not.toBe(vs[0].configHash);                                   // 同账本行 hash 随生效契约变
  });

  // R241／#174 那一格（qoder 原另立）已并进上面「R243（#174 行为格）」那颗：同一条判据留两颗＝以后改一颗忘一颗，
  // 它独有的两颗分支（**整份覆盖档撤掉**＝读盘失败那一支・预演的**工具级** `surfaceOpen`）也搬过去了。

  it('协议落地①vv-bind schema：jsonValidation 挂载 + schema 与实现形状互相印证（⛔ 说书两张皮）', () => {    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/package.json'), 'utf8'));
    const jv = manifest.contributes.jsonValidation || [];
    const hit = jv.find((x: any) => x.fileMatch === '**/.verilogviz.json');
    expect(hit?.url).toBe('./schemas/vv-bind.schema.json');
    const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/schemas/vv-bind.schema.json'), 'utf8'));
    expect(String(schema.$schema)).toContain('2020-12');
    const keyRe = new RegExp(schema.properties.bindings.propertyNames.pattern);
    const valRe = new RegExp(schema.properties.bindings.additionalProperties.pattern);
    // 键两形态（实现同款）：裸键、宿主::实例 前缀键；非法拒
    expect(keyRe.test('counter')).toBe(true);
    expect(keyRe.test('sub/ctrl.djs::adder')).toBe(true);
    expect(keyRe.test('a:b::c::d')).toBe(false);
    // 值：带真扩展名的相对路径（../ 越层可、无扩展/错扩展拒——normalizePartName 的读侧镜像）
    expect(valRe.test('../shared/x.djs')).toBe(true);
    expect(valRe.test('impl/alu.v')).toBe(true);
    expect(valRe.test('noext')).toBe(false);
    // 顶层白名单 = writeMeta 现形 ({circuits,bindings}) + 协议可选头 的并集；野字段拒
    const topRe = new RegExp(schema.propertyNames.pattern);
    for (const k of ['circuits', 'bindings', 'schemaVersion', 'kind', '$schema', 'meta']) expect(topRe.test(k)).toBe(true);
    expect(topRe.test('migrations') || topRe.test('defaults')).toBe(false);
  });

  it('协议落地②字段回环保留：手编 $schema/meta/私货在固化·改名·M7 任一写回后⛔ 被吞', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/.verilogviz.json': JSON.stringify({
        $schema: './schemas/vv-bind.schema.json', schemaVersion: '0.3.1', meta: { owner: 'lin' },
        circuits: [], bindings: { counter: 'lib/counter.djs' },
      }),
      'D:/p/lib/top.djs': '{"cells":[{"type":"Subcircuit","celltype":"mux"}]}',
      'D:/p/lib/counter.djs': '{"cells":[]}', 'D:/p/lib/mux.djs': '{"cells":[]}',
    } });
    // 通道一：写全/固化（bindParts/completeBindings 落**文档所在目录层**表——R137 定案）
    await vscode.commands.executeCommand('verilogViz.completeBindings', vscode.Uri.file('D:/p/lib/top.djs'));
    const meta = JSON.parse(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.verilogviz.json').path.toLowerCase())!));
    expect(meta.$schema).toBe('./schemas/vv-bind.schema.json');      // 根表头⛔ 被动过＝完好
    expect(meta.schemaVersion).toBe('0.3.1');
    expect(meta.meta).toEqual({ owner: 'lin' });
    const libMeta = JSON.parse(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/lib/.verilogviz.json').path.toLowerCase())!));
    expect(libMeta.bindings['top.djs::mux']).toBe('mux.djs');              // 写全成行＝前缀键（v0.4），落 lib 层表（值相对本层）
    expect(libMeta.circuits).toEqual([]);                            // ensure 新表带缺省，正事之外⛔ 臆造
    // 通道二：M7 清扫（表含脏值 ⇒ 写回，头部仍在且键序 $schema 在前）
    fs_noop();
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/.verilogviz.json': JSON.stringify({ $schema: 'x', meta: { keep: 1 }, circuits: [], bindings: { counter: 'parts/counter.djs.djs' } }),
      'D:/p/parts/counter.djs': '{"cells":[]}',
    } });
    await new Promise((r) => setTimeout(r, 20));
    const raw = new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.verilogviz.json').path.toLowerCase())!);
    const m2 = JSON.parse(raw);
    expect(m2).toEqual({ $schema: 'x', meta: { keep: 1 }, circuits: [], bindings: { counter: 'parts/counter.djs' } });
    expect(raw.indexOf('$schema')).toBeLessThan(raw.indexOf('circuits'));   // 序列化惯例：头在前
  });

  function fs_noop() { /* 前通道与后通道共用桩内存盘，无需额外准备 */ }
});

describe('R144 质检轮：记录即权威 + 自动兜底显形 + 右键/新建补缺', () => {
  const compilePush = (): any => {
    const p = vscode.state.panels[0];
    return [...(p.messageLog || [])].reverse().find((m: any) => m.vvh === 'push' && m.op === 'compile');
  };

  it('编译侧录入即权威：绑定把 adder 指向 custom 文件 ⇒ 闭包用之，⛔ 另一颗同名旧文件', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder u1(); endmodule',
      'D:/p/legacy/adder.v': 'module adder; endmodule // 旧同名',
      'D:/p/custom/adder_impl.v': 'module adder; endmodule // 录入的',
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { adder: 'custom/adder_impl.v' } }),
    } });
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.v'));
    const names = (compilePush()?.files || []).map((f: any) => f.name);
    expect(names).toContain('custom/adder_impl.v');
    expect(names).not.toContain('legacy/adder.v');   // 录了就是要用它——⛔ 悄悄回落同名扫描
  });

  it('录入解不到＝红字报错且⛔ 回落兜底（"绑了没反应"终结）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder u1(); endmodule',
      'D:/p/legacy/adder.v': 'module adder; endmodule',
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { adder: 'custom/missing.v' } }),
    } });
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.v'));
    const job = compilePush();
    expect((job?.files || []).map((f: any) => f.name)).not.toContain('legacy/adder.v');   // ⛔ 拿同名旧档顶包
    expect(vscode.state.errorMessages.some((m: string) => m.includes('按记录取'))).toBe(true);
  });

  it('固化自动绑定：自动命中的未录入实例写进目录表；已录入⛔ 覆写', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/lib/top.djs': '{"cells":[{"type":"Subcircuit","celltype":"counter"},{"type":"Subcircuit","celltype":"adder"}]}',
      'D:/p/lib/counter.djs': '{"cells":[]}',
      'D:/p/lib/adder.djs': '{"cells":[]}',
      'D:/p/lib/.verilogviz.json': JSON.stringify({ circuits: [], bindings: { adder: 'add.djs' } }),   // adder 已录入
    } });
    await vscode.commands.executeCommand('verilogViz.materializeBindings', vscode.Uri.file('D:/p/lib/top.djs'));
    const meta = JSON.parse(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/lib/.verilogviz.json').path.toLowerCase())!));
    expect(meta.bindings).toEqual({ adder: 'add.djs', 'top.djs::counter': 'counter.djs' });   // 只固化未录入的（v0.4＝前缀键）
    expect(vscode.state.infoMessages.some((m: string) => m.includes('已固化 1 条'))).toBe(true);
  });

  it('目录右键「在此新建」：文件落进 right-click 目录，并保证该层有表', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/sub/keep.v': 'module keep; endmodule' } });
    vscode.state.inputBoxResult = '新电路.djs';
    await vscode.commands.executeCommand('verilogViz.newSandboxFile', { resourceUri: vscode.Uri.file('D:/p/sub') });
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/sub/新电路.djs').path.toLowerCase())).toBe(true);
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/sub/.verilogviz.json').path.toLowerCase())).toBe(true);
  });

  it('复制文件夹：fs.copy ⛔ 删源（旧桩的假语义回归钉）+ 副本含 .djs 才建表', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/parts/a.djs': '{"cells":[]}' } });
    await vscode.commands.executeCommand('verilogViz.duplicateFolder', vscode.Uri.file('D:/p/parts'));
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/parts/a.djs').path.toLowerCase())).toBe(true);            // 源还在
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/parts 副本/a.djs').path.toLowerCase())).toBe(true);        // 副本也在了
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/parts 副本/.verilogviz.json').path.toLowerCase())).toBe(true);
  });

  it('R168：fs.duplicateFile/duplicateFolder 交回**副本的最终名**（(n) 由实现定，调用方⛔ 再猜）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/parts/a.djs': '{"cells":[]}', 'D:/p/parts/a 副本.djs': '{"cells":[]}' } });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const f: any = await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.duplicateFile', { uri: 'D:/p/parts/a.djs' });
    expect(f.ok).toBe(true);
    // 文件副本的让位算法＝`x (n).djs`（"副本"字样只在目录那一族，X9 的 `uniqueFolderName`），
    // 这颗期望是本臂现读纠正的：⛔ 凭措辞猜名字——正因为猜不到，回值才必须带最终名。
    const nf = String(f.uri).replace(/\\/g, '/');
    expect(nf).toBe('D:/p/parts/a (2).djs');
    expect(vscode.state.files.has(vscode.Uri.file(nf).path.toLowerCase()), '回的那颗就是盘上真在的那颗').toBe(true);
    const d: any = await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.duplicateFolder', { uri: 'D:/p/parts' });
    expect(String(d.uri).replace(/\\/g, '/')).toBe('D:/p/parts 副本');
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/parts 副本/a.djs').path.toLowerCase())).toBe(true);
  });

  it('R168：openDoc 三形机读拒单（缺键＝注册表闸拦，空串＝实现体拦，不在盘上＝NOT_FOUND）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/sub/top.djs': '{"cells":[]}' } });
    const panel = vscode.state.panels[0];
    const noKey = await rpc(panel, 'openDoc', {});
    expect(noKey.ok).toBe(false);
    expect(noKey.code).toBe('BAD_ARGS');                       // 这一形是**注册表**按 schema `required` 拦的
    const empty = await rpc(panel, 'openDoc', { path: '' });
    expect(empty.ok).toBe(false);
    expect(empty.code, '空串过了注册表（required 只看键在不在），这一格归实现体').toBe('BAD_ARGS');
    expect(vscode.state.editors.length ?? 0, '空串⛔ 被拿去开工程根目录').toBe(0);
    const gone = await rpc(panel, 'openDoc', { path: 'sub/gone.djs' });
    expect(gone.ok).toBe(false);
    expect(gone.code).toBe('NOT_FOUND');
    expect(String(gone.error)).toMatch(/文档不存在/);
    const alive = await rpc(panel, 'openDoc', { path: 'sub/top.djs' });
    expect(alive.ok).toBe(true);
    expect(alive.data).toEqual({ opened: 'sub/top.djs' });              // 反向臂：正常名照旧开（⛔ 把守卫做成死门）
  });

  it('X19（R153 裁决）：复制只有 Verilog 源码的目录 ⇒ 副本里⛔ 凭空多出配置表（含子层）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/rtl/dec.v': 'module dec; endmodule',
      'D:/p/rtl/sub/mux.v': 'module mux; endmodule',
    } });
    await vscode.commands.executeCommand('verilogViz.duplicateFolder', vscode.Uri.file('D:/p/rtl'));
    // 正件先落：递归副本真把子层文件带过去（⛔ 否则"没建表"只是因为整颗副本是空的）
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/rtl 副本/dec.v').path.toLowerCase())).toBe(true);
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/rtl 副本/sub/mux.v').path.toLowerCase())).toBe(true);
    // 禁项：整棵树里一颗 .djs 都没有 ⇒ 根层与子层都⛔ 预铺空表（用户的仓库⛔ 被我们塞配置文件）
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/rtl 副本/.verilogviz.json').path.toLowerCase())).toBe(false);
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/rtl 副本/sub/.verilogviz.json').path.toLowerCase())).toBe(false);
  });

  it('导入文件：多选拷进目录、同名 (n) 让位、.djs 触发建表', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/lib/top.djs': '{"cells":[]}',
      'C:/elsewhere/imp.djs': '{"cells":[]}',                       // 真源存在（fs.copy 不凭空造）
    } });
    (vscode.state as any).openDialogResult = [vscode.Uri.file('C:/elsewhere/imp.djs'), vscode.Uri.file('C:/elsewhere/imp.djs')];
    await vscode.commands.executeCommand('verilogViz.importFiles', { resourceUri: vscode.Uri.file('D:/p/lib') });
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/lib/imp.djs').path.toLowerCase())).toBe(true);
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/lib/imp (2).djs').path.toLowerCase())).toBe(true);
    expect(vscode.state.infoMessages.some((m: string) => m.includes('已导入 2'))).toBe(true);
  });

  it('copyToSandbox 撞名即固化：**子部件**改名当场写进目标目录表（⛔ 实例继续暗指旧定义）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top/alu_core.djs': '{"cells":[]}' } });
    const res = await rpc(vscode.state.panels[0], 'copyToSandbox', {
      files: [
        { name: 'top/my_main', content: '{"cells":[1]}' },      // 本批第一颗＝主电路（不撞名）
        { name: 'top/alu_core', content: '{"cells":[9]}' },     // 子部件撞名 ⇒ 固化
      ],
    });
    expect(res.data).toEqual(['top/my_main.djs', 'top/alu_core (2).djs']);
    const meta = JSON.parse(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/top/.verilogviz.json').path.toLowerCase())!));
    expect(meta.bindings.alu_core).toBe('alu_core (2).djs');
    expect(meta.bindings.my_main).toBeUndefined();
  });

  it('主电路（本批第一颗）改名⛔ 进绑定表（实例不引用顶层名，录了＝死条目）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/main.djs': '{"cells":[]}' } });
    const res = await rpc(vscode.state.panels[0], 'copyToSandbox', {
      files: [{ name: 'main', content: '{"cells":[1]}' }, { name: 'sub/part_a', content: '{"cells":[]}' }],
    });
    expect(res.data[0]).toBe('main (2).djs');
    const tables = [...vscode.state.files.keys()].filter((k) => k.endsWith('.verilogviz.json'));
    for (const k of tables) {
      const parsed = JSON.parse(new TextDecoder().decode(vscode.state.files.get(k)!));
      expect(parsed.bindings.main).toBeUndefined();     // ⛔ 顶层撞名不进表
    }
    // M5 反转 R144：复制到沙盒＝显式绑定（未撞名的子部件也逐条录，⛔ 再依赖同名兜底）
    expect(JSON.parse(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/sub/.verilogviz.json').path.toLowerCase())!)).bindings).toEqual({ part_a: 'part_a.djs' });
  });

  it('M5 复制到沙盒即显式绑定：每个子部件（含未撞名）逐条写目录表，主电路⛔ 进表', async () => {
    await boot({ folders: ['D:/p'], seed: {} });
    const res = await rpc(vscode.state.panels[0], 'copyToSandbox', {
      files: [
        { name: 'blk/blk_sandbox', content: '{"cells":[]}' },   // 本批第一颗＝主电路
        { name: 'blk/adder', content: '{"cells":[]}' },
        { name: 'blk/mux', content: '{"cells":[]}' },
      ],
    });
    expect(res.ok).toBe(true);
    const meta = JSON.parse(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/blk/.verilogviz.json').path.toLowerCase())!));
    expect(meta.bindings).toEqual({ adder: 'adder.djs', mux: 'mux.djs' });
    expect(meta.bindings.blk_sandbox).toBeUndefined();
  });

  it('M7 归一清扫：activate 后台裁双后缀盘名 + 表值/前缀键归一写回；干净盘再启静默（幂等）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/parts/fsm.djs.djs': '{"cells":[]}',
      'D:/p/main.djs': '{"cells":[]}',
      'D:/p/parts/.verilogviz.json': JSON.stringify({ circuits: [], bindings: { counter: 'fsm.djs.djs', 'fsm.djs.djs::adder': 'alt_v2.djs.djs' } }),
    } });
    await new Promise((r) => setTimeout(r, 20));                      // fire-and-forget 清扫落账
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/parts/fsm.djs.djs').path.toLowerCase())).toBe(false);
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/parts/fsm.djs').path.toLowerCase())).toBe(true);
    const meta = JSON.parse(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/parts/.verilogviz.json').path.toLowerCase())!));
    expect(meta.bindings).toEqual({ counter: 'fsm.djs', 'fsm.djs::adder': 'alt_v2.djs' });   // 值裁尾＋前缀键宿主随迁
    expect(vscode.state.infoMessages.some((m: string) => m.includes('绑定盘归一'))).toBe(true);
    // 幂等：干净世界再 activate（boot 会重置流水账）⇒ ⛔ 出现任何清扫记录
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/parts/fsm.djs': '{"cells":[]}',
      'D:/p/main.djs': '{"cells":[]}',
      'D:/p/parts/.verilogviz.json': JSON.stringify({ circuits: [], bindings: { counter: 'fsm.djs', 'fsm.djs::adder': 'alt_v2.djs' } }),
    } });
    await new Promise((r) => setTimeout(r, 20));
    expect(vscode.state.infoMessages.filter((m: string) => m.includes('绑定盘归一'))).toHaveLength(0);
  });

  it('手编 `.verilogviz.json` 保存 ⇒ 编译面板即重算（⛔ 画布即时生效、编译要重按 F5 的两面）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder a1(); endmodule',
      'D:/p/lib/adder.v': 'module adder; endmodule',
      'D:/p/.verilogviz.json': '{"circuits":[],"bindings":{}}',
    } });
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.v'));
    const before = (vscode.state.panels[0].messageLog || []).filter((m: any) => m.op === 'compile').length;
    // 用户手编表：把 adder 改绑 custom 实现
    vscode.seedText('D:/p/.verilogviz.json', JSON.stringify({ bindings: { adder: 'custom/alu.v' } }));
    vscode.seedText('D:/p/custom/alu.v', 'module adder; endmodule  // 手编指向');
    const metaDoc = await vscode.workspace.openTextDocument(vscode.Uri.file('D:/p/.verilogviz.json'));
    for (const l of [...vscode.state.saveListeners]) l(metaDoc);
    await new Promise((r) => setTimeout(r, 0));
    const pushes = (vscode.state.panels[0].messageLog || []).filter((m: any) => m.op === 'compile');
    expect(pushes.length).toBeGreaterThan(before);
    const names = (pushes[pushes.length - 1]?.files || []).map((f: any) => f.name);
    expect(names).toContain('custom/alu.v');
    expect(names).not.toContain('lib/adder.v');          // 手编权威当场赢过同名旧扫描
  });
});

describe('R145 多层电路绑定表达（`宿主文档::实例名` 前缀键——手编专属精控）', () => {
  const compilePush = (): any => {
    const p = vscode.state.panels[0];
    return [...(p.messageLog || [])].reverse().find((m: any) => m.vvh === 'push' && m.op === 'compile');
  };

  it('编译：前缀键只管那一层的例化（ctrl.v 层的 adder 换实现，顶层同名链路不动）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; ctrl u1(); endmodule',
      'D:/p/ctrl.v': 'module ctrl; adder u2(); endmodule',
      'D:/p/adder.v': 'module adder; endmodule',                 // 裸兜底同名（本例⛔ 被用到）
      'D:/p/impl/adder_v2.v': 'module adder; endmodule',         // 前缀记录的定向实现
      // R152：ctrl 亦须显式绑定（⛔ 同名兜底）；ctrl 层的 adder 用前缀键定向。
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { ctrl: 'ctrl.v', 'ctrl.v::adder': 'impl/adder_v2.v' } }),
    } });
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.v'));
    const p = [...vscode.state.panels[0].messageLog].reverse().find((m: any) => m.vvh === 'push' && m.op === 'compile');
    const names = (p?.files || []).map((f: any) => f.name);
    expect(names).toContain('ctrl.v');
    expect(names).toContain('impl/adder_v2.v');                 // ctrl.v 层的 adder 照前缀记录取
    expect(names).not.toContain('adder.v');                     // ⛔ 被顶层裸扫描顶包
  });

  it('链合并输出：层表里前缀按本层目录折回根相对（`ctrl.v::adder`@sub ⇒ `sub/ctrl.v::adder`）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/sub/top.v': 'module top; endmodule',
      'D:/p/sub/.verilogviz.json': JSON.stringify({ bindings: { 'ctrl.v::adder': '../impl/adder_v2.v' } }),
    } });
    const res = await rpc(vscode.state.panels[0], 'getAllBindings', { doc: 'sub/top.v' });
    expect(res.data).toEqual({ 'sub/ctrl.v::adder': 'impl/adder_v2.v' });
  });

  it('宿主文档改名 ⇒ 前缀键同步迁移（⛔ 精控悬空在旧名上）；删除宿主 ⇒ 其前缀键同删', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { 'parts/ctrl.djs::adder': 'alt/adder_impl.djs' } }),
      'D:/p/parts/ctrl.djs': '{"cells":[]}', 'D:/p/alt/adder_impl.djs': '{"cells":[]}',
    } });
    vscode.state.inputBoxResult = 'ctrl_v2.djs';
    await vscode.commands.executeCommand('verilogViz.renameFile', vscode.Uri.file('D:/p/parts/ctrl.djs'));
    const root = JSON.parse(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.verilogviz.json').path.toLowerCase())!));
    expect(root.bindings['parts/ctrl_v2.djs::adder']).toBe('alt/adder_impl.djs');   // 键迁移，值不动
    expect(root.bindings['parts/ctrl.djs::adder']).toBeUndefined();
    vscode.state.modalChoice = '删除';
    await vscode.commands.executeCommand('verilogViz.deleteFile', vscode.Uri.file('D:/p/parts/ctrl_v2.djs'));
    const after = JSON.parse(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.verilogviz.json').path.toLowerCase())!));
    expect(after.bindings).toEqual({});                                             // 宿主删除 ⇒ 精控同清
  });

  it('.v 绑定全链（桩收紧成员的证物）：弹窗里选到＝录上 ⇒ 编译闭包照记录走', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder a1(); endmodule',
      'D:/p/alt/alt_impl.v': 'module adder; endmodule',    // 要绑的真实现
      'D:/p/adder.v': 'module adder; endmodule',           // 自动扫描的旧同名（让位给记录）
    } });
    await vscode.commands.executeCommand('verilogViz.bindParts', vscode.Uri.file('D:/p/top.v'));
    const qp = vscode.state.quickPicks[0];
    qp.activeItems = [qp.items.find((i: any) => i.label === 'adder')];
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    qp.activeItems = [qp.items.find((i: any) => i.label === 'alt/alt_impl.v')];
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    const meta = JSON.parse(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.verilogviz.json').path.toLowerCase())!));
    expect(meta.bindings['top.v::adder']).toBe('alt/alt_impl.v');   // R158 前缀键；串过桩的成员校验＝二级清单确是 Verilog 那颗（⛔ .djs 清单）
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.v'));
    const names = (compilePush()?.files || []).map((f: any) => f.name);
    expect(names).toContain('alt/alt_impl.v');
    expect(names).not.toContain('adder.v');                // 记录赢了同名扫描
  });
});

describe('R146/R147 绑定完整性（配置不齐＝可见、可一键写全、可严格拦截）', () => {
  const metaOf = (p: string) => {
    const b = vscode.state.files.get(vscode.Uri.file(p).path.toLowerCase());
    return b ? JSON.parse(new TextDecoder().decode(b)) : undefined;
  };

  it('audit 命令：未录入的同名兜底当场点名，「写全配置」动作直接落表', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.djs': '{"cells":[{"type":"Subcircuit","celltype":"counter"},{"type":"Subcircuit","celltype":"adder"}]}',
      'D:/p/parts/counter.djs': '{"cells":[]}',
      'D:/p/adder.djs': '{"cells":[]}',
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: [], bindings: { adder: 'adder.djs' } }),   // adder 已录
    } });
    vscode.state.modalChoice = '写全配置';
    await vscode.commands.executeCommand('verilogViz.auditBindings', vscode.Uri.file('D:/p/top.djs'));
    expect(vscode.state.warnMessages.filter((m: string) => m.includes('1 个子部件实例')).length).toBe(1);   // 只剩 counter 未录
    const meta = metaOf('D:/p/.verilogviz.json');
    expect(meta.bindings).toEqual({ adder: 'adder.djs', 'top.djs::counter': 'parts/counter.djs' });   // 写全＝前缀键（v0.4）；已录的裸键原样不动
    expect(metaOf('D:/p/parts/.verilogviz.json')).toBeUndefined();                                          // ⛔ 往部件所在目录乱建
  });

  it('R160 审计错报案：命令面板路（⛔ 菜单实参）目标＝活动 .v 编辑器，⛔ 被沙盒粘滞档劫持', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder u_a(); endmodule',
      'D:/p/adder.v': 'module adder; endmodule',
      'D:/p/child.djs': '{"cells":[]}',
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: [], bindings: { 'top.v::adder': 'adder.v' } }),
    } });
    const trees = await import('../../extension/src/trees');
    trees.setActiveSandboxDoc('child.djs', []);                                       // 沙盒粘滞档＝child.djs（旧序会审它）
    vscode.state.activeEditor = { document: await vscode.workspace.openTextDocument(vscode.Uri.file('D:/p/top.v')), viewColumn: 1, revealRange: () => { } };
    await vscode.commands.executeCommand('verilogViz.auditBindings');                 // 面板路：无实参
    const infos = vscode.state.infoMessages.join('\n');
    expect(infos).toContain('「top.v」');                                              // 新序：活动编辑器赢
    expect(infos).not.toContain('「child.djs」');                                      // 旧病复燃即红
  });

  it('R160 问题L 补刀：层次树粘滞在 refresh()（事件驱动）捕获——视图藏着时 getChildren ⛔ 跑，只靠它兜底＝粘滞从没吃过', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top;\n  adder a1();\nendmodule',
      'D:/p/lib/adder.v': 'module adder; endmodule',
    } });
    const hier = vscode.state.treeProviders['verilogViz.hierarchy'];
    vscode.state.activeEditor = { document: await vscode.workspace.openTextDocument(vscode.Uri.file('D:/p/top.v')), viewColumn: 1, revealRange: () => { } };
    hier.refresh?.();                                      // 编辑器活着时事件过一遍（视图藏着，getChildren 从未被调）
    vscode.state.activeEditor = undefined;                 // webview/custom editor 激活 ⇒ activeTextEditor=undefined
    const nodes = await hier.getChildren();
    expect((await hier.getTreeItem(nodes[0])).contextValue).toBe('hierarchyItem');   // 粘滞吃到＝出实例节点；⛔ 退 welcome 提示
  });

  it('全层 BFS：孙层实例也进账（main→ctrl→adder 两层都点名）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/sub/main.djs': '{"cells":[{"type":"Subcircuit","celltype":"ctrl"}]}',
      'D:/p/sub/ctrl.djs': '{"cells":[{"type":"Subcircuit","celltype":"adder"}]}',
      'D:/p/sub/adder.djs': '{"cells":[]}',
    } });
    const { collectInstanceHits } = await import('../../extension/src/sandboxFiles');
    const hits = await collectInstanceHits({ extensions: {} } as any, 'sub/main.djs');
    expect(hits.map((h: any) => `${h.ctx}::${h.name}`).sort()).toEqual(['sub/ctrl.djs::adder', 'sub/main.djs::ctrl']);
    expect(hits.find((h: any) => h.name === 'adder')!.file).toBe('sub/adder.djs');
  });

  it('R196 #101：300 宿主预算耗尽说 truncated＋unexpanded——写面「写全」只写了一半⛔ 不说', async () => {
    const cells = Array.from({ length: 310 }, (_, k) => `{"type":"Subcircuit","celltype":"part${k}"}`).join(',');
    const seed: Record<string, string> = { 'D:/p/main.djs': `{"cells":[${cells}]}` };
    for (let k = 0; k < 310; k++) seed['D:/p/part' + k + '.djs'] = '{"cells":[]}';
    await boot({ folders: ['D:/p'], seed });
    const { collectInstanceHitsFull } = await import('../../extension/src/sandboxFiles');
    const r = await collectInstanceHitsFull({ extensions: {} } as any, 'main.djs');
    expect(r.hits.length, 'main 的 310 颗直接引用第 1 轮全进账').toBe(310);
    // ⚠ 两颗信号分开（R196 收口时②那把同名异型尺逼出来的裁定）：`truncated` 全家＝布尔（与
    //   res.listDocs／parseFile 那八颗同名同型），颗数住在新名字 `unexpanded` 里。
    expect(r.truncated, '没扫完这件事说得出（布尔，⛔ 一颗名字两种型）').toBe(true);
    expect(r.unexpanded, '还剩几颗宿主没展开要说得出数（310−299，旧版静默吞）').toBe(11);
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const ctx = { extensions: {} } as any;
    // ⚠ `as any`⛔ 是装饰：root 的 `pnpm build`（`tsc && vite build`）连 tests/ 一起编，而 `executeTool`
    // 交回的是 `unknown`——本批 R199 跑 `pnpm build` 才照出来（R196 那批只跑了 ext:check＋vitest，
    // 那颗 tsc 债因此在 HEAD 上躺了四批）。加casts的同时，真正的修是**收口序列里补 `pnpm build`**（见 GATE_LAYERS）。
    const w = await executeTool(ctx, { surface: 'ui', subject: 'ui', interactive: true }, 'compile.completeBindings', { doc: 'main.djs' }) as any;
    expect(w.truncated, '写面回包不说谎：这轮扫描没扫完').toBe(true);
    expect(w.unexpanded, '写面也带那颗数').toBe(11);
    const fed = await executeTool(ctx, { surface: 'ui', subject: 'ui', interactive: true }, 'compile.completeBindings', { doc: 'main.djs', hits: r.hits }) as any;
    expect(fed.truncated, '预喂 hits＝调用方自担完整，宿主不再扫＝false').toBe(false);
    expect(fed.unexpanded, '预喂那一轮宿主没扫＝颗数 0').toBe(0);
  });

  it('写全规则（v0.4）：一律前缀键——⛔ 裸键（单一命中也不产：裸＝把本档解析升成链上全局规则）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/main.djs': '{"cells":[]}' } });
    const { completeFromHits } = await import('../../extension/src/sandboxFiles');
    const written = await completeFromHits({ extensions: {} } as any, 'main.djs', [
      { ctx: 'main.djs', name: 'adder', file: 'root_adder.djs' },
      { ctx: 'sub/ctrl.djs', name: 'adder', file: 'sub/adder.djs' },
      { ctx: 'main.djs', name: 'mux', file: 'lib/mux.djs' },
    ]);
    expect(written.length).toBe(3);
    const meta = metaOf('D:/p/.verilogviz.json');
    expect(meta.bindings['main.djs::adder']).toBe('root_adder.djs');
    expect(meta.bindings['sub/ctrl.djs::adder']).toBe('sub/adder.djs');
    expect(meta.bindings['main.djs::mux']).toBe('lib/mux.djs');   // 单一命中也前缀——文件级作用域（v0.4）
    expect(meta.bindings.adder).toBeUndefined();                  // ⛔ 任何裸键
    expect(meta.bindings.mux).toBeUndefined();
  });

  it('R169：一次「写全配置」只落一次盘（旧形状＝逐条读改写，N 条＝N 次落盘＝N 次 watcher 刷部件清单，中途崩还留半张表）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/main.djs': '{"cells":[]}' } });
    const { completeFromHits } = await import('../../extension/src/sandboxFiles');
    const n = await completeFromHits({ extensions: {} } as any, 'main.djs', [
      { ctx: 'main.djs', name: 'adder', file: 'root_adder.djs' },
      { ctx: 'sub/ctrl.djs', name: 'adder', file: 'sub/adder.djs' },
      { ctx: 'main.djs', name: 'mux', file: 'lib/mux.djs' },
    ]);
    expect(n.length, '三条都该落表').toBe(3);
    const writes = vscode.state.writeCalls.filter((w) => w.path.toLowerCase().includes('.verilogviz.json'));
    expect(writes.length, `落盘次数＝${writes.length}（批量那颗没跑起来＝又回到逐条写）`).toBe(1);
  });

  it('R152 默认绑定权威：未录入实例 ⇒ 红字 + 同名兜底断供（无须 policy）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder a1(); endmodule',
      'D:/p/adder.v': 'module adder; endmodule',                 // 同名旧档：⛔ 再自动兜底
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: [], bindings: {} }),
    } });
    vscode.state.workspace.trusted = false;
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.v'));
    const job2 = [...vscode.state.panels[0].messageLog].reverse().find((m: any) => m.vvh === 'push' && m.op === 'compile');
    expect((job2?.files || []).map((f: any) => f.name)).not.toContain('adder.v');     // 未录＝断供
    expect(vscode.state.errorMessages.some((m: string) => m.includes('未录入绑定配置'))).toBe(true);
  });

  it('R152 受信任工作区：编译自动补齐同名绑定并入闭包', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder a1(); endmodule',
      'D:/p/adder.v': 'module adder; endmodule',
    } });
    vscode.state.workspace.trusted = true;
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.v'));
    const job = [...vscode.state.panels[0].messageLog].reverse().find((m: any) => m.vvh === 'push' && m.op === 'compile');
    expect((job?.files || []).map((f: any) => f.name)).toContain('adder.v');
    expect(String(job?.bindingErrors || [])).not.toContain('[BINDING_MISSING]');
    expect(metaOf('D:/p/.verilogviz.json').bindings['top.v::adder']).toBe('adder.v');
  });

  it('R173：[BINDING_MISSING] 那句先说两壳都在的路，"右键"那颗标清只有 VS Code 有', async () => {
    // 这颗引擎（`shared/compileClosure.ts`）两颗壳共用 ⇒ 它指的那条路必须在**两边都点得到**。
    // 旧句"右键「写全绑定配置」或用「部件绑定」弹窗录制"的前半只有 VS Code 的板上有
    // （现读：`写全绑定` 在 `src/` 只剩一条译文），桌面用户照它找＝找不到东西（§4#30）。
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder a1(); endmodule',
      'D:/p/adder.v': 'module adder; endmodule',
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: [], bindings: {} }),
    } });
    vscode.state.workspace.trusted = false;
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.v'));
    const msg = vscode.state.errorMessages.find((m: string) => m.includes('[BINDING_MISSING]')) || '';
    expect(msg, '宿主没把这句交给画布（上一格的证人响还是这句改坏了？）').toContain('未录入绑定配置');
    expect(msg.slice(0, msg.indexOf('：')), '补救话的第一条必须是两壳都在的那条路（弹窗在共用那份 webview 里）').not.toMatch(/右键/);
    expect(msg, '「部件绑定」弹窗这条没点名＝桌面壳只剩一句"未录入"而没有出路').toContain('部件绑定');
    expect(msg, '右键那颗还在而⛔ 标清归属＝又对桌面用户说谎（摘掉"VS Code"这半句，本格该红）').toMatch(/VS Code[^）]*右键/);
  });

  it('R152 默认绑定权威：录入后同名旧档让位、绑定文件入闭包（⛔ 红字）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder a1(); endmodule',
      'D:/p/adder.v': 'module adder; endmodule',                 // 同名旧档
      'D:/p/alt/adder_impl.v': 'module adder; endmodule',        // 录的正主
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { adder: 'alt/adder_impl.v' } }),
    } });
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.v'));
    const job3 = [...vscode.state.panels[0].messageLog].reverse().find((m: any) => m.vvh === 'push' && m.op === 'compile');
    const names = (job3?.files || []).map((f: any) => f.name);
    expect(names).toContain('alt/adder_impl.v');
    expect(names).not.toContain('adder.v');
    expect(vscode.state.errorMessages.some((m: string) => m.includes('未录入绑定配置'))).toBe(false);
  });

  it('R152 退役底账：filesWebview 模块⛔ 再有实体；watcher 增删 ⇒ 六树刷新总闸汇报无死链', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule', 'D:/p/a.djs': '{"cells":[]}' } });
    let threw = false;
    const ghost = ['../../extension/src/', 'filesWebview'].join('');
    try { await import(/* webpackIgnore: true */ ghost); } catch { threw = true; }
    expect(threw).toBe(true);                                                     // 模块已删（meeting 即回归钉）
    // watcher：新建 .v ⇒ codeFiles 树立刻张榜
    const code = vscode.state.treeProviders['verilogViz.codeFiles'];
    expect((await code.getChildren()).length).toBe(1);
    await new Promise((r) => setTimeout(r, 0));
    await vscode.workspace.fs.writeFile(vscode.Uri.file('D:/p/lib/newblk.v'), new TextEncoder().encode('module newblk; endmodule'));
    await new Promise((r) => setTimeout(r, 0));
    const root2 = (await code.getChildren()) as any[];
    expect(root2.map((n: any) => n.label)).toEqual(['lib', 'top.v']);
    const kids = (await code.getChildren(root2[0])) as any[];
    expect(kids.map((n: any) => n.label)).toEqual(['newblk.v']);
  });

  it('画布「写全配置」按钮：宿主落表＋回执 bindingsWritten，webview 端 ⛔ remount 也⛔ 吞在编辑', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.djs': '{"cells":[{"type":"Subcircuit","celltype":"counter"}]}',
      'D:/p/parts/counter.djs': '{"cells":[]}',
    } });
    const reg = vscode.state.customEditorProviders['verilogViz.doc'];
    const doc = await reg.provider.openCustomDocument(vscode.Uri.file('D:/p/top.djs'));
    const panel = vscode.window.createWebviewPanel('docT', 'x', 1, {});
    await reg.provider.resolveCustomEditor(doc, panel);
    panel.fired[0]({ vvh: 'doc', op: 'ready' });
    await new Promise((r) => setTimeout(r, 0));
    panel.fired[0]({ vvh: 'doc', op: 'completeBindings', docName: 'top.djs', hits: [{ ctx: 'top.djs', name: 'counter', file: 'parts/counter.djs' }] });
    await new Promise((r) => setTimeout(r, 0));
    expect(metaOf('D:/p/.verilogviz.json').bindings).toEqual({ 'top.djs::counter': 'parts/counter.djs' });   // 画布写全＝前缀键（v0.4）
    expect(panel.messageLog.some((m: any) => m.vvh === 'doc' && m.op === 'bindingsWritten')).toBe(true);
    // 回执＝"写完"通知；⛔ 伴随 revert/init 重推（remount 吞编辑那一族被这条路堵死后门）
    expect(panel.messageLog.filter((m: any) => m.op === 'revert' && m.vvh === 'doc')).toHaveLength(0);
  });
});

describe('R152 / M2：`.djs` 部件绑定 ⇒ 转 Verilog 入编译闭包', () => {
  const compilePush = (): any => {
    const p = vscode.state.panels[0];
    return [...(p.messageLog || [])].reverse().find((m: any) => m.vvh === 'push' && m.op === 'compile');
  };
  const wire = (id: string, sId: string, sPort: string, tId: string, tPort: string) =>
    ({ id, isLink: true, bits: 1, source: { id: sId, port: sPort }, target: { id: tId, port: tPort } });
  const AND_PART = JSON.stringify({ cells: [
    { id: 'i1', type: 'Input', net: 'a' }, { id: 'i2', type: 'Input', net: 'b' }, { id: 'o1', type: 'Output', net: 's' },
    { id: 'g', type: 'And' },
    wire('w1', 'i1', 'out', 'g', 'in1'), wire('w2', 'i2', 'out', 'g', 'in2'), wire('w3', 'g', 'out', 'o1', 'in'),
  ] });

  it('.djs 绑定 ⇒ 闭包含合成 module（module/端口齐）+ ⛔ 红字', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder u1(.a(p), .b(q), .s(r)); endmodule',
      'D:/p/parts/adder.djs': AND_PART,
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { adder: 'parts/adder.djs' } }),
    } });
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.v'));
    const job = compilePush();
    const synth = (job?.files || []).find((f: any) => f.name === 'parts/adder.adder.v');
    expect(synth).toBeTruthy();
    expect(synth.content).toContain('module adder');
    expect(synth.content).toContain('input  a');
    expect(synth.content).toContain('output s');
    expect(job.bindingErrors).toBeUndefined();
    expect(vscode.state.errorMessages.some((m: string) => m.includes('未录入绑定配置'))).toBe(false);
  });

  it('.djs 部件含不支持器件 ⇒ 硬报错且⛔ 入闭包（不静默出错误电路）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder u1(); endmodule',
      'D:/p/parts/adder.djs': JSON.stringify({ cells: [
        { id: 'i1', type: 'Input', net: 'a' }, { id: 'o1', type: 'Output', net: 's' }, { id: 'mem', type: 'Memory' },
      ] }),
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { adder: 'parts/adder.djs' } }),
    } });
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.v'));
    const job = compilePush();
    expect((job?.files || []).map((f: any) => f.name)).not.toContain('parts/adder.adder.v');
    expect(vscode.state.errorMessages.some((m: string) => m.includes('Memory'))).toBe(true);
  });

  it('递归：`.djs` 部件的子 Subcircuit 按**部件所在目录**的绑定表再展开', async () => {
    const muxGraph = { cells: [
      { type: 'Input', net: 'sel' }, { type: 'Input', net: 'd' }, { type: 'Output', net: 'o' },
    ] };
    const adderTop = JSON.stringify({ cells: [
      { id: 'i1', type: 'Input', net: 'a' }, { id: 'i2', type: 'Input', net: 'b' }, { id: 'o1', type: 'Output', net: 'y' },
      { id: 'sc', type: 'Subcircuit', celltype: 'mux', subcircuitGraph: muxGraph },
      wire('w1', 'i1', 'out', 'sc', 'sel'), wire('w2', 'i2', 'out', 'sc', 'd'), wire('w3', 'sc', 'o', 'o1', 'in'),
    ] });
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder u1(); endmodule',
      'D:/p/parts/adder.djs': adderTop,
      'D:/p/parts/mux.djs': AND_PART,
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { adder: 'parts/adder.djs' } }),
      'D:/p/parts/.verilogviz.json': JSON.stringify({ bindings: { mux: 'mux.djs' } }),
    } });
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.v'));
    const job = compilePush();
    const names = (job?.files || []).map((f: any) => f.name);
    expect(names).toContain('parts/adder.adder.v');
    expect(names).toContain('parts/mux.mux.v');
    const mux = (job?.files || []).find((f: any) => f.name === 'parts/mux.mux.v');
    expect(mux.content).toContain('module mux');
  });
});

describe('诊断锚点 + 写前校验（2026-10-17 用户五连投诉：报错落部件行；假成功绑定拦下）', () => {
  const compilePush = (): any => {
    const p = vscode.state.panels[0];
    return [...(p.messageLog || [])].reverse().find((m: any) => m.vvh === 'push' && m.op === 'compile');
  };

  it('parseVerilogInstancesWithLines：注释等长掩码 ⛔ 漂移行号；实例名与行号同账', async () => {
    const { parseVerilogInstancesWithLines } = await import('../../extension/src/verilogParseLite');
    const src = [
      '// adder fake();            ← 行注释横跨第 1 行',
      '/* wire not_real(1); */     ← 块注释（换行必须保留）',
      'module top;',
      '  adder a1();',
      'endmodule',
    ].join('\n');
    const hits = parseVerilogInstancesWithLines(src);
    expect(hits.map((h) => h.name)).toEqual(['adder']);
    expect(hits[0].line).toBe(4);   // 实例在源文件第 4 行（前两行被注释占掉但行数原样保留）
  });

  it('closureOf 坏记录 ⇒ bindingAnchors 与 bindingErrors 逐条平行，锚在例化行（⛔ 全糊文件首行）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': [
        'module top;',
        '',
        '  // 注释也来一行，行号必须如实',
        '  counter u1();',
        '  adder  a2();',
        'endmodule',
      ].join('\n'),
      'D:/p/r50_counter.v': 'module r50_counter; endmodule',   // 真机惨案：记录的文件里没有 counter
      'D:/p/lib/adder.v': 'module adder; endmodule',
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { counter: 'r50_counter.v', adder: 'lib/adder.v' } }),
    } });
    await vscode.commands.executeCommand('verilogViz.compileAndShow', vscode.Uri.file('D:/p/top.v'));
    await new Promise((r) => setTimeout(r, 0));
    const job = compilePush();
    expect((job.bindingErrors || []).some((s: string) => s.includes('BINDING_UNRESOLVED_RECORD') && s.includes('r50_counter'))).toBe(true);
    expect((job.bindingErrors || []).some((s: string) => s.includes('定义的是'))).toBe(true);   // 文案补"该文件内定义的是：r50_counter"
    const anchors = job.bindingAnchors;
    expect(Array.isArray(anchors) && anchors.length === job.bindingErrors.length).toBe(true);   // 平行数组硬不变量
    const bad = anchors.find((a: any) => (job.bindingErrors[anchors.indexOf(a)] || '').includes('BINDING_UNRESOLVED_RECORD'));
    expect(bad.file).toBe('top.v');
    expect(bad.line).toBe(4);       // counter 例化行（不是入口文件首行）
  });

  it('弹窗写前校验：在册 .v 没这个模块 ⇒ 拒落表 + 错误点名（R157⑥ 面板 saveError 迁成 showErrorMessage）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; counter c1(); endmodule',
      'D:/p/r50_counter.v': 'module r50_counter; endmodule',   // ⛔ 不含 counter——真机惨案形状（在册可选，语义注定死）
    } });
    await vscode.commands.executeCommand('verilogViz.bindParts', vscode.Uri.file('D:/p/top.v'));
    const qp = vscode.state.quickPicks[0];
    qp.activeItems = [qp.items.find((i: any) => i.label === 'counter')];
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    qp.activeItems = [qp.items.find((i: any) => i.label === 'r50_counter.v')];
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    expect(vscode.state.errorMessages.join('')).toContain('r50_counter');
    expect(vscode.state.files.get(vscode.Uri.file('D:/p/.verilogviz.json').path.toLowerCase())).toBeUndefined();   // ⛔ 半吊子记录进表
  });

  it('弹窗写前校验：清单 stale（部件被删）同样拒落；文件回来的正常保存照写', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/main.djs': '{"cells":[{"type":"Subcircuit","celltype":"counter"}]}',
      'D:/p/parts/adder.djs': '{"cells":[]}',
    } });
    await vscode.commands.executeCommand('verilogViz.bindParts', vscode.Uri.file('D:/p/main.djs'));
    const qp = vscode.state.quickPicks[0];
    qp.activeItems = [qp.items.find((i: any) => i.label === 'counter')];
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    // 弹窗开着时部件被删（清单未刷＝stale）——校验必须拦下注定解不到的记录；拦后**留在二级清单**可改选
    await vscode.workspace.fs.delete(vscode.Uri.file('D:/p/parts/adder.djs'));
    qp.activeItems = [qp.items.find((i: any) => i.label === 'parts/adder.djs')];
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    expect(vscode.state.errorMessages.join('')).toContain('部件文件不存在');
    expect(vscode.state.files.get(vscode.Uri.file('D:/p/.verilogviz.json').path.toLowerCase())).toBeUndefined();
    // 正常路径回归：文件回来 ⇒ 照写（校验不该拦合格记录）——还在同一颗二级清单里，直接再选一次
    await vscode.workspace.fs.writeFile(vscode.Uri.file('D:/p/parts/adder.djs'), new TextEncoder().encode('{"cells":[]}'));
    qp.activeItems = [qp.items.find((i: any) => i.label === 'parts/adder.djs')];
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    const meta = JSON.parse(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/.verilogviz.json').path.toLowerCase())!));
    expect(meta.bindings['main.djs::counter']).toBe('parts/adder.djs');   // R158 前缀键
  });
});

describe('文件系统批次B（2026-10-17 审查后落）：G1 三路共源 + C9/C10/C11/D7 + F 族拖拽 + H1 角标', () => {
  const readMetaFile = (p: string) => {
    const b = vscode.state.files.get(vscode.Uri.file(p).path.toLowerCase());
    return b ? JSON.parse(new TextDecoder().decode(b)) : undefined;
  };
  const treeViewRec = (id: string): any => vscode.state.treeViews.find((t: any) => t.id === id);
  const SANDBOX_MIME = 'application/vnd.code.tree.verilogviz.sandboxfiles';

  it('G1 文件路（审查缺陷 #4）：跨目录表层的 `../` 引用随「移动到」随迁（旧实现只扫祖先链必漏）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: ['fsm.djs'], bindings: { fsm: 'fsm.djs' } }),
      'D:/p/lib/.verilogviz.json': JSON.stringify({ bindings: { fsm: '../fsm.djs' } }),   // lib 表不在 fsm 的祖先链上
      'D:/p/fsm.djs': '{"cells":[]}',
      'D:/p/gates/.keep': '',
    } });
    vscode.state.quickPickResult = { label: 'gates', dir: { rel: 'gates', uri: vscode.Uri.file('D:/p/gates') } };
    await vscode.commands.executeCommand('verilogViz.moveTo', vscode.Uri.file('D:/p/fsm.djs'));
    expect(has('D:/p/gates/fsm.djs')).toBe(true);
    const root = readMetaFile('D:/p/.verilogviz.json');
    expect(root.circuits).toEqual(['gates/fsm.djs']);
    expect(root.bindings).toEqual({ fsm: 'gates/fsm.djs' });
    // 旧实现漏的正是这条：lib 表的 `../fsm.djs` 随迁成 `../gates/fsm.djs`
    expect(readMetaFile('D:/p/lib/.verilogviz.json').bindings).toEqual({ fsm: '../gates/fsm.djs' });
  });

  it('G1 目录路（D5/X3）：目录改名 ⇒ 全表层前缀族群随迁；随盘搬走的表⛔ 二次改写', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: ['parts/counter.djs'], bindings: { counter: 'parts/counter.djs', outside: 'other.djs' } }),
      'D:/p/parts/.verilogviz.json': JSON.stringify({ bindings: { a: 'counter.djs', up: '../main.djs' } }),
      'D:/p/parts/counter.djs': '{"cells":[]}',
      'D:/p/main.djs': '{"cells":[]}',
      'D:/p/other.djs': '{"cells":[]}',
    } });
    vscode.state.inputBoxResult = 'gates';
    await vscode.commands.executeCommand('verilogViz.renameFile', vscode.Uri.file('D:/p/parts'));
    expect(has('D:/p/gates/counter.djs')).toBe(true);
    const root = readMetaFile('D:/p/.verilogviz.json');
    expect(root.circuits).toEqual(['gates/counter.djs']);
    expect(root.bindings).toEqual({ counter: 'gates/counter.djs', outside: 'other.djs' });
    // 随盘搬走的表内容原样（相对书写天然仍正确；⛔ 被 G1 二次改写丢协议头/私货）
    expect(readMetaFile('D:/p/gates/.verilogviz.json').bindings).toEqual({ a: 'counter.djs', up: '../main.djs' });
  });

  it('G1 目录路（D4）：删目录 ⇒ 前缀族群的值/根表 circuits 全清（⛔ 悬空引用）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: ['parts/counter.djs'], bindings: { counter: 'parts/counter.djs', other: 'main.djs' } }),
      'D:/p/parts/counter.djs': '{"cells":[]}',
      'D:/p/main.djs': '{"cells":[]}',
    } });
    vscode.state.modalChoice = '删除';
    await vscode.commands.executeCommand('verilogViz.deleteFile', vscode.Uri.file('D:/p/parts'));
    const root = readMetaFile('D:/p/.verilogviz.json');
    expect(root.circuits).toEqual([]);
    expect(root.bindings).toEqual({ other: 'main.djs' });
  });

  it('R160 问题X：Explorer 的 F2 改名走 workbench 原生编辑 ⇒ onDidRenameFiles 监听补 G1 账（真机实锤：adder.v→adder2.v 根表⛔ 迁）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: [], bindings: { 'top.v::adder': 'adder.v' } }),
      'D:/p/adder.v': 'module adder(input a, input b, output y); endmodule',
      'D:/p/top.v': 'module top; adder u(.a(1), .b(2), .y(w)); endmodule',
    } });
    // 模拟 workbench：盘上搬家已做完，fire 原生改名事件
    const w = vscode.workspace as any;
    if (w.fs.move) await w.fs.move(vscode.Uri.file('D:/p/adder.v'), vscode.Uri.file('D:/p/adder2.v'));
    else { await w.fs.writeFile(vscode.Uri.file('D:/p/adder2.v'), new TextEncoder().encode('module adder(input a, input b, output y); endmodule')); await w.fs.delete(vscode.Uri.file('D:/p/adder.v')); }
    for (const fn of [...vscode.state.renameListeners]) {
      await fn({ files: [{ oldUri: vscode.Uri.file('D:/p/adder.v'), newUri: vscode.Uri.file('D:/p/adder2.v') }] });
    }
    expect(readMetaFile('D:/p/.verilogviz.json').bindings).toEqual({ 'top.v::adder': 'adder2.v' });
  });

  it('R160 问题X：Explorer 的 Del 删除 ⇒ onDidDeleteFiles 监听随清（⛔ 悬空绑定）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: [], bindings: { 'top.v::adder': 'adder.v', 'top.v::mux': 'mux.v' } }),
      'D:/p/adder.v': 'module adder; endmodule',
      'D:/p/mux.v': 'module mux; endmodule',
    } });
    const w = vscode.workspace as any;
    await w.fs.delete(vscode.Uri.file('D:/p/adder.v'));
    for (const fn of [...vscode.state.deleteFileListeners]) {
      await fn({ files: [vscode.Uri.file('D:/p/adder.v')] });
    }
    expect(readMetaFile('D:/p/.verilogviz.json').bindings).toEqual({ 'top.v::mux': 'mux.v' });
  });

  it('moveToFile 防自环与原地 no-op：目录⛔ 进自己子树；同目录"移动"⛔ 白跑 (n) 顺延', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/parts/counter.djs': '{"cells":[]}',
      'D:/p/parts/sub/inner.djs': '{"cells":[]}',
    } });
    // 自环：parts → parts/sub
    vscode.state.quickPickResult = { label: 'parts/sub', dir: { rel: 'parts/sub', uri: vscode.Uri.file('D:/p/parts/sub') } };
    await vscode.commands.executeCommand('verilogViz.moveTo', vscode.Uri.file('D:/p/parts'));
    expect(vscode.state.errorMessages.some((m: string) => m.includes('子目录'))).toBe(true);
    expect(has('D:/p/parts/counter.djs')).toBe(true);
    // 原地：counter.djs → parts（它已在的目录）
    vscode.state.quickPickResult = { label: 'parts', dir: { rel: 'parts', uri: vscode.Uri.file('D:/p/parts') } };
    await vscode.commands.executeCommand('verilogViz.moveTo', vscode.Uri.file('D:/p/parts/counter.djs'));
    expect(has('D:/p/parts/counter.djs')).toBe(true);
    expect(has('D:/p/parts/counter (2).djs')).toBe(false);
  });

  it('G7（审查缺陷 #2）：重命名输入 `../../evil.djs` 消毒成工程内名字，⛔ 改名出根', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/fsm.djs': '{"cells":[]}' } });
    vscode.state.inputBoxResult = '../../evil.djs';
    await vscode.commands.executeCommand('verilogViz.renameFile', vscode.Uri.file('D:/p/fsm.djs'));
    expect(has('D:/p/evil.djs')).toBe(true);
    expect(has('D:/p/fsm.djs')).toBe(false);
    expect(has('D:/evil.djs')).toBe(false);
  });

  it('G7（审查缺陷 #3）：新建 Verilog 输入 `../../evil/top` 段消毒后落工程内，⛔ 逃出根', async () => {
    await boot({ folders: ['D:/p'] });
    vscode.state.inputBoxResult = '../../evil/top';
    await vscode.commands.executeCommand('verilogViz.newVerilogFile');
    expect(has('D:/p/evil/top.v')).toBe(true);
    expect(has('D:/evil/top.v')).toBe(false);
  });

  it('C9/C10/C11/D7：三颗新命令 × 两树 × 文件/目录 = 12 条菜单在册；两树的拖拽控制器挂上（域 MIME 圈死）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/main.djs': '{"cells":[]}' } });
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/package.json'), 'utf8'));
    const menus = manifest.contributes.menus['view/item/context'];
    const want = (cmd: string, view: string, item: string) =>
      menus.some((m: any) => m.command === cmd && m.when === `view == verilogViz.${view} && viewItem == ${item}`);
    for (const cmd of ['verilogViz.moveTo', 'verilogViz.copyPath', 'verilogViz.revealInOS']) {
      expect(want(cmd, 'codeFiles', 'codeFile')).toBe(true);
      expect(want(cmd, 'codeFiles', 'codeDir')).toBe(true);
      expect(want(cmd, 'sandboxFiles', 'sandboxFile')).toBe(true);
      expect(want(cmd, 'sandboxFiles', 'sandboxDir')).toBe(true);
    }
    expect((treeViewRec('verilogViz.codeFiles').dragAndDrop as any).dropMimeTypes)
      .toEqual(['application/vnd.code.tree.verilogviz.codefiles']);
    expect((treeViewRec('verilogViz.sandboxFiles').dragAndDrop as any).dropMimeTypes).toEqual([SANDBOX_MIME]);
  });

  it('C10/C11：复制路径＝绝对路径进剪贴板（告示带根相对）；在磁盘显示照递 uri 不炸', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/main.djs': '{"cells":[]}' } });
    await vscode.commands.executeCommand('verilogViz.copyPath', vscode.Uri.file('D:/p/main.djs'));
    expect(vscode.state.clipboard.replace(/\\/g, '/').toLowerCase()).toBe('d:/p/main.djs');
    expect(vscode.state.infoMessages.some((m: string) => m.includes('main.djs'))).toBe(true);
    await vscode.commands.executeCommand('verilogViz.revealInOS', vscode.Uri.file('D:/p/main.djs'));   // ⛔ 炸＝断言败
  });

  it('F1/F3/G3：树内拖入目录——多选移动、域外拦下、绑定随迁、bindingsChanged 广播', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { main: 'main.djs' } }),
      'D:/p/main.djs': '{"cells":[]}',
      'D:/p/lib/top.v': 'module top; endmodule',
      'D:/p/parts/.keep': '',
    } });
    const { registerWebviewSink } = await import('../../extension/src/dispatch');
    const pushes: any[] = [];
    registerWebviewSink({ postMessage: (m: any) => { pushes.push(m); return Promise.resolve(true); } } as any);
    const drop: any = treeViewRec('verilogViz.sandboxFiles').dragAndDrop;
    const dt: any = { get: (m: string) => (m === SANDBOX_MIME ? { value: [vscode.Uri.file('D:/p/main.djs'), vscode.Uri.file('D:/p/lib/top.v')] } : undefined) };
    await drop.handleDrop({ resourceUri: vscode.Uri.file('D:/p/parts') } as any, dt);
    expect(has('D:/p/parts/main.djs')).toBe(true);
    expect(has('D:/p/main.djs')).toBe(false);
    expect(readMetaFile('D:/p/.verilogviz.json').bindings).toEqual({ main: 'parts/main.djs' });   // G1 随迁
    expect(pushes.some((m) => m.op === 'bindingsChanged')).toBe(true);                            // G3 广播
    expect(vscode.state.infoMessages.some((m: string) => m.includes('已移动 1 项') && m.includes('1 个非本域'))).toBe(true);
  });

  it('F4：OS 拖入——DataTransferFile 读字节落盘、(n) 去重；域外文件当面跳过', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/parts/x.djs': '{"cells":[]}',
      'D:/p/parts/new.djs': '{"cells":[]}',   // 占位 ⇒ 拖入的 new.djs 顺延 (2)
    } });
    const drop: any = treeViewRec('verilogViz.sandboxFiles').dragAndDrop;
    const bytes = new TextEncoder().encode('{"cells":[]}');
    const item = (name: string) => ({ file: { name, data: async () => bytes.buffer } });
    const dt: any = {
      get: (_m: string) => undefined,            // 树内 MIME 不在 ⇒ 走 OS 文件路（真 DataTransfer 两路都有）
      [Symbol.iterator]: function* () {
        yield ['application/octet-stream', item('new.djs')];
        yield ['application/octet-stream', item('readme.txt')];   // 域外 ⇒ skipped
      },
    };
    await drop.handleDrop({ resourceUri: vscode.Uri.file('D:/p/parts') } as any, dt);
    expect(has('D:/p/parts/new (2).djs')).toBe(true);
    expect(vscode.state.infoMessages.some((m: string) => m.includes('已拖入 1 个文件') && m.includes('1 个非本域文件已跳过'))).toBe(true);
  });

  it('H1（Q4）：circuits 名单里的 .djs 在沙盒树标 circuit=true 并挂 circuit-board 图标；名单外不挂', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: ['main.djs'], bindings: {} }),
      'D:/p/main.djs': '{"cells":[]}',
      'D:/p/part.djs': '{"cells":[]}',
    } });
    const sandbox = vscode.state.treeProviders['verilogViz.sandboxFiles'];
    const nodes = await sandbox.getChildren();
    const main = nodes.find((n: any) => n.label === 'main.djs');
    const part = nodes.find((n: any) => n.label === 'part.djs');
    expect(main.circuit).toBe(true);
    expect(part.circuit).toBeUndefined();
    const item = sandbox.getTreeItem(main);
    expect((item as any).iconPath?.id).toBe('circuit-board');
  });
});

describe('统一调用层（toolRegistry 批次一）：单执行器 + 闸序 + API 文档生成', () => {
  const readMetaFile = (p: string) => {
    const b = vscode.state.files.get(vscode.Uri.file(p).path.toLowerCase());
    return b ? JSON.parse(new TextDecoder().decode(b)) : undefined;
  };

  it('registry∧契约 一一对齐（孤儿双查，按族）：fs/bindings/circuits/res/compile/sys 六族双侧全在账', async () => {
    await boot({ folders: ['D:/p'] });
    const { listTools } = await import('../../extension/src/toolRegistry');
    const contract = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/api/vv-api.defaults.json'), 'utf8'));
    const regIds = listTools().map((t: any) => t.id);
    for (const id of regIds) expect(contract.tools[id], `registry 独苗（契约缺账）: ${id}`).toBeTruthy();
    for (const fam of ['fs.', 'bindings.', 'circuits.', 'compile.', 'res.', 'sys.']) {
      const ct = Object.keys(contract.tools).filter((k) => k.startsWith(fam)).sort();
      const rg = regIds.filter((k: string) => k.startsWith(fam)).sort();
      expect(rg, `契约族 ${fam} 有未注册孤儿`).toEqual(ct);
    }
    // R161 批次六收口：compile. 族五颗**全真身**（audit/closure/hierarchy 读 + compileAndShow/completeBindings 写）——
    //   当年"RPC 兼容面挂账不注册"的旧裁量已把欠账清光（sys.selfCheck pending 归零），
    //   名册＋读写分池双断言：读写⛔ 混进只读池。
    expect(regIds.filter((k: string) => k.startsWith('compile.')).sort())
      .toEqual(['compile.auditBindings', 'compile.closure', 'compile.compileAndShow', 'compile.completeBindings', 'compile.hierarchy']);
    for (const id of ['compile.auditBindings', 'compile.closure', 'compile.hierarchy']) {
      expect(contract.tools[id].perm).toBe('read');
      expect(contract.tools[id].sideEffects).toBe('none');
    }
    expect(contract.tools['compile.compileAndShow'].sideEffects).toBe('process');
    expect(contract.tools['compile.completeBindings'].sideEffects).toBe('config-write');
  });

  // R257／深度检查 API 层：`在册⛔ 可达` 的**面**那一维（R256 给桌面 match 补了名册尺，这里补扩展壳的）。
  // 分工（⛔ 与上面那颗「孤儿双查·按族」混成两份同判据）：那颗按**六族名册**问 registry ⇔ 契约，`host.`／`project.`
  // 两族⛔ 在它的名单里；这颗按**契约自己声明的 `surfaces`** 问"开给人/agent 走工具面的每一颗，扩展壳注册表必有一体"
  // ——这正是 R256 那颗桌面病的扩展壳形状：目录卡说得出可用，执行器闸①却回 `NOT_REGISTERED`。
  it('契约 surfaces 带 ui/mcp 的每一颗＝扩展壳注册表必有一体（面那一维；族名单⛔ 顶替 surfaces）', async () => {
    await boot({ folders: ['D:/p'] });
    const { listTools } = await import('../../extension/src/toolRegistry');
    const registered = listTools().map((t: any) => t.id);
    expect(registered.length, '注册表现读颗数掉了＝这把尺瞎了（不是"没问题"）').toBeGreaterThanOrEqual(24);
    const contract = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/api/vv-api.defaults.json'), 'utf8')) as
      { tools: Record<string, { surfaces?: string[] }> };
    const wantToolFace = Object.keys(contract.tools)
      .filter((id) => (contract.tools[id].surfaces ?? []).some((s) => s === 'ui' || s === 'mcp')).sort();
    expect(wantToolFace.length, '契约里 ui/mcp 面数到 0 颗＝`surfaces` 换了形状（同改这里，⛔ 让这颗空转）').toBeGreaterThan(20);
    const offRegistry = wantToolFace.filter((id) => !registered.includes(id));
    expect(offRegistry, `契约开 ui/mcp 面而扩展壳⛔ 登记（agent／画布按目录打过来就是 NOT_REGISTERED）：${offRegistry.join(', ')}`).toEqual([]);
  });

  it('闸① not-registered：未登记 id 拒（[API_NOT_REGISTERED] 机读码）', async () => {
    await boot({ folders: ['D:/p'] });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    await expect(executeTool(ctx(PROD) as never, CALLER_UI, 'fs.nope', {})).rejects.toThrow(/\[API_NOT_REGISTERED\]/); // v2hint闸①
    expect(((await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.nope', {}).catch((e: any) => e)) as any).hint).toContain('sys.listTools');
  });

  it('sys.readAudit 的 date 实参归一：交 20261017（上一版 schema 就教这么写）也读到当天那颗连字符档——⛔ 把调用方的笔误伪装成"今天没人调用过"', async () => {
    const day = auditDay();            // apiAudit.flushAudit 落盘用的就是这颗串
    await boot({ folders: ['D:/a17'], seed: {
      [`D:/a17/.vv/audit/trace-${day}.jsonl`]: '{"verdict":"auto","tool":"fs.copyPath"}\n{"verdict":"error","tool":"fs.delete"}\n',
    } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    // RT-08⑤ 封签迁移隔离：首枪审计读触发存量补签＋audit.seal 账行落缓冲（迁移本体有 auditMacChain 专格）——
    // 本格判的是「date 归一」不是迁移：先打一枪催迁移再清场（标记档已落⇒不再重迁，⛔ 拿迁移账行当证人）。
    await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.readAudit', { date: day });
    (await import('../../extension/src/apiAudit')).__resetAuditForTest();
    const hyphen = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.readAudit', { date: day }) as any;
    expect(hyphen.exists).toBe(true);
    expect(hyphen.lines.length).toBe(2);
    // 成对判据（⛔ 只判"归一后读得到"）：两种写法必须交回**同一份**读数
    const bare = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.readAudit', { date: day.replace(/-/g, '') }) as any;
    // 缓冲合并（2026-11-08）后：两次连读之间第一枪自己的审计行也进第二枪的结果（时间敏感＝
    // 桌面同步落盘旧来同形）。成对判的是「日归一」⇒ 剥掉两枪间自产的 sys.readAudit 行再比。
    const stripSelf = (r: any) => {
      const lines = (r.lines as any[]).filter((l) => l.ref !== 'sys.readAudit');
      return { ...r, total: lines.length, lines };
    };
    expect(stripSelf(bare)).toEqual(stripSelf(hyphen));
  });

  it('X18 两半接得上：collectLegacyItems 交出去的身份，宿主按**同一颗 key** 连到落盘名（⛔ 只判两半各自绿）', async () => {
    // 上面两颗臂各测一半：U 层测"收得出身份"，X 层测"宿主会落表"——那颗手搓的 items 从没经过
    // 前端，所以两半的**接缝**（key 的拼法、role 的字面值、bindings 的值到底是 id 还是名字）
    // ⓐ 没人测。这一颗把前端真收出来的那批直接喂宿主：接缝漂了必须在这里红。
    // （发现方式＝台架 M4：把前端退回只交 {name,content}，只有 U 臂红、X 臂照旧绿。）
    const m = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
      setItem: (k: string, v: string) => m.set(k, v),
      removeItem: (k: string) => m.delete(k),
    };
    try {
      m.set('verilog-viz-sandbox-files', JSON.stringify({
        pa: { id: 'pa', name: 'parts/adder', graphJson: '{"cells":[1]}', role: 'part', updatedAt: 1 },
        pf: { id: 'pf', name: 'parts/full_adder', graphJson: '{"cells":[2]}', role: 'part', updatedAt: 2 },
        top: { id: 'top', name: 'ctrl', graphJson: '{"cells":[3]}', updatedAt: 3, partBindings: { adder: 'pa' } },
      }));
      const { collectLegacyItems } = await import('../../src/canvas/legacyMigration');
      const items = collectLegacyItems();
      expect(items.map((i) => i.name)).toEqual(['parts/adder.djs', 'parts/full_adder.djs', 'ctrl.djs']);

      await boot({ folders: ['D:/p2'] });
      vscode.state.modalChoice = '允许';
      const res = await rpc(vscode.state.panels[0], 'importLegacyData', { items });
      expect(res.ok).toBe(true);
      const readText = (abs: string) => new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file(abs).path.toLowerCase())!);
      const partsTable = JSON.parse(readText('D:/p2/parts/.verilogviz.json'));
      expect(partsTable.bindings).toEqual({ adder: 'adder.djs', full_adder: 'full_adder.djs' });
      const rootTable = JSON.parse(readText('D:/p2/.verilogviz.json'));
      // ctrl.djs 那条"我要用 parts/adder"跨档连到了那颗部件的**落盘名**——接缝的两端都是真的（v0.4＝文档级前缀键）
      expect(rootTable.bindings['ctrl.djs::adder']).toBe('parts/adder.djs');
    } finally {
      delete (globalThis as any).localStorage;
    }
  });

  it('闸② surface-denied：mcp 面全局关（surfacesGlobal.mcp=false）→ agent 现阶段进不来', async () => {
    // R496 勘误：此前这格红得住靠的是载体 fs.copyPath 的**工具面半边**（ui-only→mcp 拒），而默认账
    // surfacesGlobal.mcp 早放开＝true——标题说的总开关半边其实从没测到。R496 两颗升 mcp 面后空转当场
    // 现形＝补上 .vv/api.json 种子把 mcp 总闸真关掉；工具面半边的 mcp 拒单证人＝语料 surface.compile.auditBindings 案。
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/main.djs': '{"cells":[]}',
      'D:/p/.vv/api.json': JSON.stringify({ surfacesGlobal: { mcp: false } }),
    } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    await expect(executeTool(ctx(PROD) as never, { surface: 'mcp', subject: 'mcp:agent', interactive: false }, 'fs.copyPath', { uri: 'D:/p/main.djs' }))
      .rejects.toThrow(/\[API_SURFACE_DENIED\]/);
    // v2hint闸②：闸拒必带"下一步"（v2 硬要求）
    expect(((await executeTool(ctx(PROD) as never, { surface: 'mcp', subject: 'mcp:agent', interactive: false } as any, 'fs.copyPath', { uri: 'D:/p/main.djs' }).catch((e: any) => e)) as any).hint).toContain('sys.describeTool');
  });

  it('闸③ not-granted：.vv/api.grants.json 绑空白名单 subject → 拒（fail-closed）；ui 未绑不受闸', async () => {
    await boot({ folders: ['D:/g'], seed: {
      'D:/g/.vv/api.grants.json': JSON.stringify({ subjects: { agent: 'empty' }, profiles: { empty: [] } }),
      'D:/g/main.djs': '{"cells":[]}',
    } });
    await new Promise((r) => setTimeout(r, 5));          // grants 是 activate 异步一次性载入
    const { executeTool } = await import('../../extension/src/toolRegistry');
    await expect(executeTool(ctx(PROD) as never, { surface: 'ui', subject: 'agent', interactive: false }, 'fs.copyPath', { uri: 'D:/g/main.djs' }))
      .rejects.toThrow(/\[API_NOT_GRANTED\]/);
    expect(((await executeTool(ctx(PROD) as never, { surface: 'ui', subject: 'agent', interactive: false } as any, 'fs.copyPath', { uri: 'D:/g/main.djs' }).catch((e: any) => e)) as any).hint).toContain('sys.selfCheck');   // v2hint闸③
    await expect(executeTool(ctx(PROD) as never, { surface: 'ui', subject: 'ui', interactive: true }, 'fs.copyPath', { uri: 'D:/g/main.djs' })).resolves.toBeTruthy();
  });

  it('闸④ HITL：requiresApproval(fs.delete) 非交互 → 弹审批；拒绝=[API_NOT_APPROVED] ⛔ 动盘，批准=真删+绑定随清', async () => {
    // 2026-11-04 松绑迁移：fs.delete 静态强制审批摘除——工程内删除免弹的前提是快照兜底。
    // 本格改钉降级面：档在盘而快照收不动（二进制）＝降级为仍需确认，闸④ 同一脸（非交互＝弹审批）。
    // （E20 后缺源＝NOT_FOUND 先响——降级支的夹具必须在盘而读不动，桌面 L1970→L1977 同序）
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { main: 'main.djs' } }),
    } });
    vscode.state.files.set('/d:/p/main.djs', new Uint8Array([0x50, 0x4b, 0x00, 0x07, 0x68]));   // 带 NUL＝二进制判据命中＝快照收不动
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const agent = { surface: 'ui' as const, subject: 'agent', interactive: false };
    vscode.state.modalChoice = undefined;
    await expect(executeTool(ctx(PROD) as never, agent, 'fs.delete', { uri: 'D:/p/main.djs' })).rejects.toThrow(/\[API_NOT_APPROVED\]/); // v2hint闸④
    { const e4: any = await executeTool(ctx(PROD) as never, agent, 'fs.delete', { uri: 'D:/p/main.djs' }).catch((x: any) => x); expect(String(e4.hint)).toContain('sys.readAudit'); }
    expect(readMetaFile('D:/p/.verilogviz.json').bindings).toEqual({ main: 'main.djs' });   // ⛔ 未批准不得动账
    vscode.state.modalChoice = '允许';
    await executeTool(ctx(PROD) as never, agent, 'fs.delete', { uri: 'D:/p/main.djs' });
    expect(readMetaFile('D:/p/.verilogviz.json').bindings).toEqual({});   // 批准＝真删＋绑定随清
  });

  it('闸④ HITL·R491 §8.4-3：fs.writeTextFile 审批卡带「查看改动」——vscode.diff 两拍流（先看后点头）＋惰性（不点不算）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule\n' } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const agent = { surface: 'ui' as const, subject: 'agent', interactive: false };
    // 两拍答案（modalQueue 逐拍消费）：第一拍「查看改动」＝摊 vscode.diff；第二拍「允许」＝放行落盘
    vscode.state.modalQueue = ['查看改动', '允许'];
    await executeTool(ctx(PROD) as never, agent, 'fs.writeTextFile', { uri: 'top.v', content: 'module top2; endmodule\n' });
    // 钮组：写卡带「允许」＋「查看改动」（diffPreview 钩子在 ⇒ 钮在场；⛔ 旧两钮脸照旧给别的工具）
    expect(vscode.state.warnItems[0]).toContain('允许');
    expect(vscode.state.warnItems[0]).toContain('查看改动');
    // 两拍流中间证据：vscode.diff 叫了一枪、标题带目标名；左右两颗无标题档＝盘上现文→新文（左先右后）
    expect(vscode.state.diffCalls.length).toBe(1);
    expect(vscode.state.diffCalls[0].title).toContain('top.v');
    expect(vscode.state.openedContents.slice(-2)).toEqual(['module top; endmodule\n', 'module top2; endmodule\n']);
    // 第二拍点头＝真落盘（回退网照留版，那是 handler 的事——这里只证「看了不拦点头」）
    expect(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/top.v').path.toLowerCase())!)).toBe('module top2; endmodule\n');
    const reviewPushes = vscode.state.panels[0].messageLog.filter((m: any) => m.vvh === 'push' && m.op === 'writeReview');
    expect(reviewPushes).toHaveLength(1);
    expect(reviewPushes[0].event).toMatchObject({ tool: 'fs.writeTextFile', rel: 'top.v', old: 'module top; endmodule\n', new: 'module top2; endmodule\n' });
    // 惰性反钉：不点「查看改动」的那枪（直接允许）——原生 diff 一次不算、档一颗不摊；写后审阅面另走静默广播。
    const before = { diffs: vscode.state.diffCalls.length, opened: vscode.state.openedContents.length };
    vscode.state.modalChoice = '允许';
    await executeTool(ctx(PROD) as never, agent, 'fs.writeTextFile', { uri: 'fresh.v', content: 'module f; endmodule\n' });
    expect(vscode.state.diffCalls.length).toBe(before.diffs);
    expect(vscode.state.openedContents.length).toBe(before.opened);
  });

  it('闸④ HITL·R494（R491 §7 遗）：fs.appendTextFile 审批卡带「查看改动」——合并预览（右档＝盘上现文＋追加段）＋两拍流', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule\n' } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const agent = { surface: 'ui' as const, subject: 'agent', interactive: false };
    vscode.state.modalQueue = ['查看改动', '允许'];
    await executeTool(ctx(PROD) as never, agent, 'fs.appendTextFile', { uri: 'top.v', content: '// tail\n' });
    // 钮组：追加卡同款带「允许」＋「查看改动」（diffPreview 钩子在 ⇒ 钮在场）
    expect(vscode.state.warnItems[0]).toContain('允许');
    expect(vscode.state.warnItems[0]).toContain('查看改动');
    // 合并预览：左＝盘上现文、右＝现文＋追加段（appendSourceText 读旧→拼接→覆写的同款算式）
    expect(vscode.state.diffCalls.length).toBe(1);
    expect(vscode.state.diffCalls[0].title).toContain('top.v');
    expect(vscode.state.openedContents.slice(-2)).toEqual(['module top; endmodule\n', 'module top; endmodule\n// tail\n']);
    // 第二拍点头＝真追加（既有内容一字不动、追加段接尾）
    expect(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/top.v').path.toLowerCase())!)).toBe('module top; endmodule\n// tail\n');
  });

  it('R586 扩展写后审阅面：UI 覆写经既有工具事件广播，卡面键用真实回包 uri', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule\n' } });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const out: any = await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.writeTextFile', { uri: 'top.v', content: 'module top2; endmodule\n' });
    const pushes = vscode.state.panels[0].messageLog.filter((m: any) => m.vvh === 'push' && m.op === 'writeReview');
    expect(pushes).toHaveLength(1);
    expect(pushes[0].event).toEqual({
      traceId: expect.stringMatching(/^[0-9a-f]{8}$/), tool: 'fs.writeTextFile', rel: 'top.v', uri: out.uri,
      old: 'module top; endmodule\n', new: 'module top2; endmodule\n',
    });
    expect(vscode.state.warnItems).toEqual([]);
    expect(vscode.state.diffCalls).toEqual([]);
  });

  it('R586 扩展写后审阅面：append 的 new 是完整合并文，不是追加片段', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule\n' } });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.appendTextFile', { uri: 'top.v', content: '// tail\n' });
    const pushes = vscode.state.panels[0].messageLog.filter((m: any) => m.vvh === 'push' && m.op === 'writeReview');
    expect(pushes).toHaveLength(1);
    expect(pushes[0].event).toMatchObject({
      tool: 'fs.appendTextFile', rel: 'top.v', uri: 'D:/p/top.v',
      old: 'module top; endmodule\n', new: 'module top; endmodule\n// tail\n',
    });
  });

  it('R586 扩展写后审阅面：restoreSnapshot 用回包 path 与槽内容，旧文取当前盘', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.djs': 'B0' } });
    const { writeWithSnapshotFs } = await import('../../extension/src/snapshots');
    await writeWithSnapshotFs(vscode.Uri.file('D:/p/top.djs'), new TextEncoder().encode('B1'));
    const { executeTool } = await import('../../extension/src/toolRegistry');
    vscode.state.modalChoice = '允许';
    const out: any = await executeTool(ctx(PROD) as never, { surface: 'rpc', subject: 'ui', interactive: true }, 'host.restoreSnapshot', { path: 'top.djs', seq: 1 });
    const pushes = vscode.state.panels[0].messageLog.filter((m: any) => m.vvh === 'push' && m.op === 'writeReview');
    expect(out.path).toBe('top.djs');
    expect(pushes).toHaveLength(1);
    expect(pushes[0].event).toMatchObject({
      tool: 'host.restoreSnapshot', rel: out.path, uri: 'D:/p/top.djs', old: 'B1', new: 'B0',
    });
    expect(vscode.state.warnItems).toHaveLength(1);
    expect(vscode.state.diffCalls).toEqual([]);
  });

  it('R586 扩展写后审阅面：审批等待期间发生的真改动必须进旧文（批准后重算）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'before\n' } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const original = vscode.window.showWarningMessage;
    (vscode.window as any).showWarningMessage = () => {
      vscode.state.files.set(vscode.Uri.file('D:/p/top.v').path.toLowerCase(), new TextEncoder().encode('changed while waiting\n'));
      return Promise.resolve('允许');
    };
    try {
      await executeTool(ctx(PROD) as never, { surface: 'ui', subject: 'agent', interactive: false }, 'fs.writeTextFile', { uri: 'top.v', content: 'after\n' });
    } finally {
      (vscode.window as any).showWarningMessage = original;
    }
    const pushes = vscode.state.panels[0].messageLog.filter((m: any) => m.vvh === 'push' && m.op === 'writeReview');
    expect(pushes).toHaveLength(1);
    expect(pushes[0].event).toMatchObject({ old: 'changed while waiting\n', new: 'after\n' });
  });

  it('R586 扩展写后审阅面：拒绝、新建与原地重写不产卡；预览异常不改写已批准写入', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'same\n' } });
    const { executeTool, CALLER_UI, getTool } = await import('../../extension/src/toolRegistry');
    const panel = vscode.state.panels[0];
    const pushes = () => panel.messageLog.filter((m: any) => m.vvh === 'push' && m.op === 'writeReview');
    vscode.state.modalChoice = undefined;
    await expect(executeTool(ctx(PROD) as never, { surface: 'ui', subject: 'agent', interactive: false }, 'fs.writeTextFile', { uri: 'top.v', content: 'denied\n' }))
      .rejects.toThrow(/\[API_NOT_APPROVED\]/);
    expect(pushes()).toHaveLength(0);
    expect(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/top.v').path.toLowerCase())!)).toBe('same\n');

    await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.writeTextFile', { uri: 'new.v', content: 'created\n' });
    await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.writeTextFile', { uri: 'top.v', content: 'same\n' });
    expect(pushes()).toHaveLength(0);

    const def = getTool('fs.writeTextFile')!;
    const preview = def.diffPreview;
    def.diffPreview = async () => { throw new Error('preview unavailable'); };
    try {
      const out: any = await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.writeTextFile', { uri: 'top.v', content: 'still written\n' });
      expect(out.uri).toBe('D:/p/top.v');
    } finally {
      def.diffPreview = preview;
    }
    expect(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/top.v').path.toLowerCase())!)).toBe('still written\n');
    expect(pushes()).toHaveLength(0);
  });

  it('R586 扩展写后审阅面：预览后目标被删并重建＝真实写入成功但不发旧文审阅卡', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'before\n' } });
    const { executeTool, CALLER_UI, getTool } = await import('../../extension/src/toolRegistry');
    const def = getTool('fs.writeTextFile')!;
    const preview = def.diffPreview!;
    def.diffPreview = async (context: any, args: any) => {
      const value = await preview(context, args);
      vscode.state.files.delete(vscode.Uri.file('D:/p/top.v').path.toLowerCase());
      return value;
    };
    try {
      const out: any = await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.writeTextFile', { uri: 'top.v', content: 'recreated\n' });
      expect(out.created).toBe(true);
    } finally {
      def.diffPreview = preview;
    }
    expect(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/top.v').path.toLowerCase())!)).toBe('recreated\n');
    expect(vscode.state.panels[0].messageLog.filter((m: any) => m.vvh === 'push' && m.op === 'writeReview')).toHaveLength(0);
  });

  it('R586 扩展写后审阅面：单侧超 UTF-8 字节帽不广播，但真实写入仍成功', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'old\n' } });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const { WRITE_REVIEW_SIZE_CAP } = await import('../../shared/writeReview');
    const content = 'x'.repeat(WRITE_REVIEW_SIZE_CAP + 1);
    const out: any = await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.writeTextFile', { uri: 'top.v', content });
    expect(out.bytes).toBe(WRITE_REVIEW_SIZE_CAP + 1);
    expect(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/p/top.v').path.toLowerCase())!)).toBe(content);
    expect(vscode.state.panels[0].messageLog.filter((m: any) => m.vvh === 'push' && m.op === 'writeReview')).toHaveLength(0);
  });

  it('R586 扩展写后审阅面：读不动与非 UTF-8 都造不出诚实旧文', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'old\n' } });
    const { getTool } = await import('../../extension/src/toolRegistry');
    const preview = getTool('fs.writeTextFile')!.diffPreview!;
    vscode.state.failReads = ['top.v'];
    expect(await preview(ctx(PROD) as never, { uri: 'top.v', content: 'new\n' })).toBeUndefined();
    vscode.state.failReads = [];
    vscode.state.files.set(vscode.Uri.file('D:/p/top.v').path.toLowerCase(), new Uint8Array([0xff, 0xfe]));
    expect(await preview(ctx(PROD) as never, { uri: 'top.v', content: 'new\n' })).toBeUndefined();
  });

  it('R586 扩展写后审阅面：多画布广播不被同步抛错或异步拒绝挡住', async () => {
    await boot({ folders: ['D:/p'] });
    const { broadcastWriteReview, registerWebviewSink, unregisterWebviewSink } = await import('../../extension/src/dispatch');
    const seen: any[] = [];
    const badReject = { postMessage: () => Promise.reject(new Error('closed')) } as any;
    const badThrow = { postMessage: () => { throw new Error('closed'); } } as any;
    const good = { postMessage: (m: any) => { seen.push(m); return Promise.resolve(true); } } as any;
    registerWebviewSink(badReject);
    registerWebviewSink(badThrow);
    registerWebviewSink(good);
    const review = { traceId: 'tr-1', tool: 'fs.writeTextFile', rel: 'top.v', uri: 'D:/p/top.v', old: 'a\n', new: 'b\n' };
    try {
      await expect(broadcastWriteReview(review)).resolves.toBeUndefined();
    } finally {
      unregisterWebviewSink(badReject);
      unregisterWebviewSink(badThrow);
      unregisterWebviewSink(good);
    }
    expect(seen).toEqual([{ vvh: 'push', op: 'writeReview', event: review }]);
    expect(vscode.state.panels[0].messageLog.filter((m: any) => m.vvh === 'push' && m.op === 'writeReview')).toHaveLength(1);
  });

  it('自检·HITL 防伪造：自报 interactive:true 的非 ui 身份⛔ 绕过审批（豁免=三条件齐验）', async () => {
    // 2026-11-04 松绑迁移：fs.delete 工程内已免弹（快照兜底）＝当不了本格证人；换仍有静态档的
    // fs.writeTextFile 钉同一族（伪造交互面⛔ 绕过审批）。
    await boot({ folders: ['D:/p'], seed: { 'D:/p/main.djs': '{"cells":[]}' } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const forger = { surface: 'ui' as const, subject: 'agent', interactive: true };   // 伪造交互
    vscode.state.modalChoice = undefined;
    await expect(executeTool(ctx(PROD) as never, forger, 'fs.writeTextFile', { uri: 'D:/p/new.v', content: 'module n; endmodule\n' })).rejects.toThrow(/\[API_NOT_APPROVED\]/);
    expect(has('D:/p/new.v'), '⛔ 伪造身份不得动盘').toBe(false);
  });

  it('自检·空 uri 实参当场拒（argUri 守卫；⛔ Uri.file(\'\') 双界形状不可靠）', async () => {
    await boot({ folders: ['D:/p'] });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const e: any = await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.copyPath', { uri: '' }).catch((x) => x);
    expect(e, '空实参竟然静默过了').toBeTruthy();
    // R187：这一格原来只钉"抛了没有"。抛的是哪一码才是产品对用户说的那句话——
    // 裸抛会被执行器折成 HANDLER_ERROR＝把"你少递了颗路径"说成"工具内部炸了"。
    expect(e.code, '坏实参又被折成内部错').toBe('BAD_ARGS');
    expect(String(e.message)).toMatch(/实参为空/);
    expect(String(e.hint ?? ''), '拒单要点出去哪儿拿合法的名字').toContain('res.listProject');
  });

  it('闸①-b BAD_ARGS：缺必填实参（§15「schema+校验」最小实现，error verdict）', async () => {
    await boot({ folders: ['D:/p'] });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    await expect(executeTool(ctx(PROD) as never, CALLER_UI, 'fs.copyPath', {})).rejects.toThrow(/\[API_BAD_ARGS\]/);
  });

  it('自检·import 命令级链路回归：对话框 → fs.import 工具 → 落盘+告示（薄壳化后覆盖补回）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'C:/tmp/want.v': 'module want; endmodule',       // 源必须在桩的内存盘真存在（copy 非它 ⛔ 静默 no-op）
      'C:/tmp/board.json': '{}',
    } });
    vscode.state.openDialogResult = [vscode.Uri.file('C:/tmp/want.v'), vscode.Uri.file('C:/tmp/board.json')];
    await vscode.commands.executeCommand('verilogViz.importFiles');
    expect(has('D:/p/want.v')).toBe(true);
    expect(has('D:/p/board.json')).toBe(false);
    expect(vscode.state.infoMessages.some((m: string) => m.includes('已导入 1 个文件') && m.includes('1 个非本域文件已跳过'))).toBe(true);
  });

  it('自检·fs.rename 失败语义：同名/无效名＝带因的 BAD_REQUEST（⛔ 静默 ok:false，也⛔ 折成"工具内部炸了"）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/fsm.djs': '{"cells":[]}' } });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const e: any = await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.rename', { uri: 'D:/p/fsm.djs', newName: 'fsm.djs' }).catch((x) => x);
    expect(e).toBeInstanceOf(Error);
    expect(String(e.message)).toMatch(/\[API_BAD_REQUEST\] fs\.rename 没执行/);
    // 这一维是本批的靶子：裸抛会被执行器折成 HANDLER_ERROR＋hint"不是你的实参问题"，
    // 而重名/无效名**恰恰是**实参问题 ⇒ agent 按那句会去查工具内部或原样重试。
    expect(e.code, '归因码必须是 BAD_REQUEST（⛔ 让 HANDLER_ERROR 顶缸）').toBe('BAD_REQUEST');
    expect(e.hint, '拒单要自带下一步（换名/先让开），⛔ 只报"失败了"').toBeTruthy();
    // 成功那一支（R168：写面交回落点）＝改名后的那颗 Uri，⛔ 只回一句 ok:true
    const out: any = await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.rename', { uri: 'D:/p/fsm.djs', newName: 'fsm2.djs' });
    expect(out.ok).toBe(true);
    expect(String(out.uri).replace(/\\/g, '/').toLowerCase()).toBe('d:/p/fsm2.djs');
    expect(vscode.state.files.has(vscode.Uri.file('D:/p/fsm2.djs').path.toLowerCase())).toBe(true);   // 说的＝动的
  });

  it('自检·R177：三颗 create* 的"名字消毒后为空"＝带因 BAD_REQUEST（⛔ 让执行器折成"工具内部炸了"）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule\n' } });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const cases: Array<[string, Record<string, unknown>]> = [
      ['fs.createFile', { dir: 'D:/p', name: '   ', kind: 'sandbox' }],      // 纯空格
      ['fs.createFile', { dir: 'D:/p', name: '..', kind: 'verilog' }],        // 整段被消毒掉
      ['fs.createFolder', { dir: 'D:/p', name: '../..' }],                     // 每段都是 `..`＝丢掉后一颗不剩
    ];
    for (const [id, args] of cases) {
      const e: any = await executeTool(ctx(PROD) as never, CALLER_UI, id, args).catch((x) => x);
      expect(e, `${id}(${JSON.stringify(args)}) 这一枪居然打成了——空名⛔ 该静默建出一颗怪档`).toBeInstanceOf(Error);
      // 这一维是本批的靶子：裸抛被执行器折成 HANDLER_ERROR＋hint"不是你的实参问题"，
      // 而"名字消毒后为空"**恰恰是**实参问题 ⇒ agent 按那句会去查工具内部或原样重试（R168 修了 rename/move 那一头）。
      expect(e.code, `${id} 的归因码`).toBe('BAD_REQUEST');
      expect(String(e.message)).toMatch(/\[API_BAD_REQUEST\]/);
      expect(e.hint, '拒单要自带下一步（换个有效名），⛔ 只报"名为空"').toBeTruthy();
    }
    // 禁项尺：这颗文件⛔ 再出现裸抛（现读 0 颗；哪天添一颗，执行器就又有一次"把调用方的错报成工具的病"）
    const src = fs.readFileSync(path.join(ROOT, 'extension/src/examples.ts'), 'utf8');
    expect((src.match(/throw new Error\(/g) ?? []).length, 'examples.ts 里出现裸抛＝归责会倒挂').toBe(0);
  });

  it('自检·2026-11-07 块一（真机 vv-perm-tiers 实锤）：fs.createFile 目标目录不在盘上＝NOT_FOUND 指路建夹（⛔ HANDLER_ERROR 顶缸）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule\n' } });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const e: any = await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.createFile', { dir: 'D:/p/no/such', name: 'x' }).catch((x) => x);
    expect(e, '目录缺席这一枪居然打成了').toBeInstanceOf(Error);
    expect(e.code, '归因码（与 fs.move 目标目录臂同码；桌面 mcpserver 同臂同句）').toBe('NOT_FOUND');
    expect(String(e.message)).toContain('fs.createFile 没建：目标目录');
    expect(String(e.message)).toContain('不在盘上（建夹是 fs.createFolder 的活）');
    expect(String(e.hint ?? ''), '拒单要自带下一步').toContain('fs.createFolder');
    // 旁证：在场目录照旧建成（别把好目录也误拒了）
    const ok: any = await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.createFile', { dir: 'D:/p', name: 'stillfine' });
    expect(String(ok.uri).replace(/\\/g, '/')).toBe('D:/p/stillfine.v');
  });

  it('自检·R176：工程 `.vv/api.json` 里⛔ 认得的字段＝逐颗点名"已忽略"（⛔ 静默收下＝用户以为裁好面了）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      // 三颗都是"写了但没人读"：`surface`（少个 s）、`ioSchema`（§9.1 那份过期示例教的）、顶层 `unknownTop`
      'D:/p/.vv/api.json': JSON.stringify({ unknownTop: 1, tools: { 'host.getConfig': { surface: ['mcp'], ioSchema: 'schemas/x.json' } } }),
    } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const RPC = { surface: 'rpc' as const, subject: 'ui', interactive: true };
    const sc: any = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.selfCheck', {});
    const r = sc.override.rejects.join(' | ');
    expect(sc.override.present, '覆盖档没被读到＝这三句告警是空话').toBe(true);
    expect(r, `未知字段没被逐颗点名：${r}`).toContain('surface');
    expect(r).toContain('ioSchema');
    expect(r).toContain('unknownTop');
    // "紧告警宽运行"那一半：忽略⛔ 改行为——getConfig 的 rpc 面照旧通（那两句拼错的字段一颗没生效）
    expect(await executeTool(ctx(PROD) as never, RPC, 'host.getConfig', {})).toBeTruthy();
  });

  it('自检·R184②：写盘失败＝那批回到缓冲＋lastError 有读数，下一次催把它补上（⛔ 丢了还说"通道正常、缓冲空"）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/.vv/keep.txt': 'x' } });
    const { auditToolCall, flushAudit, auditChannelState } = await import('../../extension/src/apiAudit');
    const c = ctx(PROD) as never;
    auditToolCall(c, { ref: 'r184a', subject: 'ui', channel: 'rpc', verdict: 'auto', ms: 1, args: {} });
    auditToolCall(c, { ref: 'r184b', subject: 'ui', channel: 'rpc', verdict: 'auto', ms: 1, args: {} });
    await new Promise((r) => setTimeout(r, 0));                       // auditToolCall 是 fire-and-forget，先进一道微任务才入缓冲
    vscode.state.failWrites = ['trace-'];                             // 桩上的钉子：这颗路径那一发当场抛
    const e: any = await flushAudit(c).catch((x) => x);
    expect(e, '写盘失败被吞了＝调用方连"这一跑没落盘"都不知道').toBeTruthy();
    const st = await auditChannelState(c);
    expect(st.pending, '那批行没回到缓冲（旧版先清缓冲再写＝永久消失）').toBeGreaterThan(0);
    expect(st.lost, '行还在缓冲里就记 lost＝自检从此喊一颗假警报').toBe(0);
    expect(String(st.lastError)).toContain('写盘被挡');
    vscode.state.failWrites = [];
    expect(await flushAudit(c)).toBeGreaterThan(0);                   // 自愈：下一次催把整批补上
    const file = [...vscode.state.files.keys()].find((k) => k.includes('trace-'));
    const text = new TextDecoder().decode(vscode.state.files.get(file!)!);
    expect(text).toContain('r184a');
    expect(text).toContain('r184b');
    const { executeTool } = await import('../../extension/src/toolRegistry');
    expect(await executeTool(ctx(PROD) as never, { surface: 'rpc', subject: 'ui', interactive: true }, 'host.getConfig', {}))
      .toBeTruthy();                                                  // 主业照跑：账的事⛔ 反过来打断调用
  });

  it('自检·R184③：日档超帽时那颗滚动标记上账，且⛔ 混进 verdict 统计与"最近拒单"', async () => {
    const day = auditDay();
    const rows = Array.from({ length: 520 }, (_, i) => JSON.stringify({
      ts: 'x', traceId: 't' + i, tool: 'sys.ping', ref: 'sys.ping', subject: 'ui', channel: 'rpc',
      verdict: i % 2 ? 'auto' : 'approved', ms: 1, argsDigest: '', configHash: 'h',
    }));
    await boot({ folders: ['D:/p'], seed: { [`D:/p/.vv/audit/trace-${day}.jsonl`]: rows.join('\n') + '\n' } });
    const { auditToolCall, flushAudit, auditChannelState, AUDIT_ROLL_REF } = await import('../../extension/src/apiAudit');
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    auditToolCall(ctx(PROD) as never, { ref: 'rollme', subject: 'ui', channel: 'rpc', verdict: 'auto', ms: 1, args: {} });
    await new Promise((r) => setTimeout(r, 0));
    await flushAudit(ctx(PROD) as never);
    const key = [...vscode.state.files.keys()].find((k) => k.includes('trace-'))!;
    const text = new TextDecoder().decode(vscode.state.files.get(key)!);
    expect(text).toContain(AUDIT_ROLL_REF);                            // 丢了多少行，账上自己要说
    expect(text).toMatch(/丢弃最旧 \d+ 行/);
    expect((await auditChannelState(ctx(PROD) as never)).lost).toBeGreaterThan(0);
    const sc: any = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.selfCheck', {});
    expect(sc.audit.lost).toBeGreaterThan(0);
    expect(String(sc.audit.lastError ?? '')).not.toContain('写盘被挡');  // 上一格的失败⛔ 串到这一格（每例独占账）
    expect(sc.findings.join(' | ')).toMatch(/审计丢账 \d+ 行/);
    expect(sc.verdict).toBe('attention');
    // 那颗尺要能响：留下来的正文是 400 行（521−121），滚动标记⛔ 算一次调用 ⇒ 两颗统计量必须等于 400，
    // 多一行就是记账行混进了"调用结果"（⛔ 写 `not.toContain(undefined)` 那种恒真空断言，Object.keys 只会给字符串）。
    expect((sc.audit.byVerdict.auto ?? 0) + (sc.audit.byVerdict.approved ?? 0)).toBe(400);
    expect(sc.audit.denials.map((d: any) => d.ref)).not.toContain(AUDIT_ROLL_REF);   // 记账行⛔ 算一次拒单
    expect(sc.audit.total).toBe(401);                                                 // 读侧照实报"文件里有 401 行"，其中一行是标记
  });

  // 自检·R188（跑 agent 前先记 posture 进日档）那测随 R344（用户硬尺②）整颗摘除：扩展壳的
  // host.agentConfig／host.agentRun 两臂（dispatch.ts）随 AI 面拆除，executeTool 再打＝NOT_REGISTERED；
  // posture 落账的证人归桌面侧（`agent.rs::log_ref("agentRun", "agent.posture", …)`＋cargo 那翼）。
  // #139「线上可执行文件当场拒」的正件同批退役：拒绝它的那颗臂已不在扩展壳（桌面臂照有，cargo 钉）。

  it('自检·R190：fs.writeTextFile＝agent 唯一的写正文路（HITL 要看得见目标，五张拒单脸各有下一句）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule\n', 'D:/p/.vv/keep.txt': 'x', 'D:/p/dist/gen.v': 'old\n' } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { flushAudit } = await import('../../extension/src/apiAudit');
    const c = ctx(PROD) as never;
    // mcp  caller＝自家 UI 之外的那一把钥匙（`isOwnUi` 三条件缺一不豁免）⇒ `requiresApproval` 这一路真出弹窗
    const MCP = { surface: 'mcp', subject: 'mcp:probe', interactive: false } as const;
    const body = 'module gen; endmodule\n';
    const grab = (args: Record<string, unknown>): Promise<{ ok?: unknown; err?: any }> =>
      executeTool(c, MCP, 'fs.writeTextFile', args).then((r) => ({ ok: r }), (e) => ({ err: e }));
    const diskText = (p: string) => {
      const b = vscode.state.files.get(vscode.Uri.file(p).path.toLowerCase());
      return b === undefined ? null : new TextDecoder().decode(b);
    };

    // ①人没点头＝不写，而弹窗那句话里必须有目标与字节数（只念 description 的版本＝让用户签一颗看不见对象的允许票）
    const denied = await grab({ uri: 'gen.v', content: body });
    expect(denied.err?.code, '人没点头却写成功了＝这道 HITL 是装饰').toBe('NOT_APPROVED');
    const modal = vscode.state.warnMessages.join('\n');
    expect(modal).toMatch(/gen\.v/);
    expect(modal, '弹窗不说多大一段＝用户无法判断这颗票在允许什么').toContain('字节');
    expect(diskText('D:/p/gen.v'), '拒单却落了盘').toBeNull();

    // ②点头之后：盘上逐字相等＋回包吐落点（R166 那条纪律）
    vscode.state.modalChoice = '允许';
    const made: any = (await grab({ uri: 'gen.v', content: body })).ok;
    expect(made).toMatchObject({ bytes: Buffer.byteLength(body), created: true, replacedBytes: null, snapshot: null });   // R284：新建没上一版可留＝null
    expect(String(made.uri)).toContain('gen.v');
    expect(diskText('D:/p/gen.v')).toBe(body);

    // ③松绑（2026-11-04 用户拍板）：overwrite 闸摘除——工程内覆写已有文件不再额外确认；
    //    回退网照旧兜着（覆写前自动留版＝可回退，⛔ 是盲盖），replacedBytes/snapshot 照报。
    const again: any = (await grab({ uri: 'gen.v', content: 'x\n' })).ok;   // 不带 overwrite 键也直写
    expect(again, '工程内覆写被拦＝松绑没松到').toMatchObject({ created: false, replacedBytes: Buffer.byteLength(body) });
    expect(diskText('D:/p/gen.v')).toBe('x\n');
    const over: any = (await grab({ uri: 'gen.v', content: 'y\n', overwrite: true })).ok;   // 旧键兼容（传了也无害）
    expect(over).toMatchObject({ created: false, replacedBytes: 2, bytes: 2 });
    // R284／#179 尾格：覆盖那一枪回包说出留了第几版（新建那颗＝null，覆盖那颗＝正整数 seq）
    expect(typeof over.snapshot, 'snapshot 键没随回包上账（两壳契约两支都写着它）').toBe('number');
    expect(over.snapshot, 'seq 从 1 起⇔桌面 next_seq').toBeGreaterThanOrEqual(1);
    expect(diskText('D:/p/gen.v')).toBe('y\n');

    // ④五张射程脸：结构化文档／完整性目录／工程外／父目录不在／超帽（每张都得是带因的拒，⛔ 裸抛）
    // R476：旧「被跳过的目录」dist/gen.v 自 R474 完整性集起放行 ⇒ 换 .git/config 保住闸在场的覆盖，
    // 放行对照在循环外单列（反向自证：旧尺漏网会让那颗红）。
    for (const [args, code] of [
      [{ uri: 'scene.djs', content: '{"cells":[]}' }, 'BAD_REQUEST'],
      [{ uri: '.git/config', content: 'z\n' }, 'BAD_REQUEST'],
      [{ uri: 'D:/other/gen.v', content: 'z\n' }, 'BAD_REQUEST'],
      [{ uri: 'nope/gen.v', content: 'z\n' }, 'NOT_FOUND'],
      [{ uri: 'big.v', content: 'a'.repeat(2048 * 1024 + 1) }, 'TOO_LARGE'],   // 写帽 2MB（与读帽对齐）；超帽那颗仍要报 TOO_LARGE——帽没拆
    ] as const) {
      const r = await grab({ ...args });
      expect(r.err?.code, `${JSON.stringify(args)} 那张脸报了 ${r.err?.code ?? '成功'}`).toBe(code);
      expect(String(r.err?.message)).toContain('[API_');   // 两壳同一句报错形状（R165）
      expect(String(r.err?.hint ?? ''), '拒单必须自带下一步').toBeTruthy();
    }

    // ④a2 R476 反向自证：依赖/点开头目录自完整性集起放行（旧形 assertSourceWriteTarget
    // 拿 isExcludedDirName 当写闸＝dist/gen.v 被 BAD_REQUEST＝用户「打不开一些文件」正身）。
    const dep: any = (await grab({ uri: 'dist/gen.v', content: 'z\n', overwrite: true })).ok;
    expect(dep?.bytes, 'dist/gen.v 该放行（R474/R476 只拦 .git/.vv）').toBe(2);

    // ④b 松绑正件（反向自证）：工程内写 .json＝放行（旧后缀白名单会拦，拦了＝射程复活）
    const json: any = (await grab({ uri: 'notes.json', content: '{"a":1}\n' })).ok;
    expect(json, '工程内 .json 被拦＝后缀白名单复活').toBeTruthy();
    expect(diskText('D:/p/notes.json')).toBe('{"a":1}\n');

    // ⑤写了就要有账，且这一路的 verdict＝approved（人点过头，⛔ 记成 auto）
    await flushAudit(c);
    const key = [...vscode.state.files.keys()].find((k) => k.includes('trace-'))!;
    const text = new TextDecoder().decode(vscode.state.files.get(key)!);
    expect(text).toContain('fs.writeTextFile');
    expect(text, 'HITL 放行却记成 auto＝账上分不清哪颗是人批准过的').toContain('"approved"');
  });

  it('自检·R187：那颗最宽的漏斗——空 uri 与坏路径必须报成"你递的实参不对"（⛔ HANDLER_ERROR）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule\n', 'D:/p/.vv/keep.txt': 'x' } });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const c = ctx(PROD) as never;
    const grab = (id: string, args: Record<string, unknown>, caller: any): Promise<{ ok?: unknown; err?: any }> =>
      executeTool(c, caller, id, args).then((r) => ({ ok: r }), (e) => ({ err: e }));

    // `argUri()` 是每一颗带 uri/path/dir 实参的工具都要过的 helper——它以前裸抛，
    // 于是"你少递了颗路径"在执行器里被折成"工具内部炸了"（R177 那一族的最后一颗，也是射程最宽的一颗）。
    for (const [id, args, caller] of [
      ['fs.rename', { uri: '  ', newName: 'x.v' }, CALLER_AGENT],
      ['res.readProjectFile', { path: '' }, CALLER_AGENT],
      ['fs.writeTextFile', { uri: '', content: 'x' }, CALLER_UI],
    ] as const) {
      const r = await grab(id, { ...args }, caller);
      expect(r.err?.code, `${id} 的空实参被折成了 ${r.err?.code ?? '成功'}`).toBe('BAD_ARGS');
      expect(String(r.err?.message)).toContain('[API_BAD_ARGS]');
      expect(String(r.err?.hint ?? ''), '拒单不说下一步＝让调用方猜').toBeTruthy();
      expect(String(r.err?.message), '那句裸抛文案⛔ 该再出现在 API 面上').not.toContain('uri 实参为空（工具调用缺必填路径）');
    }
    // 路径形状被拒时，说的是**哪一种**形状（空／绝对／穿越三种原因⛔ 折成一句泛泛的）
    const three = [
      ['res.readProjectFile', { path: 'a/../../b.v' }, /穿越|\.\./],
      ['res.readProjectFile', { path: 'C:/Windows/x.v' }, /绝对|盘符/],
    ] as const;
    for (const [id, args, why] of three) {
      const r = await grab(id, { ...args }, CALLER_AGENT);
      expect(r.err?.code, `${id} 的坏路径被折成了 ${r.err?.code ?? '成功'}`).toBe('BAD_ARGS');
      expect(String(r.err?.message), '三种坏路径报同一句泛话＝调用方修不了').toMatch(why);
    }
  });

  it('自检·X3（20 号档·2026-11-20）：approvalWhen 钩子的拒单也有一行账——修前钩子活在一 try 之外，同一发空 uri「活到 handler＝一行 error 账；死在钩子＝零账」', async () => {
    // ⚠ .vv/ 开户种子必须有：apiAudit「未开户一律静默」（dirState 只判一次）——没这颗目录，
    //   钩子那行账被静默吞掉，尺量的是「账面为空」而非「X3 没接上」。
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule\n', 'D:/p/.vv/keep.txt': 'x' } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    // agent 打 fs.rename 空串：闸④的 approvalWhen 钩子走 argUriScopeOf→argUri 抛 BAD_ARGS。
    // X3 修的是**账**：拒单脸不变（BAD_ARGS 照抛），钩子那一死也要落一行（⛔ 审计盲区）。
    const err: any = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'fs.rename', { uri: '', newName: 'x.v' }).catch((x: any) => x);
    expect(err.code, '拒单脸不变＝BAD_ARGS（透传，⛔ 折成 HANDLER_ERROR）').toBe('BAD_ARGS');
    expect(String(err.message)).toContain('[API_BAD_ARGS]');
    await new Promise((r) => setTimeout(r, 5));
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const day = auditDay();
    const key = [...vscode.state.files.keys()].find((k) => k.endsWith('/.vv/audit/trace-' + day + '.jsonl'));
    expect(key, '账册整颗不在场＝这一跑没落账（先量尺再归责产品）').toBeTruthy();
    const rows = new TextDecoder().decode(vscode.state.files.get(key!)).split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const hit = rows.find((r: any) => r.tool === 'fs.rename' && String(r.note ?? '').includes('API_BAD_ARGS'));
    expect(hit, '钩子拒单零账＝审计盲区（X3 正身）｜本跑账行: ' + rows.map((r: any) => `${r.tool}/${r.verdict}`).join(',')).toBeTruthy();
    expect(hit.verdict, 'BAD_ARGS 的 verdict＝error（verdictFor 一份主人）').toBe('error');
    expect(String(hit.note), '账行要认得出死在钩子').toContain('approvalWhen 钩子拒单透传');
    expect(String(hit.traceId), '账行自带 traceId（sys.readAudit 按号回看的读法）').toMatch(/^[0-9a-f]{8}$/);
  });

  it('自检·D1-改：逃生舱分域——工程外默认放行（用户拍板＝设计，⛔ 再围栏）；灾难黑名单与开关是唯二拒绝面', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; endmodule\n',
      'D:/other/a.v': 'module a; endmodule\n',
      'D:/other/parts/x.djs': '{"cells":[]}',
      'D:/other/imp/.keep': '',
      'D:/other/gates/.keep': '',
      'D:/other/docs/.keep': '',   // 2026-11-07 块一：fs.createFile 目标目录要在盘上（桩的 writeFile 曾自动补父目录＝假世界）
    } });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const c = ctx(PROD) as never;
    const grab = (id: string, args: Record<string, unknown>): Promise<{ ok?: unknown; err?: any }> =>
      executeTool(c, CALLER_UI, id, args).then((r) => ({ ok: r }), (e) => ({ err: e }));

    // ①全表放行（逃生舱语义，授权后）：三档口径——旧布尔 true 兼容映射＝full（用户当时是想要的），
    //   七颗写类工具逐个打工程外常规目标（D:/other＝"别人的文档目录"）全部照做。
    //   fs.import 的 sources 天然在工程外（语义本体），destDir 工程外同样放行。
    vscode.state.configValues['verilogViz.mcp.allowOutsideProject'] = true;   // 旧布尔兼容路径也一并验（true→full）
    const ABS = 'D:/other';
    const cases: Array<[string, Record<string, unknown>]> = [
      ['fs.rename', { uri: `${ABS}/a.v`, newName: 'b.v' }],
      ['fs.move', { src: `${ABS}/b.v`, destDir: `${ABS}/gates` }],
      ['fs.duplicateFile', { uri: `${ABS}/gates/b.v` }],
      ['fs.duplicateFolder', { uri: `${ABS}/parts` }],
      ['fs.import', { destDir: `${ABS}/imp`, sources: ['D:/p/top.v'] }],
      ['fs.createFile', { dir: `${ABS}/docs`, name: 'report' }],
      ['fs.createFolder', { dir: ABS, name: 'newdir' }],
    ];
    for (const [id, args] of cases) {
      const r = await grab(id, args);
      expect(r.err, `${id} ${JSON.stringify(args)} 被拒（${r.err?.code} ${r.err?.message ?? ''}）＝逃生舱被误围`).toBeUndefined();
      expect(r.ok, `${id} 工程外放行却没做成`).toBeTruthy();
    }

    // ②灾难级黑名单：ask/auto 档保留拦截（full 档才不拦——另见反向自证例④）；盘符根本身／系统目录及其之下／主目录根本身
    vscode.state.configValues['verilogViz.mcp.allowOutsideProject'] = 'auto';
    const os = await import('node:os');
    const windir = String(process.env.SystemRoot || 'C:/Windows').replace(/\\/g, '/');
    for (const [dir, face] of [
      ['D:/', '盘符根本身'],
      [windir, '系统目录'],
      [`${windir}/System32/drivers`, '系统目录'],   // 在其之下同样命中
      [os.homedir(), '主目录根本身'],
    ] as const) {
      const r = await grab('fs.createFolder', { dir, name: 'x' });
      expect(r.err?.code, `${dir} 竟被放行＝黑名单漏了`).toBe('BAD_ARGS');
      expect(String(r.err?.message), `${dir} 那张脸`).toContain(face);
      expect(String(r.err?.message)).toContain('逃生舱');
      expect(String(r.err?.hint ?? ''), '黑名单拒单也要给下一步').toBeTruthy();
    }
    // 桌面/文档/下载必须放行（用户原话）——主目录"根本身"被拒，其下常用目录照做
    const docsDir = `${os.homedir().replace(/\\/g, '/')}/Documents`;
    const docs = await grab('fs.createFolder', { dir: docsDir, name: 'vv-escape-ok' });
    expect(docs.err, '桌面/文档/下载等常用目录必须放行（黑名单只挡主目录根本身）').toBeUndefined();

    // ③缺省（未设置）＝ask 档每次询问：UI 豁免面下兜底 BAD_ARGS 给可操作出路；工程内对照照放
    delete vscode.state.configValues['verilogViz.mcp.allowOutsideProject'];
    const off = await grab('fs.duplicateFile', { uri: `${ABS}/gates/b.v` });
    expect(off.err?.code, '缺省 ask 档未授权工程外该拦').toBe('BAD_ARGS');
    expect(String(off.err?.message)).toContain('每次询问');
    expect(String(off.err?.message)).toContain('allowOutsideProject');
    expect(String(off.err?.hint ?? ''), '被拦不许只剩一句冷拒绝——hint 要给三选一与档位').toContain('本会话允许');
    expect(String(off.err?.hint ?? '')).toContain('auto');
    const inside: any = (await grab('fs.duplicateFile', { uri: 'D:/p/top.v' })).ok;
    expect(String(inside?.uri), 'ask 档误伤工程内').toMatch(/top \(\d+\)\.v$/);
    vscode.state.configValues['verilogViz.mcp.allowOutsideProject'] = true;

    // ④继承钉（源码级）：toolsFs.ts 在册七颗的 handler 段必须吃 argUriScoped——
    //   新增带路径实参的工具拿路径时两颗 helper 并排（argUri／argUriScoped），默认该吃这颗；
    //   裸吃 argUri ＝绕过黑名单与开关。fs.writeTextFile 走 writeSourceText 自带的射程纪律（R190），不在此册。
    const src = fs.readFileSync(path.join(ROOT, 'extension/src/toolsFs.ts'), 'utf8');
    // 松绑日（2026-11-04）：fs.delete 静态档摘除后同样吃分域判定（三档执行面兜底）＝入册第八颗
    const SCOPED = ['fs.rename', 'fs.move', 'fs.delete', 'fs.duplicateFile', 'fs.duplicateFolder', 'fs.import', 'fs.createFile', 'fs.createFolder'];
    for (const id of SCOPED) {
      const seg = src.split(`id: '${id}'`)[1]?.split("registerTool({")[0] ?? '';
      expect(seg, `${id} 的注册段找不到（名册钉失效）`).toBeTruthy();
      expect(seg, `${id} 的 handler 没吃 argUriScoped＝分域判定被绕过`).toContain('argUriScoped(');
    }
    // 颗数对账：handler 9 处吃执行面 argUriScoped（fs.move 判 src＋destDir 两颗；松绑日 fs.delete 入册）＋
    // approvalWhen 9 处吃只折不拒的 argUriScopeOf（八颗全挂钩：rename 1／move 2／delete 1／import 1／duplicate 2／create 2）——少一处当场红
    expect(src.match(/argUriScoped\(/g)?.length, 'handler 执行面颗数变了').toBe(9);
    expect(src.match(/argUriScopeOf\(/g)?.length, 'approvalWhen 钩子的分域判定颗数变了').toBe(9);
  });

  it('自检·D1-改 R2：工程外操作必须让用户看见——界面提示含完整路径与工具名＋审计账落「工程外」标记（⛔ 只写日志不提示）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule\n', 'D:/p/.vv/keep.txt': 'x', 'D:/tmp/.keep': '' } });   // .vv 开户＝审计写档前提（与 R190 同款夹具）；D:/tmp 在盘上（块一：createFile 目标目录在场判）
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const { flushAudit } = await import('../../extension/src/apiAudit');
    const c = ctx(PROD) as never;
    vscode.state.configValues['verilogViz.mcp.allowOutsideProject'] = true;   // 二改缺省禁止：先显式授权再测可见性臂

    // ①工程外创建（逃生舱反向自证例）：成功＋界面提示＋审计标记，三样齐
    const noticesBefore = vscode.state.infoMessages.length;
    const made: any = await executeTool(c, CALLER_UI, 'fs.createFile', { dir: 'D:/tmp', name: 'ai-note' });
    expect(String(made?.uri), '工程外创建必须成功（逃生舱）').toContain('D:/tmp/ai-note.v');
    expect(made?.outsideProject, '回包要把"这枪落在工程外"透给调用方（三方同见）').toBe('D:/tmp/ai-note.v');
    const notices = vscode.state.infoMessages.slice(noticesBefore);
    expect(notices.length, '工程外操作⛔ 静默——必须有一条可读提示').toBe(1);
    expect(notices[0], '提示要含工具名与完整路径').toContain('fs.createFile');
    expect(notices[0]).toContain('D:/tmp/ai-note.v');
    await new Promise((r) => setTimeout(r, 5));   // 审计行是 fire-and-forget 入缓冲，先给事件循环一拍再 flush
    await flushAudit(c);
    const key = [...vscode.state.files.keys()].find((k) => k.includes('trace-'))!;
    const text = new TextDecoder().decode(vscode.state.files.get(key)!);
    expect(text, '审计账那行要落「工程外」标记＋完整路径（时间/工具名/路径/操作/结果＝账行原有格）').toContain('工程外：D:/tmp/ai-note.v');
    expect(text).toContain('fs.createFile');

    // ②工程内对照：零提示、审计无「工程外」标（误标＝告警疲劳，真出事时被淹没）
    const before2 = vscode.state.infoMessages.length;
    await executeTool(c, CALLER_UI, 'fs.createFile', { dir: 'D:/p', name: 'inside-note' });
    expect(vscode.state.infoMessages.slice(before2), '工程内操作不许弹"工程外"提示').toEqual([]);
    await new Promise((r) => setTimeout(r, 5));   // 同上：先入缓冲再 flush
    await flushAudit(c);
    const key2 = [...vscode.state.files.keys()].find((k) => k.includes('trace-'))!;
    const text2 = new TextDecoder().decode(vscode.state.files.get(key2)!);
    const insideLine = text2.trim().split('\n').map((l) => JSON.parse(l)).find((l: any) => String(l.args?.dir ?? '').includes('D:/p'));
    expect(JSON.stringify(insideLine ?? {}), '工程内那枪不许带「工程外」标').not.toContain('工程外');
  });

  it('自检·D1-改 R3（二改）：未授权工程外＝三选一授权弹窗；已授权工程外 rename/move/import 逐枪要人点头；工程内照旧免弹', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; endmodule\n', 'D:/p/.vv/keep.txt': 'x',
      'D:/other/a.v': 'module a; endmodule\n', 'D:/other/imp/.keep': '',
    } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const c = ctx(PROD) as never;
    const AGENT = { surface: 'mcp', subject: 'agent', interactive: false } as const;   // 非自家 UI ⇒ 不豁免审批
    const grab = (id: string, args: Record<string, unknown>): Promise<{ ok?: unknown; err?: any }> =>
      executeTool(c, AGENT, id, args).then((r) => ({ ok: r }), (e) => ({ err: e }));

    // ①缺省 ask 档（未授权）：工程外一枪＝三选一授权弹窗，无人点＝NOT_APPROVED 说清每次询问
    const warnsBefore = vscode.state.warnMessages.length;
    const r = await grab('fs.rename', { uri: 'D:/other/a.v', newName: 'b.v' });
    expect(r.err?.code, `ask 档未授权工程外⛔ 放行（实得 ${r.err?.code}：${String(r.err?.message ?? '').slice(0, 300)}）`).toBe('NOT_APPROVED');
    expect(String(r.err?.message)).toContain('每次询问');
    const warn = vscode.state.warnMessages.slice(warnsBefore).join('\n');
    expect(warn, '授权弹窗没说「要动工程外目标」').toContain('要动工程外目标');
    expect(warn).toContain('D:/other/a.v');
    expect(String(r.err?.hint ?? ''), '被拒后的 hint 要指三选一与设置页档位').toContain('永久允许');

    // ②auto 档：破坏性三颗逐枪 HITL（note 两钮），无人点＝NOT_APPROVED；点头＝放行
    vscode.state.configValues['verilogViz.mcp.allowOutsideProject'] = 'auto';
    for (const [id, args, pathBit] of [
      ['fs.rename', { uri: 'D:/other/a.v', newName: 'b.v' }, 'D:/other/a.v'],
      ['fs.move', { src: 'D:/other/a.v', destDir: 'D:/p' }, 'D:/other/a.v'],
      ['fs.import', { destDir: 'D:/other/imp', sources: ['D:/p/top.v'] }, 'D:/other/imp'],
    ] as const) {
      const w2 = vscode.state.warnMessages.length;
      const rr = await grab(id, args);
      expect(rr.err?.code, `${id} auto 档工程外⛔ 逐枪点头＝破坏面敞着`).toBe('NOT_APPROVED');
      const warn2 = vscode.state.warnMessages.slice(w2).join('\n');
      expect(warn2, `${id} 弹窗没喊「目标在工程外」`).toContain('目标在工程外');
      expect(warn2, `${id} 弹窗没说动的是哪颗`).toContain(pathBit);
    }
    vscode.state.modalChoice = '允许';
    const ok: any = (await grab('fs.rename', { uri: 'D:/other/a.v', newName: 'b.v' })).ok;
    expect(String(ok?.uri), '点头后工程外 rename 必须真做成').toContain('b.v');
    vscode.state.modalChoice = undefined as never;

    // ③工程内对照：同一调用方打工程内目标＝零弹窗直接放行（动态钩子不误伤日常面）
    const warns3 = vscode.state.warnMessages.length;
    const inside: any = (await grab('fs.rename', { uri: 'D:/p/top.v', newName: 'top2.v' })).ok;
    expect(String(inside?.uri)).toContain('top2.v');
    expect(vscode.state.warnMessages.length, '工程内 rename 不该惊动审批').toBe(warns3);

    // ④fs.delete 工程内（2026-11-04 松绑）：快照可用＝免弹直删（静态强制审批摘除＝快照网兜着）——
    //   top2.v 在盘上、文本、帽内＝快照留版 → 零弹窗；且快照里确有被删内容的副本
    const warns4 = vscode.state.warnMessages.length;
    const del: any = await grab('fs.delete', { uri: 'D:/p/top2.v' });
    expect(del.err, '工程内可快照的删除不许再逐次弹窗').toBeUndefined();
    expect(vscode.state.warnMessages.length, '工程内删除（快照在手）弹窗＝松绑没松到').toBe(warns4);
    expect(del.ok?.snapshot, '回包要交出留版槽号').toBeGreaterThanOrEqual(1);
    const snapKey = [...vscode.state.files.keys()].find((k) => k.includes('/.vv/snapshots/') && k.endsWith('/top2.v'));
    expect(snapKey, '快照槽里没有被删内容的副本＝免弹窗的前提不成立').toBeTruthy();
    expect(new TextDecoder().decode(vscode.state.files.get(snapKey!)!)).toContain('module top');
    // 降级面：快照不可用（二进制档收不动——E20 后缺源＝NOT_FOUND 先响，降级支的夹具必须在盘而读不动）＝逐枪确认回来
    const w5 = vscode.state.warnMessages.length;
    vscode.state.files.set('/d:/p/nope.v', new Uint8Array([0x50, 0x4b, 0x00, 0x07, 0x68]));
    const ghost = await grab('fs.delete', { uri: 'D:/p/nope.v' });
    expect(ghost.err?.code, '快照不可用还免弹＝回退网有洞').toBe('NOT_APPROVED');
    expect(vscode.state.warnMessages.slice(w5).join('\n')).toContain('快照不可用');
  });

  it('自检·逃生舱三档（反向自证四例）：ask 弹确认能记本会话；auto 不问但入账；full 任意路径（含黑名单）只记账；工程内全程不弹窗', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule\n', 'D:/p/.vv/keep.txt': 'x', 'D:/other/a.v': 'module a; endmodule\n', 'D:/other/b.v': 'module b; endmodule\n' } });
    const { executeTool, __resetOutsideSessionForTest } = await import('../../extension/src/toolRegistry');
    const { flushAudit } = await import('../../extension/src/apiAudit');
    const c = ctx(PROD) as never;
    const AGENT = { surface: 'mcp', subject: 'agent', interactive: false } as const;
    const grab = (id: string, args: Record<string, unknown>): Promise<{ ok?: unknown; err?: any }> =>
      executeTool(c, AGENT, id, args).then((r) => ({ ok: r }), (e) => ({ err: e }));
    const auditText = async (): Promise<string> => {
      await new Promise((r) => setTimeout(r, 5));
      await flushAudit(c);
      const key = [...vscode.state.files.keys()].find((k) => k.includes('trace-'));
      return key ? new TextDecoder().decode(vscode.state.files.get(key)!) : '';
    };

    // 例①ask 档（缺省）：工程外动作弹确认；点「本会话允许」即放行且本会话内再问免弹；清旗（＝模拟重启）恢复询问
    const r1 = await grab('fs.duplicateFile', { uri: 'D:/other/a.v' });
    expect(r1.err?.code, 'ask 档缺省态工程外必须弹确认（无人点＝拒）').toBe('NOT_APPROVED');
    expect(String(r1.err?.message)).toContain('每次询问');
    expect(vscode.state.warnMessages.join('\n')).toContain('要动工程外目标');
    vscode.state.modalChoice = '本会话允许';
    const ok1: any = (await grab('fs.duplicateFile', { uri: 'D:/other/a.v' })).ok;
    expect(String(ok1?.uri), '本会话允许后这一枪放行（uniqueName 序号从 (2) 起）').toContain('a (2).v');
    vscode.state.modalChoice = undefined as never;
    const w1 = vscode.state.warnMessages.length;
    const ok2: any = (await grab('fs.createFolder', { dir: 'D:/other', name: 'session-ok' })).ok;
    expect(String(ok2?.uri), '本会话内第二枪免弹（旗＝等效 auto）').toContain('session-ok');
    expect(vscode.state.warnMessages.length).toBe(w1);
    __resetOutsideSessionForTest();   // 模拟重启：会话旗消
    const r2 = await grab('fs.duplicateFile', { uri: 'D:/other/b.v' });
    expect(r2.err?.code, '重启后恢复每次询问').toBe('NOT_APPROVED');

    // 例②auto 档：常规动作不问、直做、照记审计；破坏性仍逐枪点头（与 ask 授权后的语义一致）
    vscode.state.configValues['verilogViz.mcp.allowOutsideProject'] = 'auto';
    const w2 = vscode.state.warnMessages.length;
    const ok3: any = (await grab('fs.duplicateFile', { uri: 'D:/other/b.v' })).ok;
    expect(String(ok3?.uri), 'auto 档常规动作直做').toContain('b (2).v');
    expect(vscode.state.warnMessages.length, 'auto 档常规动作不许弹窗').toBe(w2);
    expect(await auditText(), 'auto 档不问但仍要入账（工程外标记）').toContain('工程外：D:/other/b (2).v');
    const r3 = await grab('fs.move', { src: 'D:/other/b (2).v', destDir: 'D:/p' });
    expect(r3.err?.code, 'auto 档破坏性 move 仍要逐枪点头').toBe('NOT_APPROVED');
    expect(vscode.state.warnMessages.join('\n')).toContain('目标在工程外');

    // 例③full 档：任意路径（含黑名单目标）可写、不弹窗、只记账
    vscode.state.configValues['verilogViz.mcp.allowOutsideProject'] = 'full';
    const w3 = vscode.state.warnMessages.length;
    const ok4: any = await grab('fs.createFolder', { dir: 'D:/', name: 'vv-full-tier' });
    expect(ok4.err, 'full 档连盘符根也不拦（用户原话「完全无限制」）').toBeUndefined();
    expect(String(ok4.ok?.uri)).toContain('vv-full-tier');
    expect(vscode.state.warnMessages.length, 'full 档零弹窗').toBe(w3);
    expect(await auditText(), 'full 档照记审计（不拦≠无账）').toContain('工程外：D:/vv-full-tier');
    // 旧布尔兼容：true＝full（同档再放行一次证映射；a.v 已有 (2) 副本＝这次产 (3)）；false＝ask
    vscode.state.configValues['verilogViz.mcp.allowOutsideProject'] = true;
    const ok5: any = await grab('fs.duplicateFile', { uri: 'D:/other/a.v' });
    expect(ok5.err, '旧布尔 true 映射 full').toBeUndefined();
    expect(String(ok5.ok?.uri)).toContain('a (3).v');
    vscode.state.configValues['verilogViz.mcp.allowOutsideProject'] = false;
    const r4 = await grab('fs.duplicateFile', { uri: 'D:/other/b.v' });
    expect(r4.err?.code, '旧布尔 false 映射 ask（⛔ 映射成禁止）').toBe('NOT_APPROVED');

    // 例④工程内：任何档位全程不弹窗、不加围栏（用户原话「项目内默认允许，不受 MCP 限制」）
    // （E20 后缺源＝NOT_FOUND——链式改名：每一档改的是上一档产出的那颗，钉的是「档位不拦」⛔ 是「缺源容忍」）
    let cur = 'top.v';
    for (const tier of ['ask', 'auto', 'full'] as const) {
      vscode.state.configValues['verilogViz.mcp.allowOutsideProject'] = tier;
      const w4 = vscode.state.warnMessages.length;
      const next = `top-${tier}.v`;
      const inside: any = await grab('fs.rename', { uri: `D:/p/${cur}`, newName: next });
      expect(inside.err, `工程内在 ${tier} 档被拦＝项目内被加了围栏`).toBeUndefined();
      expect(vscode.state.warnMessages.length, `工程内在 ${tier} 档弹窗＝项目内被惊动`).toBe(w4);
      cur = next;
    }
  });

  it('自检·full 档非阻塞提示：工程外写入成功后恰好 1 条 info（工具名＋完整路径）＋动作照常；ask 档不因它改行为', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/.vv/keep.txt': 'x' } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const c = ctx(PROD) as never;
    const AGENT = { surface: 'mcp', subject: 'agent', interactive: false } as const;
    const grab = (id: string, args: Record<string, unknown>): Promise<{ ok?: any; err?: any }> =>
      executeTool(c, AGENT, id, args).then((r) => ({ ok: r }), (e) => ({ err: e }));

    // full 档：工程外写入（盘符根下）成功＋恰好 1 条 info 提示（不弹窗、不阻挡、不改执行结果）
    vscode.state.configValues['verilogViz.mcp.allowOutsideProject'] = 'full';
    const infoBefore = vscode.state.infoMessages.length;
    const ok: any = (await grab('fs.createFolder', { dir: 'D:/', name: 'vv-full-note' })).ok;
    expect(String(ok?.uri), '动作必须照常成功').toContain('vv-full-note');
    const infos = vscode.state.infoMessages.slice(infoBefore);
    expect(infos.length, 'full 档工程外成功后必须恰好 1 条 info（⛔ 零＝静默，⛔ 多条＝刷屏）').toBe(1);
    expect(infos[0]).toContain('fs.createFolder');
    expect(infos[0], '提示必须含目标完整路径').toContain('D:/vv-full-note');

    // ask 档对照：工程外被拦那一枪弹的是授权 modal（warn 通道）——info 通道零新增（不混通道）
    delete vscode.state.configValues['verilogViz.mcp.allowOutsideProject'];
    const ib2 = vscode.state.infoMessages.length;
    const r = await grab('fs.createFolder', { dir: 'D:/other-x', name: 'y' });
    expect(r.err?.code).toBe('NOT_APPROVED');
    expect(vscode.state.infoMessages.slice(ib2), 'ask 档被拦不许发 info（提示是成功动作的标记）').toEqual([]);
  });

  it('自检·fs.delete 工程外三档：ask 弹授权／auto 逐枪点头／full 免问（静态审批摘除后破坏性由动态钩子接管）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/.vv/keep.txt': 'x', 'D:/other/a.v': 'module a; endmodule\n', 'D:/other/b.v': 'module b; endmodule\n', 'D:/other/c.v': 'module c; endmodule\n' } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const c = ctx(PROD) as never;
    const AGENT = { surface: 'mcp', subject: 'agent', interactive: false } as const;
    const grab = (args: Record<string, unknown>): Promise<{ ok?: any; err?: any }> =>
      executeTool(c, AGENT, 'fs.delete', args).then((r) => ({ ok: r }), (e) => ({ err: e }));

    // ask 档（缺省）：工程外删除＝三选一授权弹窗，无人点＝NOT_APPROVED
    const r1 = await grab({ uri: 'D:/other/a.v' });
    expect(r1.err?.code).toBe('NOT_APPROVED');
    expect(vscode.state.warnMessages.join('\n')).toContain('要动工程外目标');

    // auto 档：破坏性逐枪点头（工程外 delete＝破坏，与 rename/move/import 同档）
    vscode.state.configValues['verilogViz.mcp.allowOutsideProject'] = 'auto';
    const r2 = await grab({ uri: 'D:/other/b.v' });
    expect(r2.err?.code, 'auto 档工程外删除⛔ 免弹（破坏性是逐枪面，⛔ 混进常规免问）').toBe('NOT_APPROVED');
    expect(vscode.state.warnMessages.join('\n')).toContain('目标在工程外');

    // full 档：免问直删＋回包交出快照槽号（⛔ 静态审批的鬼魂复活）
    vscode.state.configValues['verilogViz.mcp.allowOutsideProject'] = 'full';
    const w3 = vscode.state.warnMessages.length;
    const r3 = await grab({ uri: 'D:/other/c.v' });
    expect(r3.err, 'full 档工程外删除必须直做').toBeUndefined();
    expect(vscode.state.warnMessages.length, 'full 档零弹窗').toBe(w3);
    expect(r3.ok?.snapshot, '根外删除＝快照透传（那颗⛔ 是本工程账）＝null——回包要照实说').toBeNull();
  });

  it('自检·N4：fs.appendTextFile——追加不覆盖／超帽拒／并发两枪不互踩／与 write 同一套射程纪律', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/log.md': 'line1\n', 'D:/p/.vv/keep.txt': 'x', 'D:/p/dist/gen.md': 'old\n' } });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const c = ctx(PROD) as never;
    const diskText = (p: string) => {
      const b = vscode.state.files.get(vscode.Uri.file(p).path.toLowerCase());
      return b === undefined ? null : new TextDecoder().decode(b);
    };

    // ①追加不覆盖：旧文原样在，新段接尾；回包报总长与本枪增量
    const r1: any = await executeTool(c, CALLER_UI, 'fs.appendTextFile', { uri: 'D:/p/log.md', content: 'line2\n' });
    expect(r1).toMatchObject({ appended: 6, created: false });
    expect(r1.bytes, '总长＝旧 6＋新 6').toBe(12);
    expect(diskText('D:/p/log.md'), '追加⛔ 吃掉旧文').toBe('line1\nline2\n');

    // ②目标不在＝新建（created:true、snapshot:null）；父目录不在＝NOT_FOUND（⛔ 顺手建目录）
    const r2: any = await executeTool(c, CALLER_UI, 'fs.appendTextFile', { uri: 'D:/p/new.md', content: 'hello' });
    expect(r2).toMatchObject({ appended: 5, created: true, snapshot: null });
    expect(diskText('D:/p/new.md')).toBe('hello');
    const noParent: any = await executeTool(c, CALLER_UI, 'fs.appendTextFile', { uri: 'D:/p/nope/x.md', content: 'x' }).catch((e) => e);
    expect(noParent?.code).toBe('NOT_FOUND');

    // ③超帽拒：旧文帽内、追加后超帽＝TOO_LARGE（与 write 同一颗帽）
    const big = 'a'.repeat(2048 * 1024 - 1);
    await executeTool(c, CALLER_UI, 'fs.appendTextFile', { uri: 'D:/p/big.md', content: big });
    const over: any = await executeTool(c, CALLER_UI, 'fs.appendTextFile', { uri: 'D:/p/big.md', content: 'xy' }).catch((e) => e);
    expect(over?.code, '追加后超帽必须拒').toBe('TOO_LARGE');
    expect(String(over?.message)).toContain('追加');

    // ④射程纪律与 write 同张脸（工程外／.djs／完整性目录）——拒单念的是 fs.appendTextFile 自己的名
    for (const [args, code] of [
      [{ uri: 'D:/other/x.md', content: 'x' }, 'BAD_REQUEST'],
      [{ uri: 'D:/p/scene.djs', content: 'x' }, 'BAD_REQUEST'],
      [{ uri: 'D:/p/.git/config', content: 'x' }, 'BAD_REQUEST'],
    ] as const) {
      const r: any = await executeTool(c, CALLER_UI, 'fs.appendTextFile', args).catch((e) => e);
      expect(r?.code, `${JSON.stringify(args)} 那张脸`).toBe(code);
      expect(String(r?.message), '拒单要念自己的名字（与 write 共用射程判据但各报各的）').toContain('fs.appendTextFile');
    }

    // ④a R476 反向自证：dist/ 自完整性集起放行（旧尺漏网＝这颗 BAD_REQUEST）。
    const dep: any = await executeTool(c, CALLER_UI, 'fs.appendTextFile', { uri: 'D:/p/dist/gen.md', content: 'x' });
    expect(dep?.appended, 'dist/ 该放行（R474/R476 只拦 .git/.vv）').toBe(1);

    // ⑤并发两枪不互踩：读-拼-写三步⛔ 原子，串行链保「各自完整、顺序不定、零丢失」
    await Promise.all([
      executeTool(c, CALLER_UI, 'fs.appendTextFile', { uri: 'D:/p/log.md', content: 'A\n' }),
      executeTool(c, CALLER_UI, 'fs.appendTextFile', { uri: 'D:/p/log.md', content: 'B\n' }),
    ]);
    const tail = diskText('D:/p/log.md')!;
    expect(tail!.startsWith('line1\nline2\n'), '并发把①②的存量踩了').toBe(true);
    const after = tail!.slice('line1\nline2\n'.length);
    expect(['A\nB\n', 'B\nA\n'], `两枪各自完整（顺序不定但零丢失），实得 ${JSON.stringify(after)}`).toContain(after);

    // ⑥requiresApproval 同 write 口径：agent 面无票＝NOT_APPROVED（弹窗那句看得见目标）
    const denied: any = await executeTool(c, { surface: 'mcp', subject: 'agent', interactive: false } as never, 'fs.appendTextFile', { uri: 'D:/p/log.md', content: 'z' }).catch((e) => e);
    expect(denied?.code).toBe('NOT_APPROVED');
    expect(vscode.state.warnMessages.join('\n')).toContain('fs.appendTextFile');
  });

  it('自检·N2：res.searchProject——定位信号→命中文件与行列；字面量/正则/大小写/全词；排除纪律与查询三脸', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top;\n  adder a1();\nendmodule\n',
      'D:/p/tb/adder.v': 'module adder; endmodule\n// ADDER 注释\n',
      'D:/p/note.md': '中文 adder x\n',
      'D:/p/node_modules/pkg/x.v': 'adder 藏这里（排除目录不进射程）\n',
      'D:/p/.hidden.v': 'adder 点开头档（不进射程）\n',
      'D:/p/.vv/keep.txt': 'x',
    } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const c = ctx(PROD) as never;
    const search = (args: Record<string, unknown>): Promise<any> => executeTool(c, CALLER_AGENT, 'res.searchProject', args);

    // ①定位信号→命中文件与行列（1 起字符列；文件按名排序；truncatedReason:null 诚实说"搜完了"）
    const r1 = await search({ query: 'adder' });
    expect(r1.truncated).toBe(false);
    expect(r1.truncatedReason).toBeNull();
    const files = r1.results.map((r: any) => r.file);
    expect(files).toEqual(['note.md', 'tb/adder.v', 'top.v']);   // 排除目录与点开头档不在列
    const top = r1.results.find((r: any) => r.file === 'top.v');
    expect(top.hits[0]).toMatchObject({ line: 2, col: 3, len: 5 });   // "  adder a1();"→列 3
    const note = r1.results.find((r: any) => r.file === 'note.md');
    expect(note.hits[0].col, 'CJK 行前列按字符（码点），⛔ 字节列').toBe(4);   // "中文 "＝3 字符
    expect(r1.matchCount).toBeGreaterThanOrEqual(4);   // top 1＋adder.v 2（模块行与注释行的折叠命中）＋note 1

    // ②字面量含正则元字符按字面命中（转义正件）；regex:true 才按模式解
    const r2 = await search({ query: 'a1()' });
    expect(r2.matchCount, '字面量 "a1()" 要命中（括号被当元字符＝转义漏）').toBe(1);
    const r3 = await search({ query: 'a\\d\\(\\)', regex: true });
    expect(r3.matchCount, 'regex 开的模式要解').toBe(1);

    // ③大小写折叠缺省开；caseSensitive:true 只认原样
    const r4 = await search({ query: 'ADDER' });
    expect(r4.matchCount, '折叠缺省：大写查询照样命中小写').toBeGreaterThanOrEqual(4);
    const r5 = await search({ query: 'ADDER', caseSensitive: true });
    expect(r5.matchCount, '敏感档只命中注释行那颗大写').toBe(1);

    // ④全词：'add' 全词档不命中 'adder'
    const r6 = await search({ query: 'add', wholeWord: true });
    expect(r6.matchCount, '全词档下 adder 里的 add 不算命中').toBe(0);

    // ⑤查询三脸：空串／超帽／坏类型（schema 闸先拦 number——BAD_ARGS 殊途同归）
    const empty: any = await search({ query: '' }).catch((e) => e);
    expect(empty?.code).toBe('BAD_ARGS');
    expect(String(empty?.message)).toContain('空串');
    const tooLong: any = await search({ query: 'x'.repeat(513) }).catch((e) => e);
    expect(tooLong?.code).toBe('BAD_ARGS');
    expect(String(tooLong?.message)).toContain('512');
    const badType: any = await search({ query: 42 }).catch((e) => e);
    expect(badType?.code).toBe('BAD_ARGS');
    const badBool: any = await search({ query: 'adder', regex: 'yes' }).catch((e) => e);
    expect(badBool?.code).toBe('BAD_ARGS');
    // ⑥坏正则按 BAD_REQUEST 拒（⛔ 炸成 HANDLER_ERROR）
    const badRe: any = await search({ query: '(', regex: true }).catch((e) => e);
    expect(badRe?.code).toBe('BAD_REQUEST');
    expect(String(badRe?.message)).toContain('模式编译失败');
  });

  it('headless 全链：agent 形状的字符串实参走 fs.move——绑定随迁 + bindingsChanged 广播', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { fsm: 'fsm.djs' } }),
      'D:/p/fsm.djs': '{"cells":[]}',
      'D:/p/gates/.keep': '',
    } });
    const { registerWebviewSink } = await import('../../extension/src/dispatch');
    const pushes: any[] = [];
    registerWebviewSink({ postMessage: (m: any) => { pushes.push(m); return Promise.resolve(true); } } as never);
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const out = await executeTool(ctx(PROD) as never, { surface: 'ui', subject: 'agent', interactive: false }, 'fs.move', { src: 'D:/p/fsm.djs', destDir: 'D:/p/gates' }) as any;
    expect(out.uri).toBe('D:/p/gates/fsm.djs');
    expect(readMetaFile('D:/p/.verilogviz.json').bindings).toEqual({ fsm: 'gates/fsm.djs' });
    expect(pushes.some((m) => m.op === 'bindingsChanged')).toBe(true);
  });

  it('审计落账：fs.* 过闸一行 JSONL（verdict=auto、tool/ref/subject 全域）', async () => {
    await boot({ folders: ['D:/a'], seed: { 'D:/a/.vv/project.json': '{}', 'D:/a/main.djs': '{"cells":[]}' } });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.copyPath', { uri: 'D:/a/main.djs' });
    await new Promise((r) => setTimeout(r, 5));          // fire-and-forget 入缓冲
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const key = [...vscode.state.files.keys()].find((k) => k.includes('/.vv/audit/'));
    expect(key).toBeTruthy();
    const lines = new TextDecoder().decode(vscode.state.files.get(key!)!).trim().split('\n').map((l) => JSON.parse(l));
    expect(lines.some((l: any) => l.tool === 'fs.copyPath' && l.verdict === 'auto' && l.subject === 'ui')).toBe(true);
  });

  it('api:doc：docs/API_REFERENCE.md 与 registry+契约 零漂移（漂移=再生成落盘+当场红）', async () => {
    await boot({ folders: ['D:/p'] });
    const { renderApiReference } = await import('../../extension/src/apiDoc');
    const want = renderApiReference();
    const docPath = path.join(ROOT, 'docs', 'API_REFERENCE.md');
    const have = fs.existsSync(docPath) ? fs.readFileSync(docPath, 'utf8') : null;
    if (have !== want) {
      fs.writeFileSync(docPath, want);
      throw new Error('API 文档已漂移：已再生成 docs/API_REFERENCE.md——复查内容后随代码一并提交（pnpm api:doc 同效）。');
    }
    expect(have).toBe(want);
  });

  it('批次二·sys.listTools：discoverTools——fs.move 带权威 schema；契约属性齐', async () => {
    await boot({ folders: ['D:/p'] });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const out = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.listTools', {}) as any;
    expect(out.tools.length).toBeGreaterThanOrEqual(24);
    const mv = out.tools.find((t: any) => t.id === 'fs.move');
    expect(mv.schema.required).toEqual(['src', 'destDir']);
    expect(mv.perm).toBe('file-write');
    expect(mv.surfaces).toEqual(['ui', 'mcp']);   // 2026-10-19 写面放开（拍板名单内）
    expect(mv.requiresApproval).toBe(false);
  });

  it('R208·#121：sys.listTools 行带折后旋钮——工程档写的 timeoutMs/maxConcurrent 经 fold 上行（桥那侧超时/并发帽吃这颗）；没写的行零噪音', async () => {
    await boot({ folders: ['D:/k9'], seed: {
      'D:/k9/.vv/api.json': JSON.stringify({ tools: { 'fs.move': { timeoutMs: 1234, maxConcurrent: 2 } } }),
    } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const out = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.listTools', {}) as any;
    const mv = out.tools.find((t: any) => t.id === 'fs.move');
    expect(mv.timeoutMs, '折后 timeoutMs 没上行＝桥的超时分档断了契约源').toBe(1234);
    expect(mv.maxConcurrent, '折后 maxConcurrent 没上行＝并发帽断了契约源').toBe(2);
    const st = out.tools.find((t: any) => t.id === 'sys.getStatus');
    expect(st.timeoutMs).toBeUndefined();          // 默认账零实例（gates 那颗哨兵的同向正件）：行上零噪音
    expect(st.maxConcurrent).toBeUndefined();
  });

  it('批次二·sys.getStatus + sys.readAudit：状态账 + readLogs 读侧（含未开户形状）', async () => {
    await boot({ folders: ['D:/a'], seed: { 'D:/a/.vv/project.json': '{}', 'D:/a/main.djs': '{"cells":[]}' } });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const st = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.getStatus', {}) as any;
    expect(st.registeredTools).toBeGreaterThanOrEqual(24);
    expect(st.projectRoot).toContain('D:/a');
    await executeTool(ctx(PROD) as never, CALLER_UI, 'fs.copyPath', { uri: 'D:/a/main.djs' });
    await new Promise((r) => setTimeout(r, 5));
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const log = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.readAudit', {}) as any;
    expect(log.exists).toBe(true);
    expect(log.lines.some((l: any) => l.tool === 'fs.copyPath' && l.verdict === 'auto')).toBe(true);
  });

  it('批次二·bindings 族：get 链合并 / set 目录层写 / materialize 同名固化（headless 全链）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { counter: 'shared/counter.djs' } }),
      'D:/p/sub/.verilogviz.json': JSON.stringify({ bindings: { counter: 'local.djs' } }),
      'D:/p/sub/local.djs': '{"cells":[]}',
      'D:/p/shared/counter.djs': '{"cells":[]}',
    } });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const g = await executeTool(ctx(PROD) as never, CALLER_UI, 'bindings.get', { doc: 'sub/top.djs' }) as any;
    expect(g.bindings.counter).toBe('sub/local.djs');            // 近层覆盖 + 值折回根相对
    await executeTool(ctx(PROD) as never, CALLER_UI, 'bindings.set', { dir: 'sub', celltype: 'half', part: 'sub/half.djs' });
    expect(readMetaFile('D:/p/sub/.verilogviz.json').bindings.half).toBe('half.djs');   // 同目录部件存裸名（相对化正确）
    const m = await executeTool(ctx(PROD) as never, CALLER_UI, 'bindings.materialize', { doc: 'sub/local.djs' }) as any;
    expect(Array.isArray(m.done)).toBe(true);
  });

  it('批次二·bindings.materialize：.djs 同目录同名自动命中 → 固化进目录表', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/main.djs': '{"cells":[{"type":"Subcircuit","celltype":"half"}]}',
      'D:/p/half.djs': '{"cells":[]}',
    } });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const r = await executeTool(ctx(PROD) as never, CALLER_UI, 'bindings.materialize', { doc: 'main.djs' }) as any;
    expect(r.done.length).toBe(1);
    expect(readMetaFile('D:/p/.verilogviz.json').bindings['main.djs::half']).toBe('half.djs');   // R158 固化＝前缀键
  });

  it('深度自检新增（R153）：bindings.materialize 的 **.v 侧**真落表（修前按构造恒 0 颗＝点了没反应）', async () => {
    await boot({
      folders: ['D:/p'],
      seed: {
        'D:/p/top.v': 'module top;\n  adder u1();\nendmodule',
        'D:/p/lib/adder.v': 'module adder;\nendmodule',      // ⛔ 任何表录它——本工具就是来录它的
      },
    });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const r = await executeTool(ctx(PROD) as never, CALLER_UI, 'bindings.materialize', { doc: 'top.v' }) as any;
    expect(r.done).toEqual(['adder → adder.v']);             // 形状＝`名 → 末段名`（面板直接念它）
    expect(readMetaFile('D:/p/.verilogviz.json').bindings).toEqual({ 'top.v::adder': 'lib/adder.v' });   // R158 固化＝前缀键
  });

  it('批次二·circuits 族：list 空账 / toggle 翻转进名单 / 翻回', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/main.djs': '{"cells":[]}' } });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    expect((await executeTool(ctx(PROD) as never, CALLER_AGENT, 'circuits.list', {}) as any).circuits).toEqual([]);
    const t1 = await executeTool(ctx(PROD) as never, CALLER_UI, 'circuits.toggle', { uri: 'D:/p/main.djs' }) as any;
    expect(t1.isCircuit).toBe(true);
    expect((await executeTool(ctx(PROD) as never, CALLER_AGENT, 'circuits.list', {}) as any).circuits).toEqual(['main.djs']);
    const t2 = await executeTool(ctx(PROD) as never, CALLER_UI, 'circuits.toggle', { uri: 'D:/p/main.djs' }) as any;
    expect(t2.isCircuit).toBe(false);
  });

  it('批次二·res 族：readProjectFile 穿越拒 + 读通；listProject/listSandbox 分域', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; endmodule',
      'D:/p/lib/adder.v': 'module adder; endmodule',
      'D:/p/main.djs': '{"cells":[]}',
    } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const r = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'res.readProjectFile', { path: 'lib/adder.v' }) as any;
    expect(r.content).toContain('module adder');
    await expect(executeTool(ctx(PROD) as never, CALLER_AGENT, 'res.readProjectFile', { path: '../outside.v' })).rejects.toThrow();
    const l = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'res.listProject', {}) as any;
    expect(l.files.map((f: any) => f.name).sort()).toEqual(['lib/adder.v', 'top.v']);   // 根相对（含目录段）
    const s = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'res.listSandbox', {}) as any;
    expect(s.files.map((f: any) => f.name)).toEqual(['main.djs']);
  });

  it('X22 读面链接逃逸：工程内 junction 指根外，res.readProjectFile 拒读；工程内对照照读', async () => {
    // 病理（20 号档·X22）：工程内预置 junction `cfg`→根外目录，`res.readProjectFile {path:"cfg/..."}`
    // 一发即得工程外正文——凭据/词法闸拦不住（链接路径的段名是干净的）。真临时根＋真 junction 才咬得动
    // （内存桩根 realOf 失败＝闸自动放行＝既有桩用例零破坏；真盘上这条道关死）。
    const os = await import('os');
    const nfa = await import('fs');
    const base = nfa.mkdtempSync(os.tmpdir().replace(/\\/g, '/') + '/vv-r515x22-');
    const realRoot = base + '/root';
    const outside = base + '/outside';
    nfa.mkdirSync(realRoot, { recursive: true });
    nfa.mkdirSync(outside, { recursive: true });
    nfa.writeFileSync(outside + '/notes.txt', 'TOPSECRET-X22');
    let hasJunction = true;
    try { nfa.symlinkSync(outside, realRoot + '/cfg', 'junction'); }
    catch { hasJunction = false; }
    await boot({ folders: [realRoot], seed: {
      [realRoot + '/top.v']: 'module top; endmodule',
      [realRoot + '/main.djs']: '{"cells":[]}',
    } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    if (hasJunction) {
      await expect(executeTool(ctx(PROD) as never, CALLER_AGENT, 'res.readProjectFile', { path: 'cfg/notes.txt' }),
        '读面整族裸奔＝一发即得工程外正文').rejects.toThrow(/API_BAD_REQUEST.*没读：目标经链接.*工程外/s);
    }
    const ok = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'res.readProjectFile', { path: 'top.v' }) as any;
    expect(ok.content).toContain('module top');
  });

  it('批次二·compile.closure：R152 绑定权威——未绑定进 bindingErrors，补录后进闭包', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder a1(); endmodule',
      'D:/p/adder.v': 'module adder; endmodule',
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { adder: 'adder.v' } }),
    } });
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const c = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'compile.closure', { uri: 'D:/p/top.v' }) as any;
    expect(c.topModule).toBe('top');
    expect(c.files).toContain('adder.v');                        // 已显式绑定 ⇒ 定义文件入闭包
    expect(c.bindingErrors ?? []).toEqual([]);
    // 未绑定的对照面：拆表 ⇒ 实例进 bindingErrors（R152：⛔ 同名自动兜底）
    await executeTool(ctx(PROD) as never, CALLER_UI, 'bindings.set', { celltype: 'adder', part: null });
    const c2 = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'compile.closure', { uri: 'D:/p/top.v' }) as any;
    expect(c2.files).not.toContain('adder.v');
    expect((c2.bindingErrors ?? []).some((s: string) => s.includes('adder'))).toBe(true);
  });
});

describe('阶段三·给 agent 的四档深度（D0 全表／D1 单颗预演／D2 自检／D3 账本）', () => {
  // RPC 那条线的调用档案：端点＝rpc、身份＝ui（画布）、非交互（审批得由执行器出）。
  const RPC_CALLER = { surface: 'rpc', subject: 'ui', interactive: false } as const;
  const flush = async () => {
    await new Promise((r) => setTimeout(r, 5));                              // 审计是 fire-and-forget：等它入缓冲
    await vscode.commands.executeCommand('verilogViz.auditFlush');
  };
  const dayFile = (root: string) => {
    const day = auditDay();
    const bytes = vscode.state.files.get(vscode.Uri.file(`${root}/.vv/audit/trace-${day}.jsonl`).path.toLowerCase());
    expect(bytes).toBeTruthy();                                              // ⛔ 让"没落盘"读成"零行"
    return new TextDecoder().decode(bytes!).split('\n').filter(Boolean).map((l) => JSON.parse(l));
  };

  it('D1 sys.describeTool：预演说清"哪道闸会拦"，⛔ 真打一枪（有副作用那颗零落账）', async () => {
    await boot({ folders: ['D:/z1'], seed: {
      'D:/z1/.vv/project.json': '{"kind":"project"}',
      'D:/z1/.vv/api.json': JSON.stringify({ tools: { 'host.getAllBindings': { surfaces: [] } } }),   // 工程把这颗的端点裁光
      'D:/z1/main.djs': '{"cells":[]}',
    } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const d = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.describeTool', { tool: 'fs.rename' }) as any;
    expect(d.card.schema.properties.uri).toBeTruthy();                       // registry 卡（标题/描述/参数 schema）
    expect(d.contract.perm).toBe('file-write');                              // 契约卡（perm/sideEffects/surfaces/审批）
    expect(d.gates.missingArgs).toEqual(['uri', 'newName']);                  // 必填预演与 executeTool 同一把尺（同一份 schema.required）
    expect(d.gates.verdict).toBe('blocked');
    expect(d.gates.blockers.filter((s: string) => /缺必填实参/.test(s))).toHaveLength(1);
    const ok = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.describeTool',
      { tool: 'fs.rename', args: { uri: 'D:/z1/main.djs', newName: 'x.djs' } }) as any;
    expect(ok.gates.verdict).toBe('ready');                                  // 补齐实参＝预演放行（仍⛔ 执行）
    const cut = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.describeTool',
      { tool: 'host.getAllBindings', surface: 'rpc' }) as any;
    expect(cut.gates.surfaceOpen).toBe(false);                               // 工程覆盖裁光端点，预演当场说得出
    expect(cut.gates.blockers.filter((s: string) => /端点未开放/.test(s))).toHaveLength(1);
    // 闸②两半分开报：rpc 总闸开着而**这颗的 surfaces 被裁光** ⇒ 文案指工具那一半（⛔ 让 agent 去拧总闸）
    expect(cut.gates.surfaceGlobalOpen).toBe(true);
    expect(cut.gates.surfaceInTool).toBe(false);
    expect(cut.gates.blockers[0]).toContain('契约里这颗的 surfaces');
    // R160 批次三开闸后改判：agent 那条线（mcp）**总闸已开**——sys.selfCheck 在 mcp 面预演＝ready；
    // "总闸关着进不来"的取证位换给 cli（仍关）。放开写面进 mcp＝逐颗显式拍板（vscodeShell ⑤ 锁看着）。
    const mcp = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.describeTool', { tool: 'sys.selfCheck', surface: 'mcp' }) as any;
    expect(mcp.gates.surfaceInTool).toBe(true);
    expect(mcp.gates.surfaceGlobalOpen).toBe(true);
    expect(mcp.gates.verdict).toBe('ready');
    const cli = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.describeTool', { tool: 'sys.selfCheck', surface: 'cli' }) as any;
    expect(cli.gates.surfaceInTool).toBe(true);
    expect(cli.gates.surfaceGlobalOpen).toBe(false);
    expect(cli.gates.blockers[0]).toContain('surfacesGlobal');
    // 词表外的 surface 实参⛔ 静默采纳（那会把"我写错了"读成"那条线不通"）：回落并如实记一笔
    const typo = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.describeTool', { tool: 'fs.rename', surface: 'ipc' }) as any;
    expect(typo.asked.surfaceFallback).toBe(true);
    expect(typo.asked.surface).toBe('mcp');                                   // 按调用方自己那条判
    expect(typo.gates.surfaceOpen).toBe(true);
    const ghost = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.describeTool', { tool: 'no.such' }) as any;
    expect(ghost.card).toBeNull();
    expect(ghost.contract).toBeNull();
    expect(ghost.gates.blockers.filter((s: string) => /未登记|契约缺账/.test(s))).toHaveLength(2);   // 闸①双查的两半各说一句
    await flush();
    const log = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.readAudit', { limit: 200 }) as any;
    expect(log.lines.filter((l: any) => l.tool === 'fs.rename')).toEqual([]);                       // 正件：预演⛔ 碰 handler
    expect(log.lines.some((l: any) => l.tool === 'sys.describeTool' && l.verdict === 'auto')).toBe(true);
  });

  it('D2 sys.selfCheck：挂账⛔ 算故障，而档案告警/覆盖被拒/缓冲三张脸必进 findings', async () => {
    await boot({ folders: ['D:/z2'], seed: { 'D:/z2/.vv/project.json': '{"kind":"project"}' } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    await flush();                                                            // 先清缓冲：pending 不许是别的用例留下的
    const s = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.selfCheck', { probe: { tool: 'fs.rename', args: {} } }) as any;
    expect(s.audit.ready).toBe(true);
    expect(s.audit.pending).toBe(0);
    expect(s.drift.registeredOffContract).toEqual([]);                        // 契约说谎那一半＝真故障
    expect(s.drift.pendingHandlers).toEqual([]);                                     // 批次六收尾：契约挂账全落地（pending 清零是状态不是巧合）         // 那三颗由命令直调＝挂账（状态），⛔ 让 verdict 响
    expect(s.contractTools).toBeGreaterThanOrEqual(s.registeredTools);        // 方向也钉住：挂账只可能"契约多"，反向是漂移
    expect(s.verdict).toBe('ready');
    expect(s.findings).toEqual([]);
    expect(s.probe.verdict).toBe('blocked');                                  // probe＝顺手预演一颗，与 D1 同尺
    expect(s.probe.missingArgs).toEqual(['uri', 'newName']);

    // 档案告警：绑了不存在的 profile＝该调用方 fail-closed；agent 未绑＝照旧放行（所以这颗自检打得响）
    await boot({ folders: ['D:/z3'], seed: {
      'D:/z3/.vv/project.json': '{"kind":"project"}',
      'D:/z3/.vv/api.grants.json': JSON.stringify({ schemaVersion: '0.3.1', subjects: { 'mcp:agent': 'ghost' }, profiles: {} }),
    } });
    const g = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.selfCheck', {}) as any;
    expect(g.grants.present).toBe(true);
    expect(g.grants.active).toBe(true);
    expect(g.grants.bound['mcp:agent']).toEqual([]);                          // fail-closed 落进读数＝白名单空
    expect(g.grants.notes.join('')).toContain('查无此档案');
    expect(g.verdict).toBe('attention');
    expect(g.findings.some((f: string) => /授权档案/.test(f))).toBe(true);

    // 覆盖被拒：动固有属性＝整份拒绝；"沿用默认账"这句话现在有读数可证（⛔ 只活在会消失的弹窗里）
    await boot({ folders: ['D:/z4'], seed: {
      'D:/z4/.vv/project.json': '{"kind":"project"}',
      'D:/z4/.vv/api.json': JSON.stringify({ tools: { 'host.getConfig': { perm: 'write' } } }),
    } });
    const o = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.selfCheck', {}) as any;
    expect(o.override.present).toBe(true);
    expect(o.override.rejects.join('')).toContain('固有属性');
    expect(o.override.narrowed).toBe(false);
    expect(o.verdict).toBe('attention');
    expect(await executeTool(ctx(PROD) as never, RPC_CALLER, 'host.getConfig', {})).toBeTruthy();  // 默认账照旧放行
  });

  it('阶段三·换工程＝生效契约从默认账重算：同一颗 rpc 调用前一扇被裁、后一扇放行', async () => {
    // 为什么单独立一颗：`refreshApiContract`（旧名 `loadProjectApiOverride`）修前只在"读到覆盖档"时重算 merged——没有覆盖档的那扇
    // 沿用**上一扇的收窄**，而句头注写着"文件不存在＝静默"。自检把 narrowed 暴露成读数后这格才看得见。
    const { executeTool } = await import('../../extension/src/toolRegistry');
    await boot({ folders: ['D:/y1'], seed: {
      'D:/y1/.vv/project.json': '{"kind":"project"}',
      'D:/y1/.vv/api.json': JSON.stringify({ tools: { 'host.getAllBindings': { surfaces: [] } } }),
    } });
    await expect(executeTool(ctx(PROD) as never, RPC_CALLER, 'host.getAllBindings', {})).rejects.toThrow(/\[API_SURFACE_DENIED\]/);
    await boot({ folders: ['D:/y2'], seed: { 'D:/y2/.vv/project.json': '{"kind":"project"}' } });   // 这扇⛔ 覆盖档
    const out = await executeTool(ctx(PROD) as never, RPC_CALLER, 'host.getAllBindings', {});
    expect(typeof out).toBe('object');                                        // 收窄没跟着搬家
  });

  it('R434／#204·那份工程档**在场而读不动**＝第三态上屏：自检说得出"本次按默认范围运行"，⛔ 说成"没那份档"', async () => {
    // 三态在扩展壳的**行为**腿（桌面对应那几臂＝cargo `overlay_three_states_…`・`grants_three_states_…`・`self_check_answers_the_three_states` ④）。
    // 假宿主那颗 `failReads` 带的是⛔ 是 FileNotFound 的码——旧桩一律抛裸 `Error`＝按码分档这条路在这里⛔ 存在（#129 同一课）。
    const narrow = JSON.stringify({ surfacesGlobal: { rpc: false } });
    await boot({ folders: ['D:/w3'], seed: {
      'D:/w3/.vv/project.json': '{"kind":"project"}',
      'D:/w3/.vv/api.json': narrow,
      'D:/w3/.vv/api.grants.json': JSON.stringify({ subjects: { rpc: 'builder' }, profiles: { builder: [] } }),
    } });
    vscode.state.failReads = ['.vv/api.json', '.vv/api.grants.json'];
    vscode.state.failReadCode = 'NoPermissions';
    const { executeTool } = await import('../../extension/src/toolRegistry');
    // ⚠ 问自检要用 **mcp** 那颗调用方：`sys.selfCheck` 的端点集＝["mcp","cli"]（rpc ⛔ 在册），
    //   拿 RPC_CALLER 问它＝吃 SURFACE_DENIED，与这份档读不读得动⛔ 相干（上一版就是我这条夹具错）。
    const MCP_CALLER = { surface: 'mcp', subject: 'agent', interactive: false } as const;
    const o: any = await executeTool(ctx(PROD) as never, MCP_CALLER, 'sys.selfCheck', {});
    expect(o.override.present, '那份档确实在盘上——第三态⛔ 是缺席').toBe(true);
    expect(String(o.override.readError), '事实串要交得出是哪颗档').toContain('.vv/api.json');
    expect(o.override.narrowed, '读不动＝那份收窄这轮没生效（⛔ 跟着 present 说"已收窄"）').toBe(false);
    expect(o.override.rejects, '读不动⛔ 混进"没认的字段"那一数').toEqual([]);
    expect(String(o.grants.readError), '档案闸③同一颗三态').toContain('.vv/api.grants.json');
    expect(o.grants.active, '读不动的档案＝这道自设的闸当作未设置（与解析失败同一档下落）').toBe(false);
    expect(String(o.findings.join(''))).toContain('读不出来');
    // 那份被读不动的收窄**没把自己加严**：闸②照默认账放行（这半句是"读失败⛔ 能顺手关门"的反钉）
    await expect(executeTool(ctx(PROD) as never, RPC_CALLER, 'host.getAllBindings', {})).resolves.toBeTruthy();

    // 对照臂：同一份收窄、读得动的那一扇——闸②当场拒（⛔ 让第三态那颗绿替这一臂演过"读不动也没生效"）
    await boot({ folders: ['D:/w4'], seed: { 'D:/w4/.vv/project.json': '{"kind":"project"}', 'D:/w4/.vv/api.json': narrow } });
    await expect(executeTool(ctx(PROD) as never, RPC_CALLER, 'host.getAllBindings', {})).rejects.toThrow(/\[API_SURFACE_DENIED\]/);
    const c: any = await executeTool(ctx(PROD) as never, MCP_CALLER, 'sys.selfCheck', {});
    expect(c.override.readError, '读得动＝那颗键交 null（⛔ 整颗键消失，也⛔ 常驻一串谎）').toBeNull();
    expect(c.override.narrowed, '读得动的那一份收窄＝真生效（对照臂：⛔ 让第三态那颗绿替这一臂演过）').toBe(true);
  });

  it('阶段三·一颗调用一个号：ToolError.traceId == 账上那行 == RPC 回包那颗（拿"被拒"两字能反查到闸）', async () => {
    const grants = JSON.stringify({ schemaVersion: '0.3.1', subjects: { ui: 'builder' }, profiles: { builder: ['host.getConfig'] } });
    await boot({ folders: ['D:/z5'], seed: { 'D:/z5/.vv/project.json': '{"kind":"project"}', 'D:/z5/.vv/api.grants.json': grants } });
    const { executeTool, ToolError } = await import('../../extension/src/toolRegistry');
    const { dispatchAndReply } = await import('../../extension/src/dispatch');
    let caught: any;
    try { await executeTool(ctx(PROD) as never, RPC_CALLER, 'host.copyToSandbox', { files: [] }); } catch (e) { caught = e; }
    expect(caught).toBeInstanceOf(ToolError);
    expect(caught.code).toBe('NOT_GRANTED');
    expect(String(caught.traceId)).toMatch(/^[0-9a-f]{8}$/);
    const got: any[] = [];
    await dispatchAndReply(ctx(PROD) as never, (m) => { got.push(m); }, { id: 'q1', method: 'copyToSandbox', args: { files: [] } });
    await dispatchAndReply(ctx(PROD) as never, (m) => { got.push(m); }, { id: 'q2', method: 'getConfig', args: {} });
    expect(got[0].ok).toBe(false);
    expect(got[0].error).toContain('API_NOT_GRANTED');
    expect(got[0].trace).toBeTruthy();
    expect(got[0].trace).not.toBe(caught.traceId);                            // 两次调用＝两颗号（⛔ 复用，也⛔ 落账侧现算）
    expect(got[1].ok).toBe(true);                                             // 白名单里那颗照旧通
    expect(got[1].trace).toBeUndefined();                                     // 放行那格⛔ 造号
    await flush();
    const vs = dayFile('D:/z5');
    for (const t of [caught.traceId, got[0].trace]) {
      const line = vs.find((v: any) => v.traceId === t);
      expect(line?.verdict).toBe('not-granted');
      expect(String(line?.note)).toContain('API_NOT_GRANTED');
      expect(line?.subject).toBe('ui');                                       // 身份/端点两颗槽也顺带对账
      expect(line?.channel).toBe('rpc');
    }
    expect(vs.filter((v: any) => v.traceId).length).toBeGreaterThan(1);
  });
});

describe('R160 批次四 四-1：活体探针（activationTrail / sys.ping / sys.ctxSnapshot / getStatus 扩容）', () => {
  it('boot 后 sys.ping：alive＋activation.done＋检查点全程在册＋桥 seam 如实报 skipped', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule' } });
    // 桥补点在 activate 尾部的 promise 链上（读覆盖档→起桥）——负载下可能晚于 boot 的那一拍 setTimeout(0)，
    // ⛔ 把"再等一拍"的时序赌注写进逐字序断言（首跑 flake 亲证）；轮询到 bridge 落账或超时，两态都如实。
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    let r: any;
    for (let i = 0; i < 20; i++) {
      r = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.ping', {});
      // 轮询到**补点落账**（⛔ 只看 skipped——skipped 在 startMcpBridge 同步体里写，mark 在其后的 .then，两者间有竞）
      if (/^bridge:/.test(String(r.activation.checkpoints[r.activation.checkpoints.length - 1]?.stage || ''))) break;
      await new Promise((res) => setTimeout(res, 10));
    }
    expect(r.alive).toBe(true);
    expect(r.activation.done).toBe(true);
    expect(r.activation.failedAfter).toBe(null);
    const stages = r.activation.checkpoints.map((c: any) => c.stage);
    expect(stages.slice(0, 6)).toEqual(['tools', 'trees', 'commands-watchers', 'editors', 'serializer', 'done']);   // 同步体逐字序
    expect(stages.slice(6)).toEqual(['bridge:off']);                                                                   // 台架 seam＝恒 off
    expect(r.bridge.listening).toBe(false);
    expect(r.bridge.skipped).toContain('VV_MCP');
  });

  it('登记簿语义：断头位＝最后一颗检查点（半活假象从此一枪可诊）；markFail 压 done', async () => {
    const trail = await import('../../extension/src/activationTrail');
    trail.markActivationStart();
    trail.markActivated('tools');
    trail.markActivated('trees');
    let s = trail.activationSnapshot();
    expect(s.done).toBe(false);
    expect(s.failedAfter).toBe('trees');                       // 模拟：activate 死在 trees 之后——读数直指断头段
    trail.markActivationFail('watchers', new Error('boom'));
    s = trail.activationSnapshot();
    expect(s.done).toBe(false);
    expect(s.failedAfter).toBe('watchers');
    expect(s.checkpoints[s.checkpoints.length - 1].err).toContain('boom');
  });

  it('sys.ctxSnapshot：编辑器在场报编辑器；webview 抢焦（编辑器=undefined）时 lastTextUri 粘滞照报——null 也是真话', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule' } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file('D:/p/top.v'));
    vscode.state.activeEditor = { document: doc, viewColumn: 1, revealRange: () => { } };
    for (const fn of vscode.state.activeEditorListeners) await fn(vscode.state.activeEditor);   // 真宿主语义：事件驱动 trackLastTextEditor
    let c = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.ctxSnapshot', {}) as any;
    expect(c.activeEditor.path).toContain('top.v');
    expect(c.lastTextUri).toContain('top.v');
    expect(c.compilePanel.open).toBe(true);                    // boot 的自动开面板路（PROD+内置＝弹）
    vscode.state.activeEditor = undefined;                     // webview/custom editor 抢焦＝真宿主语义
    for (const fn of vscode.state.activeEditorListeners) await fn(undefined);
    c = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.ctxSnapshot', {}) as any;
    expect(c.activeEditor).toBe(null);
    expect(c.lastTextUri).toContain('top.v');                  // 粘滞不丢（P3 案族）
    expect(Array.isArray(c.visibleTabs)).toBe(true);           // 桩无 tabGroups＝[]，字段必须在
  });

  it('sys.getStatus 扩容：活体四格（activation/bridge/openDocs/lastCompile）齐活且形状如实', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; endmodule' } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const g = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'sys.getStatus', {}) as any;
    expect(g.activation.done).toBe(true);
    expect(g.bridge).toHaveProperty('listening');
    expect(Array.isArray(g.openDocs)).toBe(true);
    expect(g.lastCompile === null || typeof g.lastCompile.entry === 'string').toBe(true);
  });
});

describe('R160 批次四 四-2：绑定链可解释性双枪（bindings.explain / res.readBindingTables）', () => {
  const explain = async (doc: string, instance: string) => {
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    return await executeTool(ctx(PROD) as never, CALLER_AGENT, 'bindings.explain', { doc, instance }) as any;
  };
  it('resolved（前缀键命中）：hit 形状/经路/文件三格如实', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder u1(); endmodule',
      'D:/p/adder.v': 'module adder; endmodule',
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: [], bindings: { 'top.v::adder': 'adder.v' } }),
    } });
    const r = await explain('top.v', 'adder');
    expect(r.verdict).toBe('resolved');
    expect(r.hit.keyKind).toBe('prefix');
    expect(r.hit.folded).toBe('adder.v');
  });
  it('近层压远层：根层与子层同指一合并键 ⇒ hit 在子层（与合并序同一把尺）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/sub/main.v': 'module main; adder u1(); endmodule',
      'D:/p/sub/sub_adder.v': 'module adder; endmodule',
      'D:/p/root_adder.v': 'module adder; endmodule',
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: [], bindings: { 'sub/main.v::adder': 'root_adder.v' } }),
      'D:/p/sub/.verilogviz.json': JSON.stringify({ circuits: [], bindings: { 'main.v::adder': 'sub_adder.v' } }),
    } });
    const r = await explain('sub/main.v', 'adder');
    expect(r.verdict).toBe('resolved');
    expect(r.hit.layer).toBe('sub');
    expect(r.hit.folded).toBe('sub/sub_adder.v');
  });
  it('BINDING_MISSING：hint 直接给出可照打的 bindings.set 实参形状', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder u1(); endmodule',
      'D:/p/adder.v': 'module adder; endmodule',
    } });
    const r = await explain('top.v', 'adder');
    expect(r.verdict).toBe('BINDING_MISSING');
    expect(r.hint).toContain('bindings.set');
    expect(r.hint).toContain('top.v::adder');
    // 与闭包同尺证人：closureOf 对同一现场报 BINDING_MISSING（两枪⛔ 分家）
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const job = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'compile.closure', { uri: 'D:/p/top.v' }) as any;
    expect(String((job.bindingErrors || []).join(''))).toContain('BINDING_MISSING');
  });
  it('NO_SUCH_INSTANCE：解析器眼里没这颗⇒点名在场实例', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/top.v': 'module top; adder u1(); endmodule' } });
    const r = await explain('top.v', 'ghost');
    expect(r.verdict).toBe('NO_SUCH_INSTANCE');
    expect(r.instances).toEqual(['adder']);
  });
  it('BINDING_UNRESOLVED_RECORD：值指的文件不含该模块（defines 如实报）；文件失踪同 verdict 不同 hint', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder u1(); endmodule',
      'D:/p/other.v': 'module other; endmodule',
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: [], bindings: { 'top.v::adder': 'other.v' } }),
    } });
    const r = await explain('top.v', 'adder');
    expect(r.verdict).toBe('BINDING_UNRESOLVED_RECORD');
    expect(r.defines).toEqual(['other']);
    expect(r.hint).toContain('other.v');
  });
  it('SCHEMA_INVALID 与 djs 绑到电路的 warn：终点检查两岔口', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder u1(); mux u2(); endmodule',
      'D:/p/x.djs': '{"cells":[]}',
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: ['x.djs'], bindings: { 'top.v::adder': 'notes.txt', 'top.v::mux': 'x.djs' } }),
    } });
    const bad = await explain('top.v', 'adder');
    expect(bad.verdict).toBe('SCHEMA_INVALID');
    const circ = await explain('top.v', 'mux');
    expect(circ.verdict).toBe('resolved');
    expect(circ.role).toBe('circuit');
    expect(circ.warn).toContain('circuits');
  });
  it('res.readBindingTables：根→文档目录逐层原文＋协议外键', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/sub/main.djs': '{"cells":[]}',
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: ['x.djs'], bindings: { a: 'b.djs' }, mine: 1 }),
      'D:/p/sub/.verilogviz.json': JSON.stringify({ circuits: [], bindings: { 'main.djs::c': 'd.djs' } }),
    } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const t = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'res.readBindingTables', { doc: 'sub/main.djs' }) as any;
    expect(t.chain.map((l: any) => l.dir)).toEqual(['/', 'sub']);
    expect(t.chain[0].exists).toBe(true);
    expect(t.chain[0].extraKeys).toEqual(['mine']);
    expect(t.chain[1].bindings).toEqual({ 'main.djs::c': 'd.djs' });
    expect(t.truncated).toBe(false);
  });
});

describe('R157 绑定链六连（2026-10-18 用户绑定链实机投诉）：树元素右键 / 建表即写全 / 多层点名 / 聚焦 / 落表即时可见', () => {
  const diskMeta = (p: string) => JSON.parse(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file(p).path.toLowerCase())!));

  it('① view 右键传数据节点 Node{uri}：bindParts/compileAndShow 直中（⛔"先在文件上右键"族）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder u1(); endmodule',
      'D:/p/adder.v': 'module adder; endmodule',
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: [], bindings: { adder: 'adder.v' } }),
      'D:/p/main.djs': '{"cells":[{"type":"Subcircuit","celltype":"adder"}]}',
      'D:/p/adder.djs': '{"cells":[]}',
    } });
    // trees getChildren 的真形状＝Node（provider 数据对象），view/item/context 第一参就是它
    await vscode.commands.executeCommand('verilogViz.bindParts', { label: 'main.djs', desc: '', uri: vscode.Uri.file('D:/p/main.djs'), kind: 'file' });
    const qp = vscode.state.quickPicks[0];
    expect(qp).toBeTruthy();
    expect(qp.title).toContain('main.djs');
    expect(vscode.state.infoMessages.some((m: string) => m.includes('先在文件'))).toBe(false);
    await vscode.commands.executeCommand('verilogViz.compileAndShow', { label: 'top.v', desc: '', uri: vscode.Uri.file('D:/p/top.v'), kind: 'file' });
    expect(vscode.state.infoMessages.some((m: string) => m.includes('先打开一个 Verilog 源码文件'))).toBe(false);
    const pushPanel = vscode.state.panels.find((p: any) => p.viewType === 'verilogVisualizer');
    const job = [...(pushPanel?.messageLog || [])].reverse().find((m: any) => m.vvh === 'push' && m.op === 'compile');
    expect(job).toBeTruthy();
  });

  it('② 无表文档「打开绑定配置」：建表即写全（⛔ 交空壳给用户看）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/fresh/new.djs': '{"cells":[{"type":"Subcircuit","celltype":"counter"}]}',
      'D:/p/fresh/counter.djs': '{"cells":[]}',
    } });
    await vscode.commands.executeCommand('verilogViz.openBindingConfig', vscode.Uri.file('D:/p/fresh/new.djs'));
    expect(diskMeta('D:/p/fresh/.verilogviz.json').bindings).toEqual({ 'new.djs::counter': 'counter.djs' });   // 建表即写全＝前缀键（v0.4），值按表层相对
    expect(vscode.state.infoMessages.some((m: string) => m.includes('绑定配置＝'))).toBe(true);
  });

  it('③ 空实例文档建表＝仍是空壳（⛔ 无米之炊也⛔ 挂命令）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/fresh/new.djs': '{"cells":[]}' } });
    await vscode.commands.executeCommand('verilogViz.openBindingConfig', vscode.Uri.file('D:/p/fresh/new.djs'));
    expect(diskMeta('D:/p/fresh/.verilogviz.json').bindings).toEqual({});
  });

  it('④ 绑定弹窗文件级点名（R158 裁决）：只列本档实例；写回按**表层相对**折前缀键', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/sub/main.djs': '{"cells":[{"type":"Subcircuit","celltype":"ctrl"}]}',
      'D:/p/sub/ctrl.djs': '{"cells":[{"type":"Subcircuit","celltype":"adder"}]}',
      'D:/p/sub/adder.djs': '{"cells":[]}',
    } });
    await vscode.commands.executeCommand('verilogViz.bindParts', vscode.Uri.file('D:/p/sub/main.djs'));
    const qp = vscode.state.quickPicks[0];
    // R158 文件级作用域（用户裁决）：main.djs 的弹窗＝它自己的实例清单——
    //   ⛔ 深层 ctrl 内部的 adder 进账（那是"正在渲染的电路"的账，归画布提示条/audit，全层 BFS 那格盯着）
    expect(qp.items.filter((i: any) => i.key).map((i: any) => i.key)).toEqual(['sub/main.djs::ctrl']);
    qp.activeItems = [qp.items.find((i: any) => i.key === 'sub/main.djs::ctrl')];
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    qp.activeItems = [qp.items.find((i: any) => i.label === 'sub/ctrl.djs')];   // 候选＝根相对名（同一颗 picker 换 items）
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    const meta = diskMeta('D:/p/sub/.verilogviz.json');
    expect(meta.bindings['main.djs::ctrl']).toBe('ctrl.djs');   // 键与值都按表层相对进表（读侧折叠的镜像）
    expect(meta.bindings['sub/main.djs::ctrl']).toBeUndefined(); // ⛔ 根相对原样进表＝读侧折成 sub/sub 的错位
  });

  it('⑤ 层次树点行带实例名 ⇒ 弹窗聚焦那颗行（activeItems resolve 到写回主键；第二参⛔ 动第一参旧形状）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/sub/main.djs': '{"cells":[{"type":"Subcircuit","celltype":"ctrl"}]}',
      'D:/p/sub/ctrl.djs': '{"cells":[{"type":"Subcircuit","celltype":"adder"}]}',
      'D:/p/sub/adder.djs': '{"cells":[]}',
    } });
    const trees = await import('../../extension/src/trees');
    trees.setActiveSandboxDoc('sub/main.djs', ['ctrl']);
    const hierarchy = vscode.state.treeProviders['verilogViz.sandboxHierarchy'];
    const item = await hierarchy.getTreeItem((await hierarchy.getChildren())[0]);
    expect(String(item.command?.arguments?.[0])).toContain('sub/main.djs');   // 旧证人形状不破
    expect(item.command?.arguments?.[1]).toBe('ctrl');
    // 右键路径：view 传行 Node（kind=instance 无 uri）⇒ 活动文档兜底 + label 作聚焦
    await vscode.commands.executeCommand('verilogViz.bindParts', { label: 'ctrl', desc: '', kind: 'instance' });
    let qp = vscode.state.quickPicks[0];
    expect(qp.title).toContain('main.djs');
    expect(qp.activeItems.map((i: any) => i.key)).toEqual(['sub/main.djs::ctrl']);   // 裸实例名 resolve 到写回主键
    await vscode.commands.executeCommand('verilogViz.bindParts', vscode.Uri.file('D:/p/sub/main.djs'), 'ctrl');
    qp = vscode.state.quickPicks[1];   // 新会话顶掉旧会话（singleton）
    expect(qp.activeItems.map((i: any) => i.key)).toEqual(['sub/main.djs::ctrl']);
  });

  it('⑥ R158 文件级作用域（.v 侧）：弹窗只列本文件例化行（⛔ 闭包全文件 tally）＋候选只列编译域', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder u1(); endmodule',
      'D:/p/adder.v': 'module adder; full_adder f1(); endmodule',   // 深层：full_adder 是 adder.v 的内部实例
      'D:/p/full_adder.v': 'module full_adder; endmodule',
      'D:/p/parts/counter.djs': '{"cells":[]}',
    } });
    await vscode.commands.executeCommand('verilogViz.bindParts', vscode.Uri.file('D:/p/top.v'));
    const qp = vscode.state.quickPicks[0];
    // 修前＝闭包 tally：top.v 的 adder + adder.v 的 full_adder 全上榜（"任何文件都丢全量"）
    expect(qp.items.filter((i: any) => i.key).map((i: any) => i.label)).toEqual(['adder']);
    qp.activeItems = [qp.items[0]];
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    const labels = qp.items.map((i: any) => i.label);                                  // 同一颗 picker 换到二级
    expect(labels).toContain('adder.v');                       // 编译域候选在册
    expect(labels).not.toContain('parts/counter.djs');          // ⛔ 沙盒域文件混进 .v 弹窗（两域混用观感主源）
  });

  it('⑦ R158 候选分域（.djs 侧）：部件弹窗⛔ 列 .v 文件', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/main.djs': '{"cells":[{"type":"Subcircuit","celltype":"adder"}]}',
      'D:/p/adder.v': 'module adder; endmodule',
      'D:/p/alt_impl.djs': '{"cells":[]}',
    } });
    await vscode.commands.executeCommand('verilogViz.bindParts', vscode.Uri.file('D:/p/main.djs'));
    const qp = vscode.state.quickPicks[0];
    qp.activeItems = [qp.items[0]];
    qp.accept();
    await new Promise((r) => setTimeout(r, 0));
    const labels = qp.items.map((i: any) => i.label);                                  // 同一颗 picker 换到二级
    expect(labels).toContain('alt_impl.djs');
    expect(labels).not.toContain('adder.v');                    // ⛔ 编译域文件混进沙盒弹窗
  });
});

describe('R160 批次四 四-3：解析并呈与层次树（res.parseFile / compile.hierarchy）', () => {
  const call = async (id: string, args: Record<string, unknown>) => {
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    return await executeTool(ctx(PROD) as never, CALLER_AGENT, id, args) as any;
  };

  it('parseFile 双栏并呈：main 端口/连接结构化、lite 名单——P5 案底（dff 族）当场可见', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/pf_top.v': 'module pf_top(input a, output y); dff u_dff(.d(a)); adder u_adder(.a(a), .b(a), .s(y)); endmodule\n',
    } });
    const r = await call('res.parseFile', { path: 'pf_top.v' });
    expect(r.kind).toBe('verilog');
    expect(r.parsers.main.modules[0].name).toBe('pf_top');
    expect(r.parsers.main.modules[0].ports.map((p: any) => p.direction)).toEqual(['input', 'output']);
    expect(r.parsers.main.instances.map((i: any) => i.module)).toEqual(['dff', 'adder']);
    expect(r.parsers.main.instances[0].name).toBe('u_dff');               // 实例名只活在 main 栏（lite 按模块名去重）——并呈的意义
    expect(r.parsers.lite.instances).toEqual(['dff', 'adder']);
    expect(r.divergence.mainSelfDiff).toContain('dff');                    // 主栏 parseVerilogInstances 跳 dff、parseInstantiations 不跳＝r80 案底现形
    expect(r.primitivesIgnored.onlyInstancesTable).toContain('dff');
  });

  it('parseFile .djs 单栏：cells 计数/subcircuits/inputs/outputs 与解析错误如实', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/m.djs': '{"cells":[{"type":"Input","net":"a"},{"type":"Subcircuit","celltype":"counter"},{"type":"Subcircuit","celltype":"counter"},{"type":"Output","net":"y"}]}',
      'D:/p/bad.djs': '{oops',
    } });
    const r = await call('res.parseFile', { path: 'm.djs' });
    expect(r.kind).toBe('djs');
    expect(r.cells).toBe(4);
    expect(r.subcircuits).toEqual(['counter']);      // 名去重＝审计族同词表
    expect(r.inputs).toEqual(['a']);
    expect(r.outputs).toEqual(['y']);
    const bad = await call('res.parseFile', { path: 'bad.djs' });
    expect(bad.parseError).toBeTruthy();
    expect(bad.cells).toBe(0);
  });

  it('parseFile 两态拒绝都给 hint（缺档 NOT_FOUND 与越域 BAD_EXT 分岔）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/note.md': 'hi' } });
    const ghost = await call('res.parseFile', { path: 'ghost.v' });
    expect(ghost.verdict).toBe('NOT_FOUND');
    expect(ghost.hint).toContain('res.listProject');
    const ext = await call('res.parseFile', { path: 'note.md' });
    expect(ext.verdict).toBe('BAD_EXT');
    expect(ext.hint).toContain('res.readProjectFile');
  });

  // 重载临界测试（12000 模块环＝单跑 ~3.4s，默认 5s 帽在满载/同档并发下会被顶破——
  // R447 现读钉的漂移；本测试断言的是 256KB 截断语义⛔ 不是墙钟，显式放宽＝differentialRig 先例）。
  it('parseFile 帽 256KB：超长文件截数组并标 truncated＋capBytes（⛔ 静默截半当全貌）', async () => {
    const mods: string[] = [];
    for (let i = 0; i < 12000; i++) mods.push('module m' + i + '(input a, output y); endmodule');
    await boot({ folders: ['D:/p'], seed: { 'D:/p/fat.v': mods.join('\n') } });
    const r = await call('res.parseFile', { path: 'fat.v' });
    expect(r.truncated).toBe(true);
    expect(r.capBytes).toBe(262144);
    expect(r.parsers.main.modules.length).toBeLessThan(12000);
  }, 20000);

  it('R238／#170 同一顶帽按**标签的单位**绑：中文正文单位≤帽而字节>帽＝旧形整份放行', async () => {
    const one = '电源信号与地之间的去耦说明段'.repeat(2);   // 26 个单位＝78 字节：两形在这一格里分得开
    const cells: unknown[] = [];
    const nets: string[] = [];
    for (let i = 0; i < 7000; i++) { cells.push({ type: 'Input', net: one }); nets.push(one); }
    const arrJson = JSON.stringify(nets);
    expect(arrJson.length, '夹具资格：单位那一维必须⛔ 越帽（旧形照放行才分得开两形）').toBeLessThan(262144);
    expect(Buffer.byteLength(arrJson, 'utf8'), '夹具资格：字节那一维必须越帽').toBeGreaterThan(262144);
    await boot({ folders: ['D:/p'], seed: { 'D:/p/cjk.djs': JSON.stringify({ cells }) } });
    const r = await call('res.parseFile', { path: 'cjk.djs' });
    expect(r.truncated, '帽数的是 UTF-16 位＝~768KB 中文正文整份交给 agent，而回包照写 capBytes 262144').toBe(true);
    expect(r.capBytes).toBe(262144);
    const shipped = Buffer.byteLength(JSON.stringify(r), 'utf8');
    expect(shipped, `帽没真绑住交回的那一份：${shipped}B > 262144B`).toBeLessThanOrEqual(262144);
  });

  it('R238／#170 res.parseFile 的 bytes＝盘上 UTF-8 字节（旧形报 text.length＝中文报小三倍）', async () => {
    const body = '// 电源与地之间的去耦说明\nmodule top(input a, output y); endmodule\n';
    expect(Buffer.byteLength(body, 'utf8'), '夹具资格：这颗文件必须含中文，否则两形相等＝格恒真').toBeGreaterThan(body.length);
    await boot({ folders: ['D:/p'], seed: { 'D:/p/cjk.v': body } });
    const r = await call('res.parseFile', { path: 'cjk.v' });
    expect(r.bytes, '规模报小了＝agent 挑"整读还是按段读"靠的就是这颗数').toBe(Buffer.byteLength(body, 'utf8'));
  });

  it('hierarchy BFS 平表：chain/defFile/line/depth 齐；depth 请求越帽钳到 4', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/h_top.v': 'module h_top; h_mid m1(); endmodule',
      'D:/p/h_mid.v': 'module h_mid; h_leaf l1(); endmodule',
      'D:/p/h_leaf.v': 'module h_leaf; endmodule',
    } });
    const r = await call('compile.hierarchy', { entry: 'h_top.v', depth: 9 });
    expect(r.depthCap).toBe(4);
    expect(r.nodes.map((n: any) => n.chain).sort()).toEqual(['h_mid', 'h_mid/h_leaf']);
    const deep = r.nodes.find((n: any) => n.chain === 'h_mid/h_leaf');
    expect(deep.defFile).toBe('h_leaf.v');
    expect(deep.line).toBe(1);
    expect(deep.depth).toBe(2);
  });

  it('hierarchy 环守卫与树同道：a↔b 互实例化只停一次（chain 上已有＝跳，无无限递归）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/cy_a.v': 'module cy_a; cy_b b1(); endmodule',
      'D:/p/cy_b.v': 'module cy_b; cy_a a1(); endmodule',
    } });
    const r = await call('compile.hierarchy', { entry: 'cy_a.v' });
    expect(r.nodes.map((n: any) => n.chain)).toEqual(['cy_b', 'cy_b/cy_a']);   // 回头那颗 cy_b 在链上＝止
  });

  it('hierarchy 与 HierarchyTree 一把尺证人：同现场树第一层 == 工具第一层（主人抽取零漂移）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/h_top.v': 'module h_top; h_mid m1(); endmodule',
      'D:/p/h_mid.v': 'module h_mid; endmodule',
    } });
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file('D:/p/h_top.v'));
    vscode.state.activeEditor = { document: doc, viewColumn: 1, revealRange: () => { } };
    const hier = vscode.state.treeProviders['verilogViz.hierarchy'];
    hier.refresh?.();
    const treeKids = (await hier.getChildren()).map((n: any) => n.label);
    const r = await call('compile.hierarchy', { entry: 'h_top.v' });
    // T4 实例级：树 label＝实例名 ⫾ 工具 instance 字段（「树显示什么，agent 就问到什么」同尺）；
    // 工具的 module 字段＝类型（旧形 instance/module 两栏都塞类型＝实例栏冒充）。
    expect(r.nodes.filter((n: any) => n.depth === 1).map((n: any) => n.instance)).toEqual(treeKids);
    expect(r.nodes.filter((n: any) => n.depth === 1).map((n: any) => n.module)).toEqual(['h_mid']);
    expect(r.nodes.filter((n: any) => n.depth === 1).map((n: any) => n.line)).toEqual([1]);   // 例化自己的行（旧形类型级首现行）
  });

  it('hierarchy NOT_FOUND 带 hint；越域 BAD_EXT 指向同域工具', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/other.djs': '{"cells":[]}' } });
    const g = await call('compile.hierarchy', { entry: 'ghost.v' });
    expect(g.verdict).toBe('NOT_FOUND');
    expect(g.hint).toContain('res.listProject');
    const e = await call('compile.hierarchy', { entry: 'other.djs' });
    expect(e.verdict).toBe('BAD_EXT');
    expect(e.hint).toContain('compile.closure');
  });
});

describe('R160 批次四 四-4：错误契约 v2 九码满表 + project.doctor 聚合', () => {
  const call = async (id: string, args: Record<string, unknown>, caller?: any) => {
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    return executeTool(ctx(PROD) as never, caller ?? CALLER_AGENT, id, args) as Promise<any>;
  };
  const flushAudit = async () => {
    await new Promise((r) => setTimeout(r, 5));
    await vscode.commands.executeCommand('verilogViz.auditFlush');
  };
  const dayFile = (root: string) => {
    const day = auditDay();
    const bytes = vscode.state.files.get(vscode.Uri.file(root + '/.vv/audit/trace-' + day + '.jsonl').path.toLowerCase());
    expect(bytes).toBeTruthy();
    return new TextDecoder().decode(bytes!).split('\n').filter(Boolean).map((l) => JSON.parse(l));
  };

  it('readProjectFile 三码归位：穿越＝BAD_ARGS、查无＝NOT_FOUND、过大＝TOO_LARGE（各带 hint，⛔ 挤 HANDLER_ERROR）', async () => {
    const big = 'x'.repeat(2 * 1024 * 1024 + 10);
    await boot({ folders: ['D:/p'], seed: { 'D:/p/big.v': big } });
    const ghost = await call('res.readProjectFile', { path: 'ghost.v' }).catch((e: any) => e);
    expect(ghost.code).toBe('NOT_FOUND');
    expect(ghost.hint).toContain('res.listProject');
    const too = await call('res.readProjectFile', { path: 'big.v' }).catch((e: any) => e);
    expect(too.code).toBe('TOO_LARGE');
    expect(too.hint).toContain('res.parseFile');
    const tr = await call('res.readProjectFile', { path: '../up.v' }).catch((e: any) => e);
    expect(tr.code).toBe('BAD_ARGS');
    expect(tr.hint).toContain('res.listProject');
  });

  it('抛出的错误一律折码补号：traceId＝执行器号＝账上那一行（R187 后触发点是带因的 BAD_ARGS）', async () => {
    await boot({ folders: ['D:/h'], seed: { 'D:/h/.vv/project.json': '{"kind":"project"}' } });
    const err = await call('fs.copyPath', { uri: '' }, { surface: 'ui', subject: 'ui', interactive: true }).catch((e: any) => e);
    // 旧版这一格钉的是 `HANDLER_ERROR`——因为 `argUri` 当时裸抛、执行器只能兜底折码。
    // R187 把那颗归位成 BAD_ARGS 之后，这一格**判据不变的那一维**（号与账）照钉：拒单一律带 traceId，
    // 且账上那一行的 traceId 就是调用方拿到的那一串。`HANDLER_ERROR` 那一码留着当兜底（见下一格的禁项尺）。
    expect(err.code).toBe('BAD_ARGS');
    expect(String(err.message)).toMatch(/实参为空/);
    expect(String(err.traceId)).toMatch(/^[0-9a-f]{8}$/);
    expect(String(err.hint ?? ''), '拒单不带下一步＝让调用方猜').toBeTruthy();
    await flushAudit();
    const lines = dayFile('D:/h');
    expect(lines.some((l: any) => l && l.traceId === err.traceId && l.verdict === 'error')).toBe(true);
  });

  it('禁项尺·R187：工具层⛔ 再有裸抛（raw 抛会被执行器折成"内部炸了"＝归责倒挂）', () => {
    // 这一族的收编链：R177（三颗 create*）→ R187（`argUri` 与 `sanitizeRel`）→ R190（写正文那颗的五道规矩）。
    // 裸抛的害⛔ 在"少一颗码"，在于**执行器只能替你猜**：猜出来的是 `HANDLER_ERROR`＝"工具内部炸了"，
    // 而真相是"你递的实参不对"——调用方据此做的事完全两样（改实参 vs 重试/回报障）。
    // 两颗豁免都是**启动期**断言（用户实参走不到，且那时⛔ 有"调用方"可告知）：
    //   `toolRegistry.ts` 同 id 二次注册＝编程错误；`dispatch.ts` 名册上有这颗而 switch 漏了一体＝迁移期漂移。
    // 第三颗豁免（R187 留的"故意债"：projectStore.readFile 包真 IO 失败、九码表⛔"读不了"码）已随 R193 消解——
    //   那颗是生产零调用的死方法，连 readConfig/saveConfig 一起摘了（#112 裁决＝摘不接）。九码表⛔ 新增码：
    //   没有消费者的码＝"提前发明无消费方字段"同族病。豁免表回到两颗，这段注释就是它的结案记录。
    const files = ['toolRegistry.ts', 'dispatch.ts', 'toolsFs.ts', 'toolsDomain.ts', 'examples.ts',
      'projectStore.ts', 'sandboxFiles.ts', 'apiSurface.ts', 'apiGrants.ts', 'apiAudit.ts'];
    const exempt: Record<string, string[]> = {
      'toolRegistry.ts': ['重复注册'],
      'dispatch.ts': ['[API_NOT_REGISTERED]'],
    };
    const bare: string[] = [];
    for (const f of files) {
      const src = fs.readFileSync(path.join(ROOT, 'extension/src', f), 'utf8');
      for (const line of src.split(/\r?\n/)) {
        if (!line.includes('throw new Error(')) continue;
        if ((exempt[f] ?? []).some((ok) => line.includes(ok))) continue;
        bare.push(`${f}: ${line.trim().slice(0, 90)}`);
      }
    }
    expect(bare, `这些裸抛会把"调用方实参错"报成"工具内部炸了"：\n${bare.join('\n')}`).toEqual([]);
  });

  it('BAD_ARGS 的 hint 点缺项与预演入口（九码表里的执行器面全覆盖）', async () => {
    await boot({ folders: ['D:/p'] });
    const err = await call('fs.rename', {}).catch((e: any) => e);
    expect(err.code).toBe('BAD_ARGS');
    expect(err.hint).toContain('sys.describeTool');
  });

  it('doctor 坏工程四样本：B2 表坏 / B3 djs 坏 / B1 missing / B4 unresolved 一眼数清，各带下一颗', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.djs': '{"cells":[{"type":"Subcircuit","celltype":"counter"}]}',
      'D:/p/counter.djs': '{"cells":[]}',
      'D:/p/broken.djs': '{oops',
      'D:/p/sub/.verilogviz.json': 'not-json{',
      'D:/p/wiring.v': 'module wiring; ghost u1(); endmodule',
      'D:/p/.verilogviz.json': JSON.stringify({ circuits: [], bindings: { 'wiring.v::ghost': 'lib/nothere.v' } }),
    } });
    const r = await call('project.doctor', {});
    const ids = r.verdicts.map((v: any) => v.id);
    expect(ids).toContain('B1'); expect(ids).toContain('B2'); expect(ids).toContain('B3'); expect(ids).toContain('B4');
    expect(r.verdicts.filter((v: any) => v.sev === 'info')).toEqual([]);
    expect(r.infoSuppressed).toBeGreaterThan(0);
    const b1 = r.verdicts.find((v: any) => v.id === 'B1');
    expect(b1.where).toBe('top.djs');
    expect(b1.nextTool).toBe('bindings.complete');
    const deep = await call('project.doctor', { deep: true });
    expect(deep.verdicts.length).toBeGreaterThan(r.verdicts.length);
    expect(deep.infoSuppressed).toBe(0);
  });

  it('doctor closure 段顺检最近编译单（与 compile.closure 同尺）；probe＝D1 预演在场', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; adder u1(); endmodule',
      'D:/p/adder.v': 'module adder; endmodule',
    } });
    vscode.state.workspace.trusted = false;
    await vscode.commands.executeCommand('verilogViz.compileAndShow', { label: 'top.v', desc: '', uri: vscode.Uri.file('D:/p/top.v'), kind: 'file' });
    const r = await call('project.doctor', { probe: 'fs.copyPath' });
    expect(String(r.closure.entry)).toContain('top.v');
    expect(String((r.closure.bindingErrors || []).join(''))).toContain('adder');
    const b5 = r.verdicts.find((v: any) => v.id === 'B5');
    expect(b5).toBeTruthy();
    expect(b5.sev).toBe('error');
    expect(Array.isArray(r.probe.blockers)).toBe(true);
  });

  it('doctor 按 dir 子树体检；tables⛔ 无表刷事（没表≠坏）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/a/x.djs': '{"cells":[]}',
      'D:/p/b/.verilogviz.json': '{"circuits":"不是数组","bindings":{}}',
    } });
    const only = await call('project.doctor', { dir: 'b' });
    expect(only.tables.malformed.length).toBe(1);
    expect(only.tables.malformed[0].why).toContain('circuits');
    const clean = await call('project.doctor', { dir: 'a' });
    expect(clean.tables.malformed.length).toBe(0);
  });
});

describe('R160 API 深度战役证人（2026-10-19 真管道 400+ 枪揪出的四族缺陷，修后永久回钉）', () => {
  const call = async (id: string, args: Record<string, unknown>, caller?: any) => {
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    return executeTool(ctx(PROD) as never, caller ?? CALLER_AGENT, id, args) as Promise<any>;
  };
  const AGENT_MCP = { surface: 'mcp', subject: 'mcp:agent', interactive: false };

  it('路径族 BAD_ARGS 归位：.. 穿越/盘符绝对⛔ 溜进 HANDLER_ERROR（宿主内核英文裸抛＝归责反转）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/main.v': 'module main; endmodule' } });
    for (const [tool, key] of [['res.parseFile', 'path'], ['compile.hierarchy', 'entry'], ['res.readProjectFile', 'path']] as const) {
      for (const bad of ['../outside', 'C:/Windows/win.ini', 'D:\\p\\main.v']) {
        const err = await call(tool, { [key]: bad }).catch((e: any) => e);
        expect(err.code, tool + ' ← ' + bad).toBe('BAD_ARGS');
        expect(String(err.traceId)).toMatch(/^[0-9a-f]{8}$/);
        expect(String(err.hint)).toContain('res.listProject');
        expect(String(err.message)).toContain('[API_BAD_ARGS]');                          // v2 口径自有中文码壳，⛔ 内核英文裸透传
        expect(String(err.message), 'R187：那句泛话（"实参被拒"）要长成"哪一种坏形状"').toMatch(/穿越段|绝对路径|实参为空/);
      }
    }
    const dir = await call('project.doctor', { dir: '../..' }).catch((e: any) => e);
    expect(dir.code).toBe('BAD_ARGS');
    const okDoc = await call('project.doctor', { dir: 'sub' });                                // 合法 dir 不误伤
    expect(okDoc.files).toBeTruthy();
  });

  it('sys.readAudit date 白名单：日档两形收、自由文本当场拒（旧形＝探读工程内任意 .jsonl 的探雷器）', async () => {
    const day = auditDay();
    await boot({ folders: ['D:/w'], seed: {
      'D:/w/.vv/project.json': '{"kind":"project"}',
      'D:/w/.vv/api.grants.json': JSON.stringify({ subjects: { ui: 'x' }, profiles: { x: ['sys.readAudit'] } }),
      [`D:/w/.vv/audit/trace-${day}.jsonl`]: '{"verdict":"auto","tool":"sys.ping"}\n',
    } });
    for (const bad of ['a/b', '../../etc/passwd', '..\\..\\D:\\x', '2026-10-*9', 'x'.repeat(300)]) {
      const err = await call('sys.readAudit', { date: bad }).catch((e: any) => e);
      expect(err.code, 'date=' + bad.slice(0, 12)).toBe('BAD_ARGS');
      expect(String(err.hint)).toContain('sys.selfCheck');
    }
    expect((await call('sys.readAudit', { date: day })).exists).toBe(true);                    // 带连字符回归
    expect((await call('sys.readAudit', { date: day.replace(/-/g, '') })).date).toBe(day);      // 8 位归一回归
    expect((await call('sys.readAudit', {})).exists).toBe(true);                               // 缺省今天回归
  });

  it('readProjectFile 喂目录＝BAD_ARGS 指列目录工具（旧形：readFile(EISDIR) 裸炸 HANDLER_ERROR）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/lib/adder.v': 'module adder; endmodule' } });   // writeFile 自动记父目录
    const err = await call('res.readProjectFile', { path: 'lib' }).catch((e: any) => e);
    expect(err.code).toBe('BAD_ARGS');
    expect(err.hint).toContain('res.listProject');
    expect((await call('res.readProjectFile', { path: 'lib/adder.v' })).content).toContain('module adder');  // 文件照旧通
  });

  ﻿it('写面合法实参 mcp **执行**五枪＋fs.delete HITL 拒（2026-10-19 拍板写面放开——旧拒收证人翻面；闸③授权先行＝须绑 mcp:agent 档案）', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; endmodule', 'D:/p/main.djs': '{"cells":[]}',
      'D:/p/.vv/api.grants.json': JSON.stringify({ subjects: { 'mcp:agent': 'w' }, profiles: { w: ['bindings.set', 'bindings.complete', 'bindings.materialize', 'circuits.toggle', 'fs.copyPath', 'fs.rename', 'fs.delete'] } }),
    } });
    const shots: Array<[string, Record<string, unknown>]> = [
      ['bindings.set', { doc: 'top.v', celltype: 'x', part: 'main.djs' }],
      ['bindings.complete', { doc: 'top.v' }],
      ['bindings.materialize', { doc: 'top.v' }],
      ['circuits.toggle', { uri: 'D:/p/main.djs' }],
      ['fs.copyPath', { uri: 'D:/p/top.v' }],
    ];
    for (const [t, args] of shots) {
      const r = await call(t, args, AGENT_MCP).catch((e: any) => e);
      // 直连 executeTool＝handler 返回值原样（无桥的 {ok} 信封）——真执行＝返回真值且 ⛔ 抛错
      expect(r, t + ' 经 mcp 面应真执行（走全闸链：面②→授权③→handler）').toBeTruthy();
    }
    // fs.delete 降级卡接班（快照收不动＝仍需确认）：agent 非交互 ⇒ NOT_APPROVED，档一根毛没动
    // （E20 后缺源＝NOT_FOUND 先响——降级支的夹具必须在盘而读不动：二进制档，桌面 L1970→L1977 同序）
    vscode.state.files.set('/d:/p/nothing.djs', new Uint8Array([0x50, 0x4b, 0x00, 0x07, 0x68]));
    const del = await call('fs.delete', { uri: 'D:/p/nothing.djs' }, AGENT_MCP).catch((e: any) => e);
    expect(del.code, 'HITL 审批闸在面闸开放后接班').toBe('NOT_APPROVED');
    expect(has('D:/p/nothing.djs'), '审批拒＝档还在盘上（零执行旁证保持）').toBe(true);
  });

  it('R161 批次六：写面全放开六颗——D1 预演六枪⛔ 面拒 + 可控三枪真执行（6 新颗翻案自 d5f02f6 收回态）', async () => {
    await boot({ folders: ['D:/w6'], seed: {
      'D:/w6/top.v': 'module top; adder u1(); endmodule',
      'D:/w6/alt.v': 'module alt; adder u9(); endmodule',
      'D:/w6/adder.v': 'module adder; endmodule',
      'D:/w6/.vv/api.grants.json': JSON.stringify({ subjects: { 'mcp:agent': 'w6' }, profiles: { w6: [
        'sys.describeTool', 'host.setDocBindings', 'compile.compileAndShow', 'compile.completeBindings',
        'host.copyToSandbox', 'host.importLegacyData', 'host.saveExportFile',
      ] } }),
    } });
    for (const t of ['host.copyToSandbox', 'host.importLegacyData', 'host.saveExportFile', 'host.setDocBindings', 'compile.completeBindings', 'compile.compileAndShow']) {
      const g = await call('sys.describeTool', { tool: t, surface: 'mcp', subject: 'mcp:agent' }, AGENT_MCP);
      const blocked = (g.gates?.blockers ?? g.blockers ?? []).some((b: string) => b.includes('面'));
      expect(blocked, t + ' 面开＝闸②不再是拦路石').toBe(false);
    }
    const cb = await call('compile.completeBindings', { doc: 'alt.v' }, AGENT_MCP);
    expect(cb.doc).toBe('alt.v');
    expect(cb.written).toBe(1);                                                // adder 落 alt.v 的目录层表
    const meta = JSON.parse(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/w6/.verilogviz.json').path.toLowerCase())!));
    expect(meta.bindings['alt.v::adder']).toBe('adder.v');                      // 前缀键＝写全配置同一形状
    const sb = await call('host.setDocBindings', { docName: 'top.v', bindings: { adder: 'adder.v' } }, AGENT_MCP);
    // R166：这颗⛔ 再回 null（"执行无抛、形状归 dispatch"是当初躲掉这一维的写法）——写面交回**那张表的名字**，
    // 而且必须正是笔下一颗真被改写的文件（成对：说的＝动的）。
    expect(typeof sb, 'setDocBindings 回值形状＝根相对表名（string）').toBe('string');
    expect(sb).toBe('.verilogviz.json');
    const meta2 = JSON.parse(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file('D:/w6/.verilogviz.json').path.toLowerCase())!));
    expect(meta2.bindings['top.v::adder']).toBe('adder.v');
    expect(meta2.bindings['alt.v::adder']).toBe('adder.v');                     // 前一笔⛔ 被顶（链式合并）
    const cs = await call('compile.compileAndShow', { path: 'top.v' }, AGENT_MCP);
    expect(cs.via).toBe('path');                                                // 真身执行体（stub 面板在场，推送无炸）
  });

  // R161 产品形态安全闸（host.agentRun/agentConfig 未信任＝NOT_APPROVED）那测随 R344（用户硬尺②）摘除：
  // 两颗方法已不在扩展壳 RPC_METHODS（dispatch 臂拆除），再打＝API_NOT_REGISTERED；
  // 「未信任⛔ spawn」这一维的证人归桌面侧（cargo agent.rs／tauriMirror ③ 反转钉）。
});
describe('R160 API 深度战役二波证人（2026-10-19 接手代理：第五族类型闸——String()/Number() 强转谎报 + NaN 帽旁路）', () => {
  const call = async (id: string, args: Record<string, unknown>, caller?: any) => {
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    return executeTool(ctx(PROD) as never, caller ?? CALLER_AGENT, id, args) as Promise<any>;
  };

  it('必填 string 实参非字符串五形（null/42/{}/["a"]/true）→ BAD_ARGS（修前 String() 强转谎报 ok:true NOT_FOUND，["a"] 还静默收首元素）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/main.v': 'module main; endmodule' } });
    for (const [tool, key] of [['res.parseFile', 'path'], ['compile.hierarchy', 'entry'], ['res.readProjectFile', 'path']] as const) {
      for (const bad of [null, 42, {}, ['a'], true]) {
        const err = await call(tool, { [key]: bad }).catch((e: any) => e);
        expect(err.code, tool + ' ← ' + JSON.stringify(bad)).toBe('BAD_ARGS');
        expect(String(err.traceId)).toMatch(/^[0-9a-f]{8}$/);
        expect(String(err.hint)).toContain('sys.describeTool');
        expect(String(err.message)).toContain('类型不合');
      }
    }
    expect((await call('res.parseFile', { path: 'main.v' })).kind).toBe('verilog');    // 合法字符串照通
  });

  it('readAudit limit 非数字（"abc"/"50"）→ BAD_ARGS（修前 Number()=NaN → slice(-NaN)＝从头切，200 行帽旁路整档倒出）', async () => {
    const day = auditDay();
    await boot({ folders: ['D:/w'], seed: {
      'D:/w/.vv/project.json': '{"kind":"project"}',
      'D:/w/.vv/api.grants.json': JSON.stringify({ subjects: { ui: 'x' }, profiles: { x: ['sys.readAudit'] } }),
      [`D:/w/.vv/audit/trace-${day}.jsonl`]: Array.from({ length: 5 }, () => '{"verdict":"auto","tool":"sys.ping"}').join('\n') + '\n',
    } });
    for (const bad of ['abc', '50']) {
      const err = await call('sys.readAudit', { date: day, limit: bad }).catch((e: any) => e);
      expect(err.code, 'limit=' + bad).toBe('BAD_ARGS');                               // "50" 数字形字符串也拒：类型逐字对上
    }
    const ok = await call('sys.readAudit', { date: day, limit: 3 });
    expect(ok.lines.length).toBe(3);                                                   // 数字照通且帽语义不变（尾部 3 行）
  });

  it('可选实参同样受类型闸（doctor.deep:"true" / hierarchy.depth:"4" 字符串拒）——schema 声明了 type 就逐字对上', async () => {
    await boot({ folders: ['D:/p'], seed: {
      'D:/p/top.v': 'module top; sub u1(); endmodule',
      'D:/p/sub.v': 'module sub; endmodule',
      'D:/p/.verilogviz.json': JSON.stringify({ bindings: { sub: 'sub.v' } }),
    } });
    const d = await call('project.doctor', { deep: 'true' }).catch((e: any) => e);
    expect(d.code).toBe('BAD_ARGS');
    const h = await call('compile.hierarchy', { entry: 'top.v', depth: '4' }).catch((e: any) => e);
    expect(h.code).toBe('BAD_ARGS');
    const okH = await call('compile.hierarchy', { entry: 'top.v', depth: 4 });
    expect(okH.total).toBeGreaterThanOrEqual(1);                                  // 数字形照通（有实例才有节点）
  });

  it('容忍面不回退：未知字段照旧放行（JSON-RPC 未知字段容忍＝协议正当语义，深度战役归档在册）', async () => {
    await boot({ folders: ['D:/p'], seed: { 'D:/p/main.v': 'module main; endmodule' } });
    const ok = await call('res.listProject', { junk: 'x', another: 42 });              // 未知字段不在 schema.properties
    expect(ok.files.length).toBeGreaterThan(0);
  });
});

describe('发布兼容体检（2026-11-08 T2：无工作区 / 非 UTF-8——崩或静默失效的那族）', () => {
  it('无工作区打开：activate ⛔ 炸、三板块树⛔ 炸且层次树给提示节点、无编辑器 compileAndShow 照实说', async () => {
    await boot({});   // 没开任何文件夹（stub 的 workspaceFolders=undefined＝真宿主同形）
    // 三板块都问得动（⛔ 抛炸＝无工作区即崩）
    const mods = vscode.state.treeProviders['verilogViz.modules'];
    expect(await mods.getChildren()).toEqual([]);                       // 无根＝空榜，⛔ 炸
    const hier = vscode.state.treeProviders['verilogViz.hierarchy'];
    const hint = (await hier.getChildren())[0];
    expect(hint.kind).toBe('hint');
    expect(hint.label).toContain('Verilog 源码文件');                   // 提示节点照实引导，⛔ 白屏
    const code = vscode.state.treeProviders['verilogViz.codeFiles'];
    expect(await code.getChildren()).toEqual([]);
    // 无活动编辑器：compileAndShow ⛔ 炸——照实给一句「先打开源码」（真下落在案，⛔ 静默吞）
    const infosBefore = vscode.state.infoMessages.length;
    await vscode.commands.executeCommand('verilogViz.compileAndShow');
    expect(vscode.state.infoMessages.length).toBeGreaterThan(infosBefore);
    expect(vscode.state.infoMessages.at(-1)).toContain('先打开一个 Verilog 源码文件');
  });

  it('非 UTF-8（GBK）.v：解析照出不炸（替换符降级⛔ 静默死），模块名（ASCII）照样认', async () => {
    // GBK 编码的「中文注释」字节流（0xC4E3=你 0xBAC3=好）混在 ASCII 源码里
    const gbk = () => {
      const head = new TextEncoder().encode('// ');
      const mid = new Uint8Array([0xc4, 0xe3, 0xba, 0xc3]);
      const tail = new TextEncoder().encode('\nmodule gbk_top(input a, output y); assign y = ~a; endmodule\nmodule sub_mod; endmodule\n');
      const b = new Uint8Array(head.length + mid.length + tail.length);
      b.set(head); b.set(mid, head.length); b.set(tail, head.length + mid.length);
      return b;
    };
    await boot({ folders: ['D:/p'] });
    vscode.state.files.set('/d:/p/gbk.v', gbk());                    // stub 直存字节（与盘上同形）
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const r = await executeTool(ctx(PROD) as never, CALLER_AGENT, 'res.parseFile', { path: 'gbk.v' }) as any;
    expect(r.kind).toBe('verilog');
    expect(r.parsers.main.modules.map((m: any) => m.name ?? m)).toContain('gbk_top');   // ASCII 模块名照认＝降级不致死
  });
});
