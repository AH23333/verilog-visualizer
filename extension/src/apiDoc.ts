// ============================================================================
// API 文档生成器（⛔ 手写文档必漂移——单一真源=registry(标题/描述/参数schema) + 契约JSON
// (perm/sideEffects/surfaces/ref/requiresApproval)，本文件只做渲染。docs/API_REFERENCE.md
// 由 apiDoc.test 生成并钉「无漂移」；有意变更=跑 pnpm api:doc 再生成后随代码一并提交。）
// ============================================================================
import { listTools } from './toolRegistry';
import { tIn, tSchemaIn } from './i18n';   // i18n：API_REFERENCE 锁 en（I18N_DESIGN §二 B 方案）
import { loadApiContract } from './apiSurface';
import { AUDIT_VERDICTS } from './apiAudit';
import { CODE_VERDICTS } from '../../shared/apiVerdicts';   // R219／#124：错误码名单由主人给（旧版这里手打 5 颗，两壳实际会交回 `Object.keys(CODE_VERDICTS).length` 颗＝第四份说明书那一族）
import { gateChainSentence, auditGatePhrase } from '../../shared/gateOrder';   // R231／#166：号-道-码那条链的名册（旧版这句是 apiDoc 里手写的，`CONFIG_PROTOCOL.md` §9.4 与审计那句又各抄一遍＝三处散文谁也不是正本）

