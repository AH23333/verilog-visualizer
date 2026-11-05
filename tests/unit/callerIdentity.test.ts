import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

/**
 * R225／#163：闸④ 那句「UI 自己人不用点头」从此有正本、有尺。
 *
 * 现读起点（⛔ 靠注释）：HITL 的**执行体**只长在两条 agent 进路上——
 *  · 扩展壳 `toolRegistry.executeTool`（`requiresApproval && !isOwnUi` 才弹原生模态）；
 *  · 桌面 MCP 桥 `mcpserver::handle_line`（`dt.requires_approval` 直问浮卡，⛔ own-UI 豁免）。
 * 两壳的 RPC/UI 线都⛔ 问人——这不是漏，而是"调用方就是人类自己的那张脸"。⚠ 而这个结论**整个押在**
 * 一条纪律上：身份由传输层钉死、⛔ 从消息体里取（#167d 当年抓过"豁免只看 caller 自报的 interactive"）。
 * 那条纪律此前只有注释在场（＝#161 剩的那笔"这一族⛔ 尺"），本档就是那颗尺。
 *
 * 射程要说准：本档量的是**执行线**的身份来路。`sys.describeTool` 的闸前预演**允许**点名一颗假想调用方
 * （`surface`/`subject` 由实参给）——那是预演而非放行凭据，由 ⑤ 钉住"两维并存"。
 */
const EXT_DIR = 'extension/src';
const TAURI_DIR = 'src-tauri/src';
const read = (p: string) => readFileSync(p, 'utf8');

function tsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && /\.ts$/.test(e.name)).map((e) => `${dir}/${e.name}`);
}

