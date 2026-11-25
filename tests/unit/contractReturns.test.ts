// R173②：契约 `returns`（成功回值形状）的三颗证人。
// 这颗字段是人写的（写时逐颗读过 handler 的 return 现场），所以它的风险⛔"缺不缺"，而是**漂**：
// 一句过期的形状比没有形状更坏——调用方会照着它写代码。于是三把尺对着三个方向：
//   ① 完备＋可解析：52 颗全要有，且每一串都解析得动（解析不动＝那格⛔ 有尺，当场点名）。
//   ② 同名异型：顶层键名在两颗工具里归成不同族＝调用方顺着两条线写代码必错其一（现读名单见下）。
//   ③ 真回包对账：假宿主里**真打一枪**，把回包的顶层键名集与声明对（声明里没的⛔ 许多出来，
//      声明里必带的⛔ 许缺席）。这一颗才是"⛔ 第二份谎"的闸门：handler 改形状而忘了改契约＝当场红。
// ③ 的射程（⛔ 读成"回值全形验过"）：只比顶层键名＋声明成字面串的枚举；嵌套体内部⛔ 在这一档
//   （要验那一层得逐层摆夹具），写面与要活画布的格子走 ③ 的排除名单（名单必与在册颗数对账，
//   ⛔ 让某颗工具既⛔ 被测也⛔ 在名单上＝悄悄掉出射程）。
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  splitBranches, parseBranch, keySets, familyOf, familyOfValue, enumLiterals,
} from '../../shared/returnsShape';

const ROOT = path.resolve(__dirname, '..', '..');
type Stub = typeof import('./vscodeApiStub');

let vscode: Stub;
beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine();
});

const contract = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/api/vv-api.defaults.json'), 'utf8')) as
  { tools: Record<string, { returns?: string }> };
const IDS = Object.keys(contract.tools);

describe('① 契约 returns：52 颗全要有，且每一串解析得动', () => {
  it('颗数闸（⛔ 让"读不到字段"被读成"没有字段要查"）', () => {
    expect(IDS.length).toBeGreaterThanOrEqual(50);              // 真身现读 52；掉一半＝取数那侧坏了
    const missing = IDS.filter((id) => typeof contract.tools[id].returns !== 'string' || !contract.tools[id].returns!.trim());
    expect(missing, `缺 returns 的工具：${missing.join(', ')}`).toEqual([]);
  });

  it('每一串每个分支都解析得动（解析不动＝那格没有尺）', () => {
    const bad: string[] = [];
    const branchCount: Record<string, number> = {};
    for (const id of IDS) {
      const brs = splitBranches(contract.tools[id].returns!);
      branchCount[id] = brs.length;
      if (!brs.length) { bad.push(`${id}（切出 0 个分支）`); continue; }
      for (const b of brs) {
        const p = parseBranch(b);
        if (!p) bad.push(`${id}（分支认不动：${b.slice(0, 60)}…）`);
        else if (p.bare === null && !p.keys.length) bad.push(`${id}（分支有串而 0 颗键：${b.slice(0, 60)}…）`);
      }
    }
    expect(bad, `解析不动的声明：${bad.join(' | ')}`).toEqual([]);
    // 分支数也要有读数：**颗数由下面 `multi` 那一列现算**（上一版这里散文写"只有两颗"，`sys.listTools` 进来后就成了谎），
    // 门槛钉 ≥2 且点两颗老名字——若那把尺聋了（全表只剩 1 个分支）这里必响，⛔ 靠 ②③ 兜。
    const multi = Object.entries(branchCount).filter(([, n]) => n > 1).map(([id]) => id).sort();
    expect(multi.length).toBeGreaterThanOrEqual(2);
    expect(multi).toEqual(expect.arrayContaining(['compile.hierarchy', 'res.parseFile']));
  });

  it('字符串枚举必须识别成员，非枚举不伪装成枚举', () => {
    expect(enumLiterals("'ready'|'attention'")).toEqual(['ready', 'attention']);
    expect(enumLiterals("'resolved'")).toEqual(['resolved']);
    expect(enumLiterals("''|'x'")).toEqual(['', 'x']);
    expect(enumLiterals('string|null')).toBeNull();
    expect(enumLiterals("'ready'|number")).toBeNull();
  });

  it('语法纪律：` | `＝分支、`|`＝类型联合（串里出现"裸 | 紧贴键名"＝写错了一栏的意思）', () => {
    const offenders = IDS.filter((id) => /\+\s|\|\s*\+?\s*\|/.test(contract.tools[id].returns!));
    expect(offenders, `语法可疑（连写竖线／+ 后带空格）：${offenders.join(', ')}`).toEqual([]);
  });
});

