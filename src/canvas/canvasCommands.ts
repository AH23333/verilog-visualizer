/**
 * 宿主 push → 画布执行 的协议层（纯判据，不碰 DOM / React，可单测）。
 *
 * ── 背景 ────────────────────────────────────────────────────────────
 * 宿主（Rust / Extension Host）此前只发**单向** push：
 *   `{ vvh:'push', op:'compile'|'sim'|'export'|'configChanged', ... }`
 * 没有回执，MCP 工具（sim.* / export.* / expr.*）无从知道指令落没落地。
 * 本层把「画布指令」收成一份**稳定枚举 + 纯判据**：新包带 `cmd`（+ 可选 `id`），
 * 执行侧据 `cmd` 映射到已有能力，带 `id` 时回一发 `canvasAck` 回执。
 *
 * ── 新包形状（宿主侧按这份发）──────────────────────────────────────
 *   { vvh:'push', op:<CANVAS_PUSH_OPS 之一>, cmd:<CanvasCommand>, id?:string, args?:object }
 *   · 推荐 `op:'canvasCmd'`（专用、零歧义）；也接受按域发的 `'sim'|'export'|'expr'`，
 *     好让 MCP 工具名 sim.* / export.* / expr.* 与 op 对齐。
 *   · `cmd` 是唯一决定动作的字段；`id` 有则回执带回同一个值。`args` 放该指令的参数。
 *
 * ── 回执形状（宿主侧按同一份形状接）────────────────────────────────
 *   { vvh:'res', op:'canvasAck', id?, ok:boolean, payload:object }
 *   宿主按 `op==='canvasAck'`（并兼容 `vvh∈{'res','push'}`）＋ `id` 认领，
 *   `ok` 说指令有没有执行，`payload` 带补充（不支持时含 `reason`）。
 *   webview→宿主走 `acquireVsCodeApi().postMessage`（VS Code 扩展 webview 与 Tauri
 *   桌面壳垫片是同一条通道）；拿不到通道时执行侧静默跳过回执，⛔ 抛异常。
 *
 * ── 兼容纪律 ────────────────────────────────────────────────────────
 * 旧包（op:'compile'|'sim'|'export'|'configChanged'，无 `cmd`）**刻意不进白名单或
 * 因缺 `cmd` 返回 null** ⇒ `parseCanvasPush` 对旧包恒返回 null，旧接收臂照常工作。
 * 「返回 null」＝不归新层接管，⛔ 不是把旧包拦下丢弃。
 */

/** 画布指令稳定枚举（执行侧按这张表映射能力，未在本组件实现的指令诚实回 ok:false）。 */
export type CanvasCommand =
  | 'simToggle' | 'simStep' | 'simReset' | 'simSpeed' | 'simWave' | 'simInputs'
  | 'exportSvg' | 'exportJson' | 'exportNetlist' | 'exprGenerate'
  | typeof COMPILE_COPY_TO_SANDBOX
  | typeof SIM_SNAPSHOT | typeof SIM_SET_INPUTS | typeof SIM_READ_WAVE;

/**
 * 编译画布专属指令。宿主 MCP 用它把「当前已编译主图 + 全部子部件」交给画布收集后落沙盒。
 * 故意不进 CANVAS_COMMANDS：那张 10 项旧名册被既有调用方/测试当作稳定 API；解析名册单独扩一项，
 * 沙盒画布没有这个能力，且宿主永远以 args.canvas==='compile' 点名，不会误落沙盒。
 */
export const COMPILE_COPY_TO_SANDBOX = 'copyToSandbox' as const;

/** 沙盒观察三颗：只读/写当前沙盒文档的既有仿真与波形桥，宿主永远点名 sandbox。 */
export const SIM_SNAPSHOT = 'simSnapshot' as const;
export const SIM_SET_INPUTS = 'simSetInputs' as const;
export const SIM_READ_WAVE = 'simReadWave' as const;

export const CANVAS_COMMANDS: readonly CanvasCommand[] = [
  'simToggle', 'simStep', 'simReset', 'simSpeed', 'simWave', 'simInputs',
  'exportSvg', 'exportJson', 'exportNetlist', 'exprGenerate',
];

const PARSED_CANVAS_COMMANDS: readonly CanvasCommand[] = [
  ...CANVAS_COMMANDS,
  COMPILE_COPY_TO_SANDBOX,
  SIM_SNAPSHOT,
  SIM_SET_INPUTS,
  SIM_READ_WAVE,
];

