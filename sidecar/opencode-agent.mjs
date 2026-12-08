#!/usr/bin/env node
// ============================================================================
// opencode sidecar（Agent 地基线·批①）：opencode serve 的 Node 桥。
//   位置＝agent_oc.rs（Rust 长驻管理面）与 `opencode serve`（headless HTTP）之间：
//   stdin NDJSON 收命令（prompt/permission/abort/shutdown）→ HTTP POST 进 server；
//   server 的 SSE（GET /event）→ 翻译成 AgentEvent 七型 → stdout NDJSON → Rust 转发上屏。
//
// 为什么零依赖（⛔ @opencode-ai/sdk）：SDK 的 spawn 臂（createOpencode）只认 PATH 上的
//   opencode，与本仓「可执行路径由宿主表定（VV_OPENCODE_BIN > 仓 node_modules > PATH）」
//   的分发模型不合；client 半是薄 OpenAPI wrapper，本批只用五颗端点，Node≥18 全局
//   fetch＋ReadableStream 自足——mcp/mcp-server.cjs 同款纪律（Tauri resources 打单文件）。
//
// 纪律：
//   · 本进程**只做翻译与转发**——权限评估/会话存储/工具执行全在 server 进程内（⛔ 在这里
//     发明第二套闸）；诚实失败：server 起不来/断流/auth 失败一律 error 事件原句上屏，
//     ⛔ 静默重试、⛔ mock 兜底。
//   · 串行轮次：同一时刻只在跑一轮（AIPanel maxSteps:1＋Send 运行中停用是天然闸）；
//     在途轮未 done 收到新 prompt＝回 error（⛔ 排队——排队会让 done 归属错位）。
//   · 纯函数层（translateOcEvent/参数摘要/diff 合成）与 IO 壳分家，import.meta 主循环
//     守卫 ⇒ vitest 直测纯函数（mcp-server.cjs 同款「主循环守卫」先例）。
// 协议：stdin/stdout 各 NDJSON 一行一物（形状见 docs/AGENT_RUNTIME_BATCH_PLAN_2026-11-04.md §三）。
// ============================================================================
'use strict';

import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import readline from 'node:readline';
import { pathToFileURL, fileURLToPath } from 'node:url';

// ───────────────────────────── 纯函数层（vitest 直测） ─────────────────────────────

/** 参数摘要帽：防巨参数撑爆 NDJSON 单行（mcp-server.cjs MAX_LINE 同款教训）。 */
export const SUMMARY_CAP = 200;

/** 巨块键名册（R579）：这几颗是「内容本体」，⛔ 出现在一行摘要里（全文本来就随 result 走）。 */
const BLOB_KEYS = new Set(['content', 'text', 'code', 'diff', 'patch', 'body', 'source']);

function clip(s) {
  const t = String(s ?? '');
  return t.length > SUMMARY_CAP ? t.slice(0, SUMMARY_CAP) + '…' : t;
}

/** 工具参数 → 一行摘要（tool_use/shell 事件的 command 字段；⛔ 全文——全文进 result）。 */
export function summarizeToolInput(tool, input) {
  const i = input && typeof input === 'object' ? input : {};
  switch (tool) {
    case 'bash': return clip(i.command);
    case 'edit': case 'write': case 'read': return clip(i.filePath);
    case 'grep': case 'glob': return clip(i.pattern);
    case 'webfetch': return clip(i.url);
    case 'todowrite': return 'todos';
    // R579（AI 面板真窗实锤）：MCP 桥把桌面工具面收成三颗门面工具，opencode 递来的 `tool` 恒是
    // `verilog-visualizer_tools_call`——**真在干活的那颗名与它的实参藏在 input 第二层**（`{tool, args}`）。
    // 旧形 default＝`clip(tool)`＝卡面只念桥入口名，而同一轮的审批卡写的是「agent 请求执行：fs.writeTextFile
    // 写入 p101-soak/panel_probe.v」——屏幕把一件事说成两颗不同的东西，且工具面卡永远没有摘要。
    // 门面那颗的摘要改念内层真名＋它的关键实参（⛔ 全文，全文进 result；⛔ 第二份主人：这颗是 command 字段的唯一主人）。
    default: {
      const inner = typeof i.tool === 'string' ? i.tool.trim() : '';
      if (inner && /(^|_)tools_call$/.test(String(tool))) {
        // R669：门面实参两种形都认——旧形 {tool,args:{...}}；新形把目标实参平铺在根上
        // （{tool, uri, content}）。平铺是为了让模型只写一层 JSON，避免长 content 漏掉根右括号。
        const a = i.args && typeof i.args === 'object'
          ? i.args
          : Object.fromEntries(Object.entries(i).filter(([k]) => k !== 'tool'));
        // 关键实参＝先认「档/命令/网址」这一族身份键；没命中则取第一颗短标量（⛔ 为每颗工具另列
        // 一份键名册——那是 mcp-server 那份名册的第二份影子）。巨块（正文/补丁）⛔ 上摘要行。
        let key = a.command || a.path || a.uri || a.filePath || a.pattern || a.url || a.name || '';
        if (!key) {
          for (const [k, v] of Object.entries(a)) {
            if (BLOB_KEYS.has(k)) continue;
            const s = typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '';
            if (s && s.length <= 60) { key = `${k}=${s}`; break; }
          }
        }
        return clip(key ? `${inner} → ${key}` : inner);
      }
      return clip(tool);
    }
  }
}

/** bash 族工具名册（completed → shell 事件；其余非编辑族 → 同形兜底，工具名进 command）。 */
const EDIT_TOOLS = new Set(['edit', 'write']);

/**
 * 事件翻译器工厂：闭包持有跨事件状态（diff 缓存、在途工具卡、当前轮 sessionId）。
 * 为什么闭包而非模块静态：vitest 各案独立造一颗，⛔ 全局静态串案（cargo 束8 同款脸）。
 * ctx.sessionId＝当前轮前端会话 id（prompt 命令带来；空闲期事件贴空串由 Rust 侧兜）。
 */
