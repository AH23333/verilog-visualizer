/// <reference lib="webworker" />
/**
 * yosys 综合的 Web Worker 半壳（编译 worker 化·真取消）：主线程把「脚本＋文件＋argv＋资源 URL」
 * 递进来，这里只做四件事——装载 yosys.browser.js、初始化模块、写文件跑 callMain、产物与日志递回去。
 *  ⛔ 在这里做错误塑形（parseMissingModules／冲突族／yosys2digitaljs 全在主线程单家——
 *  主线程拿原始日志与原始产物自己判，两壳同一份判词）。
 * 取消＝主线程 terminate()：WASM 当场死，产物根本没机会出门（⛔ 半份网表）；FS 全在 worker
 * 内存里，盘上半残不存在。日志经 print/printErr **逐行流出**（进度面的真身——yosys 的阶段行）。
 * 模块复用（worker 常驻）：模块级 currentId/logLines 随每次请求换拍——旧请求 id 不回漏。
 */
interface CompileRequest {
  id: number;
  argv: string[];
  script: string;
  scriptFile: string;
  jsonFile: string;
  netlistFile: string;
  files: { path: string; content: string }[];
  /** yosys.browser.js 的绝对 URL（主线程按 document.baseURI 解好——worker 里没有 <base> 可用） */
  yosysScriptUrl: string;
  /** yosys.wasm 的目录绝对 URL（locateFile 前缀——同上） */
  yosysBaseUrl: string;
}
type WorkerOut =
  | { type: 'log'; id: number; line: string }
  | { type: 'done'; id: number; log: string; jsonStr: string | null; netlistVerilog: string | null; error: string | null };

declare function importScripts(...urls: string[]): void;

interface EmscriptenModule {
  FS: {
    writeFile(path: string, data: string): void;
    readFile(path: string, opts: { encoding: string }): string;
    unlink(path: string): void;
  };
  callMain(argv: string[]): void;
}
interface YosysFactory {
  (opts: { noInitialRun: boolean; print: (m: string) => void; printErr: (m: string) => void; locateFile: (p: string) => string }): Promise<EmscriptenModule>;
}

const workerScope = self as unknown as { onmessage: ((ev: MessageEvent<CompileRequest>) => void) | null; postMessage(m: WorkerOut): void; Yosys?: YosysFactory };

let mod: EmscriptenModule | null = null;
let currentId = -1;
let logLines: string[] = [];

workerScope.onmessage = async (ev: MessageEvent<CompileRequest>): Promise<void> => {
  const req = ev.data;
  const post = (m: WorkerOut): void => workerScope.postMessage(m);
  currentId = req.id;
  logLines = [];
  try {
    if (!mod) {
      importScripts(req.yosysScriptUrl);
      const factory = workerScope.Yosys;
      if (typeof factory !== 'function') throw new Error('yosys.browser.js 已载入但 Yosys 全局没装上（构建残缺？）');
      mod = await factory({
        noInitialRun: true,
        print: (line: string) => { logLines.push(line); post({ type: 'log', id: currentId, line }); },
        printErr: (line: string) => { logLines.push(line); post({ type: 'log', id: currentId, line }); },
        locateFile: (p: string) => req.yosysBaseUrl + p,
      });
      if (!mod.FS) throw new Error('Yosys FS not available');
    }
    for (const f of req.files) mod.FS.writeFile(f.path, f.content);
    mod.FS.writeFile(req.scriptFile, req.script);
    mod.callMain([...req.argv, req.scriptFile]);
    let jsonStr: string | null = null;
    let netlistVerilog: string | null = null;
    try { jsonStr = mod.FS.readFile(req.jsonFile, { encoding: 'utf8' }); } catch { /* 主线程拿日志自己判 */ }
    try { netlistVerilog = mod.FS.readFile(req.netlistFile, { encoding: 'utf8' }); } catch { /* 网表是彩头——读不到不挡 */ }
    // 临时文件照主线程同款清掉（模块复用＝FS 复用，⛔ 留下一轮的残渣）
    try {
      for (const f of req.files) mod.FS.unlink(f.path);
      mod.FS.unlink(req.scriptFile);
      mod.FS.unlink(req.jsonFile);
      mod.FS.unlink(req.netlistFile);
    } catch { /* 清理失败不挡结果 */ }
    post({ type: 'done', id: req.id, log: logLines.join('\n'), jsonStr, netlistVerilog, error: null });
  } catch (err) {
    // callMain abort 后模块状态未可知——主线程收到 error 后 terminate＋下次重开新 worker
    // （⇔ 旧「aborted instance 重建」语义的 worker 版）。
    post({ type: 'done', id: req.id, log: logLines.join('\n'), jsonStr: null, netlistVerilog: null, error: String((err as Error)?.message || err) });
  }
};
