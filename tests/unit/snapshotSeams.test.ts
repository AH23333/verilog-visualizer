/**
 * R293：`snapshot` 那颗键**谁真的有读者**——别把回包对象化做成一颗恒 null 的装饰。
 *
 * 现读起因：`#192` 登记的原句是"裸形回包对象化——`snapshot` 键才有缝处"（R284 想缝时发现裸 `string`/数组没键槽）。
 * 但我按那颗网自己的规则读了一遍（`snapshots.rs::write_with_snapshot` 的第②支：**目标本来不存在＝没有上一版可留，直写并交回 null**），
 * 再看这几颗写面的落点是怎么来的，就发现四颗里有三颗**永远**走那一支：
 *   · `copyToSandbox`／`importLegacyData`／`saveExportFile` 的 agent 面 —— 落点先经 `unique_name`／`uniqueName`（重名自动 `(n)` 让位），
 *     ⇒ 目标必然不存在 ⇒ `snapshot` 恒 null。
 * 真会覆盖既有文件的只有两颗：`saveExportFile` 的**人面**（用户在另存框里挑一颗已存在的档）与 `setDocBindings`（往本层那张表里合并条目）。
 * ⇒ 这四格把话说成读数：同一套假盘上，**同名复制两次＝一颗槽都不留**，**覆盖表／覆盖已存在的导出＝留下一槽**。
 * ⚠ 判据不许反过来抄：文档里那句"哪几颗该放 `snapshot` 键"要由这四格报，⛔ 由我手推（名册 1077 那一族）。
 *
 * R294 起本档多挂一节（`#193`）＝那颗键的**两张脸**问题：同一颗实现体在两条线各交一张回包，键集⛔ 各说一半。
 */
import { describe, it, expect, vi } from 'vitest';

const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';
const APP_ROOT = 'D:/vv-studio';
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';
const ROOT = 'D:/pw';

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');

const boot = async () => {
  vi.resetModules();
  const vscode: any = await import('vscode');
  process.env.VV_MCP = 'off';
  vscode.resetMachine({ appRoot: APP_ROOT, workspaceFolders: [{ uri: vscode.Uri.file(ROOT), name: 'pw', index: 0 }] });
  const ext = await import('../../extension/src/extension');
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
  const context = {
    subscriptions: [] as any[],
    extensionUri: vscode.Uri.file(EXT_DIR),
    extensionPath: EXT_DIR,
    globalStorageUri: vscode.Uri.file(GLOBAL_HOME),
    extensionMode: 1,
  };
  ext.activate(context as any);
  await new Promise((r) => setTimeout(r, 0));
  const { dispatch } = await import('../../extension/src/dispatch');
  return { vscode, dispatch, context };
};

/** 假盘上那些快照槽（键已被桩折成小写；⛔ 把那本账本身算成一颗槽）。 */
const slots = (vscode: any) => [...vscode.state.files.keys()]
  .filter((k: string) => k.includes('/.vv/snapshots/') && !k.endsWith('/index.jsonl'));