/** 渲染整份 API_REFERENCE.md（UTF-8、无前置 BOM；表格列=契约×registry 的并集真相）。 */
export function renderApiReference(): string {
  const c = loadApiContract();
  const tools = listTools();
  const lines: string[] = [];
  lines.push('# API_REFERENCE（生成物 · 统一调用层）');
  lines.push('');
  lines.push('> ⛔ **手改无效**：本文件由 `pnpm api:doc` 从 registry（`toolsFs.ts`／`toolsDomain.ts`／`dispatch.ts` 三处 `register*Tools()` 的并集）+ 契约（extension/api/vv-api.defaults.json，工程层 `.vv/api.json` 只许收窄）**生成**；漂移会被台架钉住。');
  lines.push(`> apiVersion \`${c.apiVersion}\` · 生成工具数 **${tools.length}** · 调用面 ${Object.entries(c.surfacesGlobal ?? {}).map(([k, v]) => `${k}=${v ? '开' : '关'}`).join(' / ')}`);
  lines.push('>');
  lines.push('> **调用方式（三方同门）**：`executeTool(context, caller, toolId, args)`（extension/src/toolRegistry.ts）。');
  lines.push(`> ${gateChainSentence()}`);
  lines.push(`> **审计**：每次过闸一行 JSONL 落 \`.vv/audit/trace-YYYY-MM-DD.jsonl\`（那颗日期串由 \`Date.toISOString().slice(0,10)\` 出，带连字符——正本 \`apiAudit.ts\`，⛔ 信上一版文档的口头描述）。每行两颗身份槽：\`subject\`＝调用方**身份**（${auditGatePhrase('grants')}），\`channel\`＝**端点**（${auditGatePhrase('surface')}；rpc/ui/mcp/cli）。verdict ${AUDIT_VERDICTS.length} 值：${AUDIT_VERDICTS.join('/')}；args 只记形状摘要（⛔ 值）。`);
  lines.push(`> **错误标签**（共 ${Object.keys(CODE_VERDICTS).length} 颗・名单＝\`shared/apiVerdicts.ts\` 的 \`CODE_VERDICTS\` 键，R219／#124 起由主人渲染——旧版这里手打几颗就漏几颗）：${Object.keys(CODE_VERDICTS).map((k) => `\`[API_${k}]\``).join(' / ')}（机读 code = 去掉 \`[API_]\` 壳；拒单那行 \`note\` 必带这颗码）。`);
  lines.push('> **调用号**：每次调用一颗 `traceId`——拒单时它同时在 `ToolError.traceId`、RPC 回包的 `trace` 与账本那一行上（同一串）。拿着"被拒"来查，⛔ 靠猜是哪一行。');
  lines.push('> **怎么取数（深度四档 D0–D3）**：`sys.listTools`（全表浅档）→ `sys.describeTool`（单颗深档＋闸前预演，⛔ 执行）→ `sys.selfCheck`（整套调用层现在能不能用、哪道闸在拦）→ `sys.readAudit`（账本原文）。轴与规程见 [CONFIG_PROTOCOL.md §9.7](./CONFIG_PROTOCOL.md)。');
  lines.push('> **回值那一栏（R173②）**：每颗详情里的 \`returns\` ＝契约那份**成功回值形状**（语法正本 `shared/returnsShape.ts`；` | ` 分互斥下落、`?` 可缺席、行首 `+` 是条件键）。它⛔ 是手抄：`tests/unit/contractReturns.test.ts` 在假宿主里真打只读那几十颗，拿真回包的顶层键名对着它比——形状漂了当场红。失败⛔ 在这一栏表达（一律抛 `ToolError`，见上面那颗错误标签与每颗的 `hint`）。');
  lines.push('');
  lines.push('## 工具总表');
  lines.push('');
  lines.push('| 工具 id | 标题 | perm | sideEffects | surfaces | 审批 | ref（命令/rpc） | since |');
  lines.push('|---|---|---|---|---|---|---|---|');
  for (const t of tools) {
    const ct = c.tools[t.id];
    if (!ct) { lines.push(`| \`${t.id}\` | ${t.title} | ⚠️ 契约缺账 | — | — | — | — | — |`); continue; }
    lines.push(`| \`${t.id}\` | ${tIn('en', t.title)} | ${ct.perm} | ${ct.sideEffects} | ${ct.surfaces.join('/')} | ${ct.requiresApproval ? '**HITL**' : '—'} | \`${ct.ref}\` | ${ct.since ?? '—'} |`);
  }
  lines.push('');
  lines.push('## 工具详情（参数 schema）');
  for (const t of tools) {
    const ct = c.tools[t.id];
    lines.push('');
    lines.push(`### \`${t.id}\` — ${tIn('en', t.title)}`);
    lines.push('');
    lines.push(tIn('en', t.description));
    if (!ct) { lines.push(''); lines.push('> ⚠️ 契约缺账：本工具未上 vv-api.defaults.json（孤儿，闸会以 not-registered 拒）。'); continue; }
    lines.push('');
    lines.push('```json');
    lines.push(JSON.stringify(tSchemaIn('en', t.schema), null, 2));
    lines.push('```');
    lines.push('');
    lines.push('成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：');
    lines.push('');
    lines.push('```ts');
    lines.push(ct.returns ?? '⚠ 契约未声明这颗的回值——contractReturns 那颗完备性闸该响');
    lines.push('```');
  }
  lines.push('');
  lines.push('## 尚未收编（第二批挂账）');
  lines.push('');
  // ⚠ 这一节的颗数⛔ 再手打：上一版写「dispatch 的 N 颗 webview RPC」而契约的 rpc 面早换了个数——
  //   本文件的立身之本就是「⛔ 手写文档必漂移」，挂账清单当然也不例外，一律从契约×registry 现算。
  const registeredIds = new Set(tools.map((t) => t.id));
  const contractIds = Object.keys(c.tools);
  // R344（用户硬尺②）分岔登记：这两颗契约行是**桌面独有**面（桌面 gate_rpc 运行时真吃），扩展壳有意
  // ⛔ 设 handler——⛔ 落进「还没上 registry，正由 dispatch 自己那层壳执行」那句（那是谎：扩展壳谁也不执行它们）。
  // 与 tauriMirror ①／argTypesRoster／vscodeShell 三处测试的 DESK_ONLY_RPC 同一颗册，⛔ 静默。
  const DESK_ONLY_RPC = ['host.agentConfig', 'host.agentRun'];
  const off = (surfaces: string) => contractIds.filter((id) => c.tools[id].surfaces.includes(surfaces) && !registeredIds.has(id));
  const rpcNoHandler = off('rpc').filter((id) => !DESK_ONLY_RPC.includes(id));
  const deskOnly = off('rpc').filter((id) => DESK_ONLY_RPC.includes(id));
  const uiNoHandler = contractIds.filter((id) => !c.tools[id].surfaces.includes('rpc') && !registeredIds.has(id) && !DESK_ONLY_RPC.includes(id));
  const handlerOffContract = tools.map((t) => t.id).filter((id) => !contractIds.includes(id));
  const rpcOnContract = contractIds.filter((id) => c.tools[id].surfaces.includes('rpc') && !DESK_ONLY_RPC.includes(id));
  // ⚠ 这句话必须**随颗数换说法**：上一版无论 0 颗还是 9 颗都印"闸已在跑（dispatch 入口那份内联四闸）"，
  //   RPC 收编完后它就变成一份不存在实现的说明书——生成物也会说谎，而且说得更权威。
  lines.push(rpcNoHandler.length
    ? `- dispatch 的 **${rpcNoHandler.length}** 颗 webview RPC（${rpcNoHandler.map((s) => s.replace(/^host\./, '')).join(' / ')}）——还没上 registry，正由 dispatch 自己那层壳执行。`
    : `- webview RPC：待迁 **0** 颗（契约 rpc 面在册 ${rpcOnContract.length} 颗已全部走 \`executeTool\`；名册正本＝\`dispatch.ts\` 那颗 \`RPC_METHODS\`，对账锁拿它与契约 rpc 投影双向钉）。`);
  lines.push(deskOnly.length
    ? `- 桌面独有 **${deskOnly.length}** 颗（${deskOnly.map((s) => s.replace(/^host\./, '')).join(' / ')}）——契约行留着喂桌面 \`gate_rpc\`，扩展壳有意⛔ 设 handler（R344 用户硬尺②：扩展壳⛔ 自带 AI 面；分岔登记＝\`tauriMirror\` 那颗 deskOnly）。`
    : `- 桌面独有 RPC：0 颗（deskOnly 分岔登记销账＝这颗册该跟着摘）。`);
  lines.push(`- 契约上账、非 rpc 面且⛔ registry handler：**${uiNoHandler.length}** 颗（${uiNoHandler.map((id) => `${id}→${c.tools[id].ref}`).join(' / ') || '（无）'}）——这几颗现在由命令面板直调 Extension Host 里的实现，绕开 executeTool。`);
  lines.push(`- 反向（registry 有 handler 而契约⛔ 上账）：**${handlerOffContract.length}** 颗（${handlerOffContract.join(' / ') || '（无）'}）。`);
  lines.push('- OS 拖入的字节流写盘（拖拽 writeDropped 内联中）。');
  lines.push('');
  return lines.join('\n') + '\n';
}
