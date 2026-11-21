// ============================================================================
// R250／#176：T3 逃生舱的第一颗——MCP 线 `sys.exec`（域词表封闭八域，`shell` 新域＝协议 minor 评审另册——先落 sys 域，防同义漂移的规矩认账）（⛔ 进 rpc/doc 面：契约 surfaces 只写 mcp，
//   其余调用方在闸②当场 SURFACE_DENIED）。设计四要点锁在 §8CP：两壳同枪・审批恒真・逐笔记账・三颗护栏。
//   本档＝扩展壳那一半；桌面 Rust 镜像在刀2（tauriMirror 会把两壳的必填/审批档对账）。
// 三颗护栏（§10.4 的 shell 版）：
//   ① 超时帽 120s——命令⛔ 静默长挂（超时＝kill＋回 timedOut:true，这枪判 error 进账）；
//     X6（20 号档·2026-11-20）超时这刀改成**整树收**：Node 自带的 timeout 只 TerminateProcess
//     直杀 cmd.exe 一颗，`cmd /C` 拉起的孙进程成孤儿照跑——自管 timer 到点 `taskkill /T /F`
//     连树拔（execFileTreeP），sys.exec／sys.runTests 两调用点同吃这一颗；
//   ② cwd＝工程根起步——只限起步，命令里 ⛔ 逃逸（审批＝逃生舱的正规门，人点头＝担责知情）；
//   ③ 输出帽——整段 stdout ⛔ 进 webview/账本（内存炸＋泄密面），交回头 4KB＋尾 4KB＋truncated 旗；
//   windowsHide 恒真（仓库老规矩：跑批/后台⛔ 弹黑窗——这条对 agent 触发的命令同样成立）。
// 审批链：契约 requiresApproval:true ⇒ toolRegistry 执行器对非交互调用方走 HITL（R224 事实卡：
//   shared/approvalFacts.ts 折命令头 160 字）。interactive 的 UI 面被闸②挡死，审批弹窗天然＝唯一脸。
// #178 第一件（§10.4 回退点的**记账半颗**）：每一枪在**动盘之前**先摘一次仓库位置（head＋脏位），
//   随回包交回并写进审计那行的 note（句子主人＝shared/rollbackFacts.ts，桌面 Rust 镜像同吃一张成对夹具）。
//   ⚠ 这不是 undo：程序⛔ 能把工作树还原回去（快照栈归 §10 另役），它只让"想回去的人"查得到那一枪之前在哪。
//   探针⛔ 借 sys.exec 自己跑（回退点是安全读数，不能要靠人点头才拿得到），走只读的两句 git。
// ============================================================================
import { execFile, spawnSync, type ExecFileOptionsWithStringEncoding } from 'child_process';
import { existsSync } from 'fs';
import { join } from 'path';
import { promisify } from 'util';
import * as vscode from 'vscode';
import { registerTool, ToolError } from './toolRegistry';
import { projectRoot } from './dispatch';
import { VVRollbackFacts } from '../../shared/rollbackFacts';

const execFileP = promisify(execFile);
const TIMEOUT_MS = 120_000;

/**
 * X6（20 号档）：整树收尸——win32 走 `taskkill /PID <pid> /T /F`（/T＝按 pid 拔整棵进程树，
 * cmd.exe 的孙进程一并带走）；posix 无树杀原语，退 process.kill 直杀（那侧 execFile 的直系
 * 子进程模型也够用）。taskkill 失败回 false＝调用方再走 child.kill()＋1s 兜底，⛔ 永挂。
 */
function killTree(pid: number): boolean {
  if (!pid) return false;
  if (process.platform === 'win32') {
    try {
      const r = spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 5_000 });
      return r.status === 0;
    } catch { return false; }
  }
  try { process.kill(pid, 'SIGKILL'); return true; } catch { return false; }
}

/**
 * X6（20 号档）：带超时帽的 execFile——超时这一刀**整树收**而不是只 TerminateProcess 直杀父。
 * Node 自带的 timeout 选项在 Windows 只杀 execFile 的直接子（cmd.exe），`cmd /C command`
 * 拉起的孙进程成孤儿照跑到天荒地老；这里自管 timer，到点 killTree(child.pid) 连树拔。
 * 超时拒形＝`{ killed: true, code?, stdout, stderr }`（与 execFileP 的拒形同构、保留部分输出——
 * 调用点 `e2.killed === true` 的读法不变）；killTree 都失败时 child.kill()＋1s 后 force 拒，
 * settled 守卫防双 settle。成功/普通错与 execFileP 同形（stdout/stderr 串）。
 */
