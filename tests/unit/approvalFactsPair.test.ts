import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { approvalFacts, renderApprovalFacts, APPROVAL_FACT_TOOLS, type ApprovalFacts } from '../../shared/approvalFacts';
import { loadApiContract } from '../../extension/src/apiSurface';
import { setLocaleForTest, t as webT } from '../../src/i18n';

/**
 * R224／#143 下半＋#162：审批「这次动的是什么」那行事实的**成对判＋名册判**。
 *
 * 现读三处坏（本档逐颗钉住）：
 *  · 桌面那句住 `mcpserver.rs` 的 `format!`＝硬中文，切英文不翻译（#143 剩下的那半颗）；
 *  · 扩展壳那句带「目标已在盘上＝会覆盖」而桌面那句不带＝同一道审批两壳两套话，
 *    且桌面的人在不知道这次会不会盖档的情况下点头；
 *  · 契约 `requiresApproval:true` 三颗里，`fs.delete`／`host.importLegacyData` 两颗⛔ 任何目标
 *    事实（旧 `approvalDetail` 钩子⛔ 必填＝只有 writeTextFile 写了）＝看不见目标的允许票；
 *    桌面另有两颗文案挂在⛔ 点头的工具上＝永远走不到的死说明。
 * 镜像＝`src-tauri/src/approval.rs::facts_for`（cargo 臂 `facts_for_matches_shared_fixtures`
 * ＋登记表臂 `approval_needs_and_facts_shapes_agree`），本档吃同一份夹具钉扩展壳这一头。
 */
const fx = JSON.parse(readFileSync('shared/approvalFactsFixtures.json', 'utf8')) as {
  cases: Array<{ case: string; tool: string; args: Record<string, unknown>; expect: { facts: ApprovalFacts } }>;
};

