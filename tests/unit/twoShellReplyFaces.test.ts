// R303／#193 余半：**两壳成对尺**——同一行 wire 请求打进两具壳，比交回来的顶层键集。
//
// 为什么这一刀值得存在：R301／R302 那把 cargo 尺问的是「桌面交的回包，对不对得起**它自己那张牌与契约**」，
// 而两壳之间**同颗工具交不同键名**这一维此前⛔ 有任何尺问过（`tauriMirror` 的 KNOWN_DIV 只登记了一颗，
// 且那是**漂移闸点名**的那几维，⛔ 键集）。agent 读的是同一份说明书，连哪具壳都该拿到同一组键名——
// 否则"照契约写代码"在另一具壳上必错其一（R301 收的 `path`⇄`uri`、裸图⇄`{bindings}` 就是这一族的脸）。
//
// 两翼怎么对齐到**同一张面**：两具壳的桥入口是同一协议的镜像——扩展壳 `mcpBridge.ts::handleMcpLine(context, line)`
// ⇄ 桌面 `mcpserver.rs::handle_line(root, line, host)`。所以这里打的**就是名册里那颗 `args` 的同一行 JSON**，
// ⛔ 拿扩展壳的 rpc 面（`executeTool` 直接回对象）来配桌面的 mcp 面＝又造一副"两面同名两义"的错。
//
// 桌面那一翼的形状＝名册 `mcpKeys`／`mcpEnvelope`（`shared/desktopReplyFaces.json`）。那两个字段⛔ 是我手抄的：
// cargo `desktop_replies_carry_the_keys_their_cards_declare` 把它们与**真打形状两向对账**，记歪＝那边先红。
//
// 判据五向（⛔ 只问"少键"那一向）：① 名册每颗要么成对（`extPair`＋两列形状齐）、要么带 `pairWhy` 说清摆不出的理由
// ② 真打的两翼信封键集相等 ③ `result` 顶层键集相等 ④ 只出现在桌面那颗的每颗键要已在 `extras` 点名（桌面专属一维）
// ⑤ 只出现在扩展壳那颗的每颗键要在 `diverge` 点名并带理由；名册里登记的每一行**现在确实还分岔**（⛔ 过期名单养瞎闸）。
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..');
type Stub = typeof import('./vscodeApiStub');

let vscode: Stub;
beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine();
});

type RosterVariant = { tag: string; args: Record<string, unknown>; mcpKeys?: string[]; mcpEnvelope?: string[] };
type RosterEntry = { id: string; how: string; args?: Record<string, unknown>; extPair?: boolean;
  pairWhy?: string; mcpKeys?: string[]; mcpEnvelope?: string[]; variants?: RosterVariant[] };
const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/desktopReplyFaces.json'), 'utf8')) as
  { tools: RosterEntry[]; extras: Array<{ id: string; keys: string[]; why: string }>; diverge: Array<{ id: string; keys: string[]; why: string }>;
    exempt?: Array<{ id: string; why?: string; pinned?: string }> };
const contract = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/api/vv-api.defaults.json'), 'utf8')) as
  { tools: Record<string, { returns?: string }> };

const paired = roster.tools.filter((t) => t.extPair === true);
const unpaired = roster.tools.filter((t) => t.extPair !== true);
const extrasOf = (id: string) => roster.extras.find((e) => e.id === id)?.keys ?? [];
const divOf = (id: string) => roster.diverge.find((e) => e.id === id)?.keys ?? [];
const sorted = (a: string[]) => [...a].sort();