describe('R293·那颗 `snapshot` 键的射程（覆盖才留版，让名新建⛔ 留）', () => {
  it('①复制到沙盒撞名＝让位成新档 ⇒ 盘上一颗快照槽都⛔ 出现（这颗放 `snapshot` 键只会恒 null）', async () => {
    const { vscode, dispatch, context } = await boot();
    const one = [{ name: 'dup/dup_sandbox', content: '{"cells":[]}' }];
    const first = await dispatch(context as any, 'copyToSandbox', { files: one }) as string[];
    const second = await dispatch(context as any, 'copyToSandbox', { files: one }) as string[];
    expect(first.length, '两发各落一颗').toBe(1);
    expect(second[0], '第二颗⛔ 覆盖第一颗，而是让位成新名').not.toBe(first[0]);
    expect(second[0]).toMatch(/ \(2\)\.djs$/);
    expect(slots(vscode), '让名以后目标必然不存在＝网走②支直写').toEqual([]);
  });

  it('②旧档迁移同理＝让名新建 ⇒ ⛔ 留版（`importLegacyData` 也⛔ 是那颗键的读者）', async () => {
    const { vscode, dispatch, context } = await boot();
    vscode.state.modalChoice = '允许';        // 这颗要点头（闸④），与 R291 那格同一口径
    const items = [{ name: 'legacy_a', content: 'module legacy_a; endmodule', key: 'k1' }];
    const first = await dispatch(context as any, 'importLegacyData', { items }) as string[];
    const second = await dispatch(context as any, 'importLegacyData', { items }) as string[];
    expect(first[0]).toBe('legacy_a.v');
    expect(second[0], '重名让位').toBe('legacy_a (2).v');
    expect(slots(vscode)).toEqual([]);
  });

  it('③绑定表是**覆盖**既有那张 ⇒ 第二发留下一颗真槽（这颗才该有 `snapshot`）', async () => {
    const { vscode, dispatch, context } = await boot();
    const body = { docName: 'bindme.djs', bindings: { And: 'p1.djs' } };
    await dispatch(context as any, 'setDocBindings', body);
    expect(slots(vscode), '第一发＝表本来不存在＝没有上一版可留').toEqual([]);
    await dispatch(context as any, 'setDocBindings', { docName: 'bindme.djs', bindings: { Or: 'p2.djs' } });
    const after = slots(vscode);
    expect(after.length, '第二发覆盖同一张表＝那颗旧版要留得下来').toBe(1);
    expect(after[0]).toContain('.verilogviz.json');
  });

  it('④人面导出选中一颗**已存在**的档＝覆盖 ⇒ 留一颗槽、回包说得出第几版；取消＝⛔ 留也⛔ 写（那颗键的真读者在这里）', async () => {
    const { vscode, dispatch, context } = await boot();
    // 先摆一颗旧导出（真机里＝用户上回存过同名文件）
    const target = vscode.Uri.file(`${ROOT}/plan.svg`);
    await vscode.workspace.fs.writeFile(target, new TextEncoder().encode('<svg>OLD</svg>'));
    vscode.state.saveDialogResult = target;
    const ok: any = await dispatch(context as any, 'saveExportFile', { base64: b64('<svg>NEW</svg>'), defaultName: 'plan.svg', mime: 'image/svg+xml' });
    const after = slots(vscode);
    expect(after.length, '覆盖既有文件＝那一发的旧版必须留得下来').toBe(1);
    expect(after[0]).toContain('plan.svg');
    // R299／#192 的对象化把这句话从"盘上有版、回包不说"变成三颗各说一件事。
    // ⚠ 成对判据：回包那颗版号 ⇄ 盘上那颗槽的目录号**现读相等**（⛔ 写死数字＝搬家错位没人管，也⛔ 只看类型＝编一颗 1 也过）。
    const seqOnDisk = Number(/\/\.vv\/snapshots\/(\d+)\//.exec(after[0])?.[1]);
    expect(seqOnDisk, '槽的目录号没抽出来＝本尺的锚漂了（先修尺再谈产品）').toBeGreaterThan(0);
    expect(ok.snapshot, 'snapshot⛔ 随覆盖交回＝画布那句"旧文留在第 N 版"永远空').toBe(seqOnDisk);
    expect(ok.savedAs, '人面回包⛔ 报落点（R166 那一维⛔ 因对象化退场）').toBe('plan.svg');
    expect(ok.cancelled, '人按了保存⛔ 被回包说成放弃').toBe(false);

    // 取消那一发：⛔ 写、⛔ 留版（同一张盘上槽数不动）
    vscode.state.saveDialogResult = undefined;
    const cancelled = await dispatch(context as any, 'saveExportFile', { base64: b64('<svg>NEW2</svg>'), defaultName: 'plan.svg', mime: 'image/svg+xml' });
    expect(cancelled, '取消＝正常下落的三颗（⛔ 再拿一颗 `false` 兼说"用户放弃"与"落点是假值"）').toEqual({ savedAs: null, cancelled: true, snapshot: null });
    expect(slots(vscode).length, '取消那一发⛔ 动盘也⛔ 留版').toBe(1);
  });
});

/**
 * R294／#193 第一笔：**同一颗实现体的两张脸**交出**同一组键**。
 *
 * 现读起因：`fs.writeTextFile`（agent 口径）与 `host.writeTextFile`（桌面桥口径）都调 `toolsFs.writeSourceText`，
 * 那颗函数本来就算好了 `snapshot`。agent 面转发它、桌面壳的 Rust 镜像（`protocol.rs::write_text_at`）也交回它，
 * 而**扩展壳的桥面把这颗键手抄时漏了**（`dispatch.ts` 那颗 case 只挑了四颗）＝网已经在盘上留了版，
 * 回包却说没说。契约那行照抄了这颗缺键的脸（⇒ 契约把分岔写成了规矩）。
 * ⚠ 按名反查的尺在这里天生瞎：两支契约的 `ref` 都是 `writeTextFile`＝尾名相同、面不同，
 * 所以我第一版探针把同一颗 case 认成了两支的脸。⇒ 这一族要**各面真打一次**来比键集（⑦），⛔ 靠名字配对。
 */
describe('R294／#193·两张脸⇄同一组键（同一颗实现体⛔ 各说一半）', () => {
  /** 两脸共有的那几颗**事实**键（落点那颗名字按面不同：`uri`/`fsPath` ⇄ `path`＝不参与比对）。 */
  const FACT_KEYS = ['bytes', 'created', 'replacedBytes', 'snapshot'];

  it('⑤host 面真打（新建⇒null・覆盖⇒正 seq 且盘上真有那槽）', async () => {
    const { vscode, dispatch, context } = await boot();
    // 假盘的工程根本身不可 stat（父目录那道闸会在根级直写时喊 NOT_FOUND）⇒ 落一层已存在的目录再打
    await vscode.workspace.fs.createDirectory(vscode.Uri.file(`${ROOT}/sub`));
    const first: any = await dispatch(context as any, 'writeTextFile', { path: 'sub/seam.v', content: 'module seam; endmodule' });
    expect(first.created, '第一发＝新建').toBe(true);
    expect(first.snapshot, '新建＝没有上一版可留＝null（⛔ 0 也⛔ 空串）').toBeNull();
    const second: any = await dispatch(context as any, 'writeTextFile', { path: 'sub/seam.v', content: 'module seam2; endmodule', overwrite: true });
    expect(second.created).toBe(false);
    expect(second.snapshot, '覆盖既有档＝那颗键必须说得出留了第几版（R294 前这颗整颗缺席）').toEqual(expect.any(Number));
    expect(slots(vscode).filter((k: string) => k.includes('seam.v')), '回包说留了版⇒盘上就得有那一槽').toHaveLength(1);
  });

  it('⑥契约两支的 returns 键集（去掉那颗改名键后）相等——⛔ 让有人只补一张脸', () => {
    const c = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../../extension/api/vv-api.defaults.json'), 'utf8'));
    const keysOf = (id: string) => new Set(String(c.tools[id].returns).split(/,\s*(?![^\[]*\])/)
      .map((p: string) => (p.split(':')[0] || '').trim())
      .filter((k: string) => k && k !== 'uri' && k !== 'fsPath' && k !== 'path'));
    const agent = keysOf('fs.writeTextFile');
    const bridge = keysOf('host.writeTextFile');
    for (const k of FACT_KEYS) {
      expect(agent.has(k), `agent 面契约少了 ${k}`).toBe(true);
      expect(bridge.has(k), `桥面契约少了 ${k}（R294 之前＝只写在 agent 面）`).toBe(true);
    }
    const diff = [...new Set([...agent].filter((x: string) => !bridge.has(x)))];
    expect(diff, `两支契约的键集分岔：${diff.join(' ')}＝两壳各说一半被抄进了正本`).toEqual([]);
  });

  it('⑦两脸各真打一次同一颗覆盖 ⇒ 交回同一组事实键（尺按面打，⛔ 按名配）', async () => {
    const { vscode, dispatch, context } = await boot();
    vscode.state.modalChoice = '允许';                       // agent 面那颗要点头（闸④）
    const { executeTool } = await import('../../extension/src/toolRegistry');
    await vscode.workspace.fs.createDirectory(vscode.Uri.file(`${ROOT}/sub`));
    await dispatch(context as any, 'writeTextFile', { path: 'sub/pair.v', content: 'module pair; endmodule' });
    const bridge: any = await dispatch(context as any, 'writeTextFile', { path: 'sub/pair.v', content: 'module pair2; endmodule', overwrite: true });
    await executeTool(context as any, { surface: 'mcp', subject: 'mcp', interactive: false } as any, 'fs.writeTextFile', { uri: 'sub/pair2.v', content: 'module a; endmodule' });
    const agent: any = await executeTool(context as any, { surface: 'mcp', subject: 'mcp', interactive: false } as any, 'fs.writeTextFile', { uri: 'sub/pair2.v', content: 'module b; endmodule', overwrite: true });
    const bridgeFacts = FACT_KEYS.filter((k) => k in bridge);
    const agentFacts = FACT_KEYS.filter((k) => k in agent);
    expect(bridgeFacts, `桥面交回的事实键少颗：缺 ${FACT_KEYS.filter((k) => !bridgeFacts.includes(k)).join(' ')}`).toEqual(FACT_KEYS);
    expect(agentFacts, `agent 面交回的事实键少颗：缺 ${FACT_KEYS.filter((k) => !agentFacts.includes(k)).join(' ')}`).toEqual(FACT_KEYS);
    expect(typeof bridge.snapshot, '两脸那颗值的类型也要同（一边 number 一边 undefined＝⑦的键集格已红，这颗钉形状）').toBe(typeof agent.snapshot);
    const landed = [...vscode.state.files.keys()].filter((k: string) => k.includes('pair.v') && !k.includes('/.vv/snapshots/'));
    expect(landed.length, '桥面那发真落了盘（不然⑦比的是两张空脸）').toBe(1);
    expect(bridge.path, '桥面交回的落点名要就是那一条（回包与盘上各说一头＝假绿）').toBe('sub/pair.v');
  });
});