describe('R224／#143＋#162：审批事实成对判＋"要点头⇒必有事实形"名册', () => {
  it('①夹具本身⛔ 空转：至少六档、每档都有 `expect.facts.kind`', () => {
    expect(fx.cases.length, '夹具档数').toBeGreaterThanOrEqual(6);
    for (const c of fx.cases) {
      expect(c.expect.facts.kind, `${c.case}：期望形状缺 kind`).toBeTruthy();
      expect(c.tool, `${c.case}：缺 tool 那颗轴`).toBeTruthy();
    }
  });

  it('②事实逐颗对账：`approvalFacts` 交的形状与颗数照夹具（中文那颗数的是 UTF-8 字节）', () => {
    for (const c of fx.cases) {
      const got = approvalFacts(c.tool, c.args);
      expect(got, `${c.case}：事实对不上`).toEqual(c.expect.facts);
    }
    // 那颗数⛔ 是 `.length`：中文路径正文 44 字节（JS 数成 30 上下）——②跑通即证 UTF-8 口径
    expect(approvalFacts('fs.writeTextFile', { uri: '电源/主控.v', content: 'module 主控; // 电源域注释\nendmodule\n' }))
      .toEqual({ kind: 'writeTextFile', target: '电源/主控.v', bytes: 44, overwrite: false });
  });

  it('②b（#13 P3-d／C1）：user.* 事实逐颗对账——夹具住 userToolFactsFixtures.json（只喂本翼；pre＝调用方预计算位随档走）', () => {
    const ufx = JSON.parse(readFileSync('shared/userToolFactsFixtures.json', 'utf8')) as {
      cases: Array<{ case: string; tool: string; args: Record<string, unknown>; pre?: Record<string, string>; expect: { facts: ApprovalFacts } }>;
    };
    expect(ufx.cases.length, 'user.* 夹具⛔ 空转').toBeGreaterThanOrEqual(4);
    for (const c of ufx.cases) {
      expect(approvalFacts(c.tool, c.args, c.pre), `${c.case}：事实对不上`).toEqual(c.expect.facts);
    }
    // C1 反向自证：删一颗 facts 键（如 sha256Head12）⇒ 上面那格当场红
  });

  it('③名册等式：契约要点头 ⇔ 本档有事实形（⛔ 盲批，也⛔ 给不点头的工具写文案）', async () => {
    const c = loadApiContract();
    const { registerDomainTools } = await import('../../extension/src/toolsDomain');
    const { registerFilesystemTools } = await import('../../extension/src/toolsFs');
    const { registerRpcTools } = await import('../../extension/src/dispatch');
    // 三处注册叫齐：`host.importLegacyData` 住 RPC 线（`registerRpcTools` 按 `host.<method>` 登记进 registry），
    // 漏叫一处＝`registered` 少一颗＝本臂在我自己的选择下恒真（在册颗数⛔ 由我叫不叫决定）。
    try { registerDomainTools(); } catch { /* 幂等：同 worker 重复注册＝跳过 */ }
    try { registerFilesystemTools(); } catch { /* 同上 */ }
    try { registerRpcTools(); } catch { /* 同上 */ }
    // R250／#176 第四处：逃生舱 toolsShell（sys.exec 住这里）——漏叫＝本臂选择下它恒"未在册"
    const { registerShellTools } = await import('../../extension/src/toolsShell');
    try { registerShellTools(); } catch { /* 同上 */ }
    const { listTools } = await import('../../extension/src/toolRegistry');
    const registered = new Set(listTools().map((x) => x.id));
    const needing = Object.keys(c.tools).filter((id) => c.tools[id].requiresApproval === true && registered.has(id)).sort();
    // 现读＝契约那三颗在扩展壳全在册；颗数棘轮：谁放开或新加一颗 `requiresApproval`，
    // 先把名册、镜像与夹具同批改了，再来动这两颗数。
    expect(needing, '扩展壳要点头的在册工具（先确认本臂跑在非零档上）')
      .toEqual(['circuits.editGraph', 'circuits.patchCell', 'circuits.undoEdit', 'fs.appendTextFile', 'fs.writeTextFile', 'host.importLegacyData', 'host.restoreSnapshot', 'host.setConfig', 'sys.exec', 'sys.reloadHost', 'sys.runTests', 'user.installTool', 'user.uninstallTool']);   // 2026-11-04 松绑：fs.delete 摘静态档（快照兜底免弹），降级/工程外仍走 approvalWhen 动态审批；#13 P3-d：user.installTool/user.uninstallTool（装/卸沙箱脚本各一张卡）；R489：circuits.patchCell（§5 属性级回写——每枪一张 HITL 卡）；R492：sys.reloadHost（§8.4-1 宿主重启——每枪一张 HITL 卡）；R493：sys.runTests（§8.4-2 测试窄门——每枪一张 HITL 卡）；R503：host.restoreSnapshot（#193·R327 逃生门启用——回退网消费端上 mcp 面，与 fs.writeTextFile 同一套事实形＋审批＋diff 预览）；R505：host.setConfig（#193 A6 设置写——agent 面就地改一颗 verilogViz 设置，键值对本身进卡，与 host.updateConfig 同颗写路径本体）；R507：circuits.editGraph/circuits.undoEdit（33 号档 §2 A3 整图编辑——手术批与撤销各一张 HITL 卡）
    const missing = needing.filter((id) => !APPROVAL_FACT_TOOLS.includes(id));
    expect(missing, `这些工具要人点头却⛔ 事实形＝看不见目标的允许票：${missing.join(', ')}`).toEqual([]);
    // extra 判据扩（松绑日）：静态档摘了的工具若仍被 approvalWhen 动态弹窗消费（降级/工程外），
    // 它的事实形⛔ 是死文案——认动态消费面，其余照旧拦死文案。
    const dynamicConsumers = new Set(listTools().filter((x) => x.approvalWhen).map((x) => x.id));
    const extra = APPROVAL_FACT_TOOLS.filter((id) => c.tools[id]?.requiresApproval !== true && !dynamicConsumers.has(id));
    expect(extra, `这些工具⛔ 要点头也没动态审批消费面却有事实形＝走不到的死文案：${extra.join(', ')}`).toEqual([]);
    expect([...APPROVAL_FACT_TOOLS].sort(), '名册颗数（变了就同批改镜像与夹具）').toEqual(['circuits.editGraph', 'circuits.patchCell', 'circuits.undoEdit', 'fs.appendTextFile', 'fs.delete', 'fs.writeTextFile', 'host.importLegacyData', 'host.restoreSnapshot', 'host.setConfig', 'sys.exec', 'sys.reloadHost', 'sys.runTests', 'user.installTool', 'user.uninstallTool']);   // N4 起五颗；#13 P3-d 起七颗；R489 起八颗——circuits.patchCell；R492 起九颗——sys.reloadHost（§8.4-1，零参事实）；R493 起十颗——sys.runTests（§8.4-2 测试窄门）；R503 起十一颗——host.restoreSnapshot（#193·R327 逃生门启用）；R505 起十二颗——host.setConfig（#193 A6 设置写）；R507 起十四颗——circuits.editGraph/circuits.undoEdit（33 号档 §2 A3 整图编辑：手术批带刀式名册、撤销票带枪号）。两壳全同面：R456/QuickJS 之后旧「appendTextFile 与 user.* 桌面无册＝镜像免分支」口径已不实——approval.rs 逐颗有分支、成对夹具全量同吃（approvalFacts.ts 头注）
  });

  it('④渲染器：四种形状都念得出句子，且 overwrite 两档⛔ 抹成同一句', () => {
    setLocaleForTest('zh-CN');
    const zh = (f: ApprovalFacts) => renderApprovalFacts(f, webT);
    const withFlag = zh(approvalFacts('fs.writeTextFile', { uri: 'a.v', content: 'ab', overwrite: true }));
    const without = zh(approvalFacts('fs.writeTextFile', { uri: 'a.v', content: 'ab' }));
    expect(withFlag.length).toBeGreaterThan(6);
    expect(without.length).toBeGreaterThan(6);
    expect(withFlag, '带了 overwrite 与没带念同一句＝那颗事实被抹平').not.toBe(without);
    expect(withFlag).toContain('盖掉');
    expect(without, '方向 A 后「没带」那句必须念留版可回退（⛔ 再念当场拒＝卡上撒谎）').toContain('留版');
    expect(zh(approvalFacts('fs.delete', { uri: 'old.djs' }))).toContain('old.djs');
    // 2026-11-07：appendTextFile 的渲染钉（N4 起在册在册却零钉的一颗；扩展壳独翼＝成对夹具按头注豁免，渲染钉归本格）
    const app = zh(approvalFacts('fs.appendTextFile', { uri: 'log.txt', content: 'xyz' }));
    expect(approvalFacts('fs.appendTextFile', { uri: 'log.txt', content: 'xyz' }), '追加形的事实形（target/bytes UTF-8 字节数）').toEqual({ kind: 'appendTextFile', target: 'log.txt', bytes: 3 });
    expect(app).toContain('log.txt');
    expect(app).toContain('3');
    expect(app, '追加那颗「不覆盖」要念出来（与覆写族分得开）').toContain('不覆盖');
    // R492 §8.4-1：宿主重启的渲染钉（零参事实——句子只有那一句，⛔ 再编参数）；
    // 「断开」那颗要念：人批的是「已开的连接会断」，批前看见＝不意外。
    const re = zh(approvalFacts('sys.reloadHost', {}));
    expect(approvalFacts('sys.reloadHost', {}), '零参事实形').toEqual({ kind: 'reloadHost' });
    expect(re).toContain('重启');
    expect(re).toContain('断开');
    // R493 §8.4-2：测试窄门的渲染钉——整套与过滤是两句话（「整套全量」与「过滤到」⛔ 抹平），
    // 且 filter 原文进句（批的就是过滤到哪段）；帽 300s 那颗要念（批前知道等多久）。
    const rtAll = zh(approvalFacts('sys.runTests', { suite: 'vitest' }));
    const rtF = zh(approvalFacts('sys.runTests', { suite: 'cargo', filter: 'approval' }));
    expect(approvalFacts('sys.runTests', { suite: 'vitest' }), 'filter 缺席＝undefined（整套那句）').toEqual({ kind: 'runTests', suite: 'vitest', filter: undefined });
    expect(approvalFacts('sys.runTests', { suite: 'cargo', filter: 'approval' }), 'filter 在场＝原文进票').toEqual({ kind: 'runTests', suite: 'cargo', filter: 'approval' });
    expect(rtAll, '整套那句').toContain('整套全量');
    expect(rtAll).toContain('vitest');
    expect(rtF, '过滤那句').toContain('approval');
    expect(rtF).toContain('300s');
    expect(rtAll, '两句抹平＝filter 那颗事实被吞').not.toBe(rtF);
    // R503（#193·R327 逃生门启用）：回退卡的渲染钉——目标与版号进句（盖掉什么、盖回成什么归 diff 预览）。
    const rs = zh(approvalFacts('host.restoreSnapshot', { path: 'examples/alu_top.v', seq: 7 }));
    expect(approvalFacts('host.restoreSnapshot', { path: 'examples/alu_top.v', seq: 7 }), '回退事实形（target＋seq）').toEqual({ kind: 'restoreSnapshot', target: 'examples/alu_top.v', seq: 7 });
    expect(rs).toContain('examples/alu_top.v');
    expect(rs).toContain('7');
    expect(rs, '退错了可再退要念出来（批的是回退权，兜底也在卡上）').toContain('再点一次');
    const ten = zh(approvalFacts('host.importLegacyData', { items: Array.from({ length: 10 }, (_, i) => ({ name: `p${i}.v`, content: 'x' })) }));
    expect(ten).toContain('p0.v');
    // RT-05/06（2026-11-08）：名册帽摘了——十颗全列名（批的是货单不是数字；危险名垫帽外＝穿透实证）。
    // 显示层归折展那颗（de74f44），产源⛔ 掐（掐了＝折展够不到没到达卡面的数据）。
    expect(ten).toContain('p9.v');
    expect(ten, '全列名后不许再念「另有 N 颗未列名」（只报数＝没看见）').not.toContain('另有');
    expect(ten.split('、').length, '十颗全列名').toBe(10);
    expect(zh({ kind: 'none' })).toContain('没交代');
    // #13 P3-d：user.* 两形（install 卡带 sha/字节/入参/形状键＋全文入口那句；uninstall 卡点名哪颗哪版）
    const ins = zh(approvalFacts('user.installTool', { script: 'export function run(input){return{ok:true}}', manifest: { name: 'netcount', version: 'v1.0.0', inputSchema: { properties: { q: {} } }, selfTest: { expectShape: { ok: true } } } }, { scriptSha256: '61517eccd9cb911bd8cc737430fe7149f161e7ce23523a1a949567e1f0501184' }));
    expect(ins).toContain('netcount');
    expect(ins).toContain('61517eccd9cb');
    expect(ins).toContain('查看脚本全文');
    expect(ins).toContain('q');
    const un = zh(approvalFacts('user.uninstallTool', { name: 'netcount' }, { installedVersion: 'v1.0.0', installedSha256: '61517eccd9cb911bd8cc737430fe7149f161e7ce23523a1a949567e1f0501184' }));
    expect(un).toContain('user.netcount');
    expect(un).toContain('v1.0.0');
    expect(un).toContain('61517eccd9cb');
    // R507（33 号档 §2 A3）：整图手术批与撤销票的渲染钉——目标档＋刀式名册进句（批的是手术单），
    // 撤销票念枪号与「只能撤一次」（批前知道台账语义）。
    const eg = zh(approvalFacts('circuits.editGraph', { path: 'sandbox/half.djs', ops: [{ op: 'addCell', id: 'c1' }, { op: 'removeWire', source: { id: 'a', port: 'out' }, target: { id: 'b', port: 'in' } }] }));
    expect(approvalFacts('circuits.editGraph', { path: 'sandbox/half.djs', ops: [{ op: 'addCell', id: 'c1' }, { op: 'removeWire', source: { id: 'a', port: 'out' }, target: { id: 'b', port: 'in' } }] }), '手术批事实形（target/opCount/opKinds）').toEqual({ kind: 'editGraph', target: 'sandbox/half.djs', opCount: 2, opKinds: ['addCell', 'removeWire'] });
    expect(eg).toContain('sandbox/half.djs');
    expect(eg).toContain('addCell');
    expect(eg).toContain('removeWire');
    expect(eg, '批的是手术单——「整批拒」那句要在卡上').toContain('整批拒');
    const ue = zh(approvalFacts('circuits.undoEdit', { batchId: 3 }));
    expect(approvalFacts('circuits.undoEdit', { batchId: 3 }), '撤销票事实形（batchId）').toEqual({ kind: 'undoEdit', batchId: 3 });
    expect(ue).toContain('3');
    expect(ue, '台账消费即清要念（同一枪只能撤一次）').toContain('只能撤一次');
  });

  it('⑤切英文真翻译（#143 的正件）：四形在 en 档⛔ 残留中文，且 overwrite 那颗事实还在句子里', () => {
    setLocaleForTest('en');
    const en = (f: ApprovalFacts) => renderApprovalFacts(f, webT);
    const shapes: ApprovalFacts[] = [
      approvalFacts('fs.writeTextFile', { uri: 'a.v', content: 'ab', overwrite: true }),
      approvalFacts('fs.writeTextFile', { uri: 'a.v', content: 'ab' }),
      approvalFacts('fs.delete', { uri: 'old.djs' }),
      approvalFacts('host.importLegacyData', { items: [{ name: 'p1.v', content: 'x' }, { name: '', content: 'y' }] }),
      approvalFacts('user.installTool', { script: 'export function run(){}', manifest: { name: 'netcount', version: 'v1.0.0' } }, { scriptSha256: '61517eccd9cb911bd8cc737430fe7149f161e7ce23523a1a949567e1f0501184' }),
      approvalFacts('user.uninstallTool', { name: 'netcount' }, { installedVersion: 'v1.0.0', installedSha256: '61517eccd9cb911bd8cc737430fe7149f161e7ce23523a1a949567e1f0501184' }),
      approvalFacts('sys.reloadHost', {}),
      approvalFacts('sys.runTests', { suite: 'vitest', filter: 'approvalFactsPair' }),
      approvalFacts('host.restoreSnapshot', { path: 'examples/alu_top.v', seq: 7 }),
      approvalFacts('circuits.editGraph', { path: 'sandbox/half.djs', ops: [{ op: 'addCell', id: 'c1' }] }),
      approvalFacts('circuits.undoEdit', { batchId: 3 }),
      { kind: 'none' },
    ];
    for (const f of shapes) {
      const s = en(f);
      expect(s.length, `en 档句子空（kind=${f.kind}）`).toBeGreaterThan(6);
      expect(/[\u4e00-\u9fa5\u3400-\u4dbf]/.test(s), `en 档残留中文（kind=${f.kind}）：${s}`).toBe(false);
    }
    expect(en(shapes[0]), '英文版丢了 overwrite 那颗事实').toContain('overwrite');
    expect(en(shapes[1])).toContain('overwrite is not set');
    expect(en(shapes[3]), '没给名字的旧档在英文档也点名').toContain('unnamed');
    setLocaleForTest('zh-CN');
  });

  it('⑥数据照放：目标路径原样上屏，⛔ 被翻译或被消毒成另一颗名', () => {
    setLocaleForTest('en');
    const s = renderApprovalFacts(approvalFacts('fs.writeTextFile', { uri: '电源/主控.v', content: 'x', overwrite: true }), webT);
    setLocaleForTest('zh-CN');
    expect(s).toContain('电源/主控.v');          // 那颗是数据，句子换语言⛔ 换目标名
    expect(s.startsWith('Writing'), `en 档没换成英文骨架：${s}`).toBe(true);
  });

  it('⑦消费者在场（两壳各一颗锚）：桥送事实、卡念句子，⛔ 再有人本地拼一句', () => {
    const card = readFileSync('src/lib/host/approvalClient.ts', 'utf8');
    expect(card, '浮卡不再吃 facts＝事实/句子分家这刀被拆了').toContain('renderApprovalFacts');
    expect(card, '宿主串直灌 DOM 那形回来了＝桥上又开始拼人话').not.toMatch(/textContent = ev\.detail/);
    const reg = readFileSync('extension/src/toolRegistry.ts', 'utf8');
    expect(reg).toContain('approvalFacts(id, args, preFactsOf(id, args))');   // #13 P3-d：user.* 的 sha 由执行器预计算注入（shared 那颗⛔ 碰 node:crypto）
    // 按**代码形状**扫（声明 `approvalDetail?:` 与调用 `def.approvalDetail?.(`），⛔ 扫裸名字——
    // 本批两处栽在同一颗上：尺把"我自己解释这刀为什么挨的注释"抓成了回归（注释里那颗钩子必须直呼其名）。
    expect(reg, '旧 approvalDetail 钩子回来了＝名册判据⛔ 管得住的那份主人').not.toMatch(/approvalDetail\s*[?:]/);
    const rust = readFileSync('src-tauri/src/mcpserver.rs', 'utf8');
    expect(rust, '登记表又自带 detail 闭包＝两壳两套话的现场').not.toMatch(/^\s*detail:/m);
    expect(rust).toContain('crate::approval::facts_for(&tool, &args)');
    const mirror = readFileSync('src-tauri/src/approval.rs', 'utf8');
    // R331：夹具名在模块注释里也出现＝替 include_str 本体答到——改钉「吃档形」那一行。
    expect(mirror, 'Rust 侧不再吃那份夹具＝成对判只剩一半').toContain('include_str!("../../shared/approvalFactsFixtures.json")');
  });
});