describe('② 同名异型对账（一颗顶层键名在多颗工具里归成不同族）', () => {
  // 现读名单＝这四颗是**已知历史形状**，各自的原因写在旁边；⛔ 新增同名异型＝这里必响。
  // ⚠ 这一格是"钉死现况＋拒绝劣化"，⛔ 是"统一形状"的通行证：统一＝改回包＝破调用方，本轮⛔ 做。
  // cells（2026-11-04 graph.read 上桌）：number 族＝res.parseFile/bindings.explain 的「cells 颗数」计数；
  //   array 族＝graph.read 的「cells 逐颗读出」清单（.djs 文件格式自己的键名＝回包照用）——计数/清单两读各有在册先例，登记在册。
  // created（R506 host.initProject 上桌）：boolean 族＝fs.writeTextFile/fs.appendTextFile/host.writeTextFile/host.restoreSnapshot
  //   的「这次真写了」旗；array 族＝host.initProject 的「created 逐颗读出」清单（本次幂等新建的根相对名）——旗/清单两读，同 cells 先例。
  const KNOWN = ['cells', 'created', 'files', 'hits', 'written'];

  const famsOfKey = () => {
    const map: Record<string, Record<string, string[]>> = {};
    for (const id of IDS) {
      for (const b of splitBranches(contract.tools[id].returns!)) {
        const p = parseBranch(b);
        if (!p || p.bare !== null) continue;
        for (const k of p.keys) {
          const f = familyOf(k.type);
          if (f === 'other') continue;                       // 认不出＝未判定，⛔ 拿它下结论
          (map[k.name] ??= {})[f] = [...(map[k.name]?.[f] ?? []), id];
        }
      }
    }
    return map;
  };

  it('碰撞名单逐颗等于 KNOWN（多一颗＝新同名异型，少一颗＝现况已修好要销账）', () => {
    const map = famsOfKey();
    const collide = Object.entries(map).filter(([, f]) => Object.keys(f).length > 1).map(([k]) => k).sort();
    expect(collide, `同名异型：${collide.join('/')}；明细 ${collide.map((k) => `${k}＝${Object.entries(map[k]).map(([f, ids]) => `${f}:${ids.join(',')}`).join(' ')}`).join(' ; ')}`)
      .toEqual([...KNOWN].sort());
  });

  it('KNOWN 里每一颗现在**确实**还异型（⛔ 让过期名单把闸养瞎）', () => {
    const map = famsOfKey();
    expect(KNOWN.filter((k) => Object.keys(map[k] ?? {}).length < 2)).toEqual([]);
  });
});

