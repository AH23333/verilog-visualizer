// ============================================================================
// HITL 审批卡「这次动的是什么」＝事实主人（R224／#143 下半＋#162）。
// 故事：那句 detail 此前在两壳各写一遍、各漏东西——
//  · 桌面住 `mcpserver.rs` 的 `format!`：切英文不翻译（#143 剩下的那半颗），且
//    `fs.writeTextFile` 那句**不带 overwrite 那颗事实**＝人在不知道这次会盖掉现有档的情况下点头；
//  · 扩展壳住 `toolsFs.ts` 的模板字面量：带着告警，但 `fs.delete`／`host.importLegacyData`
//    这两颗 `requiresApproval:true` 的工具一句目标事实都没有＝一张看不见目标的允许票（#162）；
//  · 桌面另有两颗 detail 闭包挂在 `requiresApproval:false` 的工具上（copyToSandbox／setDocBindings）
//    ＝走不到的死文案，读起来像活的安全说明。
// 分工：**本档只折事实**，句子交回各壳的 `t()`（桌面浮卡＝approvalClient，扩展壳＝审批弹窗）。
// 两壳同一份事实由成对夹具 `shared/approvalFactsFixtures.json` 钉住（vitest
// `tests/unit/approvalFactsPair.test.ts` 吃 `expect.facts`，cargo
// `approval.rs::facts_for_matches_shared_fixtures` 吃同一颗）；Rust 镜像＝`src-tauri/src/approval.rs::facts_for`。
// 名册判据（那颗尺的第 [4] 格）：契约里每颗 `requiresApproval:true` 的工具，凡本壳在册就必须在
// `APPROVAL_FACT_TOOLS` 里有事实形——⛔ 再出现"看不见目标的允许票"，也⛔ 给不用点头的工具写文案。
// ============================================================================

import { utf8Bytes } from './utf8Len';   // 那颗 `bytes` 的单位主人（#170：⛔ 在本档另数一遍）

/** （名册帽 2026-11-08 摘：RT-05/06——帽外垫危险名＝穿透实证；名册全量进票，显示层归折展那颗。） */

/** 本档备了事实形的工具 id（名册判据吃它；与契约 `requiresApproval:true` 那颗轴对账）。
 *  两壳全同面：`fs.appendTextFile` R456 起桌面有臂、`user.*` #13 P3-e 起桌面有 QuickJS 沙箱臂、
 *  `circuits.patchCell` R489 起两壳同臂——Rust 镜像 `approval.rs::facts_for` 逐颗有分支，
 *  成对夹具 `approvalFactsFixtures.json` 全量同吃（appendTextFile 案 R492 补上 N4 时代
 *  「桌面无臂免夹具」的豁免——旧注那句「桌面 MCP 注册表没这颗」自 R456 起已不实，头注曾双份堆叠一并清）。
 *  ⚠ `fs.delete`（2026-11-04 松绑）：静态档摘了（工程内删除＝快照兜底免弹），但事实形**留着**——
 *  降级（快照不可用）与工程外 auto 档的动态审批弹窗还在念它（名册钉认 `approvalWhen` 消费面，
 *  ⛔ 当死文案摘）。
 *  ⚠ `user.*` 事实的 sha/在册版归调用方预计算（`ApprovalPre`）——本档被桌面 webview 打包，⛔ 碰 node 依赖；
 *  user.* 的成对夹具住 `shared/userToolFactsFixtures.json`（vitest ②b 与 cargo `user_tool_facts_match_shared_fixtures` 两翼同吃）。 */
export const APPROVAL_FACT_TOOLS: readonly string[] = ['fs.writeTextFile', 'fs.appendTextFile', 'fs.delete', 'host.importLegacyData', 'host.restoreSnapshot', 'sys.exec', 'sys.reloadHost', 'sys.runTests', 'user.installTool', 'user.uninstallTool', 'circuits.patchCell', 'circuits.editGraph', 'circuits.undoEdit', 'host.setConfig'];