export function makeTranslator(opts = {}) {
  const seenToolCalls = new Set();          // 已发过 tool_use 的 callID（pending 会多次更新）
  const diffs = new Map();                  // file → {before, after}（session.diff 缓存）
  const roles = new Map();                  // messageID → role（**user 的 part 要吞**——否则用户的话被当 assistant 输出回放一遍）
  const rootDir = typeof opts.rootDir === 'string' ? opts.rootDir : '';
  // retry 长跑静默会永不收尾；只有可见产出、工具/权限/diff 等真实进展能清段，元数据不能续命。
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const RETRY_STALL_MS = typeof opts.retryStallMs === 'number' && opts.retryStallMs > 0 ? opts.retryStallMs : 300_000;
  let retrySince = 0;        // 首次连续 retry 的时刻（0＝不在 retry 段）
  let retryStalled = false;  // 已判死过（⛔ 连发——进度一到旗自复）
  // 路径折工程根相对：真后端（opencode）给的 filePath 是**绝对路径**，而我们的事件面/写面射程
  // 全是根相对（mock 的形状）且**正斜杠**（协议惯例——Windows 的 fs 也认正斜杠，反斜杠进射程
  // 判据会错配）。折不了（已相对）/根外（'..' 前缀）原样交——射程闸自会拒/批。
  const rel = (f) => {
    const s = String(f ?? '');
    if (!s || !rootDir || !path.isAbsolute(s)) return s;
    const r0 = path.relative(rootDir, s);
    if (path.isAbsolute(r0)) return s; // 跨盘符＝根外（Node 的 relative 跨盘交回绝对路径），原样交射程闸
    const r = r0.replace(/\\/g, '/');
    return r || path.basename(s);
  };
  // 每颗 text part 的累计文按 partId 分键（delta 缺席时的降级 diff 源）——审查线 P2-3 实锤：
  // 工具 part 插进来后，续答的 text part 是新 partId，单串旧账跟它的全量文本前缀对不上＝
  // 「diff 不出⇒吞」＝用户看不见后半截回答。id 缺席的降级键＝messageID+type（老形状兼容）。
  const lastTextByPart = new Map();
  const ctx = { sessionId: '' };

  /** diff 对时序的妥协：session.diff 可能晚于 tool completed——completed 先挂账，diff 到了找补。 */
  const pendingEdits = new Map();           // callID → AgentEvent（file_edit，old/content 待补）

  function flushEvent(e) { return e ? [e] : []; }

  /** 主入口：一颗 opencode SSE 事件 → 0..n 颗 AgentEvent（贴 sessionId 后）。 */
  function translateEvent(ev) {
    const out = [];
    const type = ev && ev.type;
    const p = ev && ev.properties;
    if (!type || !p || typeof p !== 'object') return out;

    if (type === 'message.updated') {
      const info = p.info;
      if (info && typeof info === 'object' && info.id) roles.set(String(info.id), String(info.role ?? ''));
      return out;
    }

    if (type === 'message.removed') {
      if (p.messageID) roles.delete(String(p.messageID));
      return out;
    }

    // R669：OpenCode 1.19.5 的文本流真名是 `message.part.delta`（partID/messageID/field/delta），
    // 末了才补一颗全量 `message.part.updated`。旧译只听 updated ⇒ 整段回答在最后一次性到，
    // 表格/正文都像“非流式”。delta 直接进累计账（末颗全量到达时 prev 已等于全文，不会重发）。
    if (type === 'message.part.delta') {
      if (String(p.field ?? '') !== 'text' || typeof p.delta !== 'string' || !p.delta) return out;
      const role = roles.get(String(p.messageID ?? ''));
      if (role === 'user') return out;
      const partId = String(p.partID ?? p.partId ?? '');
      const key = partId || `${String(p.messageID ?? '')}:text`;
      lastTextByPart.set(key, (lastTextByPart.get(key) ?? '') + p.delta);
      out.push({ type: 'text', text: p.delta });
      return out;
    }

    if (type === 'message.part.updated') {
      const part = p.part;
      if (!part || typeof part !== 'object') return out;
      // role 过滤：user 的 part 明确吞（它的话已在线程里，回放＝双份）；未知放行
      // （message.updated 理应先于 part.updated 到——若迟到，误吞 assistant＝出不了字，冒烟抓得住）。
      const role = roles.get(String(part.messageID ?? ''));
      if (role === 'user') return out;
      if (part.type === 'text') {
        // 流式出字主干：delta 在场直发；缺席＝全量更新 ⇒ 与**本 part** 累计文 diff 出增量
        // （diff 不出＝吞，⛔ 重发整段；累计文按 partId 分键——见 lastTextByPart 注）。
        const key = String(part.id ?? `${String(part.messageID ?? '')}:text`);
        const prev = lastTextByPart.get(key) ?? '';
        // delta 事件的 partID 与末颗 updated 的 part.id 若不同名（上游版本差异），按值再认一次：
        // 已有某颗 part 的累计文恰等于这颗全量 ⇒ 同一颗的末帧，⛔ 重发整段。
        if (prev === '' && typeof part.text === 'string'
          && [...lastTextByPart.values()].some((v) => v === part.text)) return out;
        if (typeof p.delta === 'string' && p.delta) {
          lastTextByPart.set(key, prev + p.delta);
          out.push({ type: 'text', text: p.delta });
        } else if (typeof part.text === 'string' && part.text.length > prev.length && part.text.startsWith(prev)) {
          const inc = part.text.slice(prev.length);
          lastTextByPart.set(key, part.text);
          if (inc) out.push({ type: 'text', text: inc });
        }
        return out;
      }
      if (part.type !== 'tool') return out;   // reasoning/step/file 等第一批一律吞（⛔ 折成文本冒充回答）
      const callID = String(part.callID ?? '');
      const tool = String(part.tool ?? 'tool');
      const st = part.state && typeof part.state === 'object' ? part.state : {};
      // 路径统一先折根相对再喂摘要（显示与事件面同形状——见 rel 注）
      const input = st.input && typeof st.input === 'object'
        ? { ...st.input, ...(typeof st.input.filePath === 'string' ? { filePath: rel(st.input.filePath) } : {}) }
        : st.input;
      const summary = summarizeToolInput(tool, input);
      if (st.status === 'pending') {
        // pending 的 input 还在流式累积（冒烟实证：此时发 tool_use 参数是空串 ⇒ 前端按 command
        // 配对 completed 失败，一颗工具拆成两张卡）——吞，等 running 首发。
        return out;
      }
      if (st.status === 'running') {
        if (callID && !seenToolCalls.has(callID)) {
          seenToolCalls.add(callID);
          // F2/F4（15 号档乙）：toolCallId＝callID 透传——前端配对真源（同 command 并发不串卡；
          // edit 首发这张卡由 completed 的 file_edit 按 id 回填收口——不回填＝每次编辑轮多一张谎言收口卡）。
          out.push({ type: 'tool_use', tool, command: summary, toolCallId: callID });
        }
        return out;
      }
      if (st.status === 'completed') {
        if (EDIT_TOOLS.has(tool)) {
          const file = rel(String((st.input && st.input.filePath) ?? ''));
          const d = diffs.get(file);
          const ev2 = {
            type: 'file_edit', path: file,
            content: d ? String(d.after ?? '') : String(st.output ?? ''),
            old: d ? String(d.before ?? '') : '',
            toolCallId: callID,
          };
          // 时序妥协：diff 未至 ⇒ 先挂账等 diff（300ms 窗口由 IO 壳的 flushPending 兜底直发）
          if (!d && file) { pendingEdits.set(callID, ev2); return out; }
          diffs.delete(file);
          out.push(ev2);
        } else if (tool === 'invalid') {
          // R579（AI 面板真窗实锤）：opencode 把「模型点了一颗不存在的工具」也当 `completed` 发回来
          // （part.tool 字面量 'invalid'，output 是上游那句拒绝理由）。旧形走通用臂 ⇒ 卡面念
          // 「invalid 已完成 退出码 0」——没跑成的事被报成跑赢了，用户照着这条绿卡以为活儿已干。
          // 改走失败臂：结果面念「失败」，理由留在 stderr（⛔ 谎称成功、⛔ 给没跑的东西编一颗退出码）。
          out.push({
            type: 'shell', command: '', stdout: '',
            stderr: String(st.output ?? st.error ?? 'tool error'), exitCode: 1, toolCallId: callID,
          });
        } else {
          out.push({ type: 'shell', command: summary, stdout: String(st.output ?? ''), stderr: '', exitCode: 0, toolCallId: callID });
        }
        return out;
      }
      if (st.status === 'error') {
        out.push({ type: 'shell', command: summary, stdout: '', stderr: String(st.error ?? 'tool error'), exitCode: 1, toolCallId: callID });
        return out;
      }
      return out;
    }

    if (type === 'session.diff') {
      const list = Array.isArray(p.diff) ? p.diff : [];
      for (const d of list) {
        if (!d || typeof d !== 'object' || typeof d.file !== 'string') continue;
        diffs.set(rel(d.file), { before: String(d.before ?? ''), after: String(d.after ?? '') });
      }
      // diff 找补：挂账的 file_edit 里 path 对得上的，补全 old/content 放出
      for (const [callID, e] of [...pendingEdits]) {
        const d = diffs.get(e.path);
        if (d) {
          e.old = d.before; e.content = d.after;
          diffs.delete(e.path);
          pendingEdits.delete(callID);
          out.push(e);
        }
      }
      return out;
    }

    if (type === 'permission.replied') {
      // R13（15 号档·翻译完备性）：1.19.5 的**结算**事件真名＝permission.replied {sessionID,
      // requestID, reply}（本仓 node_modules/opencode-ai 的 opencode.exe 二进制 rg 实锤：
      // `Ce({type:"permission.replied",schema:{sessionID,requestID,reply}})`；permission.updated
      // 在 1.19.5 里不存在——那是更老版本的问询臂，照留兼容）。旧译结算不认 ⇒ 别家客户端
      // 答了/超时自动结算后 pendingPermissions 名册滞留已答 id ⇒ abort 收尸白拒 404（T5 尾巴）。
      // 结算＝内部销账信号：主循环拦下删名册、⛔ 进 emit（结算不是问询——效果随正常事件流走，
      // 别家答了也不该在我们屏上产卡）。
      const rid = String(p.requestID ?? p.id ?? '');
      if (rid) out.push({ type: 'permission-settled', requestId: rid });
      return out;
    }

    if (type === 'permission.updated' || type === 'permission.asked') {
      // 2026-11-07 真机 E2E 实锤：opencode 1.19.5 的问询事件真名＝**permission.asked**（直测抓到
      // permission.asked＋edit 被真拦下）——旧译只听 permission.updated ⇒ 问询全漏 ⇒ 审批浮卡永死、
      // 闸外放行。两型同收（updated＝老版本兼容臂，1.19.5 不发它）；字段两形并取
      // （permission/type、patterns[]/pattern、filepath/filePath）。
      // facts 折 shared/approvalFacts 形状：edit/write→writeTextFile（字节数＝after 长度，缺＝0 如实）；
      // bash→exec（命令句——卡面照 sys.exec 同款念法）；其余第一批 kind:'none'＋title 原句（⛔ 编字节数）。
      const ptype = String(p.permission ?? p.type ?? 'tool');
      const meta = p.metadata && typeof p.metadata === 'object' ? p.metadata : {};
      const patternOne = Array.isArray(p.patterns) && p.patterns.length ? String(p.patterns[0]) : '';
      const target = rel(String(meta.filePath ?? meta.filepath ?? meta.file ?? p.pattern ?? patternOne ?? ''));
      let facts = { kind: 'none' };
      if (EDIT_TOOLS.has(ptype) && target) {
        const d = diffs.get(target);
        facts = { kind: 'writeTextFile', target, bytes: d ? String(d.after ?? '').length : 0, overwrite: true };
      } else if (ptype === 'bash') {
        const command = String(meta.command ?? p.pattern ?? patternOne ?? '').slice(0, 160);
        if (command) facts = { kind: 'exec', command };
      }
      out.push({
        type: 'approval',
        approvalId: String(p.id ?? ''),
        tool: ptype,
        title: String(p.title ?? ''),
        pattern: typeof p.pattern === 'string' ? p.pattern : patternOne,
        facts,
      });
      return out;
    }

    if (type === 'session.idle') { out.push({ type: 'done', exitCode: 0 }); return out; }

    if (type === 'session.status') {
      // 深度实测实锤（2026-11-05）：zen 免费档配额耗尽时 server 进入 `status.type='retry'` 然后
      // **长跑静默**（无 session.error、无 idle——90s 只有心跳）。吞了它＝「看起来在跑其实没跑」
      // 的鬼影（用户盯着死转圈）。retry 非终态（下一发可能成）⇒ 译成 ⚠ 文本行照实念（⛔ error——
      // error 会把 run 整轮判死，而 server 那边还在重试）。busy/idle 等常态噪声照吞。
      const st = p.status && typeof p.status === 'object' ? p.status : {};
      if (st.type === 'retry') {
        if (!retrySince) retrySince = now();   // 连续 retry 段的起点（封顶闸的表）
        const att = Number(st.attempt) || 0;
        const msg = String(st.message ?? '').slice(0, 300);
        // R667ca：provider/gateway_unavailable 是上游字段名——直接念给用户＝黑话。服务不可用的
        // 常见英文 slug 收成人话；其它原句留在括号里，供排查时不丢信息。
        const detail = /gateway_unavailable|service unavailable/i.test(msg)
          ? '服务暂时没有响应'
          : msg.trim();
        out.push({ type: 'text', text: `⚠ 模型服务暂时不可用${detail ? `（${detail}）` : ''}，正在第 ${att} 次重试…\n` });
      }
      return out;
    }

    if (type === 'session.error') {
      const err = p.error && typeof p.error === 'object' ? p.error : {};
      const name = String(err.name ?? 'Error');
      const msg = String((err.data && err.data.message) ?? err.message ?? 'session error');
      const ev2 = { type: 'error', message: `${name}: ${msg}` };
      // 块④：模型族错误打标——前端出「一键换回默认」出路钮（⛔ 只留一句错误让人自己爬出来）
      if (isModelErrorShape(name, msg)) ev2.context = 'model';
      out.push(ev2);
      return out;
    }

    return out; // 其余 32 型里的旁观者（session.status/todo/lsp/tui/pty…）第一批一律吞
  }

  function retryDeadline(out) {
    if (retrySince && !retryStalled && now() - retrySince > RETRY_STALL_MS) {
      retryStalled = true;
      return [{ type: 'error', message: `provider 重试超过 ${Math.round(RETRY_STALL_MS / 60000)} 分钟没成——配额/余额类问题大概率要人去处理（这一轮按死处理，不是还在跑；缓过来后请重发）` }];
    }
    return out;
  }

  function translate(ev) {
    const out = translateEvent(ev);
    const type = ev && ev.type;
    const p = ev && ev.properties;
    const status = p && p.status && typeof p.status === 'object' ? p.status : {};
    const retryNotice = type === 'session.status' && status.type === 'retry';
    const progress = type === 'session.diff' || type === 'todo.updated' || type === 'session.compacted'
      || (!retryNotice && out.length > 0);
    if (progress) { retrySince = 0; retryStalled = false; }
    return retryDeadline(out);
  }

  function pollRetryDeadline() {
    return retryDeadline([]);
  }

  function retryActive() {
    return Boolean(retrySince && !retryStalled);
  }

  /** diff 窗口超时兜底：挂账的 file_edit 直发（old='' 诚实内容卡——R391 既有降级分支）。 */
  function flushPending() {
    const out = [...pendingEdits.values()];
    pendingEdits.clear();
    return out;
  }

  /** 轮次切换复位：新 prompt 清上轮残留（⛔ 跨轮串味——diffs 也在内：上轮的 before/after
   *  拿到这轮 edit 的合成里＝张冠李戴，审查线 P2-4）。R15（15 号档）：roles 也在内——
   *  messageID→role 只增不灭 ⇒ 几百轮后千条 messageID 缓涨（message.removed 只在删消息时
   *  到，常态轮次根本不删）。时序安全：轮首清，本轮 message.updated 总在 part.updated
   *  之前到（server 先建消息再发 part），清不掉本轮的账。 */
  function resetRound() {
    seenToolCalls.clear(); pendingEdits.clear(); lastTextByPart.clear(); diffs.clear(); roles.clear();
    retrySince = 0; retryStalled = false;   // stopping 的终态不过翻译器，新模型会话不得继承旧 retry 段
  }

  return { ctx, translate, flushPending, resetRound, pollRetryDeadline, retryActive };
}

/** 把 AgentEvent 贴上前端 sessionId（⛔ 在这里造 id——id 归 prompt 命令）。 */
export function tagSession(ev, sessionId) {
  return Object.assign({ sessionId }, ev);
}

export function shouldForward(type) {
  return !['ready', 'session-ready', 'abort-ack', 'abort-failed', 'thread-fork-ack', 'thread-delete-ack'].includes(type);
}

/** 从 opencode 现有事件形状取模型会话 id；全局事件没有 id 时交回空串。 */
export function ocEventSessionId(ev) {
  const p = ev && ev.properties && typeof ev.properties === 'object' ? ev.properties : null;
  for (const holder of [ev, p, p?.info, p?.part, p?.message, p?.permission]) {
    const id = holder && holder.sessionID;
    if (id !== undefined && id !== null && String(id).trim()) return String(id).trim();
  }
  return '';
}

/** SSE 闸门：带 id 的事件只认本轮模型会话；无 id 的全局事件维持旧规则。 */
export function ocEventBelongsToSession(ev, ocSessionId) {
  const eventId = ocEventSessionId(ev);
  return !eventId || eventId === String(ocSessionId ?? '');
}

/** prompt 只能认同一前端会话、同一模型会话且仍停在 prepared 的 activeRun。 */
export function promptMatchesPreparedRun(run, cmd) {
  if (!run || run.phase !== 'prepared') return false;
  const sessionId = String(cmd?.sessionId ?? '');
  const ocSessionId = String(cmd?.ocSessionId ?? '');
  return sessionId.length > 0 && ocSessionId.length > 0
    && sessionId === String(run.sessionId ?? '') && ocSessionId === String(run.ocSessionId ?? '');
}

export function abortTargetsActiveRun({ busy, activeSessionId, targetSessionId }) {
  const target = String(targetSessionId ?? '');
  return busy === true && target.length > 0 && target === String(activeSessionId ?? '');
}

/** abort 回执只等 server 的本轮 idle/error；超时保留 stopping，供重试或迟到终态收口。 */
export const ABORT_TERMINAL_TIMEOUT_MS = 5_000;

/**
 * 挂起审批的收尸（2026-11-08 T5 真机实锤）：abort 只杀轮次、⛔ 收尸——server 侧挂起的
 * permission 照活，「已停止」之后用户点后到的尸卡照样落地（盘照写）。abort 前先把
 * 挂起名册全 reject：尸卡点了＝查无此卡＝点不动盘子。best-effort：单笔拒不动
 * （已被结算/会话死了）⛔ 挡 abort 主路。
 */
export async function rejectPendingPermissions({ post, baseUrl, sessionId, pending }) {
  for (const id of [...pending]) {
    try {
      await post(`${baseUrl}/session/${sessionId}/permissions/${encodeURIComponent(String(id))}`, { response: 'reject' });
    } catch { /* 已被结算/会话已死——收尸 best-effort，⛔ 挡 abort 主路 */ }
    pending.delete(id);
  }
}

/**
 * 会话回滚定位（纯函数，批②第二块）：消息列表里第 ordinal 条用户消息（1 基）。
 * opencode 的 POST /session/:id/revert {messageID} 语义＝**那条消息及其之后全部回退**
 * （OpenAPI 原文 "undoing its effects and restoring the previous state"——它还会连带还原
 * 文件，所以 Rust 侧回滚前要先捕 T0／用检查点 sha 把代码面盖回来，⛔ 只靠它）。
 * 名单不足＝交回 {users, target:null}，调用方报可读错（该轮没发出／会话已重启两族）。
 */