/** 允许承载画布指令的 op 白名单（其余 op＝旧包/无关包，一律返回 null 落回旧接收臂）。 */
export const CANVAS_PUSH_OPS = ['canvasCmd', 'sim', 'export', 'expr'] as const;
export type CanvasPushOp = typeof CANVAS_PUSH_OPS[number];

/** export 系指令的 format 白名单（与 exportSvg/exportJson/exportNetlist 一一对应）。 */
export const EXPORT_FORMATS = ['svg', 'json', 'netlist'] as const;
export type ExportFormat = typeof EXPORT_FORMATS[number];

/** simSpeed.ms 的合法区间（毫秒，含端点）。 */
export const SIM_SPEED_MIN_MS = 1;
export const SIM_SPEED_MAX_MS = 2000;

/** 解析成功后的画布指令。`args` 为原 args 的浅拷贝（未知键原样保留＝忽略、不校验、不拒单）。 */
export interface ParsedCanvasPush {
  id?: string;
  cmd: CanvasCommand;
  args: Record<string, unknown>;
}

/** 回执。`vvh` 本层固定产出 `'res'`；类型标联合是给宿主看的——`'push'` 也按同一形状认。 */
export interface CanvasAck {
  vvh: 'res' | 'push';
  op: 'canvasAck';
  id?: string;
  ok: boolean;
  payload: Record<string, unknown>;
}

export interface CompileCopyFile {
  name: string;
  content: string;
}

export type CompileCopyToSandboxResult =
  | { ok: true; written: string[] }
  | { ok: false; reason: 'no-compiled-circuit' | 'copy-failed'; message: string };

/**
 * 用户按钮与 MCP 指令共用的「收集 → 落盘 → 回报真实路径」流水线。
 * 依赖全部由调用方注入，本文件仍不依赖 React / DOM / 具体宿主；画布只在 writeFiles resolve 后回执，
 * 因此 MCP 不会把「命令已送达」误报成「文件已落盘」。
 */
export interface CompileCopyToSandboxOps {
  getGraphJson: () => string | null | undefined;
  hasCompiledCircuit: () => boolean;
  collectParts: () => Promise<CompileCopyFile[]>;
  stripInlineJson: (graphJson: string) => string;
  writeFiles: (files: CompileCopyFile[]) => Promise<unknown>;
}

const isWrittenPaths = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length > 0 && v.every((p) => typeof p === 'string' && p.length > 0);