describe('R225／#163：执行线身份由传输层钉死（UI 豁免的前提），⛔ 从消息体取', () => {
  it('①传输点名册：构造 caller 的字面点只许住在那三颗进路文件里（多一处＝多一个能自报身份的门）', () => {
    const lit = /surface:\s*'(?:ui|rpc|mcp|cli)',\s*subject:\s*'\w+'/g;
    const hits: string[] = [];
    for (const f of tsFiles(EXT_DIR)) if (lit.test(read(f))) hits.push(f.replace(`${EXT_DIR}/`, ''));
    expect(hits.sort(), `执行器 caller 的字面构造点漂了：${hits.join(', ')}`)
      .toEqual(['dispatch.ts', 'mcpBridge.ts', 'toolRegistry.ts']);
    // 三颗各自的形状也要在（⛔ 名册对了而含义漂了）
    expect(read(`${EXT_DIR}/dispatch.ts`)).toContain("{ surface: 'rpc', subject: 'ui', interactive: true }");
    expect(read(`${EXT_DIR}/mcpBridge.ts`)).toContain("export const CALLER_AGENT: ToolCaller = { surface: 'mcp', subject: 'agent', interactive: false }");
    expect(read(`${EXT_DIR}/toolRegistry.ts`)).toContain("export const CALLER_UI: ToolCaller = { surface: 'ui', subject: 'ui', interactive: true }");
  });

  it('②反钉：两壳⛔ 一处把身份从消息体／实参里取出来交给执行线（那＝豁免可伪造）', () => {
    const bodies: Array<[string, string]> = [
      ...tsFiles(EXT_DIR).map((f): [string, string] => [f, read(f)]),
      ['src-tauri/src/protocol.rs', read(`${TAURI_DIR}/protocol.rs`)],
      ['src-tauri/src/mcpserver.rs', read(`${TAURI_DIR}/mcpserver.rs`)],
    ];
    const tsBad = /(?:subject|surface|interactive)\s*:\s*(?:String\(|msg\.|data\.|payload\.|m\.|d\.|e\.data|args\[|\s*\/\*.*\*\/\s*!)/;
    const rsBad = /(?:caller_subject|caller_surface|interactive)\s*(?:=|:)\s*\w+\.get\(/;
    const hits: string[] = [];
    for (const [f, body] of bodies) {
      // 注释⛔ 算命中（本档正文就写着那几个词——按代码形状判＝先把行注释抹掉，486 族同一口径）
      const code = body.split('\n').map((l) => l.replace(/^\s*(\/\/|\/\/\/|::).*$/, '')).join('\n');
      if (tsBad.test(code) || rsBad.test(code)) hits.push(f);
    }
    expect(hits, `这几颗文件从入参里取身份：${hits.join(', ')}`).toEqual([]);
  });

  it('③own-UI 豁免两壳同形＝三条件齐（⛔ 只看 `interactive`——#167d 的旧病灶）', () => {
    expect(read(`${EXT_DIR}/toolRegistry.ts`)).toContain("caller.surface === 'ui' && caller.subject === 'ui' && caller.interactive === true");
    expect(read(`${TAURI_DIR}/gates.rs`)).toContain('caller_surface == "ui" && caller_subject == "ui" && interactive');
    for (const [f, src] of [[`${EXT_DIR}/toolRegistry.ts`, read(`${EXT_DIR}/toolRegistry.ts`)], [`${TAURI_DIR}/gates.rs`, read(`${TAURI_DIR}/gates.rs`)]] as Array<[string, string]>) {
      expect(src, `${f} 把豁免收窄成只看 interactive 一颗（可伪造）`).not.toMatch(/if\s*\(\s*caller\.interactive\s*\)/);
    }
  });

  it('④桌面 MCP 执行线⛔ own-UI 豁免：要点头就直问人（桥那侧永远⛔ "自己人"）', () => {
    const src = read(`${TAURI_DIR}/mcpserver.rs`);
    // R432 把这一行的档位从静态 `dt.requires_approval` 换成生效契约那颗（`gates::approval_required`）；
    // 锚跟着搬到那颗 helper 的调用点＋`if needs_approval {`——静态那颗⛔ 再当现行判据（工程加严必须问人）。
    const gate = src.indexOf('crate::gates::approval_required(&contract, &tool, dt.requires_approval)');
    expect(gate, '档位没吃生效契约＝工程 `.vv/api.json` 那句「这颗也要点头」在桌面又没人读了').toBeGreaterThan(0);
    const i = src.indexOf('if needs_approval {');
    expect(i, '审批段锚失踪＝本尺的锚要跟着改（审批搬哪去了？）').toBeGreaterThan(0);
    expect(gate < i, '档位算出来⛔ 接着问人＝那颗 helper 的调用点跑到审批段之后（闸空转）').toBe(true);
    const seg = src.slice(i, i + 260);
    expect(seg).toContain('host.approval(');
    expect(seg, '桥那侧长出了"自己人免批"＝浮卡可被绕过').not.toMatch(/is_own_ui|interactive/);
  });

  it('⑤预演⇄执行分界：`describeTool` 允许点名假想调用方，而那颗数⛔ 能当放行凭据（两维并存）', () => {
    const src = read(`${TAURI_DIR}/mcpserver.rs`);
    // 预演那侧的两颗身份确实**由实参**来（写法跨行：`let asked_surface = args` ↵ `.get("surface")` ⇒ 允许空白）
    expect(src, '预演不再解析 `surface` 入参＝describeTool 退化成"只答 mcp/agent"（#146 的口径）')
      .toMatch(/let asked_surface\s*=\s*args[\s\S]{0,60}\.get\("surface"\)/);
    expect(src, '预演不再解析 `subject` 入参＝同上')
      .toMatch(/let subject\s*=\s*args[\s\S]{0,60}\.get\("subject"\)/);
    // 而执行线那侧的身份是常量（④ 已钉"桥⛔ 自己人免批"）＝同一份文件里两维各一颗钉，
    // 行为那一维另有 cargo `describe_tool_answers_without_firing_the_shot` 兜（本档⛔ 复述那颗读数）。
    expect(src).toContain('"caller": { "subject": "agent", "surface": "mcp", "interactive": false }');
    expect(src, '对外那句⛔ 说清预演⛔ 执行＝读错质量债').toContain('⛔ 执行');
  });

  it('⑥非空洞自检：②那把反钉会在"已知坏形状"上响（⛔ 恒真的反钉＝411／413 族）', () => {
    const fake = "executeTool(ctx, { surface: 'rpc', subject: msg.who, interactive: true }, id, args)";
    const tsBad = /(?:subject|surface|interactive)\s*:\s*(?:String\(|msg\.|data\.|payload\.|m\.|d\.|e\.data|args\[|\s*\/\*.*\*\/\s*!)/;
    expect(tsBad.test(fake), '②的正则打不中已知坏形状＝那颗反钉是聋的').toBe(true);
    const rsFake = 'let caller_subject = args.get("subject").unwrap();';
    expect(/(?:caller_subject|caller_surface|interactive)\s*(?:=|:)\s*\w+\.get\(/.test(rsFake)).toBe(true);
    // 而它在本仓现况下交的是空集：在场颗数⛔ 为零（①已证名册三处在场）
    expect(tsFiles(EXT_DIR).length, '扫不到扩展壳文件＝本档整跑在空跑').toBeGreaterThan(10);
  });
});