describe('① 成对射程自证：每颗要么两翼都摆得出，要么写清为什么摆不出', () => {
  it('颗数下界＋名单形状齐（尺聋了先红＝名册 485 那一族）', () => {
    expect(roster.tools.length, '名册读空＝这把尺⛔ 开火').toBeGreaterThanOrEqual(8);
    expect(new Set(roster.tools.map((t) => t.id)).size, '重复工具不能充当覆盖').toBe(roster.tools.length);
    const selfCheck = paired.find((t) => t.id === 'sys.selfCheck');
    expect(selfCheck?.args?.probe, '基础请求应覆盖 probe 缺席').toBeUndefined();
    expect(selfCheck?.variants?.find((v) => v.tag === 'probe')?.args).toEqual({ probe: { tool: 'bindings.get', args: { doc: '' } } });
    expect(paired.some((t) => t.id === 'fs.writeTextFile'), '写面不能靠其它读面凑数替代').toBe(true);
    // R306／#193：成对射程从四颗涨到六颗（五读面＋一写面）——掉回 4＝写面那颗又掉了出成对，这颗先红
    expect(paired.length, '成对射程掉到 {} 颗＝两壳键集这维又没人问了'.replace('{}', String(paired.length))).toBeGreaterThanOrEqual(6);
    for (const t of paired) {
      expect(t.how, `${t.id}：extPair＝true 而 how＝${t.how}＝成对只摆 mcp 面的读面（写面那格另论）`).toBe('bridge');
      expect((t.mcpKeys ?? []).length, `${t.id}：成对却缺桌面翼的 mcpKeys`).toBeGreaterThan(0);
      expect((t.mcpEnvelope ?? []).length, `${t.id}：成对却缺桌面翼的 mcpEnvelope`).toBeGreaterThan(0);
      expect(contract.tools[t.id], `${t.id}：名册要点名成对而契约查无此颗（＝扩展壳那翼打不出来）`).toBeDefined();
      // R306／#193：变体＝同一颗工具的其它请求形，每一发都自带全套对照件（缺一件＝那一格的成对无声掉出射程）
      const tags: string[] = [];
      for (const v of t.variants ?? []) {
        expect((v.tag ?? '').trim(), `${t.id}：variant 没带 tag＝报红时说不出是哪一发`).not.toBe('');
        expect(tags.includes(v.tag), `${t.id}：variant tag 重复（${v.tag}）＝两格证据混成一格`).toBe(false);
        tags.push(v.tag);
        expect(v.args && typeof v.args === 'object', `${t.id}@${v.tag}：variant 缺 args`).toBeTruthy();
        expect((v.mcpKeys ?? []).length, `${t.id}@${v.tag}：variant 缺桌面翼的 mcpKeys`).toBeGreaterThan(0);
        expect((v.mcpEnvelope ?? []).length, `${t.id}@${v.tag}：variant 缺桌面翼的 mcpEnvelope`).toBeGreaterThan(0);
      }
    }
    for (const t of unpaired) {
      expect((t.pairWhy ?? '').trim(), `${t.id}：⛔ 成对却没说为什么两翼摆不到一起（⛔ 静默掉出射程）`).not.toBe('');
      expect(t.variants ?? [], `${t.id}：摆不出翼的颗却带 variants＝既说打不了又摆出第二种请求形，两句话打架`).toEqual([]);
    }
  });

  it('豁免元数据完整且只指向成对工具；实际差集在真打后反查', () => {
    for (const rows of [roster.diverge, roster.extras]) {
      expect(new Set(rows.map((r) => r.id)).size, '同工具的豁免不能重复登记').toBe(rows.length);
      for (const row of rows) {
        const t = paired.find((x) => x.id === row.id);
        expect(t, `豁免指向未成对工具：${row.id}`).toBeDefined();
        expect(t!.pairWhy ?? '', '成对工具不能同时登记为摆不出').toBe('');
        expect(row.keys.length, `${row.id}：空豁免`).toBeGreaterThan(0);
        expect(new Set(row.keys).size, `${row.id}：重复豁免键`).toBe(row.keys.length);
        expect((row.why ?? '').trim(), `${row.id}：豁免没带理由`).not.toBe('');
      }
    }
  });

  // 2026-11-07 P3-e 收尾（扩展壳线报）：桌面**未实现**那几颗的豁免从 cargo 测试体常量搬上名册
  // `exempt` 段＝账面可见。2026-11-13 R456「全要修」末两颗（fs.appendTextFile／res.searchProject）
  // 已补桌面臂 ⇒ 豁免段**销账清空**；本尺改为钉「若有豁免行则 why/pinned 齐、不与真打条目重名、
  // 契约里真有其颗」，空段是合规终态（⛔ 用 >=2 逼着留两行假豁免）。与 cargo ⇄EXEMPT 两向钉互为 redundancy。
  it('豁免段账面：桌面未实现的颗在册带 why/pinned，不与真打条目重名且契约里真有其颗', () => {
    const exempt = roster.exempt ?? [];
    expect(exempt.length, '豁免段与 cargo 侧 DESKTOP_MCP_EXEMPT 双向钉等（R456 起两边皆空；再冒差额先登记 why/pinned）').toBe(0);
    expect(new Set(exempt.map((e) => e.id)).size, '豁免段重复登记＝颗数说谎').toBe(exempt.length);
    const ids = roster.tools.map((t) => t.id);
    for (const e of exempt) {
      expect((e.why ?? '').trim().length, `${e.id}：豁免没带「桌面为什么⛔ 实现它」`).toBeGreaterThan(8);
      expect((e.pinned ?? '').trim().length, `${e.id}：豁免没指出那颗回包形状由谁钉`).toBeGreaterThan(8);
      expect(ids.includes(e.id), `${e.id}：豁免颗却又占了一行真打条目＝两句话打架`).toBe(false);
      expect(contract.tools[e.id], `${e.id}：豁免指向契约查无的颗（typo＝账面对空气）`).toBeDefined();
    }
  });
});

