import { yosys2digitaljs, io_ui } from 'yosys2digitaljs/core';
import { ensureYosys } from './globals';
import {
  compileWorkerAvailable, startWorkerCompile,
  CompileCancelled, CompileTimeout, WorkerCompileFailure, WorkerLoadError,
} from './verilogWorkerClient';
import { normalizeIoLabels, renameAutoCells, assignAutoNetNames } from './verilogCircuit';
import { parseVerilogModules, parseVerilogInstances, validateModuleInterfaces, stripBom, parseInstantiations, type ValidationError } from './verilogParse';
import { findNetConflicts, stripExtraDrivers, normalizeStdDffCells, conflictText, PORT_DRIVER_PREFIX, type NetConflict } from './verilogConflicts';
// parse 域与冲突域已分离（卷三十三）；re-export 保持既有 import 路径兼容。
export { parseVerilogModules, parseVerilogInstances, validateModuleInterfaces, type ValidationError };
export { findNetConflicts, stripExtraDrivers, normalizeStdDffCells, type NetConflict };
// 电路后处理域已分离至 verilogCircuit.ts；此处 re-export 保持既有 import 路径兼容。
export { normalizeIoLabels, renameAutoCells, assignAutoNetNames };

declare global {
  interface Window {
    Yosys: (opts?: any) => Promise<YosysModule>;
  }
}

interface YosysModule {
  FS: EmscriptenFS;
  callMain(args: string[]): void;
  [key: string]: any;
}

interface EmscriptenFS {
  writeFile(path: string, data: string | Uint8Array): void;
  readFile(path: string, opts?: { encoding?: string }): string | Uint8Array;
  readdir(path: string): string[];
  unlink(path: string): void;
}

/** Result of a successful compilation */
export interface CompileResult {
  circuitJson: Record<string, unknown>;
  yosysLog: string;
  /** ⑧-1：`compile.yosysOptions` 里未通过白名单校验、被丢弃的 token（⛔ 静默吞——调用方要上屏） */
  yosysOptionsIgnored: string[];
  /** Synthesized gate-level netlist from `write_verilog` (null if unavailable) */
  netlistVerilog: string | null;
  /** Raw yosys write_json output (cached for future signal-tracing / goto-def features) */
  yosysJson: any;
  /** Maps the synthesis FS path (e.g. '/input_0.v') used inside source_positions back to the real file name */
  srcFileMap: Record<string, string>;
  /** 多驱动冲突：已剥掉多余驱动照常出图的那些，UI 要作为告警报出来 */
  netConflicts: NetConflict[];
}

/** Error thrown when Yosys compilation fails due to missing modules */
export class MissingModulesError extends Error {
  public missingModules: string[];
  public yosysLog: string;

  constructor(missingModules: string[], yosysLog: string) {
    const names = missingModules.map((m) => `'${m}'`).join(', ');
    super(`Missing module implementations: ${names}. Please import the files that define these modules.`);
    this.name = 'MissingModulesError';
    this.missingModules = missingModules;
    this.yosysLog = yosysLog;
  }
}

/** Error thrown when Yosys compilation fails (includes full log) */
export class YosysCompileError extends Error {
  public yosysLog: string;

  constructor(message: string, yosysLog: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'YosysCompileError';
    this.yosysLog = yosysLog;
  }
}