export function pickRevertUserMessage(list, ordinal) {
  const users = (Array.isArray(list) ? list : []).filter((m) => m && m.info && m.info.role === 'user');
  const ord = Number(ordinal);
  if (!Number.isInteger(ord) || ord < 1 || ord > users.length) return { users: users.length, target: null };
  return { users: users.length, target: users[ord - 1] };
}

/**
 * 当前活跃历史（纯函数）：opencode 的 revert 只把消息标成已撤销，GET /message 仍列它们；
 * session.revert.messageID 那条及其后的消息不属于当前线程，fork 也必须严格从它之前取历史。
 * 边界缺席＝没有撤销（兼容旧会话）；边界 id 不在列表里时由读历史一支拒为状态不一致。
 */
export function activeOcMessages(session, list) {
  const all = Array.isArray(list) ? list : [];
  const boundaryId = session?.revert?.messageID;
  if (typeof boundaryId !== 'string' || !boundaryId) return all;
  const boundary = all.findIndex((m) => m && m.info && m.info.id === boundaryId);
  return boundary >= 0 ? all.slice(0, boundary) : all;
}

/**
 * server 会话现存**用户**消息数（纯函数，R25·15 号档·重启断层）：sidecar 重启续会话后
 * Rust 侧 prompt_count 归零，而 server 消息续存——下一条 prompt 从 1 数起＝与现存消息
 * 撞号（检查点 user_ordinal 指错、revert 按号定位指错消息）。ready 行带本数回拨。
 * 第二参收 session（正本）或旧测试所用的边界 id；两者都走同一条活跃历史派生。
 */
export function countUserMessages(list, sessionOrRevertMessageId) {
  const session = typeof sessionOrRevertMessageId === 'string'
    ? { revert: { messageID: sessionOrRevertMessageId } }
    : sessionOrRevertMessageId;
  return activeOcMessages(session, list).filter((m) => m && m.info && m.info.role === 'user').length;
}

/**
 * 会话恢复选择（纯函数，批②第三块）：GET /session 的列表里挑「本目录最近」那颗**复用**——
 * ⛔ 每次起 sidecar 都新开一颗＝「每轮全新会话」病（claude -p 同款，任务书点名不许犯）；
 * opencode 会话本来就躺在磁盘（%USERPROFILE%\.local\share\opencode），重开 sidecar/窗口
 * 续上同一颗才是「会话还在」。
 * directory 归一：正斜杠＋去尾斜杠，Windows 再压大小写（server 记的 directory 是原样路径）。
 * recency：time.updated 优先；缺席退 id 字典序（opencode id＝时间序串——ses_/evt_ 同款
 * ascending 编码，字典序＝时序）。没有本目录的＝null（调用方新建）。
 */
export function normalizeOcDirectory(value) {
  let s = String(value ?? '').replace(/\\/g, '/').replace(/\/+$/, '');
  if (process.platform === 'win32') s = s.toLowerCase();
  return s;
}

/** 会话目录必须显式同源；缺 directory＝不猜（万一是别处的）。 */
export function ocSessionMatchesDirectory(session, cwd) {
  return !!session && typeof session.directory === 'string'
    && normalizeOcDirectory(session.directory) === normalizeOcDirectory(cwd);
}

export function pickResumeSession(list, cwd) {
  const mine = (Array.isArray(list) ? list : []).filter(
    (s) => s && typeof s.id === 'string' && ocSessionMatchesDirectory(s, cwd),
  );
  if (!mine.length) return null;
  mine.sort((a, b) => {
    const ta = Number(a && a.time && a.time.updated) || 0;
    const tb = Number(b && b.time && b.time.updated) || 0;
    if (ta !== tb) return tb - ta;
    return a.id < b.id ? 1 : -1;
  });
  return mine[0];
}

/** prepare 选择：new＝新建；resume＝指定 id 且校验目录；latest＝本目录最近（空则新建）。 */
export function pickPrepareSession(list, cwd, sessionMode, ocSessionId) {
  const mode = String(sessionMode ?? '');
  if (mode === 'new') return null;
  if (mode === 'latest') return pickResumeSession(list, cwd);
  if (mode === 'resume') {
    const id = String(ocSessionId ?? '').trim();
    if (!id) throw new Error('resume 缺少 ocSessionId');
    const found = (Array.isArray(list) ? list : []).find((s) => s && String(s.id) === id);
    if (!found) throw new Error(`opencode 会话不存在：${id}`);
    if (!ocSessionMatchesDirectory(found, cwd)) {
      throw new Error(`opencode 会话目录不匹配（${String(found.directory ?? '')} ≠ ${String(cwd ?? '')}）`);
    }
    return found;
  }
  throw new Error(`未知 sessionMode：${mode || '（缺席）'}`);
}

/** 解析 serve 的 listening 行（例：`opencode server listening on http://127.0.0.1:4096`）。 */
export function parseListening(line) {
  const m = /listening on (https?:\/\/[^\s]+)/.exec(String(line));
  return m ? m[1] : null;
}

/** 完全访问是精确字符串契约；缺席、空白、大小写变体与未知档一律回默认，⛔ 宽解析。 */
export function normalizeOpencodePermissionMode(value) {
  return value === 'bypassPermissions' ? 'bypassPermissions' : 'default';
}

/**
 * R577：opencode 侧的 MCP 请求帽（口径含 tool call，docs：「Timeout in ms for requests to the
 * MCP server, including tool calls」）。这颗必须**长于**桥里等人点头的那扇窗——窗的正主＝
 * `mcp/mcp-server.cjs::APPROVAL_WINDOW_MS`（600000，按 `sys.listTools` 现读的
 * requiresApproval／dynamicApproval 两颗标分档），壳里同维正主＝
 * `src-tauri/src/approval.rs::APPROVAL_TIMEOUT_SECS`（540）。
 * 帽短于窗的真形（本批真机实锤）：面板还显示「运行中…」，opencode 先把
 * `MCP error -32001: Request timed out` 交回模型，而用户随后点「允许」那一枪**照样落盘**——
 * 副作用发生了、真结果却回不了对话，agent 只剩瞎猜或重打（R167d 那类"桥先丢回包、卡还活着、
 * 点了照落盘"在 opencode 臂的复活）。660s＝600s 窗口＋收尾余量；⛔ 反过来缩窗迁就默认帽——
 * 人手不是可加速件。
 */
const MCP_REQUEST_TIMEOUT_MS = 660000;

const COMPACT_AGENT_PROMPT = 'You are Verilog Visualizer Agent. Use the connected editor tools to inspect Verilog projects, compile diagrams, edit sandboxes, simulate, and debug. When exact tool ids and argument contracts are already supplied, call them directly. Only when they are absent, discover ids with verilog-visualizer_tools_list and inspect schemas and gate preflight with verilog-visualizer_tools_describe; execute with verilog-visualizer_tools_call by putting the target arguments at the top level next to tool, e.g. {"tool":"fs.writeTextFile","uri":"a.v","content":"...","overwrite":true}. Do not nest target arguments under args. Never invent tool names. Use project-relative paths, inspect every result, preserve user work, and report failures without claiming success.';

/**
 * opencode 的用户级配置根。⚠ 必须把它指到本应用自己的目录：opencode 会合并
 * `$XDG_CONFIG_HOME/opencode/opencode.json(c)` 里的全局 MCP/agent/skill；用户的
 * codebase-memory-mcp 曾因此混进 AI 面板工具面（模型还会优先调它）。隔离后只保留
 * OPENCODE_CONFIG_CONTENT 注入档与工程自己的 opencode.json。
 */
export function opencodeConfigHome(baseEnv = process.env, platform = process.platform) {
  const home = String(baseEnv.HOME || baseEnv.USERPROFILE || '').trim();
  const root = platform === 'win32'
    ? String(baseEnv.APPDATA || '').trim() || path.join(home, 'AppData', 'Roaming')
    : platform === 'darwin'
      ? path.join(home, 'Library', 'Application Support')
      : String(baseEnv.XDG_CONFIG_HOME || '').trim() || path.join(home, '.config');
  return path.join(root, 'com.verilogviz.app', 'agent', 'opencode-xdg');
}

/** spawn 用的 opencode 配置（注入 OPENCODE_CONFIG_CONTENT；形状纪律见计划 §1.5）。 */
export function buildOpencodeConfig({ cwd, nodeBin, mcpBridge, mcpPipe, allowShell, permissionMode = 'default', model = '', apiKey = '', baseUrl = '' }) {
  const cfg = {
    permission: {
      edit: 'allow',
      write: 'allow',
      // R14（15 号档）：bash ⛔ 再内嵌 'allow'——原生 bash 不走桥面（零 HITL 卡、零 .vv 审计行、
      // 快照网不兜），'allow' ＝工程内 shell 零事前人审（注入→执行直达，只剩 doom_loop 启发式一道）。
      // 默认 'ask'（每枪审批浮卡）；工程开关 verilogViz.agent.allowShell（Rust 读 .vscode/settings.json
      // 经 --allow-shell 下传）开了才 'allow'——与 claude gated 臂（Bash 整颗摘）、桥面 sys.exec
      // （T3 开关＋HITL＋账）同仓对齐。
      bash: allowShell ? 'allow' : 'ask',
      external_directory: 'ask',
      doom_loop: 'ask',
    },
  };
  // 2026-11-07 真机 E2E 实锤：注入档经 OPENCODE_CONFIG_CONTENT 压过工程 opencode.json——
  // 工程里用户亲手写的 permission 档**必须赢**（写 edit:'ask' 就是明牌要进审批闸——
  // 内嵌 allow 盖掉＝审批浮卡对工程内编辑永远死，产品自家的三档卡变死代码）。
  // 缺省自治照旧（没档/坏档＝内嵌默认），工程没宣权限段＝一个字不改。
  // 块二（同日实锤）：工程档的 `model` 同族——注入档在场时工程钉的模型被静默无视（④ 写
  //  zen/no-such-model-zz 进工程档、旧模型照跑成功）。合并面照旧只收在册键（permission/model），
  // 其余顶层键（provider/small_model/…）仍不被消费＝登记在这句话里，⛔ 整档倒进去。
  try {
    const proj = JSON.parse(fs.readFileSync(path.join(cwd, 'opencode.json'), 'utf8'));
    if (proj && typeof proj === 'object') {
      if (proj.permission && typeof proj.permission === 'object') {
        cfg.permission = { ...cfg.permission, ...proj.permission };
      }
      if (typeof proj.model === 'string' && proj.model.trim()) {
        cfg.model = proj.model.trim();
      }
    }
  } catch { /* 没档/坏档＝内嵌默认 */ }
  // 本窗明确选择完全访问时，只盖掉工程内的 edit/write；shell 仍由独立 allowShell 开关决定，
  // external_directory／doom_loop 与工程其余权限键原样保留——⛔ 把整本 permission 册放开。
  if (normalizeOpencodePermissionMode(permissionMode) === 'bypassPermissions') {
    cfg.permission.edit = 'allow';
    cfg.permission.write = 'allow';
    if (allowShell) cfg.permission.bash = 'allow';
  }
  if (typeof model === 'string' && model.trim()) cfg.model = model.trim();
  const key = String(apiKey ?? '').trim();
  const url = String(baseUrl ?? '').trim();
  if (key || url) {
    const requested = typeof model === 'string' ? model.trim() : '';
    const modelId = requested.startsWith('vv-custom/') ? requested.slice('vv-custom/'.length) : requested || 'default';
    // R577（真机闭环压测实锤）：vv-custom 的模型是现场造的一颗，models.dev 没有它的元数据。
    // 旧形只给 name 一颗字段＝opencode 眼里这颗模型不支持工具调用：工具只写进提示词，⛔ 不进
    // 请求体的 tools 数组。后果＝闭环断在第一环——真实 Bailu 只能把调用当正文打出来（打出
    // 尖括号 tool_call 伪文本），面板零工具卡、零审批、零 MCP 调用，产品侧却照样按成功收尾。
    // 声明 tool_call 是本品对「自定义 API＝agent 运行时」这条主链的默认承诺（⛔ 让用户配好
    // key 之后拿到一个只会聊天、永远不会动手的助手）。
    cfg.provider = {
      ...(cfg.provider && typeof cfg.provider === 'object' ? cfg.provider : {}),
      'vv-custom': {
        npm: '@ai-sdk/openai-compatible',
        name: 'Custom API',
        options: { ...(url ? { baseURL: url } : {}), ...(key ? { apiKey: key } : {}) },
        models: { [modelId]: { name: modelId, tool_call: true } },
      },
    };
    cfg.model = `vv-custom/${modelId}`;
  }
  if (mcpBridge) {
    // RT-27①：桌面壳实例管（每窗一根）——显式 --mcp-pipe 优先；缺省按根推导（扩展壳/单窗照旧）。
    // opencode 1.19.x 读的是 V1 形状：顶层 `mcp.<name>` ＝ {type:'local', command:[exe,...args], enabled}，
    // ⛔ Claude Desktop/Cursor 那套 `mcpServers` + {command,args} ——后者会被 opencode 静默忽略，桥永远挂不上
    // （agent 只拿到内置 bash/edit 与全局继承的 MCP，没有 verilog 工具，compile.compileAndShow 调不动＝大头断在这）。
    cfg.mcp = {
      'verilog-visualizer': {
        type: 'local',
        command: [nodeBin, mcpBridge, '--facade', '--project', cwd, ...(mcpPipe ? ['--pipe', mcpPipe] : [])],
        enabled: true,
        // R577（真机闭环压测实锤）：opencode 自己的 MCP 客户端请求帽默认只有几十秒（docs：
        // 「Timeout in ms for requests to the MCP server, **including tool calls**」），而
        // `mcp-server.cjs::APPROVAL_WINDOW_MS` 为 requiresApproval/dynamicApproval 的工具等人手
        // **600000ms**（approval.rs::APPROVAL_TIMEOUT_SECS=540 是同一维的正主）。帽比等人手短＝
        // 现场真形：卡片显示「运行中…」→ opencode 先丢回 `MCP error -32001: Request timed out`
        // → 用户随后点「允许」那一枪**照样落盘**（canary 文件在盘上），可模型收到的却是超时——
        // 结果回不了对话，agent 只能瞎猜或重打（R167d 那类"桥先丢回包、卡还活着、点了照落盘"
        // 在 opencode 臂的复活）。修＝把客户端帽抬到等人手之上（660s＝600s 窗口＋收尾余量），
        // 让「人点头 → 真结果回模型」这段有路；⛔ 反过来缩审批窗口去迁就默认帽。
        timeout: MCP_REQUEST_TIMEOUT_MS,
      },
    };
    cfg.agent = {
      build: {
        prompt: COMPACT_AGENT_PROMPT,
        tools: { bash: false, edit: false, glob: false, grep: false, question: false, read: false, skill: false, task: false, todowrite: false, webfetch: false, write: false },
      },
    };
  }
  return cfg;
}