export function execFileTreeP(
  file: string,
  args: string[],
  opts: ExecFileOptionsWithStringEncoding & { timeout: number },
): Promise<{ stdout: string; stderr: string }> {
  const { timeout, ...rest } = opts;
  return new Promise((resolve, reject) => {
    const child = execFile(file, args, rest);
    let settled = false;
    let timedOut = false;
    let partialOut = '';
    let partialErr = '';
    if (child.stdout) child.stdout.on('data', (c: Buffer) => { partialOut += String(c); });
    if (child.stderr) child.stderr.on('data', (c: Buffer) => { partialErr += String(c); });
    const timer = setTimeout(() => {
      timedOut = true;
      const dead = killTree(child.pid ?? 0);
      if (!dead) {
        try { child.kill(); } catch { /* 尽力兜底，1s 后 force 拒兜底 */ }
        setTimeout(() => {
          if (settled) return;
          settled = true;
          reject({ killed: true, code: undefined, stdout: partialOut, stderr: partialErr });
        }, 1_000);
      }
    }, timeout);
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (timedOut) {
        // 超时脸由这颗 closure 定（Node 的 killed 旗只认它自己发的 kill——taskkill 收的尸
        // 在 Node 眼里是「非零退出」，若照抄就把超时播成普通错）。
        reject({ killed: true, code: code ?? undefined, stdout: partialOut, stderr: partialErr });
      } else if (code === 0) {
        resolve({ stdout: partialOut, stderr: partialErr });
      } else {
        reject({ killed: false, code: code ?? 1, stdout: partialOut, stderr: partialErr });
      }
    });
  });
}

/** R493 §8.4-2：测试窄门的帽——测试比 exec 慢（本仓 cargo 全量 67s、vitest 高负载 133s），
 *  sys.exec 的 120s 会把正路也掐了；⛔ 与 TIMEOUT_MS 共用（那颗是命令帽，这颗是套件帽）。 */
const TESTS_TIMEOUT_MS = 300_000;
const HEAD_CAP = 4096;
const TAIL_CAP = 4096;
const ROLLBACK_PROBE_MS = 5_000;
/** R492 §8.4-1：回包先走、重启垫后——handleMcpLine 的写管先把 {restarting:true} 交回 agent，
 *  这颗垫片过了才动宿主（⇔ 桌面壳 750ms 后 app.restart()，同枪序）。 */
const RESTART_DELAY_MS = 400;
let registered = false;

/** 整段输出超过帽＝头尾各取一段、中间点名省了多少（⛔ 悄悄掐尾巴＝#133 那族"被裁了没人说"）。 */
function capOut(s: string): { text: string; truncated: boolean } {
  if (s.length <= HEAD_CAP + TAIL_CAP) return { text: s, truncated: false };
  const dropped = s.length - HEAD_CAP - TAIL_CAP;
  return { text: s.slice(0, HEAD_CAP) + `\n\n……（中间省略 ${dropped} 字）……\n\n` + s.slice(-TAIL_CAP), truncated: true };
}

/**
 * R529/X8（20 号档）：sys.exec／sys.runTests 两 catch 支共享的失败回包——把拒形折成六键回包。
 *  三种下落分得清（⛔ 互相顶包）：
 *   · ENOBUFS（maxBuffer 溢出）：Node 拒形的 `code` 是**串** 'ENOBUFS'＋`killed:true`——旧形
 *     `typeof code === 'number' ? code : killed ? -1 : 1` 把它折成 exitCode:-1、`killed===true`
 *     折成 timedOut:true＝「跑超时了」的谎。诚实的脸＝exitCode:null（没走到退出码那一步）
 *     ＋timedOut:false＋truncated:true（头尾帽照给——溢出＝输出远超帽，截断是唯一真话）。
 *   · 真超时（execFileTreeP 的 killTree 收树那族）：killed:true＋code 缺席 ⇒ exitCode:-1＋timedOut:true。
 *   · 普通失败（非零退出）：code 是数字 ⇒ 原样透传，timedOut:false。
 *  exitMs 与头尾帽两调用点同纪律；rollback 不在这颗（sys.exec 调用点随回包另拼）。
 */