let yosysModule: YosysModule | null = null;
let initPromise: Promise<YosysModule> | null = null;
const yosysLogs = new WeakMap<YosysModule, string[]>();
export async function initYosys(): Promise<YosysModule> {
  if (yosysModule) return yosysModule;
  if (initPromise) return initPromise;

  const logLines: string[] = [];
  initPromise = (async () => {
    // R367／#202：全局脚本改惰性加载——走到这里说明真有人要综合了，当场把
    // yosys.browser.js 注上 window（已在场＝立刻 resolve）。下面的原检查保留：
    // 注入失败/装歪了仍有这句诚实报错兜底。
    await ensureYosys();
    if (typeof window.Yosys !== 'function') {
      throw new Error('window.Yosys is not available. Ensure yosys.browser.js is loaded.');
    }
    const mod = await window.Yosys({
      noInitialRun: true,
      // Emscripten 在初始化时捕获回调，之后改 Module.print 不会更换输出接收者。
      print: (message: string) => logLines.push(message),
      printErr: (message: string) => logLines.push(message),
      // ⚠ **相对路径**，让 `<base>`（webviewAssets 里指到 webview 根）来解析——
      // 写成绝对 `/yosys/…` 会绕过 base 落到 webview origin 根＝资源协议 404
      //（症状 `Aborted(both async and sync fetching of the wasm failed)`，真机实测）。
      locateFile: (p: string) => 'yosys/' + p,
    });
    if (!mod.FS) {
      throw new Error('Yosys FS not available');
    }
    yosysLogs.set(mod, logLines);
    yosysModule = mod;
    return mod;
  })().catch((error) => {
    initPromise = null;
    throw new YosysCompileError(
      `Yosys initialization failed: ${String(error?.message || error)}`,
      logLines.join('\n'), { cause: error });
  });

  return initPromise;
}





/**
 * ⑧-1：`verilogViz.compile.*` 的合成选项（画布从宿主折叠配置现拉后转交）。
 * 两颗都只许映射成**固定字面量**，⛔ 把设置里的自由文本拼进命令行／脚本（注入面）。
 */
export interface SynthesisOptions {
  /** `compile.yosysOptions`：只收 `-D 名[=值]` define（白名单见 `parseYosysOptions`），其余整颗丢弃并回报表 */
  yosysOptions?: string;
  /** `compile.noOpt`：true ⇒ 旧流四颗 `opt` 全换成固定字面量 `opt_clean`（上游 yosys2digitaljs `optimize:false` 的同款映射：不做优化、只清线） */
  noOpt?: boolean;
  /** CO-H1：`compile.timeoutMs`——编译 worker 看门狗硬时限（毫秒）。到点＝既有真杀路径＋
   *  CompileTimeout 拒（TIMEOUT≠Cancelled）；没设＝客户机默认（与折叠表默认同值，⑤ 组钉相等）。 */
  timeoutMs?: number;
}

/** `-D名[=值]` 一体式（yosys CLI 接受 `-DNAME=VALUE`） */
const DEFINE_INLINE = /^-D([A-Za-z_][A-Za-z0-9_]*)(=[A-Za-z0-9_]+)?$/;
/** `-D` 后随的 `名[=值]` */
const DEFINE_SPLIT = /^[A-Za-z_][A-Za-z0-9_]*(=[A-Za-z0-9_]+)?$/;

/**
 * E7（19 号档·注入面）：`hierarchy -top` 的 topModule 一维恰是漏点——它是设置里的自由文本
 * （`compile.topModule`），旧形直拼 yosys 脚本（`hierarchy -top ${topModule}`），一个换行就能
 * 注入任意脚本行（yosys 的 `exec` 命令能直接跑 shell）。parseYosysOptions 的白名单纪律只护住了
 * yosysOptions 那一维。合法模块名恒过（标识符就是 Verilog 语法本身）；越形＝如实拒
 * （⛔ 静默改写/截断——「看起来在跑」比拒绝更危险）。
 */
const TOP_MODULE_IDENT = /^[A-Za-z_][A-Za-z0-9_$]*$/;

/**
 * 把设置里的 `yosysOptions` 自由串折成**经过白名单校验的 argv 数组**（⑧-1 裁决：⛔ 原样拼命令）。
 * 只认 Verilog define（`-D NAME[=VAL]`／`-DNAME[=VAL]`）——这是该设置唯一站得住的用途
 * （给 `ifdef` 开特征开关）；其余 token（脚本名、`-s`、shell 元字符…）一律进 `rejected`，
 * 由调用方报给用户，⛔ 静默。返回的是数组（callMain 走 argv，不经 shell），⛔ 字符串拼接。
 */
export function parseYosysOptions(raw: string | undefined): { argv: string[]; rejected: string[] } {
  const argv: string[] = [];
  const rejected: string[] = [];
  if (!raw) return { argv, rejected };
  const tokens = String(raw).split(/\s+/).filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === '-D') {
      const next = tokens[++i];
      if (next !== undefined && DEFINE_SPLIT.test(next)) argv.push('-D', next);
      else rejected.push(next === undefined ? '-D' : `-D ${next}`);
      continue;
    }
    if (DEFINE_INLINE.test(tok)) { argv.push(tok); continue; }
    rejected.push(tok);
  }
  return { argv, rejected };
}

