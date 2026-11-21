/**
 * yosys 综合的 worker 化主线程端（编译 worker 化·真取消）：一颗常驻 worker＋模块复用；
 * **取消＝terminate()（真停——点了就死，主线程始终可交互）**；被取消/出错后下一枪自动重开新
 * worker（⇔ 旧「aborted instance 重建」语义的 worker 版——abort 后模块状态未可知，⛔ 复用）。
 * 环境判定：`typeof Worker === 'function'` 才有 worker 路；没有＝调用方退回主线程路径（在案兜底）。
 * 并发形状：一次一枪（callers 本来就在自己的合并层串行〔autoRecompile〕）——在飞时再发起＝
 * CompileBusy 当场拒（⛔ 静默排队拖出「取消没反应」的假信号；⛔ 两枪共用一个 FS＝旧主线程路
 * 的隐性风险，这里直接画成显式错误）。
 */
export interface WorkerCompileRequest {
  argv: string[];
  script: string;
  scriptFile: string;
  jsonFile: string;
  netlistFile: string;
  files: { path: string; content: string }[];
}
export interface WorkerCompileOutcome {
  log: string;
  jsonStr: string | null;
  netlistVerilog: string | null;
}
/** 取消的专用错误型（调用方按型分脸——取消 ⛔ 当编译失败报问题清单）。 */
export class CompileCancelled extends Error {
  constructor() { super('编译已取消'); this.name = 'CompileCancelled'; }
}
/** CO-H1 看门狗到点：worker 回执超时（≠取消——取消是人按的，超时是钟咬的；上屏说实话的分脸点）。
 *  到点走的正是既有「真杀＋reject」那条路（killWorker＝terminate 没有半份产物），⛔ 发明第二套取消语义。 */
export class CompileTimeout extends Error {
  public readonly waitedMs: number;
  /** useHostCompile 的 catch 会把 hint 拼进上屏那句（与 MissingModulesError 同一接法）。 */
  public readonly hint: string;
  constructor(waitedMs: number) {
    super(`编译超时（${Math.round(waitedMs / 1000)} 秒）——看门狗把挂死的综合停了`);
    this.name = 'CompileTimeout';
    this.waitedMs = waitedMs;
    this.hint = '综合在硬时限内没有回执，看门狗已停掉它；超大工程可在设置 compile.timeoutMs 调大。';
  }
}
/** worker 端 callMain abort／装载失败：带**全量日志**的失败（塑形归主线程——日志是它判
 *  MissingModulesError/errorLine 的原料，⛔ 只递一句 message）。 */
export class WorkerCompileFailure extends Error {
  public readonly log: string;
  constructor(message: string, log: string) { super(message); this.name = 'WorkerCompileFailure'; this.log = log; }
}
export class CompileBusy extends Error {
  constructor() { super('已有编译在飞（一次一枪——合并层该把它拦在上游）'); this.name = 'CompileBusy'; }
}
/** E9（19 号档·假超时）：worker 装载/运行失败（worker 脚本 404、装载错、worker 内未捕获异常）。
 *  旧形只挂 onmessage——error 事件没人接 ⇒ 静默到 120s 看门狗拒（「编译超时」话术撒谎：不是慢，
 *  是根本没起来，用户白等两分钟）。快败走与真杀同一条清理路（清 inFlight＋terminate＋拒）；
 *  分脸＝专用型（⛔ 复用 CompileTimeout——装载失败≠挂死，上屏说实话）。 */
export class WorkerLoadError extends Error {
  /** useHostCompile 的 catch 会把 hint 拼进上屏那句（与 CompileTimeout 同一接法）。 */
  public readonly hint: string;
  constructor(message: string) {
    super(message);
    this.name = 'WorkerLoadError';
    this.hint = '编译 worker 没能装载/运行（worker 脚本或 yosys 资源 404/网络断）；刷新重试，持续出现请检查构建产物。';
  }
}
export interface CompileHandle {
  done: Promise<WorkerCompileOutcome>;
  /** 真取消：terminate 在飞的 worker（没有半份产物——done 以 CompileCancelled 拒）。 */
  cancel: () => void;
}