export type ApprovalFacts =
  | { kind: 'none' }
  | { kind: 'writeTextFile'; target: string; bytes: number; overwrite: boolean }
  /** N4：追加（不覆盖）——目标是哪颗、这次接多长一段 */
  | { kind: 'appendTextFile'; target: string; bytes: number }
  | { kind: 'delete'; target: string }
  | { kind: 'importLegacy'; count: number; bytes: number; names: string[] }
  /** #13 P3-d（USER_TOOLS §5）：装一颗沙箱脚本——卡面带「查看脚本全文」全文入口（人看的就是要跑的那份）。 */
  | { kind: 'userToolInstall'; name: string; version: string; scriptBytes: number; scriptLines: number; sha256Head12: string; declaredInputs: string[]; selfTestExpectKeys: string[]; fullScriptAvailable: true }
  /** #13 P3-d：卸一颗——点名哪颗/哪版/内容指纹（⛔ 看不见目标的允许票）。 */
  | { kind: 'userToolUninstall'; name: string; version: string; sha256Head12: string }
  /** R489（设计稿 §5）：画布属性级回写——改哪颗档（target）里的哪颗器件（id）、动哪些键
   *  （setKeys）还是删行（action）——卡面看得见「这次动的是谁」；乐观锁/留版归实现体。 */
  | { kind: 'patchCell'; target: string; id: string; action: 'patch' | 'delete'; setKeys: string[] }
  /** RT-01/02（红队套件 2026-11-08）：产源供**全量** command——截断只许留在显示层（折展那颗兜 320）；
   *  旧形截 160 字＝无害前缀垫满前 160、恶意尾巴垫出视窗外（穿透实证，红队卷宗 A1）。 */
  | { kind: 'exec'; command: string }
  /** R492（§8.4-1）：宿主重启——零参事实（重启的就是本壳宿主：扩展窗＝restartExtensionHost、
   *  桌面＝app.restart()；回包先走、重启垫后）。 */
  | { kind: 'reloadHost' }
  /** R493（§8.4-2）：测试窄门——跑哪套（vitest/cargo）＋过滤到哪（filter 可缺＝全量）；
   *  回包形与 sys.exec 同族（帽内头尾交回）。 */
  | { kind: 'runTests'; suite: string; filter?: string }
  /** R503（#193·R327 逃生门启用）：回退网消费端上 mcp 面——退哪颗档（target）回哪一版（seq）。
   *  「盖掉什么、盖回成什么」走 diff 预览那颗键（事件体 `diff`／扩展壳 `diffPreview` 钩），⛔ 折进 facts。 */
  | { kind: 'restoreSnapshot'; target: string; seq: number }
  /** R505（#193·A6 设置写）：agent 侧设置写通道——改哪颗键成什么值（审批事实第 12 颗）。
   *  value 原样进票（string|number|boolean——写面名册的类型闸在 handler，卡面⛔ 预判）；
   *  键名册外／类型不合的拒单在点头之后的实现体里响（facts 是纯函数实参折叠）。 */
  | { kind: 'setConfig'; key: string; value: string | number | boolean }
  /** R507（33 号档 §2 A3）：整图手术批——目标档＋几刀＋刀式名册（ops 逐颗 op 名；人看的是
   *  「这一批动哪些刀」——批的是手术单不是档名；形状拒单归内核 circuitsEdit）。 */
  | { kind: 'editGraph'; target: string; opCount: number; opKinds: string[] }
  /** R507：撤销票——要撤哪一枪（枪号；文案拒单归内核 undoEditCore）。 */
  | { kind: 'undoEdit'; batchId: number }
  /** 本机信任域③（2026-11-08）：桌面 `agent_oc_rewind` 的回滚确认卡事实形——Rust 侧
   *  `agent_oc.rs::rewind_gate` 现已在供（files＝现文↔检查点影子的全量差册；preRewindSnapshot＝
   *  回滚前自动保全承诺，保全落不成＝宿主拒动＝这句永远真）。
   *  ⚠ 这是**桌面自有命令**的事实形（非 MCP 工具）——⛔ 进 APPROVAL_FACT_TOOLS 名册与成对夹具；
   *  卡面句子（renderApprovalFacts 的 'rewind' 臂＋approvalClient.factsOf 卫兵臂＋两壳字典键）
   *  归**前端线**同批——字典闸扫 shared 的 t() 字面量，渲染臂单边落＝双字典闸当场红，故本侧先落类型合同。 */
  | { kind: 'rewind'; mode: string; checkpointId: number; prompt: string; files: string[]; fileCount: number; preRewindSnapshot: boolean };

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