describe('③ 真回包 ↔ 声明（假宿主真打一枪再比键名）', () => {
  const ctx = (mode: number) => ({
    subscriptions: [] as any[],
    extensionUri: vscode.Uri.file('D:/vv-studio/vscode/extensions/verilog-visualizer'),
    globalStorageUri: vscode.Uri.file('C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode'),
    extensionMode: mode,
  });

  async function bootSeeded() {
    process.env.VV_MCP = 'off';
    const ext = await import('../../extension/src/extension');
    const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
    __resetAuditForTest();
    vscode.resetMachine({
      appRoot: 'D:/vv-studio/vscode',
      workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }],
    });
    vscode.seedText('D:/p/top.v', 'module top; adder a1(); endmodule\n');
    vscode.seedText('D:/p/adder.v', 'module adder; endmodule\n');
    vscode.seedText('D:/p/demo/x.djs', '{"cells":[]}');
    // P0-2（2026-11-06）：graph.cone/loops/paths 的打枪种子——空图喂不出 cone/paths（幻影端口＝BAD_ARGS），
    // 一颗 Input→Output 直连的 mini.djs＝三颗各走成功支（无环⇒loops 空册；paths shortest 一边直达）。
    vscode.seedText('D:/p/demo/mini.djs', '{"cells":[{"id":"in_a","type":"Input","bits":1,"net":"a","order":0,"position":{"x":10,"y":10}},{"id":"out_o","type":"Output","bits":1,"net":"o","order":1,"position":{"x":200,"y":10}},{"id":"w1","type":"Wire","bits":1,"isLink":true,"source":{"id":"in_a","port":"out"},"target":{"id":"out_o","port":"in"},"netname":"a"}]}');
    vscode.seedText('D:/p/.verilogviz.json', JSON.stringify({ circuits: ['demo/x.djs'], bindings: { 'top.v::a1': 'adder.v' } }));
    ext.activate(ctx(1) as any);
    await new Promise((r) => setTimeout(r, 0));
    return ext;
  }

  /** 只读、零 UI 依赖的格子（写面与需要活画布的格子在下面的排除名单里逐颗记名）。 */
  const CALLS: Array<[string, Record<string, unknown>]> = [
    ['sys.ping', {}], ['sys.getStatus', {}], ['sys.listTools', {}], ['sys.selfCheck', {}],
    ['sys.readAudit', {}], ['sys.ctxSnapshot', {}], ['sys.describeTool', { tool: 'host.listSources' }],
    ['host.listDocs', {}], ['host.listSources', {}], ['host.getAllBindings', {}], ['host.getConfig', {}], ['host.compileLogSnapshot', {}],
    ['host.readSource', { path: 'top.v' }],
    // R289／#191 消费端·只读那一颗直接打一枪（回包键名⇔契约 returns）
    ['host.listSnapshots', { path: 'top.v' }],
    ['bindings.get', {}], ['bindings.audit', { doc: 'top.v' }],
    ['bindings.explain', { doc: 'top.v', instance: 'a1' }],
    ['circuits.list', {}],
    ['compile.auditBindings', { doc: 'top.v' }], ['compile.hierarchy', { entry: 'top.v' }],
    ['compile.closure', { uri: 'D:/p/top.v' }],
    ['project.doctor', {}],
    ['res.listProject', {}], ['res.listSandbox', {}], ['res.readBindingTables', {}],
    ['res.parseFile', { path: 'top.v' }], ['res.readProjectFile', { path: 'top.v' }],
    // 第一梯队 15/15：只读幂等——直接真打一枪（空 cells 的 demo/x.djs＝成功支空图，键名⇔契约 returns 第一支）
    ['graph.read', { path: 'demo/x.djs' }],
    // P0-2 三颗（2026-11-06 块A/C/B）：只读幂等——mini.djs（in_a.out→out_o.in 直连）各走成功支
    ['graph.cone', { path: 'demo/mini.djs', from: { cell: 'in_a', port: 'out' } }],
    ['graph.loops', { path: 'demo/mini.djs' }],
    ['graph.paths', { path: 'demo/mini.djs', from: { cell: 'in_a', port: 'out' }, to: { cell: 'out_o', port: 'in' } }],
    // P1-1a：graph.drc——mini.djs 干净件（issues 空＝成功支）
    ['graph.drc', { path: 'demo/mini.djs' }],
    // P1-2a：graph.hierarchy——mini.djs 无 Subcircuit（flat 空＝成功支）
    ['graph.hierarchy', { path: 'demo/mini.djs' }],
    // P1-2b：graph.impact——mini.djs 的 in_a 有 out 端口（成功支；非 Subcircuit⇒affectedFiles 键缺席）
    ['graph.impact', { path: 'demo/mini.djs', target: { cell: 'in_a' } }],
    // P1-3：graph.timingShape——mini.djs 无 Dff（四分量全在场、maxLevels 0＝成功支）
    ['graph.timingShape', { path: 'demo/mini.djs' }],
    // P2-2：graph.cdc——mini.djs 无 Dff（domains/crossings 双空＝成功支）
    ['graph.cdc', { path: 'demo/mini.djs' }],
    // R488：graph.expr——mini.djs（第五种投影成功支：exprLines/cellMap/omissions 三件套全在场）
    ['graph.expr', { path: 'demo/mini.djs' }],
    // #13 P3-b：user.listTools——只读幂等（空册＝tools 空数组＋scope 段；键名⇔契约 returns）
    ['user.listTools', {}],
    // N2（2026-11-04）：只读幂等——直接真打一枪（回包五键⇔契约 returns；信号 'adder' 在 seed 的 top.v 里）
    ['res.searchProject', { query: 'adder' }],
    ['fs.copyPath', { uri: 'D:/p/top.v' }],
  ];

  /** ⛔ 被测的格子——每颗都要说得出为什么（名单＋测到的名单必须覆盖全表，见下面那颗对账格）。 */
  const EXCLUDED: Record<string, string> = {
    'host.appendOutput': '写 OutputChannel，回 null——真打一枪只多一条桩上噪声，形状由 ① 钉',
    'host.publishProblems': '写 DiagnosticCollection，回 null（同上）',
    'host.jumpToSource': '回 null，但要真编辑器窗口才有意意义（桩里 openTextDocument 那一跳归真机）',
    'host.saveExportFile': '写面（落盘）＋交互式分支归 R167d 那批格子',
    'host.setDocBindings': '写面（落表）',
    'host.copyToSandbox': '写面（落盘 .djs）',
    'host.importLegacyData': '写面（迁移落盘）',
    'host.newDoc': '写面（建新档）',
    'host.openDoc': '要活画布宿主（doc 通道归 _dochost 那批格子）',
    'host.agentConfig': 'R344（用户硬尺②）：扩展壳臂摘除＝executeTool 打＝NOT_REGISTERED；契约行留着喂桌面 rpc 线的 gate_rpc（tool_id_by_ref→surface_open），桌面行为归 cargo 那翼',
    'sys.exec': 'R250/#176 逃生舱：写面（起真进程）＋每枪 HITL——回包形状由 extensionHost 的 sys.exec 行为格钉（假宿主下真打一枪 echo）',
    'sys.reloadHost': 'R492·设计稿 §8.4-1：approved 支重启的就是宿主自己＝单测里打不得（真重启拆台架）——摇头零重启与回包 {restarting:true} 先交由 extensionHost 的 sys.reloadHost 行为格钉；deny 路径两翼在差分语料成对（sys.reloadHost.normal 同交 NOT_APPROVED）',
    'sys.runTests': 'R493·设计稿 §8.4-2：approved 支＝真跑 pnpm test/cargo test（分钟级＋测测试的递归）＝单测里打不得——摇头零跑、suite 白名单外/旗注入/无测试面三拒由 extensionHost 的 sys.runTests 行为格钉；deny 路径两翼在差分语料成对（sys.runTests.normal 同交 NOT_APPROVED）',
    'fs.writeTextFile': '写面（落盘正文）：HITL／射程／帽与回包四颗键由 extensionHost 的 R190 那格真打（盘上读回逐字相等）',
    'fs.appendTextFile': '写面（追加落盘，N4）：射程／帽／并发锁与回包键由 extensionHost 的 自检·N4 那格真打（追加不覆盖＋并发两枪零丢失）',
    'res.searchProject': 'R456：桌面翼已补 search_at，但本尺的成对真打格要真扫工程树＝桌面名册标 excluded；回包形状由 cargo search 单测与两壳九常量对账钉',
    'host.writeTextFile': '写面（落盘正文·桌面桥）：required/射程拒单与成功落盘由 extensionHost 的 R163-A 那格真打（拒不落盘＋盘上读回逐字＋进账）',
    'host.agentApproval': '回执颗：扩展壳恒 NOT_FOUND（真话形状）由 R163-C 那格真打；桌面在途链归 cargo approval 臂与活验档',
    'host.status': '活体读数面（桥在听/在途审批颗数随运行变）——两次调用可合法不同＝⛔ 进幂等 CALLS 逐格；形状与文案归 cargo status_json 臂＋r195 角标活验档两头钉',
    'host.agentRun': 'R344（用户硬尺②）：扩展壳臂摘除＝fire-and-forget 那杆枪⛔ 再存在；契约行留着喂桌面 rpc 线（同上），真跑归桌面 cargo agent.rs 那翼',
    'host.updateConfig': '写面（改设置档 .vscode/settings.json）：三档拒单（NOT_FOUND/VALUE_REJECTED/坏档拒写）与 Workspace 靶、广播、回包＝getConfig 同形由 extensionHost 的 R203 那格真打；桌面臂的 JSONC 保形由 cargo splice/validate 三格钉',
    'host.setConfig': 'R505（#193 A6）写面（agent 面就地改设置，mcp 单开）：与 host.updateConfig 同一颗本体（extension/src/dispatch.ts 的 updateConfigBody）——回包＝新鲜 getConfig 同形、三档拒单与 Workspace 靶由 extensionHost R203 那格钉；拒单支两翼由差分语料 host.setConfig.normal/missing/badtype 成对；HITL 卡（requiresApproval）事实形由 approvalFactsPair ③ 钉，桌面臂＝TauriHost::write_tool 直调 protocol::update_config_at（cargo deep_sweep ①真过闸）',
    'host.initProject': 'R506（#193 A8）写面（工程初始化，mcp 单开、零参免审批）：created→kept 随盘上 .vv 是否已建翻转＝幂等 CALLS 逐格打不出稳定翼——真打归差分语料成对钉（host.initProject.normal：两翼净根真建两件，回 {created, kept} 根相对名）；两壳臂在场由 twoShellReplyFaces（extPair）与 cargo desktop_replies 钉',
    'host.revealLastExport': '回 ok:true 但要真 OS 文件管理器窗（归真机点验）；空态 NOT_FOUND 真话与"人面才记落点"由 tauriMirror ⑬ 与 cargo reveal 两臂钉',
    'host.restoreSnapshot': '写面（退回一版＝落笔＋自己也留版）：键名/新版号/退错可再退由 tests/unit/snapshotConsumer.test.ts 的 A③ 在假盘真打，两壳臂在场由该档 B① 钉，桌面臂归 cargo rollback 那组格',
    'bindings.set': '写面（落表）',
    'bindings.complete': '写面（批量落表）',
    'bindings.materialize': '写面（固化进表）',
    // #13 P3-a：user.* 两颗——install 是写面＋HITL（每次安装一张卡）；runTool 空册打＝NOT_REGISTERED 拒（没有成功支回包可测）。
    //   形状与沙箱纪律由 tests/unit/userTools.test.ts 七格真打（校验族/逃逸探针/selfTest 三态/版本纪律全在册）。
    'user.installTool': '#13 P3-a：写面（会话级注册表进册）＋HITL——台架＝userTools.test.ts 七格',
    'user.runTool': '#13 P3-a：空册打＝NOT_REGISTERED（成功支要先装——装走审批面）；沙箱跑与回包键由 userTools.test.ts 的 B1 格真打',
    // #13 P3-b：管理面两颗——rollback 写面（指针动作）三态；uninstall 写面＋HITL（审批拒零残留）。各归 userTools.test.ts 的 B4/B5 格。
    'user.rollbackTool': '#13 P3-b：写面（会话级指针动作）——三态（ok/NOT_REGISTERED/NOT_FOUND）与 B4③ 反向自证归 userTools.test.ts',
    'user.uninstallTool': '#13 P3-b：写面＋HITL——审批拒零残留／卸载后查无由 userTools.test.ts 的 B5 格真打',
    'circuits.toggle': '写面（改角色）',
    'circuits.patchCell': 'R489·设计稿 §5：写面（属性级回写）＋每枪 HITL——回包键名由 tests/unit/circuitsPatch.test.ts 夹具格与 twoShellReplyFaces 成对尺钉（含 bindingsAudit 联动摘要）',
    // R507·33 号档 §2 A3：整图编辑两颗——内核成对判据归 circuitsEdit.test.ts × cargo edit_fixture_parity
    //   （34 案夹具，⛔ 拍 nextText）；臂层回包/拒单/verdict 支两翼差分语料成对，成功支走 twoShellReplyFaces 成对尺。
    'circuits.editGraph': 'R507·33 号档 §2 A3：写面（整图手术批）＋每枪 HITL——回包键名（counts/ops/basis/batchId/bindingsAudit）由 circuitsEdit.test.ts 夹具格与 twoShellReplyFaces 成对尺钉',
    'circuits.undoEdit': 'R507·33 号档 §2 A3：写面（按号盖回）＋每枪 HITL——单槽台账（新枪顶旧枪/消费即清/stale＝NOT_FOUND）由差分语料与 twoShellReplyFaces 成对尺钉',
    'compile.compileAndShow': '要推面板＋跑 yosys-wasm，归 run-all 闸门那批',
    'compile.completeBindings': '写面（批量落表）',
    'fs.rename': '写面', 'fs.move': '写面', 'fs.delete': '写面',
    'fs.duplicateFile': '写面（R168 落点名已单独钉）', 'fs.duplicateFolder': '写面（同上）',
    'fs.import': '写面（复制入库）', 'fs.createFile': '写面', 'fs.createFolder': '写面',
    'fs.revealInOS': 'R496 升 mcp：真 OS 命令两翼单测都打不得（回 ok:true 归真机点验＋契约 returns 钉）；blank-uri 拒单支两翼在差分语料成对（fs.revealInOS.blankuri）',
    // R496（升面批）双列在册：CALLS 那行照旧真打（stub 剪贴板）＝扩展壳翼成功支形状不丢；
    // 这行只为桌面名册那把互证尺（unpaired ⊆ EXCLUDED）——桌面翼真写系统剪贴板打不得。
    'fs.copyPath': 'R496 升 mcp：本档双列（CALLS 照打——stub 剪贴板量扩展翼成功支）；桌面翼真写系统剪贴板＝单测打不得，这行供互证尺认账（fs.copyPath.blankuri 差分案两翼成对拒）',
    // R502 A1：sim.* 六颗——成功支回包＝活画布执行后的动态 payload（随电路态变），两翼台架都摆不出固定翼；
    //   回程路（等待表/回执/超时）归 tests/unit/canvasAck.test.ts 与 cargo canvas_ack 族，拒单支两翼差分语料成对。
    'sim.toggle': 'R502 A1：回包＝活画布动态 payload——台架无画布可回执；拒单支两翼差分语料成对（sim.toggle.badcanvas）',
    'sim.step': 'R502 A1：同族（sim.step.badcanvas）',
    'sim.reset': 'R502 A1：同族（sim.reset.badcanvas）',
    'sim.speed': 'R502 A1：同族——缺参/越界两拒由差分语料成对（sim.speed.missing／sim.speed.range）',
    'sim.wave': 'R502 A1：同族（sim.wave.badcanvas）',
    'sim.inputs': 'R502 A1：同族（sim.inputs.badcanvas）',
    'sim.snapshot': '沙盒观察三颗：回包＝活沙盒画布动态 payload——台架无画布可回执；拒单支两翼差分语料成对（sim.snapshot.missing）',
    'sim.setInputs': '沙盒观察三颗：同族（sim.setInputs.badinputs）',
    'sim.readWave': '沙盒观察三颗：同族（sim.readWave.badpath）',
  };

  it('测到的＋排除的＝在册全部（⛔ 让一颗工具既⛔ 被测也⛔ 在名单上＝悄悄掉出射程）', () => {
    const tested = CALLS.map(([id]) => id);
    const out = tested.filter((id) => !contract.tools[id]).map((id) => `名单里这颗契约没有:${id}`);
    const dup = tested.filter((id, i) => tested.indexOf(id) !== i).map((id) => `重复测:${id}`);
    const uncovered = IDS.filter((id) => !tested.includes(id) && !EXCLUDED[id]).map((id) => `既没测也没登记:${id}`);
    const ghost = Object.keys(EXCLUDED).filter((id) => !contract.tools[id]).map((id) => `排除名单里的幽灵:${id}`);
    expect([...out, ...dup, ...uncovered, ...ghost], [...out, ...dup, ...uncovered, ...ghost].join(' | ')).toEqual([]);
    expect(tested.length).toBeGreaterThanOrEqual(20);           // 颗数读数：⛔ 让 CALLS 被删空还全绿
  });

  // R306／#193 余四格收一格：桌面那侧的成对名册（shared/desktopReplyFaces.json）摆不出翼的颗
  // 与本档这份 EXCLUDED 互为证人——两份名单各说各话＝一侧改口径（摘颗／改名／改排除理由）另一侧不知情。
  // 单向钉（桌面摆不出 ⇒ 本档 EXCLUDED 同认在册）：本档 EXCLUDED 的语义比桌面那侧宽
  // （含"能打但归别档真打"的分工格，如 fs.writeTextFile），所以反向那一向⛔ 成立、⛔ 在这里问。
  it('桌面名册摆不出翼的颗＝本档 EXCLUDED 同认在册（两壳两份排除名单互为证人，一侧改口径另一侧先红）', () => {
    const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/desktopReplyFaces.json'), 'utf8')) as
      { tools: Array<{ id: string; extPair?: boolean }> };
    const unpaired = roster.tools.filter((t) => t.extPair !== true);
    // 五颗＝copyToSandbox／importLegacyData／setDocBindings／saveExportFile／sys.exec；成对射程涨了这颗下界同步改
    expect(unpaired.length, '桌面名册的成对射程变了（现读摆不出翼的恰五颗）＝这颗下界要同批对表').toBeGreaterThanOrEqual(5);
    const missing = unpaired.filter((t) => !EXCLUDED[t.id])
      .map((t) => `${t.id}：桌面名册说这颗两壳摆不出翼，本档 EXCLUDED 却查无此颗＝两份名单分家，一侧改口径另一侧不知`);
    expect(missing, missing.join(' | ')).toEqual([]);
  });

  /** ⚠ 每一颗按**它自己开着的端点**打（R171 那颗教训第二次踩：`host.*` 只在 rpc 面，我拿 CALLER_UI 打＝
   *  五颗被 SURFACE_DENIED，红的⛔ 是产品而是我的 caller）。subject 一律 'ui'＝档案闸不在这一跑的射程（grants 缺席＝放行）。 */
  const callerFor = (id: string) => {
    const s = ((contract.tools[id] as unknown as { surfaces?: string[] }).surfaces) ?? [];
    const surface = s.includes('ui') ? 'ui' : s.includes('rpc') ? 'rpc' : 'mcp';
    return { surface: surface as 'ui' | 'rpc' | 'mcp', subject: 'ui', interactive: true };
  };

  // ⛔ 吃 vitest 那颗 5s 默认帽：本臂 seeded 起壳后真打满 CALLS 名册，读数＝单跑 1166ms／全量 281 档并跑
  //   那一跑落到 6250ms（2026-11-22 现测）——帽是仪器前置而⛔ 判据（判据＝键名集与枚举字面串比对），
  //   预算给到 20s＝实测的三倍余量，涨了要在收摊读数里点名。
  it('每一枪的真回包必须落进声明的某一格（键名集＋枚举字面串）', { timeout: 20000 }, async () => {
    await bootSeeded();
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const fails: string[] = [];
    const done: string[] = [];
    for (const [id, args] of CALLS) {
      const declared = contract.tools[id].returns!;
      let result: unknown;
      try {
        result = await executeTool(ctx(1) as never, callerFor(id), id, args);
      } catch (e) {
        fails.push(`${id} 这一枪没打成：${(e as Error).message.slice(0, 120)}`);
        continue;
      }
      const branches = splitBranches(declared).map(parseBranch);
      if (branches.some((b) => !b)) { fails.push(`${id} 声明解析不动`); continue; }
      const ok = branches.some((b) => {
        const brr = b!;
        if (brr.bare !== null) {
          const want = familyOf(brr.bare);
          const got = familyOfValue(result);
          return want === 'other' || want === got;
        }
        if (result === null || result === undefined || typeof result !== 'object' || Array.isArray(result)) return false;
        const actual = Object.keys(result as object);
        const { all, required } = keySets(brr);
        if (!actual.every((k) => all.has(k))) return false;
        if (![...required].every((k) => actual.includes(k))) return false;
        return brr.keys.every((k) => {
          const lits = enumLiterals(k.type);
          if (!lits) return true;
          const v = (result as Record<string, unknown>)[k.name];
          return v === undefined || lits.includes(String(v));
        });
      });
      if (!ok) {
        const actual = result && typeof result === 'object' && !Array.isArray(result)
          ? Object.keys(result as object).sort().join(',')
          : `${Array.isArray(result) ? 'array' : typeof result}`;
        fails.push(`${id} 真回包落不进声明：实际顶层键[${actual}] ↔ 声明 ${declared.slice(0, 110)}`);
      } else { done.push(id); }
    }
    expect(fails, fails.join('\n')).toEqual([]);
    expect(done.length).toBe(CALLS.length);
  });
});

