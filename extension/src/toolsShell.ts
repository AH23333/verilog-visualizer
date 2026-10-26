// ============================================================================
// R250／#176：T3 逃生舱的第一颗——MCP 线 `sys.exec`（域词表封闭八域，`shell` 新域＝协议 minor 评审另册——先落 sys 域，防同义漂移的规矩认账）（⛔ 进 rpc/doc 面：契约 surfaces 只写 mcp，
//   其余调用方在闸②当场 SURFACE_DENIED）。设计四要点锁在 §8CP：两壳同枪・审批恒真・逐笔记账・三颗护栏。
//   本档＝扩展壳那一半；桌面 Rust 镜像在刀2（tauriMirror 会把两壳的必填/审批档对账）。
// 三颗护栏（§10.4 的 shell 版）：
//   ① 超时帽 120s——命令⛔ 静默长挂（超时＝kill＋回 timedOut:true，这枪判 error 进账）；
//   ② cwd＝工程根起步——只限起步，命令里 ⛔ 逃逸（审批＝逃生舱的正规门，人点头＝担责知情）；
//   ③ 输出帽——整段 stdout ⛔ 进 webview/账本（内存炸＋泄密面），交回头 4KB＋尾 4KB＋truncated 旗；
//   windowsHide 恒真（仓库老规矩：跑批/后台⛔ 弹黑窗——这条对 agent 触发的命令同样成立）。
// 审批链：契约 requiresApproval:true ⇒ toolRegistry 执行器对非交互调用方走 HITL（R224 事实卡：
//   shared/approvalFacts.ts 折命令头 160 字）。interactive 的 UI 面被闸②挡死，审批弹窗天然＝唯一脸。
// ============================================================================
import { execFile } from 'child_process';
import { promisify } from 'util';
import { registerTool } from './toolRegistry';
import { projectRoot } from './dispatch';

const execFileP = promisify(execFile);
const TIMEOUT_MS = 120_000;
const HEAD_CAP = 4096;
const TAIL_CAP = 4096;
let registered = false;

/** 整段输出超过帽＝头尾各取一段、中间点名省了多少（⛔ 悄悄掐尾巴＝#133 那族"被裁了没人说"）。 */
function capOut(s: string): { text: string; truncated: boolean } {
  if (s.length <= HEAD_CAP + TAIL_CAP) return { text: s, truncated: false };
  const dropped = s.length - HEAD_CAP - TAIL_CAP;
  return { text: s.slice(0, HEAD_CAP) + `\n\n……（中间省略 ${dropped} 字）……\n\n` + s.slice(-TAIL_CAP), truncated: true };
}

export function registerShellTools(): void {
  if (registered) return;                      // 先例＝toolsDomain 的模块级 registered 旗（重复 activate＝编程错误会炸同 id 二次注册）
  registered = true;
  registerTool({
    id: 'sys.exec', title: '跑一条命令（逃生舱）',
    description: 'T3 逃生舱：工程根起一条命令（先开 verilogViz.agent.allowShell 开关，再每枪 HITL 点头；⛔ 常驻进程，超时帽 120s，输出回交尾 8KB）。',
    schema: {
      type: 'object',
      properties: {
        command: { type: 'string', description: '要跑的命令整句（Windows＝cmd /C 语义）。审批卡上只念头 160 字，长句请自己拆短' },
      },
    },
    handler: async (context, args) => {
      const command = String(args.command ?? '').trim();
      if (!command) throw new Error('[API_BAD_ARGS] sys.exec：command⛔ 空（空串不跑，跑＝骗票）');
      // R252／#177：走到这儿＝开关已开（闸在 toolRegistry，⛔ 弹票前拦）且人已点头（审批在执行器）。
      const root = projectRoot(context);
      const t0 = Date.now();
      try {
        const { stdout, stderr } = await execFileP('cmd.exe', ['/C', command], {
          cwd: root.fsPath ?? root.path ?? String(root),
          timeout: TIMEOUT_MS,
          windowsHide: true,
          maxBuffer: 8 * 1024 * 1024,
          encoding: 'utf8',
        });
        const o = capOut(String(stdout ?? ''));
        const e = capOut(String(stderr ?? ''));
        return { exitCode: 0, timedOut: false, exitMs: Date.now() - t0, stdout: o.text, truncated: o.truncated || e.truncated, tail: e.text };
      } catch (err) {
        const e2 = err as { killed?: boolean; code?: number; stdout?: string; stderr?: string };
        const o = capOut(String(e2.stdout ?? ''));
        return {
          exitCode: typeof e2.code === 'number' ? e2.code : e2.killed ? -1 : 1,
          timedOut: e2.killed === true,
          exitMs: Date.now() - t0,
          stdout: o.text,
          truncated: o.truncated,
          tail: capOut(String(e2.stderr ?? '')).text,
        };
      }
    },
  });
}
