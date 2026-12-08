// 编译管线 hook —— useCompilePipeline 的宿主推送版（片 5「全面原生」后的电路视图残体）。
//
// 与旧管线的差别：
//  · 文件闭包不再从 fileStore 解析依赖 —— 宿主推送的 compile 单里 `files` 就是全量闭包
//    （extension/src/compilePanel.ts 已算好），topModule 也由宿主定根；
//  · 结果不再写回 fileStore，而是留在本 hook 状态里直接喂 <Canvas>；
//  · 问题/日志留在状态中供桌面显示，同时经 host 发布到 VS Code workbench；
//  · MissingModulesError 不再弹对话框：每个缺失模块转成一条 error Problem，
//    引导用户在工作区补源文件（保存后由宿主 autoRecompile 重推）。
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  compileVerilog, MissingModulesError, YosysCompileError, validateModuleInterfaces,
} from '../lib/verilog';
import { userErrorInline } from '../app/userError';
import { ensureDigitalJS } from '../lib/globals';
import {
  cancelCurrentCompile, compileInFlight, compileWorkerAvailable, CompileBusy,
} from '../lib/verilogWorkerClient';
import { hostFire, getHost, type ProblemItem } from '../lib/host/host';
import { bridgeCompileLogSnapshot } from '../lib/host/desktop';
import { publishCompileLive } from '../app/outputChannels';   // 用户反馈⑤：编译日志直播进底面板 Output tab（画布抽屉原样——standalone 页唯一日志脸）
import { t } from '../i18n';   // S2-7：诊断 message 进面板＝可见面

/** 宿主推送的编译单（extension/src/compilePanel.ts CompileJob 的形状） */
export interface CompileJob {
  files: { name: string; content: string }[];
  topModule: string;
  entryName: string;
  /** R152：宿主侧绑定解析失败清单（未录入 / 解不到 / `.djs` 转换失败）——有则编译拦下 */
  bindingErrors?: string[];
  /** 诊断锚点：与 bindingErrors 逐条平行的行号落点（缺失绑定的部件在宿主源文件里的 1-based 行）。
   *  用户裁决（2026-10-17）：BUG 报错要锚在出错的部件所在行，⛔ 全部糊到入口文件第 1 行。 */
  bindingAnchors?: Array<{ file: string; line: number | null }>;
}