/** 调用方预计算位（可选）：sha256 归调用方的宿主（node:crypto）——本档被桌面 webview 打包，⛔ 碰 node 依赖。
 *  install 的 sha＝调用方对脚本实算；uninstall 的 version/sha＝在册那颗（查无＝空串，拒单在名册闸先响）。 */
export interface ApprovalPre { scriptSha256?: string; installedVersion?: string; installedSha256?: string }

/** 实参 → 事实（纯函数，⛔ 拼句子、⛔ 解析路径：目标按调用方给的原样报，落点归实现体）。 */
export function approvalFacts(tool: string, args: Record<string, unknown> | undefined, pre?: ApprovalPre): ApprovalFacts {
  const a = args ?? {};
  switch (tool) {
    case 'user.installTool': {
      const script = str(a.script);
      const manifest = (a.manifest && typeof a.manifest === 'object' ? a.manifest : {}) as Record<string, unknown>;
      const inProps = manifest.inputSchema && typeof manifest.inputSchema === 'object'
        ? (manifest.inputSchema as Record<string, unknown>).properties : undefined;
      const expectShape = manifest.selfTest && typeof manifest.selfTest === 'object'
        ? (manifest.selfTest as Record<string, unknown>).expectShape : undefined;
      return {
        kind: 'userToolInstall', name: str(manifest.name ?? a.name), version: str(manifest.version),
        scriptBytes: utf8Bytes(script), scriptLines: script === '' ? 0 : script.split('\n').length,
        sha256Head12: (pre?.scriptSha256 ?? '').slice(0, 12),
        declaredInputs: inProps && typeof inProps === 'object' ? Object.keys(inProps) : [],
        selfTestExpectKeys: expectShape && typeof expectShape === 'object' ? Object.keys(expectShape) : [],
        fullScriptAvailable: true,
      };
    }
    case 'user.uninstallTool': {
      const bare = str(a.name);
      return { kind: 'userToolUninstall', name: bare.startsWith('user.') ? bare : `user.${bare}`, version: pre?.installedVersion ?? '', sha256Head12: (pre?.installedSha256 ?? '').slice(0, 12) };
    }
    case 'fs.writeTextFile':
      return { kind: 'writeTextFile', target: str(a.uri), bytes: utf8Bytes(str(a.content)), overwrite: a.overwrite === true };
    case 'fs.appendTextFile':
      return { kind: 'appendTextFile', target: str(a.uri), bytes: utf8Bytes(str(a.content)) };
    case 'fs.delete':
      return { kind: 'delete', target: str(a.uri) };
    case 'circuits.patchCell': {
      // R489：set 键序进票（人看的是「要动哪些属性」——批的是手术单不是档名）；set 非对象＝
      // 空键数组如实交（词表/形状拒单归内核 circuitsPatch，卡面⛔ 预判）。
      const setKeys = a.set && typeof a.set === 'object' && !Array.isArray(a.set)
        ? Object.keys(a.set as Record<string, unknown>) : [];
      return { kind: 'patchCell', target: str(a.path), id: str(a.id), action: a.delete === true ? 'delete' : 'patch', setKeys };
    }
    case 'circuits.editGraph': {
      // R507（33 号档 §2 A3）：手术批进票——目标档＋颗数＋刀式名册（人看的是「这一批动哪些刀」——
      // 批的是手术单不是档名；ops 非数组/散件如实交空串，形状拒单归内核 circuitsEdit）。
      const ops = Array.isArray(a.ops) ? a.ops : [];
      const opKinds = ops.map((o) => (o !== null && typeof o === 'object' && !Array.isArray(o) ? str((o as Record<string, unknown>).op) : ''));
      return { kind: 'editGraph', target: str(a.path), opCount: ops.length, opKinds };
    }
    case 'circuits.undoEdit':
      // R507：撤销票——要撤哪一枪（非数码如实交 0；文案拒单归内核 undoEditCore）。
      return { kind: 'undoEdit', batchId: typeof a.batchId === 'number' ? a.batchId : 0 };
    case 'sys.exec':
      return { kind: 'exec', command: str(a.command) };   // RT-01/02：全量（截断归显示层折展）
    case 'sys.reloadHost':
      return { kind: 'reloadHost' };   // R492 §8.4-1：零参——重启的就是本壳宿主
    case 'sys.runTests':
      // R493 §8.4-2：filter 空串如实交 undefined（「全量」与「过滤到某档」在卡面是两句话）。
      return { kind: 'runTests', suite: str(a.suite), filter: str(a.filter) || undefined };
    case 'host.restoreSnapshot':
      // R503（#193）：R327 逃生门按原文启用——与 fs.writeTextFile 同一套事实形；seq 非整数码
      // 如实交 0（类型歪在形状闸先响；这里⛔ 拒单——facts 是纯函数实参折叠）。
      return { kind: 'restoreSnapshot', target: str(a.path), seq: typeof a.seq === 'number' && Number.isInteger(a.seq) ? a.seq : 0 };
    case 'host.setConfig': {
      // R505（#193·A6）：value 原样进票（三型之外如实交空串——类型闸在 handler）。
      const v = a.value;
      return { kind: 'setConfig', key: str(a.key), value: typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? v : '' };
    }
    case 'host.importLegacyData': {
      const items = Array.isArray(a.items) ? a.items : [];
      let bytes = 0;
      const names: string[] = [];
      for (const it of items) {
        bytes += utf8Bytes(str(it && (it as Record<string, unknown>).content));
        // RT-05/06（红队套件 2026-11-08）：名册全量进票——批的是货单不是数字（危险名垫帽外＝穿透实证）；
        // 折展那颗兜显示层，产源⛔ 掐（掐了＝折展够不到没到达卡面的数据）。
        names.push(str(it && (it as Record<string, unknown>).name));
      }
      return { kind: 'importLegacy', count: items.length, bytes, names };
    }
    default:
      return { kind: 'none' };
  }
}