/**
 * Compile all Verilog files together, with optional top-level module override.
 * @param files - All Verilog files to compile
 * @param topModule - Optional top-level module name (uses auto-top if not specified)
 * @param synthesis - ⑧-1 接线：`compile.yosysOptions` / `compile.noOpt`（⛔ 自由文本入命令）
 */
export async function compileVerilog(
  files: { name: string; content: string }[],
  topModule?: string,
  synthesis?: SynthesisOptions,
  opts?: { onLogLine?: (line: string) => void }
): Promise<CompileResult> {
  if (files.length === 0) {
    throw new YosysCompileError('No Verilog files to compile.', '');
  }
  // worker 化（父会话裁决「接着做」）：有 Worker＝worker 路（yosys 在主线程外跑——主线程始终
  // 可交互＋**真取消**〔terminate＝没有半份产物〕，日志逐行流出〔进度面的真身〕）；没有
  // （node 单测/老 webview）＝主线程路兜底（行为与旧形逐字同款——钉族照旧吃它）。
  if (compileWorkerAvailable()) return compileVerilogViaWorker(files, topModule, synthesis, opts?.onLogLine);
  return compileVerilogOnMainThread(files, topModule, synthesis);
}

/** 编译输入（主线程/worker 两路同一份——预检与脚本拼装只有这一个家，⛔ 两路各拼一份走形）。 */
interface CompileInputs {
  workerFiles: { path: string; content: string }[];
  filePaths: string[];
  srcFileMap: Record<string, string>;
  argv: string[];
  script: string;
  scriptFile: string;
  jsonFile: string;
  netlistFile: string;
  synOptsRejected: string[];
}

/** SystemVerilog 语法落在 `.v` 后缀里时的判定（2026-12-08 真机：`input logic` 被 Verilog-2005
 *  frontend 读成 `unexpected TOK_ID`，`read_verilog` 不带 `-sv` 就整颗编译不了）。扩展名 `.sv/.svh`
 *  无条件走 `-sv`；`.v` 按内容认 SV 关键字（注释先剥掉，避免注释里的词误开）。关键字表只收
 *  「一旦出现就说明不是 Verilog-2005」的那几种——`bit`/`byte` 之类也收，误开 `-sv` 对普通
 *  Verilog 是向后兼容的，漏开才是硬错。 */
export function isSystemVerilogSource(name: string, content: string): boolean {
  if (/\.(sv|svh)$/i.test(name)) return true;
  const code = content
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  return /(^|[^\w$])(logic|always_comb|always_ff|always_latch|interface|package|typedef|struct|union|enum|bit|byte|shortint|longint|assert|property|sequence|covergroup|class|rand|constraint)([^\w$]|$)/.test(code);
}

/** Yosys 认的是带反引号的 timescale 指令；真机 `D:\VV1\microcomputer\microcpu.v`
 *  第 3 行漏了反引号，写成裸 `timescale 1ns / 1ps`，被 frontend 当成普通标识符，
 *  报 `unexpected TOK_ID`。综合不消费时间精度；这里按行抹掉（反引号可选），
 *  保留行号与字符偏移，报错仍指向用户源文件的原始行，不把整行删掉导致行号错位。 */