/** WorkerLike：真 Worker 与测试假件的公共面（postMessage/onmessage/onerror/terminate 四件套）。 */
export interface WorkerLike {
  onmessage: ((ev: MessageEvent) => void) | null;
  /** E9：装载/运行失败的钩——真 Worker 原生有；旧形没挂它 ⇒ 404/装载错静默等 120s 假超时。 */
  onerror: ((ev: ErrorEvent) => void) | null;
  postMessage(message: unknown): void;
  terminate(): void;
}
export type CompileWorkerFactory = () => WorkerLike;

let factory: CompileWorkerFactory | null = null;
/** 测试注口（node 没有真 Worker——假件从 message 事件面驱动同一条客户机）。 */
export function registerCompileWorkerFactory(fn: CompileWorkerFactory | null): void { factory = fn; }

export function compileWorkerAvailable(): boolean {
  return typeof Worker === 'function' || factory !== null;
}

let worker: WorkerLike | null = null;
let inFlight: {
  id: number;
  resolve: (o: WorkerCompileOutcome) => void;
  reject: (e: Error) => void;
  onLogLine?: (line: string) => void;
} | null = null;
let nextId = 1;

/** CO-H1：看门狗的默认硬时限（毫秒）——worker 挂死（digitaljs/yosys 引擎 bug、失控网表把核咬住）
 *  ⇒ post 永不回执 ⇒ inFlight 永挂 ⇒ CanvasApp compiling 恒真 ⇒ autoRecompile 队列永停
 *  （用户体感＝「改了存了再也没重编译」，开关看着全绿——锅在上游这颗挂死单例）。
 *  默认取 P99 编译时长的宽容倍数：典型工程秒级完成，这颗臂只咬真挂死，⛔ 抢正常慢编译的活。
 *  配置 `compile.timeoutMs` 可调（折叠表 `shared/hostConfig.ts` 同颗默认同值——⑤ 组钉相等）。 */
export const DEFAULT_COMPILE_DEADLINE_MS = 120000;
let deadlineTimer: ReturnType<typeof setTimeout> | null = null;

function clearDeadline(): void {
  if (deadlineTimer !== null) { clearTimeout(deadlineTimer); deadlineTimer = null; }
}

/** 起一颗硬 deadline：到点＝与 cancel 同一条「真杀＋reject」路（清 inFlight＋terminate＋拒），
 *  回执标 CompileTimeout（⛔ CompileCancelled——超时不是人按的）。旧拍的钟 ⛔ 咬新拍（id 闸＋起钟前清旧钟双保险）。 */
function armDeadline(id: number, ms: number): void {
  clearDeadline();
  deadlineTimer = setTimeout(() => {
    deadlineTimer = null;
    const cur = inFlight;
    if (!cur || cur.id !== id) return;   // 结算后的残钟／旧拍＝安静走开
    inFlight = null;
    killWorker();                        // 真杀：WASM 当场死——没有半份产物
    cur.reject(new CompileTimeout(ms));
  }, ms);
}

function killWorker(): void {
  try { worker?.terminate(); } catch { /* terminate 自身炸不挡状态清理 */ }
  worker = null;
}

function spawnWorker(): WorkerLike {
  if (worker) return worker;
  if (factory) { worker = factory(); }
  else {
    // Vite 的 worker 打包口（classic——importScripts 装载 yosys.browser.js 需要它）
    worker = new Worker(new URL('./verilogCompile.worker.js', import.meta.url)) as unknown as WorkerLike;
  }
  worker.onmessage = (ev: MessageEvent): void => {
    const m = ev.data as { type: string; id: number; line?: string; log?: string; jsonStr?: string | null; netlistVerilog?: string | null; error?: string | null };
    const cur = inFlight;
    if (!cur || cur.id !== m.id) return;   // 旧拍的消息（终止前的残响）⛔ 进新拍
    if (m.type === 'log' && typeof m.line === 'string') { cur.onLogLine?.(m.line); return; }
    if (m.type === 'done') {
      clearDeadline();   // 结算＝钟退场（残钟 ⛔ 咬下一拍）
      inFlight = null;
      if (m.error) {
        killWorker();   // abort 后模块状态未可知——重开新 worker（⇔ 旧重建语义）
        cur.reject(new WorkerCompileFailure(m.error, m.log ?? ''));
      } else {
        cur.resolve({ log: m.log ?? '', jsonStr: m.jsonStr ?? null, netlistVerilog: m.netlistVerilog ?? null });
      }
    }
  };
  // E9：装载/运行失败快败——旧形这颗钩子没人挂，worker 脚本 404/装载错只能干等 120s 看门狗
  // 冒充「编译超时」。走与真杀同一条清理路（钟退场＋inFlight 清空＋terminate＋专用型拒）。
  worker.onerror = (ev: ErrorEvent): void => {
    if (!inFlight) { killWorker(); return; }   // 闲置残响＝清僵尸（⛔ 下一拍 post 给死 worker＝假挂死）
    clearDeadline();                            // 快败＝钟退场（残钟 ⛔ 咬下一拍）
    const cur = inFlight;
    inFlight = null;
    killWorker();                               // 装载失败的 worker 状态未可知——重开新 worker
    cur.reject(new WorkerLoadError(`编译 worker 装载/运行失败：${String((ev as { message?: unknown })?.message || 'worker error 事件无详情')}`));
  };
  return worker;
}

