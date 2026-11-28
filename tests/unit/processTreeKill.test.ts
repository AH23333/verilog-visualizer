// @vitest-environment node
// ============================================================================
// X6（20 号档·2026-11-20）：超时整树收尸判据（toolsShell.execFileTreeP 真进程案）。
// 病灶：Node 自带的 execFile timeout 在 Windows 只 TerminateProcess 直杀 cmd.exe 一颗，
//   `cmd /C command` 拉起的孙进程成孤儿照跑——sys.exec／sys.runTests 的超时帽形同虚设。
// 判据用**真进程**量（桩量不出树杀）：ping 60 发当孙进程，400ms 帽到点后它必须跟着 cmd.exe 一起灭。
// ⚠ win32 skipIf：taskkill /T 的整树语义只在 Windows 有原语；posix 臂的直系子模型不在此册射程。
// ============================================================================
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'child_process';
import { execFileTreeP } from '../../extension/src/toolsShell';

const win32 = process.platform === 'win32';
const itWin = win32 ? it : it.skip;

/** tasklist 逐行找 PING.EXE（CSV 形避开中英输出差异——表头那行是本地化文案，行首的映像名不是）。 */
function pingProcsAlive(): boolean {
  const r = spawnSync('tasklist', ['/FO', 'CSV'], { windowsHide: true, timeout: 10_000 });
  return String(r.stdout ?? '').split(/\r?\n/).some((l) => /^"PING\.EXE"/i.test(l.trim()));
}

/** 清场：杀光残留 PING.EXE（测试机属台架，全清可接受——判据前各清一次防前跑残留假红）。 */
function reapPings(): void {
  if (win32) spawnSync('taskkill', ['/IM', 'PING.EXE', '/F'], { windowsHide: true, timeout: 10_000 });
}

describe('X6 超时整树收尸（execFileTreeP，真进程）', () => {
  beforeAll(() => { reapPings(); });
  afterAll(() => { reapPings(); });

  it('成功臂：普通命令照走——stdout 交回、stderr 空（与 execFileP 同形）', async () => {
    const r = await execFileTreeP('cmd.exe', ['/C', 'echo tree-ok'], { timeout: 5_000 });
    expect(String(r.stdout).trim(), 'stdout 要带上命令的回话').toContain('tree-ok');
    expect(String(r.stderr), '成功臂 stderr 空').toBe('');
  });

  it('普通错臂：非零退出照拒——killed:false＋code 交回（⛔ 折成超时脸）', async () => {
    const e: any = await execFileTreeP('cmd.exe', ['/C', 'exit 3'], { timeout: 5_000 }).catch((x: unknown) => x);
    expect(e.killed, '普通错⛔ 是超时脸').toBe(false);
    expect(e.code, '退出码要透传').toBe(3);
  });

  itWin('超时整树臂：400ms 帽掐 60 发 ping——拒形 killed:true，且孙进程 PING.EXE 跟着 cmd.exe 一起灭（旧形＝孤儿照跑）', async () => {
    expect(pingProcsAlive(), '台架前提：开跑前无残留 PING.EXE（有＝上一跑漏杀，先清再量）').toBe(false);
    const e: any = await execFileTreeP('cmd.exe', ['/C', 'ping -n 60 -w 1000 127.0.0.1'], { timeout: 400 }).catch((x: unknown) => x);
    expect(e.killed, '超时拒形＝killed:true（调用点 timedOut 读法）').toBe(true);
    expect(typeof e.stdout, '部分输出要保留（超时≠把已收的字节藏起来）').toBe('string');
    // 整树收尸的正身：cmd.exe 死了，它拉起的 ping.exe 也得死——旧形（Node 自带 timeout）这里查得到活口
    expect(pingProcsAlive(), 'PING.EXE 成孤儿＝整树收尸没兑现（X6 正身）').toBe(false);
  }, 40_000);
  // ↑ R589 现场：本批全量第一跑这颗红在「Test timed out in 15000ms」，而单跑两遍＝2029ms／1857ms（远够）。
  //   差值来自调度而非逻辑：全量 303 个 worker 并发时，本臂要串起 cmd.exe 起跑＋400ms 掐＋两颗 tasklist
  //   （每颗自带 10_000 预算），15s 帽在满载机上不够走完全程。⛔ 摘断言也⛔ 判「环境噪音重跑即绿」——
  //   抬的是**时间预算**，三颗判定逐字未动；单跑耗时已在此钉住，真慢下来仍会红。
});
