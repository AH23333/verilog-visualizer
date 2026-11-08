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
/** worker 端 callMain abort／装载失败：带**全量日志**的失败（塑形归主线程——日志是它判
 *  MissingModulesError/errorLine 的原料，⛔ 只递一句 message）。 */
export class WorkerCompileFailure extends Error {
  public readonly log: string;
  constructor(message: string, log: string) { super(message); this.name = 'WorkerCompileFailure'; this.log = log; }
}
export class CompileBusy extends Error {
  constructor() { super('已有编译在飞（一次一枪——合并层该把它拦在上游）'); this.name = 'CompileBusy'; }
}
export interface CompileHandle {
  done: Promise<WorkerCompileOutcome>;
  /** 真取消：terminate 在飞的 worker（没有半份产物——done 以 CompileCancelled 拒）。 */
  cancel: () => void;
}

/** WorkerLike：真 Worker 与测试假件的公共面（postMessage/onmessage/terminate 三件套）。 */
export interface WorkerLike {
  onmessage: ((ev: MessageEvent) => void) | null;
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
      inFlight = null;
      if (m.error) {
        killWorker();   // abort 后模块状态未可知——重开新 worker（⇔ 旧重建语义）
        cur.reject(new WorkerCompileFailure(m.error, m.log ?? ''));
      } else {
        cur.resolve({ log: m.log ?? '', jsonStr: m.jsonStr ?? null, netlistVerilog: m.netlistVerilog ?? null });
      }
    }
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

export function startWorkerCompile(req: WorkerCompileRequest, onLogLine?: (line: string) => void): CompileHandle {
  if (inFlight) throw new CompileBusy();
  const id = nextId++;
  let rejectDone: (e: Error) => void = () => undefined;
  let cancelled = false;
  const done = new Promise<WorkerCompileOutcome>((resolve, reject) => {
    rejectDone = reject;
    try {
      const w = spawnWorker();
      inFlight = { id, reject, resolve, onLogLine };
      const urls = yosysAssetUrls();
      w.postMessage({ id, ...req, yosysScriptUrl: urls.scriptUrl, yosysBaseUrl: urls.baseUrl });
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
  inFlight = null;
  killWorker();
  cur.reject(new CompileCancelled());
  return true;
}

/** 测试清场（模块级 worker/在飞/id 全清——用例间隔离，⛔ 上一条用例的活 worker 串进下一条）。 */
export function __resetCompileWorkerForTest(): void {
  killWorker();
  inFlight = null;
  nextId = 1;
}