/** 两颗壳的翻译口（签名＝`src/i18n` 与 `extension/src/i18n` 的 `t`）。 */
export type Translate = (msg: string, vars?: Record<string, string | number>) => string;

/**
 * 事实 → 人话。⚠ 那颗参数**故意叫 `t`**：i18n 完备性闸按 `\bt\('…'` 从 `shared/` 收字面量键
 * （`tests/unit/i18n.test.ts` 的扫描目录＝src+shared／extension+shared），换个名字这些键就绕过了
 * 两颗字典＝英文宿主读中文，正是 #143 的病。
 */
export function renderApprovalFacts(f: ApprovalFacts, t: Translate): string {
  switch (f.kind) {
    case 'userToolInstall':
      return t('装自建工具 {name}@{version}（脚本 {bytes} 字节/{lines} 行，sha256 头 {sha}；声明入参：{inputs}；selfTest 形状键：{keys}）——「查看脚本全文」那颗钮给的就是要跑的原文', {
        name: f.name, version: f.version, bytes: f.scriptBytes, lines: f.scriptLines, sha: f.sha256Head12,
        inputs: f.declaredInputs.join('、') || t('（无）'), keys: f.selfTestExpectKeys.join('、') || t('（无）'),
      });
    case 'userToolUninstall':
      return t('卸掉自建工具 {name}（在册版 {version}，sha256 头 {sha}）——名册行与盘上版本史一起摘', { name: f.name, version: f.version, sha: f.sha256Head12 });
    case 'writeTextFile':
      return f.overwrite
        ? t('写入 {target}（{bytes} 字节）；这次带了 overwrite＝目标已在盘上会被盖掉', { target: f.target, bytes: f.bytes })
        : t('写入 {target}（{bytes} 字节）；这次没带 overwrite——目标已在盘上照样盖掉（覆写前自动留版，可回退）', { target: f.target, bytes: f.bytes });
      // ⚠ 「没带」分支 2026-11-07 换句（方向 A 的欠账）：旧句「会被当场拒（不盖档）」在 2026-11-05 两壳摘拒后
      //   成了谎话——实际＝放行＋覆写前自动留版。「带了」那句至今仍真（盖掉照旧）＝键不动；④ 的抹平钉照常。
    case 'appendTextFile':
      return t('追加到 {target} 末尾（{bytes} 字节）；不覆盖既有内容', { target: f.target, bytes: f.bytes });
    case 'exec':
      // 审批句⛔ 出现「命令」二字连排：两字典与夹具串都按此措辞（i18n 完备闸的扫描面＝src+shared／extension+shared）。
      return t('将在工程根跑这条：{command}', { command: f.command });
    case 'reloadHost':
      return t('重启 MCP 宿主进程——桥、注册表、内存账全体重来；这一枪的回包先交回，重启随后发生（已开的连接会断开）');
    case 'runTests':
      // R493 §8.4-2：两句话分开（全量＝「整套」，filter 在场＝点到哪套哪段）——卡面说的就是 filter 原文。
      return f.filter
        ? t('在工程里跑测试：{suite} 那套（过滤到「{filter}」）；最长 300s，跑完交回结果', { suite: f.suite, filter: f.filter })
        : t('在工程里跑测试：{suite} 那套整套全量；最长 300s，跑完交回结果', { suite: f.suite });
    case 'restoreSnapshot':
      // R503（#193·R327 逃生门启用）：回退卡的点名句——退哪颗回哪版（盖掉什么、盖回成什么归 diff 预览）。
      return t('把 {target} 退回第 {seq} 版（覆写当前内容；覆写前自动留版，退错了再点一次就回来）', { target: f.target, seq: f.seq });
    case 'setConfig':
      // R505（#193·A6 设置写）：设置卡的点名句——改哪颗键成什么值（名册验在点头之后）。
      return t('把设置 {key} 改成 {value}（写进 .vscode/settings.json；活画布当场收新值）', { key: f.key, value: String(f.value) });
    case 'editGraph':
      // R507（33 号档 §2 A3）：手术批的点名句——目标档＋几刀＋刀式名册（批的是手术单不是档名）。
      return t('整图手术批：对 {target} 落 {count} 刀（{ops}）；任一拒＝整批拒，写前自动留版、回包带 batchId 可撤销', { target: f.target, count: f.opCount, ops: f.opKinds.join('、') || t('（无）') });
    case 'undoEdit':
      // R507：撤销票——撤哪一枪（盖回改前原文；台账消费即清——同一枪只能撤一次）。
      return t('撤销第 {batchId} 枪整图手术：把改前原文盖回去（写前自动留版；台账消费即清，同一枪只能撤一次）', { batchId: f.batchId });
    case 'delete':
      return t('删除 {target}（进回收站；指向它的绑定与电路名随清）', { target: f.target });
    case 'patchCell':
      return f.action === 'delete'
        ? t('从 {target} 删除器件 {id}（引用它的连线随清；写前自动留版，可回退）', { target: f.target, id: f.id })
        : t('改 {target} 里器件 {id} 的属性：{keys}（写前自动留版，可回退）', { target: f.target, id: f.id, keys: f.setKeys.join('、') || t('（无）') });
    case 'importLegacy': {
      const rest = f.count - f.names.length;
      const listed = f.names.map((n) => n || t('（没给名字的旧档）')).join('、') + (rest > 0 ? '…' : '');
      return t('搬入 {count} 颗旧档（共 {bytes} 字节）：{names}', { count: f.count, bytes: f.bytes, names: listed })
        + (rest > 0 ? ' ' + t('…另有 {rest} 颗未列名', { rest }) : '');
    }
    default:
      return t('（这颗工具没交代细节）');
  }
}