const errorMessage = (e: unknown): string => {
  if (typeof e === 'object' && e !== null && 'message' in e) {
    const message = (e as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return String(e);
};

export async function copyCompileCanvasToSandbox(
  folder: string,
  mainName: string,
  ops: CompileCopyToSandboxOps,
): Promise<CompileCopyToSandboxResult> {
  try {
    const graphJson = ops.getGraphJson();
    if (!ops.hasCompiledCircuit() || !graphJson) {
      return { ok: false, reason: 'no-compiled-circuit', message: 'No compiled circuit is available; compile the Verilog first.' };
    }
    const partFiles = await ops.collectParts();
    const storedJson = ops.stripInlineJson(graphJson);
    const written = await ops.writeFiles([
      { name: `${folder}/${mainName}`, content: storedJson },
      ...partFiles,
    ]);
    if (!isWrittenPaths(written)) {
      throw new Error('copyToSandbox did not return a non-empty array of landed paths');
    }
    return { ok: true, written: [...written] };
  } catch (e) {
    return { ok: false, reason: 'copy-failed', message: errorMessage(e) };
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * R629（AI 幕三发实锤）：compile.compileAndShow 是「只发 push、⛔ 含编译结果」的火忘面，
 * 而 copyToSandbox 收集模式吃「现成电路」——agent 顺序执行两枪时 wasm 还在跑（秒级），
 * 拿到的永远是 no-compiled-circuit，重试烧穿轮预算。人面没这病（人眼看画布出来才点）。
 * 修＝把等待搬进画布：收到 copy 指令后先 bounded 等出图，再走原收集流水线。
 * 纯函数（vitest 直测）；判定三口由调用方注入，本函数不吃 React。
 */
export type CircuitWait = 'ready' | 'no-job' | 'compile-failed' | 'wait-budget';

export async function waitCompiledCircuit(
  probes: { hasCircuit: () => boolean; isCompiling: () => boolean; hasJob: () => boolean },
  budgetMs = 25000,
  tickMs = 200,
  settleMs = 1200,
): Promise<CircuitWait> {
  if (!probes.hasJob()) return 'no-job';
  const started = Date.now();
  for (;;) {
    if (probes.hasCircuit()) return 'ready';
    const dt = Date.now() - started;
    // 出图闸过完仍既没电路也没在编译＝这一编已终局失败（ Problems 有账），⛔ 陪跑到预算。
    if (!probes.isCompiling() && dt > settleMs) return 'compile-failed';
    if (dt >= budgetMs) return 'wait-budget';
    await new Promise((resolve) => setTimeout(resolve, tickMs));
  }
}

const isFiniteNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);

const includesString = (list: readonly string[], v: string): boolean => list.includes(v);

/**
 * 把一条宿主 message 的 `data` 判成画布指令，判不了就返回 null。
 * 严格校验：`vvh==='push'`、`op` 在白名单、`cmd` 在枚举；参数按指令逐一校验；
 * 未知键一律忽略（不校验、不拒单）。
 */
export function parseCanvasPush(d: unknown): ParsedCanvasPush | null {
  if (!isRecord(d)) return null;
  if (d.vvh !== 'push') return null;
  if (typeof d.op !== 'string' || !includesString(CANVAS_PUSH_OPS, d.op)) return null;
  if (typeof d.cmd !== 'string' || !includesString(PARSED_CANVAS_COMMANDS, d.cmd)) return null;

  const cmd = d.cmd as CanvasCommand;
  const id = typeof d.id === 'string' && d.id.length > 0 ? d.id : undefined;
  // 未知键原样保留（可扩展：未来指令的新参数自动透传给执行侧）。
  const args: Record<string, unknown> = isRecord(d.args) ? { ...d.args } : {};

  // simSpeed：ms 必须是 1..2000 的有限数；缺参／越界／非数 ⇒ 整包拒。
  if (cmd === 'simSpeed') {
    const ms = args.ms;
    if (!isFiniteNumber(ms) || ms < SIM_SPEED_MIN_MS || ms > SIM_SPEED_MAX_MS) return null;
  }

  // 沙盒观察三颗必须点名当前文档；缺 path 时整包拒，⛔ 让宿主等到超时。
  if (cmd === SIM_SNAPSHOT || cmd === SIM_SET_INPUTS || cmd === SIM_READ_WAVE) {
    if (typeof args.path !== 'string' || !args.path.trim()) return null;
  }

  // export：format 若带，必须落在白名单；缺席＝按 cmd 隐含格式，放行。
  if (cmd === 'exportSvg' || cmd === 'exportJson' || cmd === 'exportNetlist') {
    if ('format' in args) {
      const fmt = args.format;
      if (typeof fmt !== 'string' || !includesString(EXPORT_FORMATS, fmt)) return null;
    }
  }

  return { ...(id !== undefined ? { id } : {}), cmd, args };
}

/**
 * 生成一发回执。`d` 取解析结果（或任意带 `id?` 的对象）里的 id 原样带回，
 * 宿主据此把回执配回原始 push。`payload` 浅拷贝，避免调用方后续改对象污染回执。
 * R632：`canvas` 来源章——回执 payload 里落 `payload.canvas`，让「这发是谁执行的」
 * 随回执自证。收口的根：sim.* 缺省广播两画布时双回执**先到者赢**（R530 X24 设计），
 * R630 沙盒臂空炮案里调用方拿到的那发正是对家画布的——payload 无来源则无从分辨。
 * 章子以盖章方为准（覆盖 payload 同名键——执行者身份不容 payload 顶）。
 */
export function canvasPushReply(
  d: ParsedCanvasPush | { id?: string } | null | undefined,
  ok: boolean,
  payload: Record<string, unknown> = {},
  canvas?: 'compile' | 'sandbox',
): CanvasAck {
  const raw = isRecord(d) ? d.id : undefined;
  const id = typeof raw === 'string' && raw.length > 0 ? raw : undefined;
  return {
    vvh: 'res',
    op: 'canvasAck',
    ...(id !== undefined ? { id } : {}),
    ok,
    payload: { ...payload, ...(canvas ? { canvas } : {}) },
  };
}
