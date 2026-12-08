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
    // 现行审批线四锚严格同序：生效契约 → 完全访问 bypass → 带 bypass 的守卫 → 真人审批。
    const gateAnchor = 'crate::gates::approval_required(&contract, &tool, dt.requires_approval)';
    const bypassAnchor = 'let approval_bypassed =';
    const guardedAnchor = 'if needs_approval && !approval_bypassed {';
    const approvalAnchor = 'host.approval(&tool, &facts, diff.as_ref())';
    const gate = src.indexOf(gateAnchor);
    const bypass = src.indexOf(bypassAnchor);
    const guarded = src.indexOf(guardedAnchor);
    const approval = src.indexOf(approvalAnchor);
    for (const [label, at] of [['gate', gate], ['bypass', bypass], ['guarded', guarded], ['approval', approval]] as Array<[string, number]>) {
      expect(at, `${label} 锚失踪＝本尺的锚要跟着改（审批搬哪去了？）`).toBeGreaterThan(0);
    }
    expect(gate, '生效契约档位必须早于 bypass').toBeLessThan(bypass);
    expect(bypass, 'bypass 必须早于带它的审批守卫').toBeLessThan(guarded);
    expect(guarded, '审批守卫必须早于真人审批').toBeLessThan(approval);
    // 窗 260→400（R491 §8.4-3）：闸内多了写前 diff 预览那两行（facts_for 之后、问人之前——判据不变：
    // 档位算出来接着问人，中间没有豁免判据；量窗不是量产品）。
    const seg = src.slice(guarded, guarded + 400);
    expect(seg).toContain(approvalAnchor);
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
    expect(/(?:caller_subject|caller_surface|interactive)\s*(?:=|:)\s*\w+\.get\(/.test(rsFake), '②的 Rust 那半也是聋的').toBe(true);
    // 而它在本仓现况下交的是空集：在场颗数⛔ 为零（①已证名册三处在场）
    expect(tsFiles(EXT_DIR).length, '扫不到扩展壳文件＝本档整跑在空跑').toBeGreaterThan(10);
  });

  /**
   * R436（接完中断的接管）：本机信任域②＝**卡面那颗进程脸**。与①～⑤那颗闸④凭据同名叫 caller 而⛔ 同一件事：
   * 这颗只回答「哪颗进程在请求」（给人看），⛔ 是放行凭据（那维仍由传输层那三颗常量答）。
   * 整条链四环都要在：OS 现读 pid → 宿主槽 → 事件 `caller` 键 → 卡面那一行（#148 那族：交上去了而屏幕上没人念＝白交）。
   * 行为那一维（键真随事件走／缺席⛔ 编一颗）由 cargo `approval.rs::caller_face_rides_the_event_and_absence_invents_nothing` 答。
   */
  it('⑦本机信任域②：进程脸由 OS 现读、逐枪只取一次、真念上卡，且⛔ 当放行凭据', () => {
    const rs = read(`${TAURI_DIR}/mcpserver.rs`);
    const ap = read(`${TAURI_DIR}/approval.rs`);
    const card = read('src/lib/host/approvalClient.ts');
    // ① 生产者＝传输层现读（⛔ 收客户端自报的那颗）
    expect(rs, 'pid ⛔ 由 OS 现读＝身份又可伪造了').toContain('GetNamedPipeClientProcessId(self.0, &mut pid)');
    expect(rs).toContain('if let Some(pid) = conn.client_pid() {');
    expect(rs, '接客那一拍没把脸塞进宿主＝下游全是 None（三颗死声明）').toContain('host.set_caller_face(&win_pipe::face_of_pid(pid));');
    const selfReported = /set_caller_face\([^)]*(?:args|msg|data|payload)/;
    expect(rs, '脸从消息体里取＝自报身份').not.toMatch(selfReported);
    expect(selfReported.test('host.set_caller_face(args.get("caller").unwrap());'), '上面那颗反钉是聋的').toBe(true);
    // ② 逐枪只取一次（各臂自己再读一遍＝"卡上说的"与"账上记的"有机会分家）
    expect(rs).toContain('let caller = self.caller_face();');
    const lines = rs.split('\n');
    const arms = lines.map((line, i) => ({ line, i })).filter(({ line }) => /crate::approval::request/.test(line));
    expect(arms.length, '扫不到审批臂＝本格在空跑（现读 11 处）').toBeGreaterThanOrEqual(11);
    const missing = arms.filter(({ i }) => !lines.slice(i, i + 8).join('\n').includes('caller')).map(({ line }) => line);
    expect(missing, `这几颗审批臂没递调用方脸：${missing.join(' ↵ ')}`).toEqual([]);
    // ③ 事件键＋纯数据（宿主⛔ 拼人话：名字读不到时只报 pid，⛔ 在 Rust 里编一句中文解释）
    expect(ap).toMatch(/if let Some\(c\) = caller \{\s*event\["caller"\] = json!\(c\);\s*\}/);
    const at = rs.indexOf('pub fn face_of_pid');
    expect(at, 'face_of_pid 锚失踪').toBeGreaterThan(0);
    const faceBody = rs.slice(at, rs.indexOf('\n    }', at));
    expect(faceBody).toContain('format!("pid {pid}")');
    expect(/[\u4e00-\u9fff]/.test(faceBody), 'face_of_pid 里长出了中文句子＝切语言也不翻译（R224／#143 的病根）').toBe(false);
    // ④ 屏幕上真有人念它（⛔ 只钉"字段名在正文里出现过"＝411 那族）
    expect(card, '事件型没认这颗键＝TS 侧读不到').toContain('caller?: string');
    expect(card).toContain("t('请求方进程：{face}', { face: e.caller })");
    expect(card, '递 null／空串时⛔ 编一行').toContain("typeof e.caller === 'string' && e.caller");
    // ⑤ 这颗脸⛔ 渗进闸里当凭据（豁免仍只认③那三颗传输层常量）
    expect(read(`${TAURI_DIR}/gates.rs`), '闸开始按进程名放人＝可伪造的豁免回来了').not.toMatch(/face_of_pid|caller_face|client_pid/);
  });

  // #211（本机信任域②）：审计 note 尾那半——「这一枪是哪颗进程要的」进账行。两壳 noteBits 的
  // 件集差集**恰＝{调用方进程脸}**：桌面有（生产链＝⑦ ①那颗 set_caller_face 的下游消费：成功臂
  // 拼件「调用方进程：{face}」）；扩展壳**声明的缺席**——Node net.Socket 交不出管道对端 pid
  // （Windows 无 GetNamedPipeClientProcessId 的 JS 通道），且产品语义＝两套产品互斥部署、单 agent
  // 接管（2026-11-12 裁决在案）：扩展壳产品形态下不存在「桌面能答而扩展答不出」的同一枪。
  // 差集要**有声**：缺席在扩展壳源里以注释声明（⛔ 静默漏），哪天长出 pid 件＝编的，本格红。
  it('⑧#211：两壳 noteBits 件集差集恰＝{调用方进程脸}（桌面拼件・扩展壳声明缺席，缺席须有声）', () => {
    const rs = read(`${TAURI_DIR}/mcpserver.rs`);
    const tr = read(`${EXT_DIR}/toolRegistry.ts`);
    // 桌面面：成功臂 note_bits 第六件＝脸（cargo 行为证人＝note_carries_the_caller_face 格）
    expect(rs, '桌面 note_bits 没拼调用方脸＝「哪颗进程要的」不进账').toContain('host.caller_face().map(|f| format!("调用方进程：{f}"))');
    // 扩展壳面：noteBits 拼装（L402 那行）⛔「调用方进程」件——这一维无生产者，长出来＝编的 pid
    const at = tr.indexOf('const noteBits = [');
    expect(at, 'noteBits 拼装锚失踪').toBeGreaterThan(0);
    const bits = tr.slice(at, tr.indexOf('];', at));
    expect(bits, '扩展壳 noteBits 长出「调用方进程」件＝编的 pid（Node 无对端 pid 通道）').not.toContain('调用方进程');
    // 缺席须有声：noteBits 附近有 #211 差集声明注释（⛔ 静默漏＝哪天件悄悄长了没人知道）
    expect(tr.slice(Math.max(0, at - 900), tr.indexOf('];', at)), '缺席没声明＝静默漏').toContain('#211');
    // 反钉自检（⑦ ⑥同款纪律：⛔ 恒真的反钉）——「扩展壳⛔ 有件」那把若打不中已知坏形状＝聋的
    const fakeBits = 'const noteBits = [rollbackNoteOf(out), `调用方进程：${String(process.pid)}`]';
    expect(fakeBits.includes('调用方进程'), '⑧的「⛔ 有件」反钉是聋的').toBe(true);
  });
});