/** 错误/日志回显前遮掉本窗口注入的连接秘密（⛔ 把 provider 原样报错当成可上屏正文）。 */
export function redactSecrets(text, secrets) {
  let out = String(text ?? '');
  for (const secret of [...new Set(secrets.map((s) => String(s ?? '').trim()).filter(Boolean))].sort((a, b) => b.length - a.length)) {
    out = out.split(secret).join('[redacted]');
  }
  return out;
}

/** opencode 二进制解析序：VV_OPENCODE_BIN > 仓 node_modules/opencode-ai/bin > PATH。 */
export function resolveOpencodeBin({ env = process.env, repoRoot }) {
  const fromEnv = String(env.VV_OPENCODE_BIN ?? '').trim();
  if (fromEnv) return fromEnv;
  const exe = process.platform === 'win32' ? 'opencode.exe' : 'opencode';
  const local = path.join(repoRoot, 'node_modules', 'opencode-ai', 'bin', exe);
  if (fs.existsSync(local)) return local;
  return 'opencode';
}

// ───────────────────────────── IO 壳（主循环守卫内） ─────────────────────────────

async function waitServerReady(baseUrl, deadlineMs) {
  const dl = Date.now() + deadlineMs;
  let lastErr = 'no attempt';
  while (Date.now() < dl) {
    try {
      const r = await fetch(`${baseUrl}/session`, { signal: AbortSignal.timeout(2000) });
      if (r.ok) return;
      lastErr = `HTTP ${r.status}`;
    } catch (e) { lastErr = String(e && e.message ? e.message : e); }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`opencode server 就绪握手超时（${deadlineMs}ms）：${lastErr}`);
}

/** 排障面（VV_OC_DEBUG）：冒烟/排障时原始事件与坏帧打 stderr（⛔ 上屏、⛔ 进 stdout 协议）。
 *  模块级＝readSse 也够得着（原住 main() 局部——审查线 P2-5③ 的坏帧留痕够不着）。 */
const DEBUG = () => !!process.env.VV_OC_DEBUG;

/** SSE 分帧：text/event-stream 按空行切（\n\n 与 \r\n\r\n 两形兼容）、data: 行 JSON.parse。 */
async function* readSse(body) {
  const decoder = new TextDecoder();
  let buf = '';
  for await (const chunk of body) {
    buf += decoder.decode(chunk, { stream: true }).replace(/\r\n/g, '\n');
    let idx;
    while ((idx = buf.indexOf('\n\n')) >= 0) {
      const frame = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const data = frame.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
      if (data) {
        try { yield JSON.parse(data); } catch (e) {
          // 坏帧吞一颗（流的下一帧还在）——但 DEBUG 留痕（审查线 P2-5③：真吞＝排障时没痕迹）
          if (DEBUG()) process.stderr.write(`[oc-sse] 坏帧吞一颗（${e.message}）：${data.slice(0, 200)}\n`);
        }
      }
    }
  }
}

/** 看门狗的「进展」判定（纯函数，审查线 P2-5②）：busy 期间只有这些型算「这轮在动」——
 *  server.heartbeat 只证明**连接**活着、session.status（busy/retry 族）只证明**远端没忘**，
 *  都不算轮的进展（retry 长跑静默的「收得了」靠它抓——§12.2 修了「看得见」，这里修「收得了」）。 */
export function isProgressEvent(type) {
  const t = String(type ?? '');
  return t === 'message.part.updated' || t === 'message.part.delta' || t.startsWith('permission.') || t.startsWith('todo.')
    || t === 'session.diff' || t === 'session.idle' || t === 'session.error' || t === 'session.compacted';
}

function parseArgs(argv) {
  const out = { cwd: '', nodeBin: 'node', mcpBridge: '', mcpPipe: '', model: '', allowShell: false, permissionMode: 'default' };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--cwd') out.cwd = argv[++i] ?? '';
    else if (argv[i] === '--node') out.nodeBin = argv[++i] ?? 'node';
    else if (argv[i] === '--mcp-bridge') out.mcpBridge = argv[++i] ?? '';
    else if (argv[i] === '--mcp-pipe') out.mcpPipe = argv[++i] ?? '';
    else if (argv[i] === '--model') out.model = argv[++i] ?? '';
    // R14：Rust 侧读 verilogViz.agent.allowShell 下传（'true' 才开——其余值全按关念，⛔ 宽解析）
    else if (argv[i] === '--allow-shell') out.allowShell = String(argv[++i] ?? '') === 'true';
    else if (argv[i] === '--permission-mode') out.permissionMode = normalizeOpencodePermissionMode(argv[++i] ?? '');
  }
  return out;
}

/** 内嵌默认模型：2026-11-04 冒烟实证可跑通的 zen 免费档（本机默认解析曾赌出 gemini-3-pro-image
 *  **图像模型**——文本请求挂死 90s 无事件，那次的教训就是模型必须显式）。zen 免费名册会漂移，
 *  覆盖路＝VV_OPENCODE_MODEL（"provider/model"）＞ sidecar --model 参数＞这颗。 */
export const DEFAULT_MODEL = 'opencode/deepseek-v4.1-flash-free';

/** "provider/model" → {providerID, modelID}（第一个 '/' 分家；modelID 里允许再带 '/'）。 */
export function parseModelId(s) {
  const t = String(s ?? '').trim();
  const i = t.indexOf('/');
  if (i <= 0) return null;
  return { providerID: t.slice(0, i), modelID: t.slice(i + 1) };
}

/** 模型解析序（纯函数）：prompt 命令带的 model（UI 现改现用）＞ env ＞ argv ＞ 内嵌默认；
 *  皆空串＝默认（⛔ 交空串让 server 猜——默认解析赌出图像模型的教训见 DEFAULT_MODEL 注）。 */
export function resolveModel({ env = process.env, argvModel = '', cmdModel = '' } = {}) {
  return parseModelId(String(cmdModel).trim() || String(env.VV_OPENCODE_MODEL ?? '').trim() || String(argvModel).trim() || DEFAULT_MODEL);
}

/** 名册现读失败的上屏句：`GET /provider`／`fetch failed` 是传输层黑话，⛔ 直接塞进「名册现读失败」。
 *  认得出的故障给一句人话，认不出的保留原句（还能查）。 */
export function rosterFetchErrorText(e) {
  const msg = String((e && e.message) || e || '');
  const http = /HTTP\s+(\d{3})/.exec(msg);
  if (http) return `AI 服务返回错误（HTTP ${http[1]}）`;
  if (/fetch failed|ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|timed out|timeout|aborted/i.test(msg)) {
    return 'AI 服务没有响应';
  }
  return msg || '未知原因';
}

/**
 * 模型名册解析（纯函数，块④）：GET /provider 的回包 → 面板 datalist 的平铺名册。
 * 为什么是 server 现读而不是仓里钉一份：zen 免费档名册会漂移，硬编码名册＝今天的名册明天的谎
 * （AIPanel 曾钉六颗——这就是那块硬编码的退役单）。形状（OpenAPI 实证）：
 * {all:[{id,name,models:{mid:{id,name}}}], default:{providerID:modelID}, connected:[providerID]}。
 * 排序：已连接的在前（未接的点了也是 ProviderAuthError——摆出来让人看见接什么就有谁，
 * 但不往前排）；server 默认模型再靠前；其余按 id 字典序（读数稳定＝闸能钉）。
 * 形状不认＝error 如实交回（⛔ 静默空名册——空得有个说法），models 照样尽力平铺。
 */
export function parseProviderRoster(json) {
  const j = json && typeof json === 'object' ? json : null;
  if (!j || !Array.isArray(j.all)) {
    return { models: [], error: '回包形状不认（all 缺席——server 版本可能漂移）' };
  }
  const connected = new Set(Array.isArray(j.connected) ? j.connected.map(String) : []);
  const dflt = j.default && typeof j.default === 'object' ? j.default : {};
  const models = [];
  for (const p of j.all) {
    if (!p || typeof p !== 'object' || typeof p.id !== 'string') continue;
    const ms = p.models && typeof p.models === 'object' ? p.models : {};
    for (const mid of Object.keys(ms)) {
      const m = ms[mid];
      models.push({
        id: `${p.id}/${mid}`,
        label: `${String(p.name ?? p.id)} / ${String((m && typeof m === 'object' && m.name) || mid)}`,
        connected: connected.has(p.id),
        isDefault: dflt[p.id] === mid,
      });
    }
  }
  models.sort((a, b) =>
    (Number(b.connected) - Number(a.connected)) ||
    (Number(b.isDefault) - Number(a.isDefault)) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { models, error: null };
}

/**
 * 模型族错误判定（纯函数，块④）：session.error 的 name 属 Provider/Model 族 ⇒ error 事件
 * 带 context:'model'——前端靠它出「一键换回默认」的出路钮（ProviderAuthError／
 * ProviderNotFoundError／ModelNotFoundError 三族都是「这颗模型/这家 provider 本机不可用」，
 * 出路同一条：换回默认）。⛔ 拿 message 文案猜——文案是 provider 的自由文本，name 才是契约。
 */
export function isModelErrorName(name) {
  return /^(Provider|Model)/.test(String(name ?? ''));
}

/** 模型族错误的**整颗判**（2026-11-07 块二④直测实锤）：opencode 1.19.5 的模型查无真形＝
 *  `name:'UnknownError'`＋`data.message` 以它**自家模板**的固定前缀打头（`Model not found: …Did you mean:`）。
 *  旧判 `^(Provider|Model)` 认 name——在 1.19.5 上永远认不到 ⇒ 错误原句上了屏而「换回默认」出路钮永死。
 *  这不是 provider 自由文本：是 opencode 自己源码里那颗错误模板的拼句，认**前缀** ⛔ 认正文。 */
export function isModelErrorShape(name, message) {
  if (isModelErrorName(name)) return true;
  return String(name ?? '') === 'UnknownError' && /^(Model|Provider) not found:/.test(String(message ?? ''));
}

/* ──────────────────────── 块⑤：工作现场排版（上下文注入） ────────────────────────
 * 数据源＝前端 agentContext.ts 采集（当前文件/选区/工程树）＋Rust agent_oc 补段（最近改动
 * 影子 diff 摘要），经 prompt 命令的 `context` 字段整颗到。这里只管**排版与总帽**（⛔ 再采——
 * sidecar 摸不着用户屏幕）。空对象/全段缺席 ⇒ null（prompt 原文照发，⛔ 挂空头衔）。
 * 诚实纪律：每颗帽咬下去都在块里照实注（⛔ 静默截断冒充完整）；summary 给 ⚙ 回执行念——
 * 用户看得见**什么被发走了**（⛔ 悄悄带数据出屏）。 */

/** 现场块总帽（字符；§11.2）。 */
export const CONTEXT_BLOCK_CAP = 12000;

/** 显式引用帽（与 src/app/agentContext.ts 同值）。 */
const CONTEXT_REF_CAP = 20;
// sidecar 是单文件资源，⛔ 运行时 import shared/credentialFiles.json；名单与共享正本镜像。
const REF_CREDENTIAL_EXACT = new Set(['.env', '.npmrc', '.git-credentials', 'opencode.json', 'opencode.jsonc', '.opencode.json']);
const REF_CREDENTIAL_PREFIXES = ['.env.', 'id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519'];
const REF_CREDENTIAL_SUFFIXES = ['.key', '.pem', '.p12', '.pfx'];

/** 原始 JSON 防御性归一：与前端 normalizeAgentContextRefs 同判据，非法项跳过不抛。 */
function normalizeContextRefs(input) {
  if (!Array.isArray(input)) return [];
  const refs = [];
  const seen = new Set();
  for (const item of input) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rawPath = item.path;
    const kind = item.kind;
    if (typeof rawPath !== 'string' || (kind !== 'file' && kind !== 'dir')) continue;
    const raw = rawPath.trim().replace(/\\/g, '/');
    if (!raw || raw.startsWith('/') || /^[A-Za-z]:/.test(raw) || /[\u0000-\u001f\u007f\u2028\u2029]/.test(raw)) continue;
    const segments = raw.split('/').filter((segment) => segment !== '' && segment !== '.');
    if (segments.length === 0 || segments.some((segment) => segment === '..')) continue;
    if (segments.some((segment) => segment.toLowerCase() === '.git' || segment.toLowerCase() === '.vv')) continue;
    const rel = segments.join('/');
    if (/^[A-Za-z]:/.test(rel)) continue;
    const base = (segments[segments.length - 1] ?? '').toLowerCase();
    if (REF_CREDENTIAL_EXACT.has(base)
      || REF_CREDENTIAL_PREFIXES.some((prefix) => base.startsWith(prefix))
      || REF_CREDENTIAL_SUFFIXES.some((suffix) => base.endsWith(suffix))) continue;
    const key = `${kind}\u0000${rel}`;
    if (seen.has(key)) continue;
    seen.add(key);
    refs.push({ path: rel, kind });
    if (refs.length >= CONTEXT_REF_CAP) break;
  }
  return refs;
}