function stripTimescaleDirective(content: string): string {
  return content.replace(/^[ \t]*`?timescale\b[ \t]+\d[^\n]*/gm, (line) => ' '.repeat(line.length));
}

function buildCompileInputs(
  files: { name: string; content: string }[],
  topModule: string | undefined,
  synthesis: SynthesisOptions | undefined,
): CompileInputs {
  // E7：注入面收口先于一切拼装（main/worker 两路同一颗主人——⛔ 只堵一条）。
  if (topModule !== undefined && !TOP_MODULE_IDENT.test(topModule)) {
    throw new YosysCompileError(
      `compile.topModule「${topModule}」不是合法 Verilog 标识符，已拒绝（自由文本直拼 yosys 脚本＝注入面）`,
      '');
  }
  const workerFiles: { path: string; content: string }[] = [];
  const filePaths: string[] = [];
  const svFlags: boolean[] = [];
  const srcFileMap: Record<string, string> = {};
  for (let i = 0; i < files.length; i++) {
    const fp = `/input_${i}.v`;
    // UTF-8 BOM 会让 yosys-wasm 的 read_verilog 直接抛 emscripten 异常
    // （「Exception catching is disabled, this exception cannot be caught」），
    // 整个编译连一条人话错误都拿不到。Windows 记事本/VSCode 存出来的 .v 常带 BOM，
    // 所以在进综合器之前就剥掉；CRLF 一并归一成 LF。
    const content = stripTimescaleDirective(stripBom(files[i].content));
    workerFiles.push({ path: fp, content });
    filePaths.push(fp);
    svFlags.push(isSystemVerilogSource(files[i].name, content));
    srcFileMap[fp] = files[i].name;
  }

  const scriptFile = '/script.ys';
  const jsonFile = '/output.json';
  const netlistFile = '/output_netlist.v';

  // 预检（必须在 callMain 之前）：门级网表常例化一些**没有声明**的单元（`dff d0(...)` 这类
  // UDP / 库单元）。yosys 对它的报错是 C++ 异常，而这份 wasm 构建关了异常捕获 ⇒ 直接 abort，
  // 用户只能看到 "Exception catching is disabled..."（实测 test_counter.v）。
  // 这里用本仓自己的解析器把名字点出来，走既有的 MissingModulesError →「导入源文件 / 绑定」弹窗。
  {
    const declared = new Set<string>();
    for (const f of files) {
      for (const m of parseVerilogModules(f.content)) declared.add(m);
      // UDP 声明（primitive dff(...); endprimitive）也算"有定义"，别误报
      for (const p of f.content.matchAll(/^\s*primitive\s+(\w+)/gm)) declared.add(p[1]);
    }
    const missingUnits = new Set<string>();
    for (const f of files) {
      for (const inst of parseInstantiations(f.content)) {
        if (!declared.has(inst.moduleName)) missingUnits.add(inst.moduleName);
      }
    }
    if (missingUnits.size > 0) throw new MissingModulesError([...missingUnits], '');
  }

  // Build Yosys script。**两套流程**（R116 卷十八裁决）：
  // · 旧流（默认）：proc/opt/fsm/opt/memory/opt/techmap/opt —— 高层算术被裸 techmap 打散成门阵，
  //   signed/fillx/words 不出现在产物里；但与本仓 InputPanel/parity/IO 全链路兼容（全量 63 格的历史基线）。
  // · 官方流（EXPERIMENTAL_FLOW=true，对齐 yosys2digitaljs prepare_yosys_script）：memory -nomap 保
  //   $mem_v2（→ Memory words/offset）、wreduce -memx、不跑 techmap —— 高层器件（Multiplication.signed、
  //   Memory.words）真实进产物（r116 实验闸门已实证）；**已知缺口**：异宽操作数（count+1 → in2:1）
  //   触发 InputPanel 驱动链 setInput 位宽错（r42/r50/r85 红的根因）、同步读 mem 被降级成 FF 海。
  //   缺口清单与修复排期见账本卷十八；修复完才允许把默认切到官方流。
  const readCmds = filePaths.map((fp, i) => `read_verilog ${svFlags[i] ? '-sv ' : ''}${fp}`).join('\n');
  const hierarchyCmd = topModule
    ? `hierarchy -top ${topModule}`
    : 'hierarchy -auto-top';
  // ⑧-1 接线（用户裁决：假功能⛔ 删、要接进拼装处；布尔只许映射固定字面量）：
  // · `noOpt` ⇒ 旧流四颗 `opt` 全换固定字面量 `opt_clean`（上游 yosys2digitaljs 对 optimize:false 的同款映射）
  // · `yosysOptions` ⇒ 白名单折成 argv（只收 -D define），拼在脚本文件**前面**——callMain 走数组、不经 shell
  const optPass = synthesis?.noOpt ? 'opt_clean' : 'opt';
  const synOpts = parseYosysOptions(synthesis?.yosysOptions);
  // 实验开关（编译期常量）：官方流研究/联调用；false = 旧流（与全量闸门基线一致）
  const EXPERIMENTAL_FLOW = false;
  const script = EXPERIMENTAL_FLOW
    ? [
        'design -reset',
        readCmds,
        'setattr -mod -unset top',
        hierarchyCmd,
        'proc',
        'opt_clean',
        'fsm',
        'memory -nomap',
        'wreduce -memx',
        'opt_clean',
        'write_json ' + jsonFile,
        'write_verilog ' + netlistFile,
      ].join('\n')
    : [
        'design -reset',
        readCmds,
        hierarchyCmd,
        'proc',
        optPass,
        'fsm',
        optPass,
        'memory',
        optPass,
        'techmap',
        optPass,
        'write_json ' + jsonFile,
        'write_verilog ' + netlistFile,
      ].join('\n');
  return { workerFiles, filePaths, srcFileMap, argv: synOpts.argv, script, scriptFile, jsonFile, netlistFile, synOptsRejected: synOpts.rejected };
}

/** 日志塑形（主线程/worker 两路同一份判词——⛔ 两路各判一套走形）：先点缺模块名，再挑 ERROR 行。 */
function throwFromLog(fullLog: string, fallback: string): never {
  const missing = parseMissingModules(fullLog);
  if (missing.length > 0) throw new MissingModulesError(missing, fullLog);
  const errorLine = fullLog.split('\n').filter((line) => /\bERROR:/.test(line)).at(-1);
  throw new YosysCompileError(errorLine || fallback, fullLog);
}

/** 主线程路（worker 不可用的环境＝兜底在案——node 单测/老 webview；与 worker 路共享输入与塑形）。 */
async function compileVerilogOnMainThread(
  files: { name: string; content: string }[],
  topModule?: string,
  synthesis?: SynthesisOptions
): Promise<CompileResult> {
  const inputs = buildCompileInputs(files, topModule, synthesis);
  const { workerFiles, filePaths, srcFileMap, scriptFile, jsonFile, netlistFile } = inputs;

  let mod = await initYosys();
  // 同等一次初始化的另一轮编译可能已使该实例异常退出。
  while (mod !== yosysModule) mod = await initYosys();
  const FS = mod.FS;
  const logLines = yosysLogs.get(mod)!;
  logLines.length = 0;

  // Write all files to the virtual filesystem
  for (const f of workerFiles) FS.writeFile(f.path, f.content);
  FS.writeFile(scriptFile, inputs.script);

  // Run Yosys
  try {
    mod.callMain([...inputs.argv, scriptFile]);
  } catch (err: any) {
    yosysModule = null;
    initPromise = null;
    throwFromLog(logLines.join('\n'), 'Yosys compilation failed: ' + (err?.message || String(err)));
  }

  const fullLog = logLines.join('\n');

  // Check if output JSON was created
  let jsonStr: string;
  try {
    jsonStr = FS.readFile(jsonFile, { encoding: 'utf8' }) as string;
  } catch {
    // No output JSON — parse the log for missing modules（判词＝throwFromLog 同一颗）
    throwFromLog(fullLog, 'Yosys compilation failed. No output produced.');
  }

  // Synthesized netlist is a bonus artifact — never fail the compile over it
  let netlistVerilog: string | null = null;
  try {
    netlistVerilog = FS.readFile(netlistFile, { encoding: 'utf8' }) as string;
  } catch { /* write_verilog unavailable in this yosys build */ }

  // Cleanup temp files
  try {
    for (const fp of filePaths) { FS.unlink(fp); }
    FS.unlink(scriptFile);
    FS.unlink(jsonFile);
    FS.unlink(netlistFile);
  } catch { /* best-effort：失败不阻断主流程 */ }

  return shapeCompileOutputs({ jsonStr, netlistVerilog, fullLog, srcFileMap, synOptsRejected: inputs.synOptsRejected });
}

/** 产物塑形（主线程/worker 两路同一份——JSON 之后的全部判词与转换只有这一个家，⛔ 两路各塑一套走形）。 */
function shapeCompileOutputs(args: { jsonStr: string; netlistVerilog: string | null; fullLog: string; srcFileMap: Record<string, string>; synOptsRejected: string[] }): CompileResult {
  const { jsonStr, netlistVerilog, fullLog, srcFileMap, synOptsRejected } = args;
  try {
    const yosysOutput = JSON.parse(jsonStr);
    if (!yosysOutput.modules || Object.keys(yosysOutput.modules).length === 0) {
      throw new YosysCompileError('No modules found in the Verilog source. Check the syntax.', fullLog);
    }

    normalizeStdDffCells(yosysOutput);

    // 多驱动冲突分级（用户裁决）：能命名且能安全摘掉多余驱动 ⇒ 照常出图并把冲突
    // 报成告警；摘不动（驱动挂在顶层端口上）或连 net 名都拿不到 ⇒ 直接拒编译，
    // 说清原因，不再甩一句 yosys2digitaljs 的内部异常。
    const netConflicts = findNetConflicts(yosysOutput);
    let conflictsReported: NetConflict[] = [];
    if (netConflicts.length) {
      const unnamed = netConflicts.filter((c) => !c.net);
      const stripped = unnamed.length ? 0 : stripExtraDrivers(yosysOutput);
      // 复跑一遍：摘完之后还有冲突（例如多余驱动落在摘不掉的 input 端口上）就拒
      const remain = stripped ? findNetConflicts(yosysOutput) : netConflicts;
      const portInvolved = remain.some((c) => c.drivers.some((d) => d.startsWith(PORT_DRIVER_PREFIX)));
      if (remain.length) {
        const why = unnamed.length
          ? `有 ${unnamed.length} 处冲突位连 net 名都没有 —— 手工门级网表的典型特征`
          : portInvolved
            ? '多余驱动挂在顶层输入端口上（多个端口并到同一根线），端口摘不掉'
            : '多余驱动与其它正常位混在同一端口上，摘不掉';
        throw new YosysCompileError(conflictText(netConflicts, why), fullLog);
      }
      conflictsReported = netConflicts;
    }

    // 缺模块时 yosys 不带 `-check`，会把没定义的模块当黑盒留下；转成 digitaljs 时
    // 炸的是 `Invalid cell type: <模块名>` —— 一句实现细节话术，用户看不出「少一个
    // 源文件」，更不会知道去点「绑定」。这里翻成 MissingModulesError，走既有的绑定弹窗。
    let digitaljsCircuit: ReturnType<typeof yosys2digitaljs>;
    try {
      digitaljsCircuit = yosys2digitaljs(yosysOutput, { propagation: 1 });
    } catch (e) {
      // 摘掉多余驱动后仍然转不动（实测：真多驱动网表会踩到 yosys2digitaljs 的
      // assert）—— 不要甩一句 Assertion failed，把冲突清单原样报出去；
      // 同时把上游那句原文带上：没有它，"为什么摘了还转不动"就永远只能靠猜。
      if (netConflicts.length) throw new YosysCompileError(
        conflictText(netConflicts, `且摘除多余驱动后仍无法转换（上游报：${String((e as any)?.message || e).slice(0, 140)}）`),
        fullLog);
      const m = String((e as Error)?.message || e).match(/^Invalid cell type: (\S+)$/);
      const name = m?.[1];
      if (name && !yosysOutput.modules[name]) throw new MissingModulesError([name], fullLog);
      throw e;
    }
    io_ui(digitaljsCircuit);
    // 无名连线补自动名（必须在 io_ui 之后、渲染之前；见函数注释）
    assignAutoNetNames(digitaljsCircuit);
    normalizeIoLabels(digitaljsCircuit);
    renameAutoCells(digitaljsCircuit);
    return { circuitJson: digitaljsCircuit, yosysLog: fullLog, netlistVerilog, yosysJson: yosysOutput, srcFileMap, netConflicts: conflictsReported, yosysOptionsIgnored: synOptsRejected };
  } catch (error) {
    if (error instanceof MissingModulesError || error instanceof YosysCompileError) throw error;
    throw new YosysCompileError(
      `Circuit conversion failed: ${String((error as Error)?.message || error)}`,
      fullLog, { cause: error });
  }
}

/** worker 路（默认——yosys 在主线程外跑：主线程始终可交互＋**真取消**〔terminate＝没有半份产物〕；
 *  日志逐行流出〔onLogLine——进度面的真身〕；输入与塑形与主线程路共享同一颗主人）。 */
async function compileVerilogViaWorker(
  files: { name: string; content: string }[],
  topModule?: string,
  synthesis?: SynthesisOptions,
  onLogLine?: (line: string) => void,
): Promise<CompileResult> {
  const inputs = buildCompileInputs(files, topModule, synthesis);
  const handle = startWorkerCompile({
    argv: inputs.argv, script: inputs.script, scriptFile: inputs.scriptFile,
    jsonFile: inputs.jsonFile, netlistFile: inputs.netlistFile, files: inputs.workerFiles,
  }, onLogLine, synthesis?.timeoutMs);
  let out: Awaited<typeof handle.done>;
  try {
    out = await handle.done;
  } catch (e) {
    if (e instanceof CompileCancelled) throw e;            // 取消＝原样上传（调用方按型分脸 ⛔ 当失败报）
    if (e instanceof CompileTimeout) throw e;              // CO-H1：TIMEOUT＝原样上传（⛔ 折成取消/失败——上屏说实话）
    if (e instanceof WorkerLoadError) throw e;             // E9：装载失败原样上传（⛔ 折成超时判词——根本没起≠挂死）
    if (e instanceof WorkerCompileFailure) throwFromLog(e.log, e.message);   // 判词同一颗
    throw e;
  }
  if (out.jsonStr === null) throwFromLog(out.log, 'Yosys compilation failed. No output produced.');
  return shapeCompileOutputs({ jsonStr: out.jsonStr, netlistVerilog: out.netlistVerilog, fullLog: out.log, srcFileMap: inputs.srcFileMap, synOptsRejected: inputs.synOptsRejected });
}



/**
 * Parse Yosys error output to extract missing module names.
 */
function parseMissingModules(yosysLog: string): string[] {
  const missing = new Set<string>();
  const patterns = [
    /Module `([^`]+)` referenced in module/g,
    /Can't find module `([^`]+)`/gi,
    /Module `([^`]+)` not found/gi,
    /unknown module `([^`]+)`/gi,
  ];

  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(yosysLog)) !== null) {
      missing.add(match[1]);
    }
  }

  return Array.from(missing);
}