describe('④ 读者：契约那栏真有人念（R171b 的教训——写进账⛔ 等于有读者）', () => {
  it('sys.listTools 的行里与 sys.describeTool 的契约卡里都带 returns；API_REFERENCE 每颗都印回值段', async () => {
    process.env.VV_MCP = 'off';
    vscode.resetMachine({ appRoot: 'D:/vv-studio/vscode', workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }] });
    const ext = await import('../../extension/src/extension');
    ext.activate({
      subscriptions: [] as any[],
      extensionUri: vscode.Uri.file('D:/vv-studio/vscode/extensions/verilog-visualizer'),
      globalStorageUri: vscode.Uri.file('C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode'),
      extensionMode: 1,
    } as any);
    await new Promise((r) => setTimeout(r, 0));
    const { executeTool } = await import('../../extension/src/toolRegistry');
    // R322/#195：sys.* 已摘 ui——测试腿走 mcp（CALLER_AGENT，与 realSuite 同腿；套件腿⛔ 算人类入口）
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const ctx = {
      subscriptions: [] as any[],
      extensionUri: vscode.Uri.file('D:/vv-studio/vscode/extensions/verilog-visualizer'),
      globalStorageUri: vscode.Uri.file('C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode'),
      extensionMode: 1,
    };
    const list: any = await executeTool(ctx as never, CALLER_AGENT, 'sys.listTools', {});
    const rowsWithout = (list.tools as any[]).filter((r) => typeof r.returns !== 'string' || !r.returns).map((r) => r.id);
    expect(list.tools.length).toBeGreaterThan(30);
    expect(rowsWithout, `listTools 行里缺 returns：${rowsWithout.join(',')}`).toEqual([]);
    const card: any = await executeTool(ctx as never, CALLER_AGENT, 'sys.describeTool', { tool: 'host.listSources' });
    expect(card.contract.returns).toContain('sources:string[]');

    const { renderApiReference } = await import('../../extension/src/apiDoc');
    const doc = renderApiReference();
    // 只数**那一栏的标签行**（行首 `成功回值（` ），⛔ 数裸词——卷首那句说明里也提到这颗词，
    // 第一跑就被它顶成 53（名册 483「禁项尺的说明正文⛔ 能引用那颗禁项」的同一族）。
    const perTool = (doc.match(/^成功回值（`returns`/gm) ?? []).length;
    // R344（用户硬尺②）：契约仍带 host.agentConfig／host.agentRun 两颗（62）——桌面 rpc 线的
    // `gate_rpc` 经 `tool_id_by_ref`＋`surface_open(…,"rpc")` 真吃它们；而扩展壳 registry 已摘（60）。
    // API_REFERENCE 是 registry 驱动的生成物 ⇒ 行数跟 registry，⛔ 再跟契约总颗数。
    expect(perTool).toBe(list.tools.length);
    // 那一栏的正文形＝```ts 里那颗声明串本体（⛔ 带反引号包裹——我第一版拿 `...` 当针，红了才发现生成物是围栏不是行内码）。
    expect(doc).toContain('sources:string[], total:number, truncated:boolean');
    expect((doc.match(/```ts/g) ?? []).length).toBe(list.tools.length);
  });

  it('R196・描述里"返回 {…}"点到的每一颗字段名，英文那句也必须点到（完备尺只查键在不在，⛔ 查这句有没有跟着改）', async () => {
    // 这颗缺陷是 R196 当场自己造出来的：zh 的 description 加了 `truncated`，i18n 完备尺**放行**了
    // （键在、值也在），而英文那一句还停在旧的 `{doc, count, hits}`＝英文读者照着一份过期形状写代码。
    // 所以这一格管的不是"有没有译"，而是"**承诺过的字段名有没有一起译过去**"。
    process.env.VV_MCP = 'off';
    vscode.resetMachine({ appRoot: 'D:/vv-studio/vscode', workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }] });
    const ext = await import('../../extension/src/extension');
    const arg = {
      subscriptions: [] as any[],
      extensionUri: vscode.Uri.file('D:/vv-studio/vscode/extensions/verilog-visualizer'),
      globalStorageUri: vscode.Uri.file('C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode'),
      extensionMode: 1,
    } as any;
    ext.activate(arg);
    await new Promise((r) => setTimeout(r, 0));
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const { EN } = await import('../../extension/src/i18n.en');
    const list: any = await executeTool(arg as never, CALLER_AGENT, 'sys.listTools', {});
    const rows = (list.tools as Array<{ id: string, description?: string, returns?: string }>);
    const promiseRe = /返回 \{([^}]*)\}/;
    const checked: string[] = [];
    const fails: string[] = [];
    for (const r of rows) {
      const zh = String(r.description || '');
      const m = promiseRe.exec(zh);
      if (!m) continue;
      checked.push(r.id);
      const names = m[1].split(',').map((s) => s.trim().replace(/[:{].*$/, '').trim()).filter((s) => /^[a-zA-Z]\w*$/.test(s));
      const en = EN[zh];
      if (!en) { fails.push(`${r.id}：zh 描述里有"返回 {…}"而 EN 表查不到这句键（英文读者直接读到中文）`); continue; }
      const absent = names.filter((n) => !new RegExp(`\\b${n}\\b`).test(en));
      if (absent.length) fails.push(`${r.id}：EN 那句少了 ${absent.join(',')}（zh 已承诺 ${names.join(',')}）`);
    }
    // ⚠ 门槛：一把"扫不到就算过"的尺＝静默全绿（名册 485）。今天这一族⛔ 少于两颗，掉了说明谓词或渲染坏了。
    expect(checked.length, `这一族只剩 ${checked.length} 颗（谓词失配？）`).toBeGreaterThanOrEqual(2);
    expect(fails, fails.join('\n')).toEqual([]);
  });
});