/** R8（15 号档乙·注入结构面）：选区围栏要比正文里最长反引号连跑长 1（至少 3）——正文含 ```
 * 即破旧形硬编码三反引号围栏（「选中正文」其实是用户屏幕上的任意文本，fenced 冒充的结构
 * 边界被正文撕开＝注入面）。与 Rust format_context_block::fence_for 同一纪律（两壳对拍：
 * contextBlock.test.ts × cargo f4_context_block_mirrors_the_sidecar）。 */
function fenceFor(text) {
  let longest = 0;
  let run = 0;
  for (const ch of text) {
    if (ch === '`') { run += 1; if (run > longest) longest = run; } else { run = 0; }
  }
  return '`'.repeat(Math.max(3, longest + 1));
}

/**
 * context 对象 → { block, summary } | null。
 * 形状（与 agentContext.ts 的 AgentContextPayload 同构；recentChanges 由 Rust 注）：
 *   { focus: { path, selection: {startLine,endLine,text,truncated} | null } | null,
 *     tree:  { files: string[], truncated, truncatedBy: 'files'|'dirs'|null } | null,
 *     refs?: { path: string, kind: 'file'|'dir' }[],
 *     recentChanges?: string }
 */
export function formatContextBlock(ctx) {
  if (!ctx || typeof ctx !== 'object') return null;
  const lines = [];
  const summary = [];

  const focus = ctx.focus && typeof ctx.focus === 'object' ? ctx.focus : null;
  if (focus && typeof focus.path === 'string' && focus.path) {
    lines.push(`当前文件：${focus.path}`);
    summary.push(`当前文件 ${focus.path}`);
    const sel = focus.selection && typeof focus.selection === 'object' ? focus.selection : null;
    if (sel && typeof sel.text === 'string' && sel.text) {
      lines.push(`选中 ${Number(sel.startLine) || 0}–${Number(sel.endLine) || 0} 行：`);
      // R8：动态围栏（正文含 ``` 即破旧形三反引号围栏——fenceFor 加长到比正文连跑长 1）
      const fence = fenceFor(sel.text);
      lines.push(fence);
      lines.push(sel.text);
      if (sel.truncated) lines.push('…（选中正文截断：超 2000 字帽）');
      lines.push(fence);
      summary.push(`选区 ${Number(sel.startLine) || 0}–${Number(sel.endLine) || 0} 行`);
    }
  }

  // 用户显式引用排在工程树之前＝大树咬帽时也不把用户点名的路径挤出 prompt。
  // 只渲染路径数据（⛔ 读文件/执行引用）；换行/控制字符已在归一段拒掉，避免伪装成结构行。
  const refs = normalizeContextRefs(ctx.refs);
  if (refs.length > 0) {
    lines.push(`用户指定上下文：${refs.map((ref) => `${ref.kind === 'file' ? '文件' : '目录'} ${ref.path}`).join(' / ')}`);
    summary.push(`用户指定 ${refs.length} 项`);
  }

  const tree = ctx.tree && typeof ctx.tree === 'object' ? ctx.tree : null;
  const files = tree && Array.isArray(tree.files) ? tree.files.filter((f) => typeof f === 'string' && f) : [];
  if (files.length > 0) {
    const whyMap = { dirs: '目录走超帽', files: '文件超 200 颗帽', depth: '有深过 9 层的目录没进' };
    const note = tree.truncated
      ? `（截断——${whyMap[tree.truncatedBy] ?? '帽咬'}，只列前 ${files.length} 颗）`
      : '';
    lines.push(`工程文件 ${files.length} 颗${note}：`);
    lines.push(...files);
    summary.push(`工程树 ${files.length} 个文件`);
  }

  const rc = typeof ctx.recentChanges === 'string' ? ctx.recentChanges.trim() : '';
  if (rc) {
    lines.push('最近改动（上一轮到这轮之间的净账）：');
    lines.push(rc);
    summary.push(`最近改动 ${rc.split('\n').length} 处`);
  }

  if (lines.length === 0) return null;
  let block = `[工作现场·随行]\n${lines.join('\n')}`;
  if (block.length > CONTEXT_BLOCK_CAP) {
    block = `${block.slice(0, CONTEXT_BLOCK_CAP)}\n…（现场块截断：超 ${CONTEXT_BLOCK_CAP} 字帽）`;
  }
  return { block, summary: summary.join('・') };
}

/** 上屏只念用户认得的模型名：`vv-custom/` 是面板内部 provider 前缀，⛔ 端给用户看。 */
export function displayModelName(model) {
  const provider = String(model?.providerID ?? '').trim();
  const id = String(model?.modelID ?? '').trim();
  if (!id) return '';
  if (provider === 'vv-custom' || provider === 'opencode') return id;
  return provider ? `${provider}/${id}` : id;
}

/** 首轮开场白：只在新后端会话的第一轮念一次（R667bs；⛔ 每轮重复整段引擎自述）。 */
export const OC_INTRO_TEXT = 'opencode 已连接。项目内文件可直接读写，项目外改动会先弹审批（仅这次 / 本会话 / 拒绝）；Verilog 工具已就绪。会话上下文会保留；后台重启会丢失，界面上会如实提示。';

/** 一轮的 ⚙ 读数：模型与工作上下文合并成一行，⛔ 每轮刷两行开发参数。 */
export function runMetaLine(model, ctxBlock) {
  const parts = [];
  const name = displayModelName(model);
  if (name) parts.push(`本轮模型：${name}`);
  if (ctxBlock?.summary) parts.push(`工作上下文：${ctxBlock.summary}`);
  return parts.length > 0 ? `⚙ ${parts.join(' · ')}\n\n` : '';
}

/** 进程树收口（审查线 P1-1）：server 挂模块级＝所有出口都能带着它走——fail／shutdown／
 *  stdin EOF（Rust 一死 stdin 就合）／自举炸。exe 没了而 opencode serve 当孤儿留盘＝
 *  端口占着、会话锁着；头注「随进程树收」的 sidecar 半兑现于此（Rust 那半＝Job Object）。 */
let server = null;
function killTree() { try { server?.kill(); } catch { /* 没起过/已死 */ } }