export function execFailReply(err: unknown, t0: number): {
  exitCode: number | null; timedOut: boolean; exitMs: number; stdout: string; truncated: boolean; tail: string;
} {
  const e2 = err as { killed?: boolean; code?: number | string; stdout?: string; stderr?: string };
  const overflow = e2.code === 'ENOBUFS';
  const o = capOut(String(e2.stdout ?? ''));
  return {
    exitCode: overflow ? null : typeof e2.code === 'number' ? e2.code : e2.killed ? -1 : 1,
    timedOut: overflow ? false : e2.killed === true,
    exitMs: Date.now() - t0,
    stdout: o.text,
    truncated: overflow || o.truncated,
    tail: capOut(String(e2.stderr ?? '')).text,
  };
}

/** 一句失败原因（⛔ 整段 stack；git 的 fatal 行就在 message 头几行，60 字帽由主人那颗负责）。 */
function whyOf(e: unknown): string {
  const m = String((e as Error)?.message ?? e).split('\n').map((s) => s.trim()).filter(Boolean);
  return m.find((s) => /fatal|error|ENOENT/i.test(s)) ?? m[0] ?? 'unknown';
}

/**
 * 回退点探针：两枪 git 并发跑（各自 5s 帽），三颗读数**可以全拿不到**——
 * `head:null` ＋一句 `why` 才是诚实的脸；把"查不到"折成"干净"是本仓反复登记的那一族。
 * `dirty` 单独一档：拿到 sha 而没拿到脏位（status 超时）是合法组合，两维⛔ 互相顶包。
 */
export async function probeRollback(cwd: string): Promise<VVRollbackFacts> {
  const git = (args: string[]) => execFileP('git', args, {
    cwd, timeout: ROLLBACK_PROBE_MS, windowsHide: true, maxBuffer: 512 * 1024, encoding: 'utf8',
  });
  // ⚠ 两颗拒单要**在创建那一拍**接住（`.then(成功, 失败)`＝本仓 `then(...)` 适配器那个形状）。
  //   分成"先 await 这一颗、再 await 那一颗"会留出一个窗口：第二颗在这几毫秒里已经拒了而⛔ 有人接
  //   ⇒ 进程级 `unhandledRejection`——扩展宿主凭空多一条故障（读数与那句 why 明明都答对了）。
  const headP = git(['rev-parse', 'HEAD']).then(
    (r) => ({ sha: String(r.stdout ?? '').trim(), err: null as string | null }),
    (e) => ({ sha: null as string | null, err: `rev-parse: ${whyOf(e)}` }),
  );
  const dirtyP = git(['status', '--porcelain']).then(
    (r) => ({ dirty: String(r.stdout ?? '').trim().length > 0, err: null as string | null }),
    (e) => ({ dirty: null as boolean | null, err: `status: ${whyOf(e)}` }),
  );
  const [h, d] = await Promise.all([headP, dirtyP]);
  const out: VVRollbackFacts = { head: h.sha || null, dirty: d.dirty, why: null };
  const whys: string[] = [];
  if (h.err) whys.push(h.err);
  else if (!h.sha) whys.push('rev-parse: 空输出');              // 空串⛔ 进账（读成"仓库没有 commit"）
  if (d.err) whys.push(d.err);                                  // dirty 保持 null＝未知，⛔ 折成 false
  out.why = whys.length ? whys.join(' | ') : null;
  return out;
}