describe('② 两翼真打：同一行 wire，信封与 result 顶层键集成对', () => {
  const ctx = () => ({
    subscriptions: [] as any[],
    extensionUri: vscode.Uri.file('D:/vv-studio/vscode/extensions/verilog-visualizer'),
    globalStorageUri: vscode.Uri.file('C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode'),
    extensionMode: 1,
  });

  it('每颗成对的工具（含 variants 每一发）：扩展壳真打的键集 ⇔ 名册记的桌面键集（差集要有点名）', async () => {
    process.env.VV_MCP = 'off';
    vscode.resetMachine({
      appRoot: 'D:/vv-studio/vscode',
      workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }],
    });
    vscode.seedText('D:/p/top.v', 'module top; adder a1(); endmodule\n');
    vscode.seedText('D:/p/adder.v', 'module adder; endmodule\n');
    vscode.seedText('D:/p/.verilogviz.json', JSON.stringify({ circuits: [], bindings: { 'top.v::a1': 'adder.v' } }));
    // 第一梯队 15/15（graph.read）：扩展壳翼的 .djs 种子＝名册条目 seed 的同一份（两边种同一份＝_判据那条纪律；
    // 桌面翼由 cargo 尺按条目现种）。内容＝名册 `graph.read` 条目的 half.djs 逐字。
    vscode.seedText('D:/p/half.djs', '{"cells":[{"id":"in_a","type":"Input","bits":1,"net":"a","order":0,"position":{"x":10,"y":10}},{"id":"xor1","type":"Xor","bits":1,"inputs":2,"position":{"x":100,"y":30}},{"id":"out_s","type":"Output","bits":1,"net":"s","order":1,"position":{"x":200,"y":30}},{"id":"w1","type":"Wire","bits":1,"isLink":true,"source":{"id":"in_a","port":"out"},"target":{"id":"xor1","port":"in1"}},{"id":"w2","type":"Wire","bits":1,"isLink":true,"source":{"id":"xor1","port":"out"},"target":{"id":"out_s","port":"in"},"netname":"s"}]}');
    // P1-2a（graph.hierarchy）专用种子——含 Subcircuit 嵌图的档；内容同名册条目 seed（两边种同一份＝_判据那条纪律；桌面翼由 cargo 尺按条目现种）
    vscode.seedText('D:/p/hier.djs', '{"cells":[{"id":"in_a","type":"Input","bits":1,"net":"a","order":0,"position":{"x":10,"y":10}},{"id":"s1","type":"Subcircuit","celltype":"HA","bits":1,"position":{"x":120,"y":10},"subcircuitGraph":{"cells":[{"id":"in_x","type":"Input","bits":1,"net":"x","order":0,"position":{"x":10,"y":10}},{"id":"xor1","type":"Xor","bits":1,"inputs":2,"position":{"x":80,"y":10}},{"id":"out_s","type":"Output","bits":1,"net":"s","order":1,"position":{"x":160,"y":10}},{"id":"w1","type":"Wire","bits":1,"isLink":true,"source":{"id":"in_x","port":"out"},"target":{"id":"xor1","port":"in1"}},{"id":"w2","type":"Wire","bits":1,"isLink":true,"source":{"id":"xor1","port":"out"},"target":{"id":"out_s","port":"in"},"netname":"s"}]}},{"id":"w_a","type":"Wire","bits":1,"isLink":true,"source":{"id":"in_a","port":"out"},"target":{"id":"s1","port":"x"},"netname":"a"}]}');
    // P1-3（graph.timingShape）专用种子——两级寄存器链（reg_chain.djs 逐字＝名册条目 seed 同一份）
    vscode.seedText('D:/p/regchain.djs', '{"cells":[{"id":"in_a","type":"Input","bits":1,"net":"a","label":"a","order":0,"position":{"x":10,"y":10}},{"id":"d1","type":"Dff","bits":1,"label":"d1","position":{"x":100,"y":10}},{"id":"n1","type":"Not","bits":1,"label":"n1","position":{"x":200,"y":10}},{"id":"d2","type":"Dff","bits":1,"label":"d2","position":{"x":300,"y":10}},{"id":"out_o","type":"Output","bits":1,"net":"o","label":"o","order":1,"position":{"x":400,"y":10}},{"id":"w1","type":"Wire","bits":1,"isLink":true,"source":{"id":"in_a","port":"out"},"target":{"id":"d1","port":"in"},"netname":"a"},{"id":"w2","type":"Wire","bits":1,"isLink":true,"source":{"id":"d1","port":"out"},"target":{"id":"n1","port":"in"},"netname":"q1"},{"id":"w3","type":"Wire","bits":1,"isLink":true,"source":{"id":"n1","port":"out"},"target":{"id":"d2","port":"in"},"netname":"n1o"},{"id":"w4","type":"Wire","bits":1,"isLink":true,"source":{"id":"d2","port":"out"},"target":{"id":"out_o","port":"in"},"netname":"o"}]}');
    // P2-2（graph.cdc）专用种子——两域样例（cdc_two.djs 逐字＝名册条目 seed 同一份）
    vscode.seedText('D:/p/cdc.djs', '{"cells":[{"id":"clka","type":"Clock","bits":1,"net":"clka","order":0,"position":{"x":10,"y":10}},{"id":"clkb","type":"Clock","bits":1,"net":"clkb","order":1,"position":{"x":10,"y":120}},{"id":"in_d","type":"Input","bits":1,"net":"din","order":2,"position":{"x":10,"y":60}},{"id":"d_a","type":"Dff","bits":1,"position":{"x":100,"y":10}},{"id":"g1","type":"Not","bits":1,"position":{"x":190,"y":10}},{"id":"d_b1","type":"Dff","bits":1,"position":{"x":280,"y":10}},{"id":"d_b2","type":"Dff","bits":1,"position":{"x":370,"y":10}},{"id":"d_d","type":"Dff","bits":1,"position":{"x":280,"y":80}},{"id":"g2","type":"Not","bits":1,"position":{"x":190,"y":60}},{"id":"d_c","type":"Dff","bits":1,"position":{"x":280,"y":140}},{"id":"out_o","type":"Output","bits":1,"net":"o","order":3,"position":{"x":470,"y":10}},{"id":"w_in","type":"Wire","bits":1,"isLink":true,"source":{"id":"in_d","port":"out"},"target":{"id":"d_a","port":"in"},"netname":"din"},{"id":"wc_a","type":"Wire","bits":1,"isLink":true,"source":{"id":"clka","port":"out"},"target":{"id":"d_a","port":"clk"},"netname":"clka"},{"id":"wc_c","type":"Wire","bits":1,"isLink":true,"source":{"id":"clka","port":"out"},"target":{"id":"d_c","port":"clk"}},{"id":"wc_b1","type":"Wire","bits":1,"isLink":true,"source":{"id":"clkb","port":"out"},"target":{"id":"d_b1","port":"clk"},"netname":"clkb"},{"id":"wc_b2","type":"Wire","bits":1,"isLink":true,"source":{"id":"clkb","port":"out"},"target":{"id":"d_b2","port":"clk"}},{"id":"wc_d","type":"Wire","bits":1,"isLink":true,"source":{"id":"clkb","port":"out"},"target":{"id":"d_d","port":"clk"}},{"id":"w_a1","type":"Wire","bits":1,"isLink":true,"source":{"id":"d_a","port":"out"},"target":{"id":"g1","port":"in"}},{"id":"w_1b","type":"Wire","bits":1,"isLink":true,"source":{"id":"g1","port":"out"},"target":{"id":"d_b1","port":"in"}},{"id":"w_bb","type":"Wire","bits":1,"isLink":true,"source":{"id":"d_b1","port":"out"},"target":{"id":"d_b2","port":"in"}},{"id":"w_ad","type":"Wire","bits":1,"isLink":true,"source":{"id":"d_a","port":"out"},"target":{"id":"d_d","port":"in"}},{"id":"w_a2","type":"Wire","bits":1,"isLink":true,"source":{"id":"d_a","port":"out"},"target":{"id":"g2","port":"in"}},{"id":"w_2c","type":"Wire","bits":1,"isLink":true,"source":{"id":"g2","port":"out"},"target":{"id":"d_c","port":"in"}},{"id":"w_out","type":"Wire","bits":1,"isLink":true,"source":{"id":"d_b2","port":"out"},"target":{"id":"out_o","port":"in"},"netname":"o"}]}');
    // R488（graph.expr）专用种子——Not＋无 clk 素 Dff（一行组合式＋一行 DLATCH 黑盒；名册条目 seed 同一份＝两边种同一份）
    vscode.seedText('D:/p/expr.djs', '{"cells":[{"id":"in_a","type":"Input","bits":1,"net":"a","order":0,"position":{"x":10,"y":10}},{"id":"g1","type":"Not","bits":1,"position":{"x":100,"y":10}},{"id":"d1","type":"Dff","bits":1,"position":{"x":200,"y":10}},{"id":"out_o","type":"Output","bits":1,"net":"o","order":1,"position":{"x":300,"y":10}},{"id":"w1","type":"Wire","bits":1,"isLink":true,"source":{"id":"in_a","port":"out"},"target":{"id":"g1","port":"in"},"netname":"a"},{"id":"w2","type":"Wire","bits":1,"isLink":true,"source":{"id":"g1","port":"out"},"target":{"id":"d1","port":"in"},"netname":"g1o"},{"id":"w3","type":"Wire","bits":1,"isLink":true,"source":{"id":"d1","port":"out"},"target":{"id":"out_o","port":"in"},"netname":"o"}]}');
    // R489（circuits.patchCell）专用种子——Not＋带 label 的 Dff（主案 set 改 label、variant delete 删 g1 连清 w1/w2；名册条目 seed 同一份＝两边种同一份）
    vscode.seedText('D:/p/patch.djs', '{"cells":[{"id":"in_a","type":"Input","bits":1,"net":"a","order":0,"position":{"x":10,"y":10}},{"id":"g1","type":"Not","bits":1,"position":{"x":100,"y":10}},{"id":"d1","type":"Dff","bits":1,"label":"旧名","position":{"x":200,"y":10}},{"id":"out_o","type":"Output","bits":1,"net":"o","order":1,"position":{"x":300,"y":10}},{"id":"w1","type":"Wire","bits":1,"isLink":true,"source":{"id":"in_a","port":"out"},"target":{"id":"g1","port":"in"},"netname":"a"},{"id":"w2","type":"Wire","bits":1,"isLink":true,"source":{"id":"g1","port":"out"},"target":{"id":"d1","port":"in"},"netname":"g1o"},{"id":"w3","type":"Wire","bits":1,"isLink":true,"source":{"id":"d1","port":"out"},"target":{"id":"out_o","port":"in"},"netname":"o"}]}');
    // R507（33 号档 §2 A3·整图编辑）专用种子——edit.djs＝in_a→out_o 的 mini 图（内容＝名册 editGraph 条目 seed 逐字）：
    // editGraph 主案加 in_b（落 .vv/undo-edit/1 台账那枪）；undoEdit 随后按名册序消费同一棵台账（轮次序＝
    // roster.tools 数组序：editGraph 先打、undoEdit 后打——bundle 由 editGraph 现落，⛔ 预种被 begin 清树清掉）。
    vscode.seedText('D:/p/edit.djs', '{"cells":[{"id":"in_a","type":"Input","bits":1,"net":"a","order":0,"position":{"x":10,"y":10}},{"id":"out_o","type":"Output","bits":1,"net":"o","order":1,"position":{"x":200,"y":10}},{"id":"w1","type":"Wire","bits":1,"isLink":true,"source":{"id":"in_a","port":"out"},"target":{"id":"out_o","port":"in"},"netname":"a"}]}');
    // §2.3 第二梯队 5/13（fs.rename）专用种子——改名是变异，⛔ 吃别的格共用的档；内容同名册条目 seed
    vscode.seedText('D:/p/ren.djs', '{"cells":[]}');
    // 6/13（fs.move）专用种子：mv.v＝源；mvlib/.keep＝目标目录占位（⛔ 隐式建夹）
    vscode.seedText('D:/p/mv.v', 'module mv; endmodule\n');
    vscode.seedText('D:/p/mvlib/.keep', '');
    // 7/13（fs.delete）专用种子
    vscode.seedText('D:/p/del.v', 'module del; endmodule\n');
    // 8/13（fs.duplicateFile）专用种子
    vscode.seedText('D:/p/dup.v', 'module dup; endmodule\n');
    // 9/13（fs.duplicateFolder）专用种子：dupf/ 内含 .djs（部件）＋嵌套源码（递归支）——副本落表支要真扫到 .djs
    vscode.seedText('D:/p/dupf/p.djs', '{"cells":[]}');
    vscode.seedText('D:/p/dupf/sub/q.v', 'module q; endmodule\n');
    // 12/13（fs.import）专用种子：imp/ 落点占位＋seed.v 源（顺延 (2) 的去重证）——名册条目 seed 同一份
    vscode.seedText('D:/p/imp/.keep', '');
    vscode.seedText('D:/p/imp/seed.v', 'module imp; endmodule\n');
    // R306／#193：写面那颗（fs.writeTextFile）过闸④要人点头——桩的模态答案预置「允许」；
    // 读面那几颗根本不会被问，预置只是让写面那一发走得进实体（⛔ 走到实体＝那格根本没测到）。
    vscode.state.modalChoice = '允许';
    // R503（#193 A7 前半刀·全刀翻案）：回退网消费端两颗的专用种子——盘上现文＋索引两行＋槽；
    // 内容与名册条目 seed 逐字同一份（两边种同一份＝_判据那条纪律；索引两行并种＝扩展翼一次种全、
    // 桌面翼逐案重种，两边同文——回退面靠 modalChoice 预置过审批闸）。
    vscode.seedText('D:/p/face_snap.v', 'module face_snap;\nendmodule\n');
    vscode.seedText('D:/p/.vv/snapshots/index.jsonl', '{"seq":2,"rel":"face_snap.v","at":1765000000000,"oldBytes":0,"newBytes":27}\n{"seq":5,"rel":"face_restore.v","at":1765000000001,"oldBytes":0,"newBytes":31}\n');
    vscode.seedText('D:/p/.vv/snapshots/2/face_snap.v', 'module face_snap;\nendmodule\n');
    vscode.seedText('D:/p/face_restore.v', 'module face_restore_v2; endmodule\n');
    vscode.seedText('D:/p/.vv/snapshots/5/face_restore.v', 'module face_restore; endmodule\n');
    const ext = await import('../../extension/src/extension');
    ext.activate(ctx() as never);
    await new Promise((r) => setTimeout(r, 0));
    const { handleMcpLine } = await import('../../extension/src/mcpBridge');

    const fails: string[] = [];
    const done: string[] = [];
    // R306／#193：一颗成对的工具＝基础一发＋variants 里每一发（现读三拍＝sys.selfCheck 预演／graph.read include 子集／graph.impact net 形 target），
    // 每一发都吃**同一行 wire 协议**、各自对照各自的 mcpKeys／mcpEnvelope——条件支在场/缺席是两格不同的证据。
    type Round = { label: string; args: Record<string, unknown>; mcpKeys: string[]; mcpEnvelope: string[] };
    for (const t of paired) {
      const observedDeskOnly = new Set<string>();
      const observedExtOnly = new Set<string>();
      const rounds: Round[] = [
        { label: t.id, args: t.args ?? {}, mcpKeys: t.mcpKeys ?? [], mcpEnvelope: t.mcpEnvelope ?? [] },
        ...(t.variants ?? []).map((v) => ({ label: `${t.id}@${v.tag}`, args: v.args, mcpKeys: v.mcpKeys ?? [], mcpEnvelope: v.mcpEnvelope ?? [] })),
      ];
      for (const r of rounds) {
        const line = JSON.stringify({ id: 7, tool: t.id, args: r.args });
        let out: any;
        try {
          out = JSON.parse(await handleMcpLine(ctx() as never, line));
        } catch (e) {
          fails.push(`${r.label}：这一行没打成（${(e as Error).message.slice(0, 120)}）＝扩展壳那翼⛔ 在场，成对无从问起`);
          continue;
        }
        if (out.ok !== true) {
          fails.push(`${r.label}：扩展壳回 ok:false（${out.code} ${String(out.message).slice(0, 90)}）＝⛔ 是形状分岔而是这一枪没走到实体`);
          continue;
        }
        const envKeys = Object.keys(out);
        const resKeys = out.result && typeof out.result === 'object' && !Array.isArray(out.result) ? Object.keys(out.result) : [];
        expect(resKeys.length, `${r.label}：扩展壳回包的 result ⛔ 是对象＝这一格量不到键集`).toBeGreaterThan(0);

        const envOnlyExt = sorted(envKeys.filter((k) => !r.mcpEnvelope.includes(k)));
        const envOnlyDesk = sorted(r.mcpEnvelope.filter((k) => !envKeys.includes(k)));
        if (envOnlyExt.length || envOnlyDesk.length) {
          fails.push(`${r.label}｜信封分岔：只在扩展壳 ${envOnlyExt}／只在桌面 ${envOnlyDesk}（扩展壳实交 ${sorted(envKeys)} ↔ 名册 ${sorted(r.mcpEnvelope)}）`);
        }

        const deskKeys = r.mcpKeys;
        const deskOnly = deskKeys.filter((k) => !resKeys.includes(k));
        const extOnly = resKeys.filter((k) => !deskKeys.includes(k));
        deskOnly.forEach((k) => observedDeskOnly.add(k));
        extOnly.forEach((k) => observedExtOnly.add(k));
        const onlyDesk = sorted(deskOnly.filter((k) => !extrasOf(t.id).includes(k)));
        const onlyExt = sorted(extOnly.filter((k) => !divOf(t.id).includes(k)));
        if (onlyDesk.length) {
          fails.push(`${r.label}｜键集分岔：只在桌面 ${onlyDesk}（名册桌面翼 ${sorted(deskKeys)} ↔ 扩展壳实交 ${sorted(resKeys)}）——要么两边同形，要么进 extras 并说理由`);
        }
        if (onlyExt.length) {
          fails.push(`${r.label}｜键集分岔：只在扩展壳 ${onlyExt}（扩展壳实交 ${sorted(resKeys)} ↔ 名册 ${sorted(deskKeys)}）——要么两边同形，要么进 diverge 并说理由`);
        }
        if (!onlyDesk.length && !onlyExt.length && !envOnlyExt.length && !envOnlyDesk.length) done.push(r.label);
      }
      expect(sorted([...observedDeskOnly]), `${t.id}：extras 必须等于实际桌面独有键`).toEqual(sorted(extrasOf(t.id)));
      expect(sorted([...observedExtOnly]), `${t.id}：diverge 必须等于实际扩展壳独有键`).toEqual(sorted(divOf(t.id)));
    }
    expect(fails, fails.join('\n')).toEqual([]);
    const totalRounds = paired.length + paired.reduce((n, t) => n + (t.variants?.length ?? 0), 0);
    expect(done.length, '真打并配上对的格数掉到 {}＝这把尺八成聋了'.replace('{}', String(done.length))).toBe(totalRounds);
  });
});