async function main() {
  const args = parseArgs(process.argv);
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cwd = args.cwd || process.cwd();
  const emit = (obj) => { process.stdout.write(JSON.stringify(obj) + '\n'); };
  // 翻译器先于一切 fail 路径声明（启动期错误也要带 sessionId——空 sid 会被前端 run 过滤整颗丢弃
  // ＝「聊天窗是哑的」的又一形，r423 真机批实锤）。
  const tr = makeTranslator({ rootDir: cwd });
  let busy = false;
  // 一轮一枚前端身份＋一颗独立模型会话。preparing/prepared 也占 busy；stopping 期间彻底
  // 停转发，直到 server 的 idle/error 终态落地才放下一轮（preparing/prepared 无 prompt 可直接收）。
  let activeRun = null;
  const connectionSecrets = [process.env.VV_OC_API_KEY, process.env.VV_OC_BASE_URL];
  const redact = (value) => redactSecrets(value, connectionSecrets);
  const currentSessionId = () => activeRun && activeRun.phase !== 'done' ? activeRun.sessionId : tr.ctx.sessionId;
  const fail = (msg) => { emit(tagSession({ type: 'error', message: redact(msg) }, currentSessionId())); killTree(); process.exit(1); };

  const bin = resolveOpencodeBin({ repoRoot });
  const isolatedConfigHome = opencodeConfigHome();
  try { fs.mkdirSync(isolatedConfigHome, { recursive: true }); } catch { /* 建不了＝opencode 自己报，别在这里吞成假成功 */ }
  const config = buildOpencodeConfig({
    cwd, nodeBin: args.nodeBin, mcpBridge: args.mcpBridge, mcpPipe: args.mcpPipe, allowShell: args.allowShell,
    permissionMode: args.permissionMode,
    model: process.env.VV_OC_MODEL ?? '',
    apiKey: process.env.VV_OC_API_KEY ?? '', baseUrl: process.env.VV_OC_BASE_URL ?? '',
  });

  // 端口（审查线 P3-6）：`--port 0`＝OS 分口、listening 行里现读真口——findFreePort 的
  // 「探空再放」是 TOCTOU（探完到 spawn 之间口可被抢）；stdout 从此常读（pipe 了从不读＝
  // 缓冲积满会把 server 卡死——今天没咬是 opencode 打得少，不是设计对）。
  try {
    server = spawn(bin, ['serve', '--hostname', '127.0.0.1', '--port', '0'], {
      cwd,
      env: { ...process.env, XDG_CONFIG_HOME: isolatedConfigHome, OPENCODE_CONFIG_CONTENT: JSON.stringify(config) },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
  } catch (e) {
    fail(`opencode 二进制起不来（${bin}）：${e.message ?? e}——装着没装看 VV_OPENCODE_BIN／仓 node_modules/opencode-ai／PATH 这三处`);
  }
  let serverErr = '';
  server.stderr.on('data', (d) => { serverErr = (serverErr + String(d)).slice(-8192); });

  // listening 行现读真口（10s 没报＝fail「server 没报监听口」＋stderr 尾随行——⛔ 退回探空法）
  const baseUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error(`server 10s 没报监听口（stderr 尾：${serverErr.slice(-300) || '（空）'}）`)), 10000);
    server.stdout.on('data', (d) => {
      buf += String(d);
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        const url = parseListening(line);
        if (url) { clearTimeout(timer); resolve(url); return; }
      }
      if (buf.length > 4096) buf = buf.slice(-2048);   // 长行保险（opencode 日志行短）
    });
  }).catch((e) => fail(e.message));
  server.on('exit', (code) => {
    emit(tagSession({ type: 'error', message: redact(`opencode server 退出（code ${code}）${serverErr ? '：' + serverErr.slice(-800) : ''}`) }, currentSessionId()));
    process.exit(code === 0 ? 1 : code ?? 1);
  });

  try {
    await waitServerReady(baseUrl, 30000);
  } catch (e) {
    fail(`${e.message}；server stderr 尾：${serverErr.slice(-800) || '（空）'}`);
  }

  // 启动 ready 的兼容会话：仅供名册/检查点名册读数，⛔ 再当全局 prompt 会话。每轮模型会话
  // 由 prepare 建立；latest 仍复用「本目录最近」的旧默认，new 则每轮新建。
  let startupOcSessionId = '';
  let startupResumed = false;
  try {
    const lr = await fetch(`${baseUrl}/session`);
    if (lr.ok) {
      const found = pickResumeSession(await lr.json(), cwd);
      if (found) {
        startupOcSessionId = String(found.id);
        startupResumed = true;
      }
    }
    if (!startupOcSessionId) {
      const r = await fetch(`${baseUrl}/session`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'vv-desktop' }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 400)}`);
      const info = await r.json();
      startupOcSessionId = String(info.id ?? '');
      if (!startupOcSessionId) throw new Error('回包里没有 id');
    }
  } catch (e) {
    fail(`建/恢复 opencode 会话失败：${e.message ?? e}`);
  }

  const readOcHistory = async (id, signal) => {
    const sessionUrl = `${baseUrl}/session/${encodeURIComponent(String(id))}`;
    const [sr, mr] = await Promise.all([
      fetch(sessionUrl, { signal }),
      fetch(`${sessionUrl}/message`, { signal }),
    ]);
    if (!sr.ok) throw new Error(`读会话状态失败 HTTP ${sr.status}`);
    if (!mr.ok) throw new Error(`读会话消息失败 HTTP ${mr.status}`);
    const session = await sr.json();
    const list = await mr.json();
    if (!session || typeof session !== 'object' || Array.isArray(session)) {
      throw new Error('会话状态回包形状不认（对象缺席）');
    }
    if (!ocSessionMatchesDirectory(session, cwd)) {
      throw new Error('会话目录与当前工程不一致（⛔ 跨工程 fork/delete）');
    }
    if (!Array.isArray(list)) throw new Error('会话消息回包形状不认（数组缺席）');
    const revertMessageId = session?.revert?.messageID;
    if (revertMessageId && !list.some((m) => m?.info?.id === revertMessageId)) {
      throw new Error('会话的回滚边界不在消息列表里（历史状态不一致）');
    }
    const active = activeOcMessages(session, list);
    return {
      session,
      list: active,
      userMessageCount: countUserMessages(list, session),
      revertMessageId: typeof revertMessageId === 'string' ? revertMessageId : null,
    };
  };

  // R25（15 号档·重启断层）：sidecar 重启续会话 ⇒ Rust 新单例 prompt_count 归零，而 server
  // 侧消息续存——下一条 prompt 从 1 数起＝与现存消息撞号。恢复会话现读用户消息数随 ready
  // 行上行（Rust 回拨 prompt_count 的数据源）；新建会话恒 0。读失败＝0＋如实念一句
  // （⛔ 静默 0——「回滚定位可能指错」要看得见；只进 ready 行的日志面，ready 不上屏）。
  let userMessageCount = 0;
  let historyNote = '';
  if (startupResumed) {
    try {
      userMessageCount = (await readOcHistory(startupOcSessionId)).userMessageCount;
    } catch (e) {
      historyNote = `（历史消息数没读成：${e.message ?? e}——回滚定位可能指错）`;
    }
  }

  const post = async (url, body, signal) => {
    const r = await fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: body === undefined ? '{}' : JSON.stringify(body), signal,
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
    return r;
  };

  const branchIdentity = (cmd) => ({
    sessionId: String(cmd.sessionId ?? '').trim(),
    localThreadId: String(cmd.localThreadId ?? '').trim(),
    ocSessionId: String(cmd.ocSessionId ?? '').trim(),
    userOrdinal: cmd.userOrdinal ?? 0,
  });
  const threadMutationIdentity = (cmd) => ({
    requestId: String(cmd.requestId ?? '').trim(),
    sessionId: String(cmd.sessionId ?? '').trim(),
    localThreadId: String(cmd.localThreadId ?? '').trim(),
    ocSessionId: String(cmd.ocSessionId ?? '').trim(),
  });
  let pendingThreadMutations = 0;
  const runBusy = () => busy || !!(activeRun && activeRun.phase !== 'done');
  const branchBusy = () => runBusy() || pendingThreadMutations > 0;
  const emitBranchError = (identity, message) => emit(tagSession({
    type: 'error', context: 'branch', message: redact(message), ...identity,
  }, identity.sessionId));
  const emitThreadAck = (type, identity, result) => emit(tagSession({
    type, ...identity, ok: result.ok !== false,
    ...(result.newOcSessionId ? { newOcSessionId: result.newOcSessionId } : {}),
    ...(result.alreadyMissing ? { alreadyMissing: true } : {}),
    ...(Number.isSafeInteger(result.userMessageCount) ? { userMessageCount: result.userMessageCount } : {}),
    ...(result.message ? { message: redact(result.message) } : {}),
  }, identity.sessionId));
  const validateThreadMutation = (identity, operation) => {
    if (!identity.requestId) throw new Error(`${operation} 缺少 requestId`);
    if (!identity.sessionId) throw new Error(`${operation} 缺少 sessionId`);
    if (!identity.localThreadId) throw new Error(`${operation} 缺少 localThreadId`);
    if (!identity.ocSessionId) throw new Error(`${operation} 缺少 ocSessionId`);
  };
  const threadMutationDeadline = (cmd) => {
    const deadlineAt = cmd.deadlineAt;
    if (typeof deadlineAt !== 'number' || !Number.isFinite(deadlineAt) || deadlineAt <= 0) {
      throw new Error('deadlineAt 缺失或不是有效绝对期限');
    }
    return deadlineAt;
  };
  const threadMutationSignal = (deadlineAt, capMs = 15000) => {
    const left = deadlineAt - Date.now();
    if (left <= 0) throw new Error('deadlineAt 已过期（排队与恢复等待不得越过绝对期限）');
    return AbortSignal.timeout(Math.max(1, Math.min(capMs, left)));
  };

  const ocSessionUrl = (id, suffix = '') => `${baseUrl}/session/${encodeURIComponent(String(id))}${suffix}`;
  const listOcSessions = async (signal) => {
    const r = await fetch(`${baseUrl}/session`, { signal });
    if (!r.ok) throw new Error(`读会话列表失败 HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const list = await r.json();
    if (!Array.isArray(list)) throw new Error('会话列表回包形状不认（数组缺席）');
    return list;
  };
  const lookupOcSession = async (id, signal) => {
    const r = await fetch(ocSessionUrl(id), { signal });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`读会话状态失败 HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const session = await r.json();
    if (!session || typeof session !== 'object' || Array.isArray(session)) {
      throw new Error('会话状态回包形状不认（对象缺席）');
    }
    return session;
  };
  const reconcileForkAfterLostAck = async (source, beforeIds, deadlineAt) => {
    const signal = threadMutationSignal(deadlineAt, 3000);
    const sessions = await listOcSessions(signal);
    const sourceTitle = String(source.session?.title ?? '').trim();
    if (!sourceTitle) throw new Error('fork 回执丢失但源会话标题为空，拒绝猜 id');
    const forkPrefix = `${sourceTitle} (fork #`;
    const candidates = sessions.filter((session) => {
      const id = String(session?.id ?? '').trim();
      if (!id || beforeIds.has(id) || !ocSessionMatchesDirectory(session, cwd)) return false;
      const title = String(session?.title ?? '').trim();
      if (!title.startsWith(forkPrefix) || !title.endsWith(')')) return false;
      return /^[1-9]\d*$/.test(title.slice(forkPrefix.length, -1));
    });
    const matches = [];
    for (const candidate of candidates) {
      const id = String(candidate.id).trim();
      const r = await fetch(ocSessionUrl(id, '/message'), { signal });
      if (!r.ok) throw new Error(`候选会话历史读取失败 HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
      const list = await r.json();
      if (!Array.isArray(list) || list.length !== source.list.length) continue;
      if (list.every((message, index) => message?.info?.role === source.list[index]?.info?.role)) {
        matches.push(id);
      }
    }
    if (matches.length === 1) return matches[0];
    if (matches.length === 0) throw new Error('fork 回执丢失后未找到唯一匹配的新会话');
    throw new Error('fork 回执丢失后找到多颗同形新会话，拒绝猜 id');
  };
  const createOcSession = async (signal) => {
    const r = await post(`${baseUrl}/session`, { title: 'vv-desktop' }, signal);
    const info = await r.json();
    const id = String(info?.id ?? '').trim();
    if (!id) throw new Error('建会话回包里没有 id');
    return info;
  };

  const waitForRunTerminal = (run) => {
    if (!run || run.phase === 'done') return Promise.resolve(true);
    return new Promise((resolve) => {
      const waiter = { resolve, deadline: Date.now() + ABORT_TERMINAL_TIMEOUT_MS };
      run.stopWaiters.add(waiter);
      if (run.stopTimer) return;
      run.stopTimer = setInterval(() => {
        const now = Date.now();
        for (const pending of [...run.stopWaiters]) {
          if (now < pending.deadline) continue;
          run.stopWaiters.delete(pending);
          pending.resolve(false);
        }
        if (run.stopWaiters.size === 0) {
          clearInterval(run.stopTimer);
          run.stopTimer = null;
        }
      }, 100).unref();
    });
  };

  const finishRun = (run) => {
    if (!run || activeRun !== run || run.phase === 'done') return;
    run.phase = 'done';
    run.hostApprovalWaits.clear();
    activeRun = null;
    busy = false;
    if (run.stopTimer) { clearInterval(run.stopTimer); run.stopTimer = null; }
    for (const waiter of run.stopWaiters) waiter.resolve(true);
    run.stopWaiters.clear();
    run.controller.abort();   // 终态若先于 prompt_async 回包，也别把 stdinQueue 吊在旧请求上
  };

  const beginRunStop = (run) => {
    if (!run || activeRun !== run || run.phase !== 'running') return false;
    // 已译出的 edit 不再留到下一轮；其余 stopping 帧由 SSE 闸门直接丢弃。
    for (const out of tr.flushPending()) emit(tagSession(out, run.sessionId));
    run.phase = 'stopping';
    run.controller.abort();
    return true;
  };

  // SSE 订阅（断流＝诚实 error＋自退；⛔ 静默重连——重连漏事件＝流里少字没人知道）
  (async () => {
    try {
      const r = await fetch(`${baseUrl}/event`, { headers: { accept: 'text/event-stream' } });
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      for await (const ev of readSse(r.body)) {
        if (DEBUG()) process.stderr.write('[oc-raw] ' + JSON.stringify(ev).slice(0, 500) + '\n');
        const run = activeRun;
        if (!run || run.phase === 'done') continue;
        // 模型会话闸必须先于 translate：别家的 idle/error/tool/text 既不能收本轮，也不能污染
        // diff/role/累计文账；无 id 的全局事件仍按旧规则进翻译器。
        if (!ocEventBelongsToSession(ev, run.ocSessionId)) continue;
        if (run.phase === 'preparing' || run.phase === 'prepared') continue;
        if (run.phase === 'stopping') {
          // 中止后只认本轮 server 终态；迟到 text/tool/permission 一律不转，避免贴到下一轮。
          if (ev && (ev.type === 'session.idle' || ev.type === 'session.error')) {
            const terminal = tr.translate(ev).find((out) => out.type === 'done' || out.type === 'error');
            if (terminal) emit(tagSession({
              ...terminal,
              ...(run.ocSessionId ? { ocSessionId: run.ocSessionId } : {}),
              ...(run.localThreadId ? { localThreadId: run.localThreadId } : {}),
            }, run.sessionId));
            finishRun(run);
          }
          continue;
        }
        if (isProgressEvent(ev && ev.type)) lastProgressAt = Date.now();   // 看门狗拨表（心跳/状态帧不拨）
        const pendingPermissions = run.pendingPermissions;
        for (const out of tr.translate(ev)) {
          // R13：结算信号拦下销账（别家客户端/超时结算也认——名册滞留已答 id ⇒ abort 收尸白拒
          // 404）；内部信号 ⛔ 进 emit（结算不产卡）。
          if (out.type === 'permission-settled') { pendingPermissions.delete(String(out.requestId)); continue; }
          if (out.type === 'approval' && out.approvalId) pendingPermissions.add(String(out.approvalId));   // 挂起审批上账（T5）
          emit(tagSession({
            ...out,
            ...(run.ocSessionId ? { ocSessionId: run.ocSessionId } : {}),
            ...(run.localThreadId ? { localThreadId: run.localThreadId } : {}),
          }, run.sessionId));
          // 终态归位：done/error 出流＝本轮收（下一轮 prompt 才进得来）
          if (out.type === 'done' || out.type === 'error') { finishRun(run); break; }
        }
      }
      emit(tagSession({ type: 'error', message: 'opencode 事件流中断（server 可能已退出）' }, currentSessionId()));
      process.exit(1);
    } catch (e) {
      emit(tagSession({ type: 'error', message: `事件订阅失败：${e.message ?? e}` }, currentSessionId()));
      process.exit(1);
    }
  })();

  // busy 看门狗（审查线 P2-5②）：busy 期间只有「进展事件」拨表（isProgressEvent）；120s 无进展
  // ⇒ 取消在途请求＋POST server abort，并闸住 SSE，等 idle/error 终态才解锁下一轮。
  // 中止请求即时上屏；stopping 期间保持 busy，直到 server idle/error 终态才解锁。
  let lastProgressAt = Date.now();
  const STALL_MS = 120_000;
  setInterval(() => {
    const run = activeRun;
    if (!busy || !run || run.phase !== 'running') { lastProgressAt = Date.now(); return; }
    // R577（真机闭环压测实锤）：本轮**在等用户点头**时⛔ 算"没有进展"。审批挂起期间 server 一发
    // 事件都不发（等人手＝静默是常态），120s 一到这支就把在途请求 abort 掉，再
    // `rejectPendingPermissions` 把用户正盯着的那张卡**替他拒了**——现场真形：模型请求
    // fs.writeTextFile 写 bitmix.v，卡浮着没人来得及点，看门狗判死→拒卡→文件没落盘，
    // 用户随后点「允许」点的是一颗已被收尸的卡。整条 HITL 闭环就是这么断的，⛔ 模型行为。
    // 等人手自有正主管时限：壳里 approval.rs::APPROVAL_TIMEOUT_SECS（540s，到点自己结算成
    // 拒绝并上屏）＋桥 mcp-server.cjs::APPROVAL_WINDOW_MS（600s）＋本档刚抬的 opencode 帽（660s）
    // ——三颗都比这颗看门狗宽，正是为了让人有点数的时间。所以这颗只管拨表：卡一结算
    // （permission-settled）名册空出来，静默判死照旧恢复，⛔ 无声 hang。
    if ((run.pendingPermissions && run.pendingPermissions.size > 0)
      || (run.hostApprovalWaits && run.hostApprovalWaits.size > 0)) {
      lastProgressAt = Date.now();
      return;
    }
    const retryTerminal = tr.pollRetryDeadline();
    if (retryTerminal.length > 0) {
      for (const out of retryTerminal) {
        emit(tagSession({
          ...out,
          ...(run.ocSessionId ? { ocSessionId: run.ocSessionId } : {}),
          ...(run.localThreadId ? { localThreadId: run.localThreadId } : {}),
        }, run.sessionId));
        finishRun(run);
      }
      lastProgressAt = Date.now();
      void post(ocSessionUrl(run.ocSessionId, '/abort')).catch(() => {});
      return;
    }
    // retry 段已有独立 5 分钟截止，不能被 120 秒通用看门狗抢先 stopping。
    if (tr.retryActive()) return;
    if (Date.now() - lastProgressAt >= STALL_MS) {
      if (!beginRunStop(run)) return;
      lastProgressAt = Date.now();
      emit(tagSession({
        type: 'text',
        text: `这轮 ${Math.round(STALL_MS / 1000)} 秒没有进展（最后在：重试/忙等族——上面若有 ⚠ 行就是它；已请求中止，待 server 收尾后可再发话、可换模型、可停止）`,
      }, run.sessionId));
      void (async () => {
        try {
          await post(ocSessionUrl(run.ocSessionId, '/abort'));
        } catch (e) {
          if (activeRun === run && run.phase === 'stopping') {
            emit(tagSession({ type: 'text', text: redact(`watchdog 中止失败：${e.message ?? e}（server 尚未收尾，暂不能发下一轮）`) }, run.sessionId));
          }
        }
        try {
          await rejectPendingPermissions({ post, baseUrl, sessionId: run.ocSessionId, pending: run.pendingPermissions });
        } catch (e) {
          if (activeRun === run && run.phase === 'stopping') {
            emit(tagSession({ type: 'text', text: redact(`watchdog 权限收尸失败：${e.message ?? e}`) }, run.sessionId));
          }
        }
      })();
    }
  }, 5000).unref();

  // diff 找补窗口：仅 running 时把挂账 file_edit 兜底直发（old='' 诚实内容卡）；
  // preparing/prepared/stopping 都不补发，下一轮 resetRound 再清账。
  setInterval(() => {
    const run = activeRun;
    if (!run || run.phase !== 'running') return;
    for (const out of tr.flushPending()) emit(tagSession(out, run.sessionId));
  }, 300).unref();

  const rl = readline.createInterface({ input: process.stdin });
  // stdin EOF＝Rust 死了（窗口关/崩溃/被 Job 收）——「随进程树收」的这半：带着 server 一起走，
  // ⛔ 留孤儿 serve 占口（审查线 P1-1；stdout 这行 best-effort——没人看也要把 server 收了）。
  rl.on('close', () => { killTree(); process.exit(1); });
  // prepare/prompt/permission/revert/fork/abort 的 HTTP 副作用串行；abort 在收行时先取消在途
  // prepare/prompt，再排队清 server，避免 prepare 的 fetch 吊住队列而错过停止。
  let stdinQueue = Promise.resolve();
  rl.on('line', (line) => {
    const t = line.trim();
    if (!t) return;
    let cmd;
    try { cmd = JSON.parse(t); } catch { emit(tagSession({ type: 'error', message: 'sidecar 收到坏命令行' }, '')); return; }

    let abortRun = null;
    let abortTerminal = null;
    if (cmd.cmd === 'host-approval-wait') {
      const run = activeRun;
      const sessionId = String(cmd.sessionId ?? '').trim();
      const waitId = String(cmd.waitId ?? '').trim();
      if (!run || run.phase !== 'running' || run.sessionId !== sessionId
        || !waitId || typeof cmd.active !== 'boolean') return;
      if (cmd.active) run.hostApprovalWaits.add(waitId);
      else run.hostApprovalWaits.delete(waitId);
      return;
    }
    if (cmd.cmd === 'abort') {
      const target = String(cmd.sessionId ?? '');
      const run = activeRun;
      if (!run || !abortTargetsActiveRun({ busy, activeSessionId: run.sessionId, targetSessionId: target })) {
        emit(tagSession({ type: 'abort-ack', sessionId: target, stopped: false }, target));
        return;
      }
      abortRun = run;
      run.stopRequested = true;
      if (!run.promptStarted) {
        finishRun(run);
        abortRun = null;
        emit(tagSession({ type: 'abort-ack', sessionId: target, stopped: true }, target));
        return;
      }
      if (run.phase === 'running') beginRunStop(run);
      abortTerminal = waitForRunTerminal(run);
    }

    // fork 不占 run 槽，但绝不能切走正在 preparing/prepared/running/stopping 的线程历史。
    // 与 prepare 同款当场拒，不排在别家会话后面等空位。
    if (cmd.cmd === 'fork' && branchBusy()) {
      emitBranchError(branchIdentity(cmd), '上一轮还没结束（⛔ 排队——done 归属会错位）');
      return;
    }
    if (cmd.cmd === 'fork-thread' || cmd.cmd === 'delete-thread') {
      const identity = threadMutationIdentity(cmd);
      if (branchBusy()) {
        emitThreadAck(cmd.cmd === 'fork-thread' ? 'thread-fork-ack' : 'thread-delete-ack', identity, {
          ok: false, message: '上一轮还没结束（⛔ 排队——会话归属会错位）',
        });
        return;
      }
      pendingThreadMutations++;
    }

    // 忙时的新 prepare/不匹配 prompt 当场拒，⛔ 排在别家会话后面等空位。唯一例外是
    // 已 prepared 的同一 sessionId＋ocSessionId prompt。
    if (cmd.cmd === 'prepare' || cmd.cmd === 'prompt') {
      const run = activeRun;
      const occupied = !!run && run.phase !== 'done';
      const matchingPrompt = cmd.cmd === 'prompt' && promptMatchesPreparedRun(run, cmd);
      if (pendingThreadMutations > 0 || (cmd.cmd === 'prepare' && occupied) || (cmd.cmd === 'prompt' && !matchingPrompt)) {
        const sessionId = String(cmd.sessionId ?? '');
        const message = pendingThreadMutations > 0 || occupied
          ? '上一轮还没结束（⛔ 排队——done 归属会错位）'
          : 'prompt 没有匹配的 prepare（sessionId/ocSessionId）';
        emit(tagSession({ type: 'error', message }, sessionId));
        return;
      }
    }

    stdinQueue = stdinQueue.then(async () => {
      let prepareRun = null;
      let promptRun = null;
      try {
        if (cmd.cmd === 'prepare') {
          const sessionId = String(cmd.sessionId ?? '');
          const localThreadId = String(cmd.localThreadId ?? '');
          if (!sessionId) throw new Error('prepare 缺少 sessionId');
          if (busy || (activeRun && activeRun.phase !== 'done')) {
            emit(tagSession({ type: 'error', message: '上一轮还没结束（⛔ 排队——done 归属会错位）' }, sessionId));
            return;
          }
          const run = {
            sessionId, localThreadId, controller: new AbortController(), phase: 'preparing',
            ocSessionId: '', userMessageCount: 0, resumed: false, historyNote: '',
            pendingPermissions: new Set(), hostApprovalWaits: new Set(),
            stopRequested: false, promptStarted: false,
            stopWaiters: new Set(), stopTimer: null,
          };
          prepareRun = run;
          activeRun = run;
          busy = true;
          lastProgressAt = Date.now();

          const mode = String(cmd.sessionMode ?? '');
          let info = null;
          let resumed = false;
          if (mode === 'new') {
            info = await createOcSession(run.controller.signal);
          } else {
            const list = await listOcSessions(run.controller.signal);
            const picked = pickPrepareSession(list, cwd, mode, String(cmd.ocSessionId ?? ''));
            if (picked) { info = picked; resumed = true; }
            else info = await createOcSession(run.controller.signal); // latest 无兼容旧会话＝旧默认新建
          }
          if (run.stopRequested || run.controller.signal.aborted) return;
          run.ocSessionId = String(info?.id ?? '').trim();
          if (!run.ocSessionId) throw new Error('会话回包里没有 id');
          run.resumed = resumed;
          if (resumed) {
            try {
              run.userMessageCount = (await readOcHistory(run.ocSessionId, run.controller.signal)).userMessageCount;
            } catch (e) {
              if (run.stopRequested || run.controller.signal.aborted) throw e;
              run.historyNote = `（历史消息数没读成：${e.message ?? e}——回滚定位可能指错）`;
            }
          }
          if (run.stopRequested || run.controller.signal.aborted) return;
          run.phase = 'prepared';
          emit(tagSession({
            type: 'session-ready', sessionId, localThreadId, ocSessionId: run.ocSessionId,
            userMessageCount: run.userMessageCount, resumed: run.resumed,
            ...(run.historyNote ? { historyNote: run.historyNote } : {}),
          }, sessionId));
        } else if (cmd.cmd === 'prompt') {
          if (!promptMatchesPreparedRun(activeRun, cmd)) {
            emit(tagSession({ type: 'error', message: 'prompt 没有匹配的 prepare（sessionId/ocSessionId）' }, String(cmd.sessionId ?? '')));
            return;
          }
          const run = activeRun;
          promptRun = run;
          run.phase = 'running';
          run.promptStarted = true;
          busy = true;
          lastProgressAt = Date.now();
          tr.resetRound();
          tr.ctx.sessionId = run.sessionId;
          // 模型显式（默认模型赌出图像模型的教训——见 DEFAULT_MODEL 注）；每轮解析＝UI 现改现用
          // （cmd.model＝AIPanel 模型框写入的那颗）。R667bs：模型名与工作上下文合并成一行读数，
          // ⛔ 每轮刷两行 provider/环境变量黑话；首轮开场白只在 resumed=false 时念一次。
          const model = resolveModel({ argvModel: args.model, cmdModel: String(cmd.model ?? '') });
          // 块⑤：工作现场随行——context 在场 ⇒ 排版拼进 prompt 尾部（用户的话在前：检查点名册
          // 记 prompt 前 80 字不被现场块冲掉）；⚙ 回执行念出随行了什么（⛔ 悄悄带数据出屏）。
          const ctxBlock = formatContextBlock(cmd.context);
          if (!run.resumed) {
            emit(tagSession({ type: 'text', text: `${OC_INTRO_TEXT}\n\n` }, run.sessionId));
          }
          const meta = runMetaLine(model, ctxBlock);
          if (meta) emit(tagSession({ type: 'text', text: meta }, run.sessionId));
          const userText = String(cmd.text ?? '');
          await post(ocSessionUrl(run.ocSessionId, '/prompt_async'), {
            ...(model ? { model } : {}),
            parts: [{ type: 'text', text: ctxBlock ? `${userText}\n\n${ctxBlock.block}` : userText }],
          }, run.controller.signal);
        } else if (cmd.cmd === 'permission') {
          const run = activeRun;
          if (!run || !run.ocSessionId || (run.phase !== 'running' && run.phase !== 'stopping')) {
            throw new Error('没有可审批的 active run');
          }
          if (cmd.ocSessionId && String(cmd.ocSessionId) !== run.ocSessionId) throw new Error('审批目标 ocSessionId 不匹配');
          const permissionId = String(cmd.permissionId ?? '');
          try {
            await post(ocSessionUrl(run.ocSessionId, `/permissions/${encodeURIComponent(permissionId)}`), {
              response: String(cmd.response ?? 'reject'),
            });
            run.pendingPermissions.delete(permissionId);   // 回执销账（T5）
            // 54-1：POST 成回执才算真送达——Rust 写完 stdin 就返回不代表 sidecar/server 已处理；
            // 前端只认这行 approval-settled 收卡（⛔ 拿 stdin 写入成功冒充审批已答）。
            emit(tagSession({ type: 'approval-settled', approvalId: permissionId }, run.sessionId));
          } catch (e) {
            emit(tagSession({
              type: 'approval-reply-failed',
              approvalId: permissionId,
              message: redact(`审批应答没有送达 opencode：${e.message ?? e}`),
            }, run.sessionId));
          }
        } else if (cmd.cmd === 'abort') {
          const run = abortRun;
          const target = String(cmd.sessionId ?? '');
          try {
            // preparing/prepared 已在收行时同步收掉；running/stopping 必须等本轮 server 终态。
            const terminal = abortTerminal;
            const stopServer = async () => {
              if (!run.promptStarted || run.phase === 'done') return;
              await rejectPendingPermissions({ post, baseUrl, sessionId: run.ocSessionId, pending: run.pendingPermissions });
              if (run.phase === 'done') return;
              await post(ocSessionUrl(run.ocSessionId, '/abort'));
              if (run.phase === 'done') return;
              await rejectPendingPermissions({ post, baseUrl, sessionId: run.ocSessionId, pending: run.pendingPermissions });
            };
            // 请求先回就继续等终态；终态/超时先到则立即收口，⛔ 被在途 HTTP 吊住。
            const stopped = await Promise.race([terminal, stopServer().then(() => terminal)]);
            if (stopped) emit(tagSession({ type: 'abort-ack', sessionId: target, stopped: true }, target));
            else emit(tagSession({
              type: 'abort-failed', sessionId: target,
              message: '停止超时：server 尚未确认 idle/error（可重试停止；终态到达前不能发下一轮）',
            }, target));
          } catch (e) {
            emit(tagSession({ type: 'abort-failed', sessionId: target, message: redact(`停止失败：${e.message ?? e}`) }, target));
          }
        } else if (cmd.cmd === 'revert') {
          // 回滚目标由命令自带 ocSessionId；⛔ 借用启动 ready 或当前 activeRun 的会话。
          const cpId = Number(cmd.cpId ?? 0);
          const ord = Number(cmd.userOrdinal ?? 0);
          const ocSessionId = String(cmd.ocSessionId ?? '').trim();
          const identity = {
            ocSessionId,
            ...(cmd.localThreadId !== undefined ? { localThreadId: String(cmd.localThreadId) } : {}),
          };
          const sessionId = String(cmd.sessionId ?? '');
          try {
            if (!ocSessionId) throw new Error('revert 缺少 ocSessionId');
            const r = await fetch(ocSessionUrl(ocSessionId, '/message'));
            if (!r.ok) throw new Error(`读会话消息失败 HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
            const pick = pickRevertUserMessage(await r.json(), ord);
            if (!pick.target) {
              throw new Error(`会话里没有第 ${ord} 条用户消息（共 ${pick.users} 条——那一轮可能没发出，或 opencode 会话已随 sidecar 重启换新）`);
            }
            await post(ocSessionUrl(ocSessionId, '/revert'), { messageID: String(pick.target.info.id) });
            emit(tagSession({ type: 'rewound', cpId, userOrdinal: ord, ...identity }, sessionId));
          } catch (e) {
            // cpId 随行（审查线 P1-2：Rust 挂账按号清——⛔ 拿别家的失败清自己的账）
            emit(tagSession({ type: 'error', message: `会话回滚失败：${e.message ?? e}`, context: 'revert', cpId, ...identity }, sessionId));
          }
        } else if (cmd.cmd === 'fork') {
          // Edit/Regenerate 的安全语义＝从目标用户消息之前 fork，再重跑；⛔ revert（会还原文件）。
          const identity = branchIdentity(cmd);
          try {
            if (runBusy()) {
              emitBranchError(identity, '上一轮还没结束（⛔ 排队——done 归属会错位）');
              return;
            }
            if (!identity.sessionId) throw new Error('fork 缺少 sessionId');
            if (!identity.localThreadId) throw new Error('fork 缺少 localThreadId');
            if (!identity.ocSessionId) throw new Error('fork 缺少 ocSessionId');
            const ord = Number(identity.userOrdinal);
            if (!Number.isSafeInteger(ord) || ord < 1) throw new Error('fork 的 userOrdinal 必须是大于 0 的整数');
            const { list } = await readOcHistory(identity.ocSessionId);
            const users = list.filter((m) => m && m.info && m.info.role === 'user');
            const target = users[ord - 1];
            if (!target || typeof target.info.id !== 'string' || !target.info.id.trim()) {
              throw new Error(`会话里没有第 ${ord} 条活跃用户消息（共 ${users.length} 条）`);
            }
            const r = await post(ocSessionUrl(identity.ocSessionId, '/fork'), { messageID: target.info.id });
            const info = await r.json();
            const newOcSessionId = String(info?.id ?? '').trim();
            if (!newOcSessionId) throw new Error('fork 回包里没有新会话 id（分支可能已建立）');
            emit(tagSession({
              type: 'branched', ...identity, userOrdinal: ord, newOcSessionId,
            }, identity.sessionId));
          } catch (e) {
            emitBranchError(identity, `分支操作失败：${e.message ?? e}`);
          }
        } else if (cmd.cmd === 'fork-thread' || cmd.cmd === 'delete-thread') {
          const identity = threadMutationIdentity(cmd);
          const ackType = cmd.cmd === 'fork-thread' ? 'thread-fork-ack' : 'thread-delete-ack';
          try {
            if (runBusy()) {
              emitThreadAck(ackType, identity, {
                ok: false, message: '上一轮还没结束（⛔ 排队——会话归属会错位）',
              });
              return;
            }
            validateThreadMutation(identity, cmd.cmd);
            const deadlineAt = threadMutationDeadline(cmd);
            const signal = threadMutationSignal(deadlineAt);
            if (cmd.cmd === 'fork-thread') {
              const source = await readOcHistory(identity.ocSessionId, signal);
              const beforeIds = new Set((await listOcSessions(signal)).map((session) => String(session?.id ?? '').trim()));
              const body = source.revertMessageId ? { messageID: source.revertMessageId } : {};
              let newOcSessionId = '';
              let forkError = null;
              try {
                let r;
                try {
                  r = await fetch(ocSessionUrl(identity.ocSessionId, '/fork'), {
                    method: 'POST', headers: { 'content-type': 'application/json' },
                    body: JSON.stringify(body), signal,
                  });
                } catch (e) {
                  const error = new Error(`fork 请求回执丢失：${e.message ?? e}`);
                  error.ackLost = true;
                  throw error;
                }
                if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
                let info;
                try {
                  info = await r.json();
                } catch (e) {
                  const error = new Error(`fork 回包解析失败：${e.message ?? e}`);
                  error.ackLost = true;
                  throw error;
                }
                newOcSessionId = String(info?.id ?? '').trim();
              } catch (e) {
                if (!e?.ackLost) throw e;
                forkError = e;
              }
              if (!newOcSessionId) {
                try {
                  newOcSessionId = await reconcileForkAfterLostAck(source, beforeIds, deadlineAt);
                } catch (reconcileError) {
                  const prefix = forkError?.message ?? 'fork 回包里没有新会话 id';
                  throw new Error(`${prefix}；${reconcileError.message ?? reconcileError}`);
                }
              }
              emitThreadAck(ackType, identity, {
                ok: true, newOcSessionId, userMessageCount: source.userMessageCount,
              });
            } else {
              const session = await lookupOcSession(identity.ocSessionId, signal);
              if (!session) {
                emitThreadAck(ackType, identity, { ok: true, alreadyMissing: true });
                return;
              }
              if (!ocSessionMatchesDirectory(session, cwd)) {
                throw new Error('会话目录与当前工程不一致（⛔ 跨工程 fork/delete）');
              }
              const performDelete = async (deleteSignal) => {
                let r;
                try {
                  r = await fetch(ocSessionUrl(identity.ocSessionId), { method: 'DELETE', signal: deleteSignal });
                } catch (e) {
                  const error = new Error(`delete 请求回执丢失：${e.message ?? e}`);
                  error.ackLost = true;
                  throw error;
                }
                if (r.status === 404) return 'missing';
                if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
                let result;
                try {
                  result = await r.json();
                } catch (e) {
                  const error = new Error(`delete 回包解析失败：${e.message ?? e}`);
                  error.ackLost = true;
                  throw error;
                }
                if (result !== true) throw new Error('delete 回包不是 true（后端可能尚未删除）');
                return 'deleted';
              };
              let lostAck = false;
              let outcome;
              try {
                outcome = await performDelete(signal);
              } catch (e) {
                if (!e.ackLost) throw e;
                lostAck = true;
                const after = await lookupOcSession(identity.ocSessionId, threadMutationSignal(deadlineAt, 3000));
                if (!after) {
                  outcome = 'missing';
                } else {
                  try {
                    outcome = await performDelete(threadMutationSignal(deadlineAt, 3000));
                  } catch (retryError) {
                    const final = await lookupOcSession(identity.ocSessionId, threadMutationSignal(deadlineAt, 3000));
                    if (final) throw new Error(`${e.message ?? e}；重试仍未确认删除：${retryError.message ?? retryError}`);
                    outcome = 'missing';
                  }
                  if (outcome !== 'missing') {
                    const verified = await lookupOcSession(identity.ocSessionId, threadMutationSignal(deadlineAt, 3000));
                    if (verified) throw new Error('delete 回包称成功，但复核会话仍在');
                  }
                }
              }
              emitThreadAck(ackType, identity, {
                ok: true,
                ...(!lostAck && outcome === 'missing' ? { alreadyMissing: true } : {}),
              });
            }
          } catch (e) {
            emitThreadAck(ackType, identity, { ok: false, message: `${cmd.cmd} 失败：${e.message ?? e}` });
          }
        } else if (cmd.cmd === 'shutdown') {
          killTree();
          process.exit(0);
        }
      } catch (e) {
        const run = cmd.cmd === 'prepare' ? prepareRun : cmd.cmd === 'prompt' ? promptRun : null;
        if (run) {
          // 取消句柄引发的 reject 不是另一颗 error；stopping/done 也不能清掉后来的一轮。
          if (run.stopRequested) {
            // prepare/prepared 未发 prompt，本地收掉即可；running 的取消 fetch 只是让
            // 串行队列走到 abort 清理，stopping 必须留到 server 的 idle/error 终态。
            if (activeRun === run && !run.promptStarted) finishRun(run);
            return;
          }
          if (run.phase === 'stopping' || run.phase === 'done') return;
          if (activeRun === run) finishRun(run);
        }
        const errorSession = (cmd.cmd === 'prepare' || cmd.cmd === 'prompt')
          ? String(cmd.sessionId ?? '') : String(cmd.sessionId ?? currentSessionId());
        const message = cmd.cmd === 'prepare'
          ? `准备 opencode 会话失败：${e.message ?? e}` : redact(`命令 ${cmd.cmd} 失败：${e.message ?? e}`);
        emit(tagSession({ type: 'error', message: redact(message) }, errorSession));
      } finally {
        if (cmd.cmd === 'fork-thread' || cmd.cmd === 'delete-thread') {
          pendingThreadMutations = Math.max(0, pendingThreadMutations - 1);
        }
        abortRun = null;
        abortTerminal = null;
      }
    }).catch(() => {});
  });

  // 启动 ready 的 ocSession 只作检查点名册兼容读数；每轮 prompt/revert 的模型会话身份
  // 来自 prepare/命令自带 ocSessionId，⛔ 共用一个全局 id。

  // 模型名册现读（块④）：面板 datalist ⛔ 硬编码——server /provider 是唯一的真名册
  // （zen 免费档会漂移，硬编码名册＝今天的名册明天的谎）。读不到/形状不认＝名册空＋
  // modelsError 如实上行（⛔ 静默空）；但⛔ 为此不起——名册是辅，显式默认模型照样跑。
  let roster = { models: [], error: null };
  try {
    const pr = await fetch(`${baseUrl}/provider`, { signal: AbortSignal.timeout(4000) });
    if (!pr.ok) throw new Error(`HTTP ${pr.status}: ${(await pr.text()).slice(0, 200)}`);
    roster = parseProviderRoster(await pr.json());
  } catch (e) {
    roster = { models: [], error: redact(rosterFetchErrorText(e)) };
  }

  emit(tagSession({
    type: 'ready',
    message: (startupResumed
      ? `sidecar 就绪（server ${baseUrl}，恢复会话 ${startupOcSessionId}——重开前的话头还在）`
      : `sidecar 就绪（server ${baseUrl}，新建会话 ${startupOcSessionId}）`) + historyNote,
    ocSession: startupOcSessionId,
    resumed: startupResumed,
    // R25（15 号档·重启断层）：server 现存用户消息数——Rust 读线程据回拨 prompt_count
    // （重启归零＝撞号源；缺席＝不动账，老 sidecar 兼容）。
    userMessageCount,
    // 块④随行：名册（datalist 现读）＋内嵌默认（前端「一键换回默认」钮的显示面）＋失败原句
    models: roster.models,
    defaultModel: DEFAULT_MODEL,
    modelsError: roster.error ?? '',
  }, ''));
}

// 主循环守卫：vitest import 纯函数层时 ⛔ 带起服务（mcp-server.cjs 同款）。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    const message = redactSecrets(`sidecar 自举失败：${e.message ?? e}`, [process.env.VV_OC_API_KEY, process.env.VV_OC_BASE_URL]);
    process.stdout.write(JSON.stringify({ sessionId: '', type: 'error', message }) + '\n');
    killTree();   // 自举炸也要收（审查线 P1-1：没 fail 到的意外支不许留孤儿）
    process.exit(1);
  });
}