export function registerShellTools(): void {
  if (registered) return;                      // 先例＝toolsDomain 的模块级 registered 旗（重复 activate＝编程错误会炸同 id 二次注册）
  registered = true;
  registerTool({
    id: 'sys.exec', title: '跑一条命令（逃生舱）',
    description: 'T3 逃生舱：工程根起一条命令（先开 verilogViz.agent.allowShell 开关，再每枪 HITL 点头；⛔ 常驻进程，超时帽 120s，输出回交尾 8KB；每一枪落账前先记回退点 rollback head/dirty＝只记位置、⛔ 自动还原）。',
    schema: {
      type: 'object',
      properties: {
        command: { type: 'string', description: '要跑的命令整句（Windows＝cmd /C 语义）。审批卡上只念头 160 字，长句请自己拆短' },
      },
    },
    handler: async (context, args) => {
      const command = String(args.command ?? '').trim();
      if (!command) throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] sys.exec：command⛔ 空（空串不跑，跑＝骗票）', '',
        '给一条完整命令整句（Windows＝cmd /C 语义）；长句拆短——审批卡只念头 160 字');
      // RT-08 浅防线（17 号档 M2·两壳对齐）：`.vv/audit`／`.vv/tools`／`.vv/api`＝账、工具册、
      // 接口面——审批通道的地基，⛔ 从 shell 逃生舱绕过各自的审批面直接动。正反斜杠归一小写判；
      // 桌面 run_shell 同串同位（浅防在 spawn 前，深防在各工具自己的闸）。
      const normCmd = command.replace(/\\/g, '/').toLowerCase();
      if (normCmd.includes('.vv/audit') || normCmd.includes('.vv/tools') || normCmd.includes('.vv/api')) {
        throw new ToolError('BAD_REQUEST',
          '[API_BAD_REQUEST] sys.exec：命令碰 `.vv/audit`／`.vv/tools`／`.vv/api`＝账、工具册与接口面是审批通道的地基（RT-08 同款浅防线），⛔ 从 shell 碰', '',
          '改审计账/装工具/改接口面＝各自审批面的正规工具；shell 逃生舱⛔ 碰这三处');
      }
      // R252／#177：走到这儿＝开关已开（闸在 toolRegistry，⛔ 弹票前拦）且人已点头（审批在执行器）。
      const root = projectRoot(context);
      const cwd = root.fsPath ?? root.path ?? String(root);
      const t0 = Date.now();
      // 回退点在**动盘之前**摘（#178 第一件）：这一枪改了什么，事后只能靠这一行 sha＋脏位回溯。
      const rollback = await probeRollback(cwd);
      try {
        const { stdout, stderr } = await execFileTreeP('cmd.exe', ['/C', command], {
          cwd,
          timeout: TIMEOUT_MS,
          windowsHide: true,
          maxBuffer: 8 * 1024 * 1024,
          encoding: 'utf8',
        });
        const o = capOut(String(stdout ?? ''));
        const e = capOut(String(stderr ?? ''));
        return { exitCode: 0, timedOut: false, exitMs: Date.now() - t0, stdout: o.text, truncated: o.truncated || e.truncated, tail: e.text, rollback };
      } catch (err) {
        return { ...execFailReply(err, t0), rollback };
      }
    },
  });
  // R492 §8.4-1：`sys.reloadHost`（宿主重启，§8.4-1）——「装了新工具/改了设置要人手重启才生效」的
  // agent 侧出口：每枪一张 HITL 卡（契约 requiresApproval:true），回包先走、重启垫后。
  // 域仍落 sys（八域词表封闭——同 sys.exec 先例）；perm/sideEffects＝process 与 sys.exec 同档。
  // 预落账（C7 同族）在 toolRegistry 执行器：宿主重启带走本壳内存审计缓冲，先落一行并当场 flush。
  registerTool({
    id: 'sys.reloadHost', title: '重启 MCP 宿主',
    description: '重启 MCP 宿主进程（装了新工具/改了设置后免手重启即生效）。每枪一张 HITL 卡；回包先走、重启垫后，中枪瞬间的内存缓冲由 C7 预落账兜着。',
    schema: { type: 'object', properties: {} },
    handler: async () => {
      // 回包先走、重启垫后：这颗定时器到点才按工作台命令（真身＝restartExtensionHost——
      // 重启扩展宿主进程＝本扩展的 MCP 桥、注册表、内存账全体重来）。
      setTimeout(() => { void vscode.commands.executeCommand('workbench.action.restartExtensionHost'); }, RESTART_DELAY_MS);
      return { restarting: true };
    },
  });
  // R493 §8.4-2：`sys.runTests`（测试窄门，设计稿 §8.4-2）——「agent 改完想自己跑测试」的窄出口：
  // 名单只放 `pnpm test`（工程根）／`cargo test`（src-tauri）两族（⛔ 自由命令——要 shell 找 sys.exec；
  // 无 allowShell 开关，窄门即替代非并列）。每枪一张 HITL 卡；帽 300s；输出回交头尾各 4KB 与
  // sys.exec 同纪律；⛔ rollback——测试不改工程，摘回退点＝白摘（⇔ 桌面壳 run_tests 同枪）。
  // filter 三闸与桌面壳同判：字符集白名单＋分词级拒 `-` 开头（防旗注入）＋RT-08 浅防线（.vv 三处）。
  registerTool({
    id: 'sys.runTests', title: '跑测试套件（窄门）',
    description: '跑本仓测试套件：suite=vitest→pnpm test（工程根）、suite=cargo→cargo test（src-tauri）。可选 filter 过滤（vitest＝档名子串、cargo＝测试名子串）。⛔ 自由命令——要 shell 找 sys.exec；无 allowShell 开关，窄门即替代。每枪一张 HITL 卡；超时帽 300s；输出回交头 4KB＋尾 4KB。',
    schema: {
      type: 'object',
      properties: {
        suite: { type: 'string', enum: ['vitest', 'cargo'], description: '跑哪套测试：vitest＝pnpm test（工程根）、cargo＝cargo test（src-tauri）' },
        filter: { type: 'string', description: '可选过滤串（vitest＝档名子串；cargo＝测试名子串）。⛔ 以 - 开头（防旗注入），字符集限定字母/数字/_-:./ 与空格' },
      },
      required: ['suite'],
    },
    handler: async (context, args) => {
      const suite = String(args.suite ?? '').trim();
      if (suite !== 'vitest' && suite !== 'cargo') {
        throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] sys.runTests：suite 只认 vitest／cargo（枚举两支，⛔ 自由命令——要 shell 找 sys.exec）', '',
          'suite=vitest（pnpm test，工程根）或 suite=cargo（cargo test，src-tauri）；自由命令走 sys.exec（先开 allowShell 开关）');
      }
      const filter = String(args.filter ?? '').trim();
      if (filter) {
        const charsetOk = /^[A-Za-z0-9_\-:./ ]+$/.test(filter);
        const dashOk = !filter.startsWith('-') && !filter.split(' ').some((t) => t.startsWith('-'));
        if (!charsetOk || !dashOk) {
          throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] sys.runTests：filter 只认字母/数字/_-:./ 与空格，且任何分词都⛔ 以 - 开头（防旗注入）', '',
            'filter 收字母/数字/_-:./ 与空格，分词⛔ 以 - 开头；要传旗＝这不是那颗门，走 sys.exec');
        }
        const norm = filter.replace(/\\/g, '/').toLowerCase();
        if (norm.includes('.vv/audit') || norm.includes('.vv/tools') || norm.includes('.vv/api')) {
          throw new ToolError('BAD_REQUEST', '[API_BAD_REQUEST] sys.runTests：filter 碰 `.vv/audit`／`.vv/tools`／`.vv/api`＝账、工具册与接口面是审批通道的地基（RT-08 同款浅防线），⛔ 碰这三处', '',
            '账/工具册/接口面各有各自审批面的正规工具，窄门⛔ 碰这三处');
        }
      }
      const root = projectRoot(context);
      const rootPath = root.fsPath ?? root.path ?? String(root);
      const cwd = suite === 'cargo' ? join(rootPath, 'src-tauri') : rootPath;
      if (!existsSync(join(cwd, suite === 'cargo' ? 'Cargo.toml' : 'package.json'))) {
        throw new ToolError('BAD_REQUEST', `[API_BAD_REQUEST] sys.runTests：${suite === 'cargo' ? 'src-tauri 无 Cargo.toml' : '工程根无 package.json'}（无测试面）`, '',
          'cwd 里没有那颗测试面的锚档——确认工程根/package.json（或 src-tauri/Cargo.toml）在场；别处的测试用 sys.exec 显式指 cwd');
      }
      const line = (suite === 'cargo' ? 'cargo test' : 'pnpm test') + (filter ? ` ${filter}` : '');
      const t0 = Date.now();
      try {
        const { stdout, stderr } = await execFileTreeP('cmd.exe', ['/C', line], {
          cwd,
          timeout: TESTS_TIMEOUT_MS,
          windowsHide: true,
          maxBuffer: 8 * 1024 * 1024,
          encoding: 'utf8',
        });
        const o = capOut(String(stdout ?? ''));
        const e = capOut(String(stderr ?? ''));
        return { exitCode: 0, timedOut: false, exitMs: Date.now() - t0, stdout: o.text, truncated: o.truncated || e.truncated, tail: e.text };
      } catch (err) {
        return execFailReply(err, t0);
      }
    },
  });
}