/** 资源 URL 由主线程按 document.baseURI 解（worker 里没有 <base>——build 的 './' 相对名在
 *  worker 自己的 URL 下解析会 404）。node/无 document 环境＝相对名直给（测试假件不看它）。 */
function yosysAssetUrls(): { scriptUrl: string; baseUrl: string } {
  const rel = `${import.meta.env.BASE_URL}yosys/yosys.browser.js`;
  const baseRel = `${import.meta.env.BASE_URL}yosys/`;
  if (typeof document === 'undefined') return { scriptUrl: rel, baseUrl: baseRel };
  return { scriptUrl: new URL(rel, document.baseURI).href, baseUrl: new URL(baseRel, document.baseURI).href };
}

export function startWorkerCompile(req: WorkerCompileRequest, onLogLine?: (line: string) => void, deadlineMs?: number): CompileHandle {
  if (inFlight) throw new CompileBusy();
  const id = nextId++;
  const deadline = typeof deadlineMs === 'number' && deadlineMs > 0 ? deadlineMs : DEFAULT_COMPILE_DEADLINE_MS;
  let rejectDone: (e: Error) => void = () => undefined;
  let cancelled = false;
  const done = new Promise<WorkerCompileOutcome>((resolve, reject) => {
    rejectDone = reject;
    try {
      const w = spawnWorker();
      inFlight = { id, reject, resolve, onLogLine };
      const urls = yosysAssetUrls();
      w.postMessage({ id, ...req, yosysScriptUrl: urls.scriptUrl, yosysBaseUrl: urls.baseUrl });
      armDeadline(id, deadline);   // CO-H1：起跑侧看门狗（post 出去才开始计时——同步炸走下面 catch，钟没起）
    } catch (e) {
      inFlight = null;
      reject(e as Error);
    }
  });
  return {
    done,
    cancel: () => {
      if (cancelled || !inFlight || inFlight.id !== id) return;
      cancelled = true;
      clearDeadline();      // 人手取消＝钟退场（⛔ 让 TIMEOUT 压过取消语义）
      inFlight = null;
      killWorker();   // 真停：WASM 当场死——没有半份产物
      rejectDone(new CompileCancelled());
    },
  };
}

/** 当前在飞句柄（useHostCompile 的取消钮按它——⛔ 自己再造一颗状态）。 */
export function compileInFlight(): boolean { return inFlight !== null; }

/** 取消当前在飞编译（模块级「不管谁按着句柄」——真停＝terminate；回了有没有真杀到，
 *  让调用方说实话〔真取消 vs 放弃等待〕）。 */
export function cancelCurrentCompile(): boolean {
  if (!inFlight) return false;
  const cur = inFlight;
  clearDeadline();      // 人手取消＝钟退场（⛔ 让 TIMEOUT 压过取消语义）
  inFlight = null;
  killWorker();
  cur.reject(new CompileCancelled());
  return true;
}

/** 测试清场（模块级 worker/在飞/id/钟 全清——用例间隔离，⛔ 上一条用例的活 worker/残钟串进下一条）。 */
export function __resetCompileWorkerForTest(): void {
  clearDeadline();
  killWorker();
  inFlight = null;
  nextId = 1;
}