export function useHostCompile() {
  const [compiling, setCompiling] = useState(false);
  const [circuitJson, setCircuitJson] = useState<Record<string, unknown> | null>(null);
  const [srcFileMap, setSrcFileMap] = useState<Record<string, string>>({});
  const [netlistVerilog, setNetlistVerilog] = useState<string | null>(null);
  const [problems, setProblems] = useState<ProblemItem[]>([]);
  const [yosysLog, setYosysLog] = useState('');
  // R202 束2：诊断区这份 yosysLog/problems 是**上次会话的留档**（起手从桌面宿主 .vv/logs 还原），
  // ⛔ 本轮编译——CanvasApp 靠这颗旗上那句「上次会话」诚实标注；编译一开跑就翻 false。
  const [restored, setRestored] = useState(false);
  // 乱序防护：yosys 是单例主线程跑的，但连点两次编译（宿主 autoRecompile + 手动）时
  // 旧的那份慢返回不许盖掉新的结果 —— 只认最后一次发起。
  const seqRef = useRef(0);

  // ---- R202 束2（#159 后半）：起手还原上次会话的编译留档 ----
  // 桌面壳此前屏幕诊断区是编译日志唯一副本（关窗就没）；现在宿主落了 .vv/logs，起手拉回来
  // 灌进诊断区。三条边界：①⛔ hostFire 回写——还原再进留档＝滚雪球；②没留过（两档都缺＝
  // archivedAt:null，扩展壳空快照同形）＝安静走开；③编译已开跑（seqRef≠0）＝留档过期，别盖新单。
  // 桥不在（浏览器宿主）＝rpc reject，catch 安静。
  useEffect(() => {
    let alive = true;
    bridgeCompileLogSnapshot().then((snap) => {
      if (!alive || seqRef.current !== 0) return;
      if (snap.archivedAt === null && !snap.log) return;
      const archived: ProblemItem[] = [];
      for (const raw of snap.problems) {
        if (!raw || typeof raw !== 'object') continue;
        const it = raw as { fileName?: unknown; line?: unknown; message?: unknown; severity?: unknown };
        if (typeof it.fileName !== 'string' || typeof it.message !== 'string') continue;
        archived.push({
          fileName: it.fileName,
          line: typeof it.line === 'number' ? it.line : null,
          message: it.message,
          severity: it.severity === 'warning' ? 'warning' as const : 'error' as const,
        });
      }
      setProblems(archived);
      setYosysLog(snap.log);
      setRestored(true);
    }).catch(() => { /* 桥不在／宿主太老＝没有留档可还原，安静 */ });
    return () => { alive = false; };
  }, []);

  const compile = useCallback(async (request: CompileJob | (() => Promise<CompileJob>), fallbackTopModule?: string, sourceName = 'circuit') => {
    // r19 E10 后半（预检）：worker 里已有在飞编译 ⇒ 零状态变动让路——⛔ 先拨 seqRef 作废在飞枪的
    // 世代（19 号档病理：autoRecompile 的 push 在手动编译的 recompute 窗内落进来，旧形 ++seq ⇒
    // 在飞枪结果被世代闸丢弃 ⇒ startWorkerCompile 抛 CompileBusy ⇒ catch 清台假失败脸＝两枪全输）。
    // 在飞枪保持权威，本拍安静收场（预检先于一切状态变动，含 ++seqRef）。
    if (compileInFlight()) return;
    const mySeq = ++seqRef.current;
    let entryName = typeof request === 'function' ? sourceName : request.entryName;
    // R497（wb38 B-1）：这里**有意不清** circuitJson——编译进行中画布保留上一份电路（防闪烁：
    // 大工程真机可达数秒，半空窗比旧图更误导），新图就绪即换、失败/拦下结算才清台（R160 口径，
    // 见下）。取消（cancelCompile）同口径保留。编译状态因此明标「画布暂显上一份电路」。
    setCompiling(true);
    setProblems([]);
    setRestored(false);
    setYosysLog(`${t('正在编译…')} ${entryName}\n`);

    try {
      const job = typeof request === 'function' ? await request() : request;
      if (mySeq !== seqRef.current) return;
      entryName = job.entryName;
      const fileList = job.files.map((f) => ({ name: f.name, content: f.content }));
      const topModule = job.topModule || fallbackTopModule || undefined;
      setYosysLog(`Compiling '${topModule || entryName}' with ${fileList.length} file(s)...\n`);

      // R152 绑定权威：宿主侧绑定解析失败（未录入 / 解不到 / `.djs` 转换失败）⇒ 直接拦下、发 Problems，
      // 不再走接口预检（否则同一缺失模块会二次报"未定义"）。这是"配置里没有就不能编译"的编译侧落点。
      const bindingErrors = job.bindingErrors || [];
      if (bindingErrors.length > 0) {
        const anchors = job.bindingAnchors || [];
        const parsed: ProblemItem[] = bindingErrors.map((message, i) => ({
          fileName: anchors[i]?.file || entryName,
          line: anchors[i]?.line ?? null,
          message: userErrorInline(message, 'problem'),
          severity: 'error' as const,
        }));
        setProblems(parsed);
        hostFire('Failed to publish problems', (h) => h.publishProblems(parsed));
        setYosysLog((prev) => prev + '\n' + bindingErrors.map((m) => `[Error] ${m}`).join('\n') + '\n');
        // R160（批1问题N）：编译拦下＝画布⛔ 再挂上一轮的旧图（真机实锤：broken.v 报错，
        //   画布仍显 top.v 的电路＝"这破图是 broken.v 的？"误导）。与 catch 支同形清台。
        //   R497（wb38 B-1）口径钉死：清台只发生在失败/拦下**结算**这一刻——进行中与取消保留旧图
        //   （防闪烁，见 compile 开头「有意不清」注）。两者别混。
        setCircuitJson(null); setSrcFileMap({}); setNetlistVerilog(null);
        setCompiling(false);
        return;
      }

      // 接口预检（与旧 useCompilePipeline 同形同话术）：行号用 validator 的结构化字段，
      // 给不出行的文件级错误就明确不跳（ProblemItem.line=null）。
      const validationErrors = validateModuleInterfaces(fileList);
      if (validationErrors.length > 0) {
        let log = '========== Module Interface Validation Errors ==========\n\n';
        for (const err of validationErrors) {
          log += `[Error] ${err.message}\n  File: ${err.fileName}\n`;
          if (err.instanceName) log += `  Instance: ${err.instanceName}\n`;
          log += `  Module: ${err.moduleName}\n  Detail: ${err.detail}\n\n`;
        }
        log += `Total: ${validationErrors.length} error(s).\n========================================================\n`;
        const parsed: ProblemItem[] = validationErrors.map((err) => ({
          fileName: err.fileName,
          line: err.line,
          message: err.message,
          severity: 'error' as const,
        }));
        setProblems(parsed);
        hostFire('Failed to publish problems', (h) => h.publishProblems(parsed));
        setYosysLog((prev) => prev + '\n' + log);
        hostFire('Failed to append output', (h) => h.appendOutput(log));
        setCircuitJson(null); setSrcFileMap({}); setNetlistVerilog(null);   // R160 问题N：同上，拦下即清台
        setCompiling(false);
        return;
      }

      // ⑧-1：合成选项**现拉**宿主折叠配置（两壳同一条 getConfig 通路；⛔ 拿开机那份 cfgRef 旧快照
      // 当"用户没改"——与上面顶层名那颗同一口径）。拉不到＝⛔ 选项＝今天的默认行为。
      const hostCfg = await getHost().then((h) => h.getConfig()).catch(() => null);
      if (mySeq !== seqRef.current) return;
      const synthesis = hostCfg?.compile;

      const result = await compileVerilog(fileList, topModule, synthesis, {
        // worker 化：日志**逐行流出**（yosys 阶段行＝进度面的真身——主线程路兜底时不流，
        //  结尾整倒照旧〔见下〕，两路不重复上屏）。
        onLogLine: (line) => setYosysLog((prev) => prev + line + '\n'),
      });
      if (mySeq !== seqRef.current) return;
      // R367／#202：digitaljs 全局的缝——编译已成功、JSON 还没交给画布。为什么钉这里
      // ⛔ Canvas 的 effect：circuitJson 的唯一生产者就是本 hook（Canvas 是它独一份的
      // 消费者），在这拦住＝挂图时 window.digitaljs 必在场上；且 Canvas 那颗是同步
      // effect，改成 await 得另引「await 中途 circuitJson 换代」的清台竞态。失败落下面
      // 的 catch＝Problems/日志拿到一句 why，与编译失败同一张诚实报错面。
      await ensureDigitalJS();
      if (mySeq !== seqRef.current) return;
      setCircuitJson(result.circuitJson);
      setSrcFileMap(result.srcFileMap ?? {});
      setNetlistVerilog(result.netlistVerilog);
      // worker 路＝日志已逐行流完（⛔ 结尾再整倒一遍＝双份）；主线程兜底路＝结尾整倒照旧。
      if (!compileWorkerAvailable()) setYosysLog((prev) => prev + '\n' + result.yosysLog);
      // ⑧-1：`compile.yosysOptions` 白名单外的 token＝被丢弃的输入，⛔ 静默——进诊断日志上屏
      if (result.yosysOptionsIgnored.length) {
        setYosysLog((prev) => prev + '\n' + t('[yosysOptions] 只接受 -D 名[=值] 定义，已忽略：{list}', { list: result.yosysOptionsIgnored.join('  ') }) + '\n');
      }
      hostFire('Failed to append output', (h) => h.appendOutput(result.yosysLog));
      // 2026-12-08 真机：AI 编到 `microcomputer/microcomputer/microcpu.v` 的空壳
      // （module 只有注释掉的端口）⇒ yosys 成功、modules 非空、画布一片空白，用户只看到
      // “编译成功但什么都没有”。器件数为 0 ＝ 这颗顶层没有任何可画的东西，必须留一条
      // 可见诊断（不是 error，编译本身没失败；但足以解释空图）。
      const deviceCount = Object.keys((result.circuitJson as { devices?: Record<string, unknown> }).devices ?? {}).length;
      const emptyProblems: ProblemItem[] = deviceCount === 0
        ? [{
            fileName: entryName, line: null, severity: 'warning' as const,
            message: t('编译完成但电路为空：顶层 {top} 没有任何器件或端口。常见原因：编到了同名嵌套的空壳文件（如 a/a/x.v），或源码只有空模块。请核对入口 {entry}。', { top: topModule || entryName, entry: entryName }),
          }]
        : [];
      if (result.netConflicts?.length) {
        // 多驱动冲突：已剥掉多余驱动照常出图，但必须说出来（行号给不出就 null）
        const parsed: ProblemItem[] = result.netConflicts.map((c) => ({
          fileName: c.module, line: null, severity: 'warning' as const,
          message: t('net「{net}」有 {count} 个驱动（{list}），已保留 {keep}，其余驱动未画入', { net: String(c.net ?? ''), count: c.drivers.length, list: c.drivers.join(' + '), keep: String(c.drivers[0] ?? '') }),
        }));
        setProblems([...parsed, ...emptyProblems]);
        hostFire('Failed to publish problems', (h) => h.publishProblems([...parsed, ...emptyProblems]));
      } else {
        setProblems(emptyProblems);
        // R160（批1问题K）：⛔ 只清本地 state——上送空清单才会踢宿主 diag().clear()，
        //   否则上一轮编译的错误永远挂在 Problems（真机实锤：画布已出新图，面板仍挂旧错）。
        hostFire('Failed to publish problems', (h) => h.publishProblems(emptyProblems));
      }
      setCompiling(false);
    } catch (err: any) {
      if (mySeq !== seqRef.current) return;
      // r19 E10 后半（残余交错兜底）：预检窗后仍有极窄窗——我这枪最新却抢不到 worker ⇒ 枪在
      // **已被作废的旧世代**手里（它跑完结果也进世代闸＝白跑，留着＝compiling 永挂＋丢最后一改）。
      // ⇒ 真杀旧枪（cancelCurrentCompile＝terminate，没有半份产物）后本枪重进成最新世代——
      // 「最新世代真赢」。⛔ 折成假失败脸（清台＋Problems＝19 号档病理正身）。
      if (err instanceof CompileBusy) {
        cancelCurrentCompile();
        void compile(request, fallbackTopModule, sourceName);
        return;
      }
      const message = [String(err?.message || err || t('编译失败')), err?.hint ? String(err.hint) : ''].filter(Boolean).join(' — ');
      const log = (err instanceof MissingModulesError || err instanceof YosysCompileError ? err.yosysLog : '') || message;
      const parsed: ProblemItem[] = err instanceof MissingModulesError
        ? err.missingModules.map((m) => ({
            fileName: entryName, line: null, severity: 'error' as const,
            message: t('缺少子模块 {name}：在工作区补一个定义它的 .v 再保存', { name: m }),
          }))
        : [{
            fileName: entryName, line: null, severity: 'error' as const,
            message,
          }];
      setProblems(parsed);
      hostFire('Failed to publish problems', (h) => h.publishProblems(parsed));
      // E8（19 号档·双日志）：worker 路日志已逐行流过（onLogLine＝进度面真身），catch 再整倒
      // err.yosysLog＝同一份日志上屏两遍；主线程兜底路没流过＝整倒照旧。与成功路那颗
      // `!compileWorkerAvailable` 闸同一颗口径。宿主 Output 通道（appendOutput）两路
      // 都拿全量——流式只进本地面板，宿主侧成功/失败各只发这一枪。
      setYosysLog((prev) => prev + '\n' + (compileWorkerAvailable() ? message : log));
      hostFire('Failed to append output', (h) => h.appendOutput(log));
      setCircuitJson(null);
      setSrcFileMap({});
      setNetlistVerilog(null);
      setCompiling(false);
    }
  }, []);

  // 用户反馈⑤（2026-11-16）：(yosysLog, compiling) 全文发布进编译直播通道（模块台账——
  // BottomPanel 关面板期间不丢流；Output tab 编译路流式直播，档案让位规则在面板那侧）。
  useEffect(() => { publishCompileLive(yosysLog, compiling); }, [yosysLog, compiling]);

  // R382／#202：编译收口的窗口内信号——同窗的壳底面板（BottomPanel）听这一枪去重读宿主留档。
  // 为什么收在 effect 一颗主人：compile 的四条结算路（成功／异常 catch／绑定拦下／接口预检拦下）
  // 都以「setProblems＋setCompiling(false)」同批收口，compiling 翻 false 那一拍 problems 已是本轮
  // 最终清单——detail.problems 就是那颗数（面板拿它只当信号载荷，真值以 .vv/logs 档为准）。
  // ⛔ 跨窗：这只发在本窗 window 上（同窗口两格共享——画布独立页没人听＝无害）；跨窗同步走
  // hostFire／宿主推送那族通道，window 事件⛔ 兼任那颗差事。起手还原留档（restored）不走这枪
  // （wasCompiling 本来就是 false——留档不是「这轮编译完了」）。
  const wasCompiling = useRef(false);
  useEffect(() => {
    if (wasCompiling.current && !compiling) {
      window.dispatchEvent(new CustomEvent('vv-compile-done', { detail: { problems: problems.length } }));
    }
    wasCompiling.current = compiling;
  }, [compiling, problems]);

  // 真取消（编译 worker 化）：cancelCurrentCompile＝**terminate 在飞的 worker**——点了就真停，
  //  主线程始终可交互，没有半份产物（FS 全在 worker 内存，⛔ 盘上/状态半残）。没有 worker 的
  //  环境（主线程兜底路）＝退回**放弃等待**（seqRef 拨代＝旧结果世代闸丢弃 ⛔ 上屏）——
  //  killed 有没有真杀到，让那句日志说实话。
  const cancelCompile = useCallback(() => {
    seqRef.current += 1;
    const killed = cancelCurrentCompile();
    setCompiling(false);
    // R497（wb38 B-1）：取消后旧图照留（与编译进行中同口径）——新图从未落，上一份电路仍是
    // 现图，⛔ 清掉留白屏；日志已说实话（killed 分脸），画布无 stale 可言。
    setYosysLog((prev) => prev + '\n' + (killed
      ? t('已取消编译——综合已立即停止（worker 已终止，没有半份产物）。')
      : t('已放弃这轮编译——综合若在跑，跑完结果不落盘不上屏。')) + '\n');
  }, []);

  return { compiling, circuitJson, srcFileMap, netlistVerilog, problems, yosysLog, restored, compile, cancelCompile };
}