/**
 * Compile a single file (backward-compatible convenience wrapper).
 */
export async function compileSingleFile(verilogCode: string): Promise<CompileResult> {
  return compileVerilog([{ name: 'input.v', content: verilogCode }]);
}

/**
 * Build a standalone, renderable + interactive circuit JSON for a sub-module at
 * `path` (e.g. ['half_adder'] or ['cpu','alu']) from the compiled top-level JSON.
 *
 * yosys2digitaljs keeps each instantiated module's body in `subcircuits[name]`
 * with raw Input/Output port cells (io_ui only ran on the top module). Here we
 * clone that body, run io_ui on it (Input→Button, Output→Lamp so it's clickable
 * and self-runs like the top view), and rename auto cells for readable labels.
 * Returns null if any path segment is missing. Empty path returns the top JSON
 * unchanged. Always re-derives from the root so re-drilling is idempotent.
 */
export function buildViewJson(
  circuitJson: Record<string, unknown> | null | undefined,
  path: string[],
): Record<string, unknown> | null {
  if (!circuitJson) return null;
  if (path.length === 0) return circuitJson;
  let cur: any = circuitJson;
  for (const name of path) {
    const sub = cur?.subcircuits?.[name];
    if (!sub || !sub.devices) return null;
    cur = {
      devices: structuredClone(sub.devices),
      connectors: structuredClone(sub.connectors ?? []),
      // UI-104：yosys2digitaljs 把全部子模块放在**根级平表**；每层钻取都继承根表，
      // 不能取 `sub.subcircuits`（模块体通常没有这张字段 ⇒ 二级以下全变不可钻）。
      subcircuits: structuredClone((circuitJson as any).subcircuits ?? {}),
    };
    try { io_ui(cur); } catch { /* keep raw Input/Output if io_ui rejects */ }
    try { normalizeIoLabels(cur); } catch { /* labels optional */ }
    try { renameAutoCells(cur); } catch { /* labels optional */ }
  }
  return cur as Record<string, unknown>;
}