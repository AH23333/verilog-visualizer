// ⑧-2：桌面壳「保存 → 自动重编译」的闸（扩展壳先例＝compilePanel.recompileOnSave，语义对齐）。
//
// 事件源＝fsChanged 单腿（R371 watcher）：壳内保存落盘与外部改盘**都**经它——裁决说的
// 「保存事件（含外部改动重载）」在这一腿上天然覆盖，⛔ 另接第二套保存钩子。
// 三道闸（用户点名，缺一即残）：
//   1. 连续快速保存不重复触发 —— debounce 合并 + in-flight 并成（running 期间只记 pending 单比特）；
//   2. 编译进行中再次保存不叠加 —— isCompiling ⇒ 置 pending，编译落沿再跑（⛔ 并发两枪 yosys，⛔ 丢最后一改）；
//   3. 开关关闭时零触发 —— 每拍**现读** autoRecompile（R242/#174 口径：⛔ 拿旧快照当真值）。
// 第四道＝指纹闸：fsChanged 推送不带路径（externalChange.ts 注释在案），无法像扩展壳那样问
// 「保存的文件 ∈ 闭包∪refs」——唯一诚实的替身是**重算闭包比内容**：没变 ⇒ 不相干保存，⛔ 起编译。
//
// 纯逻辑抽在这颗（依赖全注入）＝三闸可单测真跑（tests/unit/autoRecompile.test.ts），⛔ 靠真机碰运气。
import type { CompileJob } from '../../shared/compileClosure';

export interface AutoRecompileDeps {
  /** 闸3：开关现读（拉不到配置＝按默认 true——与 VV_SPECS 那颗的默认同值） */
  isOn: () => Promise<boolean>;
  /** 闸2：编译进行中标尺（CanvasApp 的 compiling 经 ref 转交） */
  isCompiling: () => boolean;
  /** 重算依赖闭包（读盘；失败交 null＝这拍没结果，⛔ 动指纹） */
  recompute: () => Promise<CompileJob | null>;
  /** 交画布起跑（runCompileJob） */
  push: (job: CompileJob) => void;
  /** 节流窗：与 IdeShell 清单那腿同拍 300ms（宿主 watcher 那头还有 400ms 合并窗） */
  delayMs?: number;
}

export interface AutoRecompileHandle {
  /** 一拍 fsChanged（watch 拍广播进来即调；debounce 归这颗管） */
  tick: () => void;
  /** compiling 落沿喊一声：pending 攒着没跑的补跑（闸2 的另一半——不叠加但也不丢） */
  onCompileEnd: () => void;
  dispose: () => void;
}

/** 闭包内容指纹：颗数 + 逐颗「名+全文」djb2 滚定长码（⛔ 把全文拼成巨串常驻）。
 *  R473（#202 用户报障④）：bindingErrors/anchors **必须进指纹**——绑定表是闭包的隐藏输入，
 *  只改表不改源 ⇒ files 相同、错误面全换；旧指纹把这一维吞了 ⇒ autoRecompile 指纹闸把
 *  "换了个错"当成"没变"跳过 ⇒ 画布挂着上一轮的图/错＝"绑定改了没反应/错绑还出旧图"。 */
export function closureSignature(job: CompileJob): string {
  let h = 5381;
  const feed = (s: string): void => {
    for (let i = 0; i < s.length; i++) h = (((h << 5) + h) ^ s.charCodeAt(i)) | 0;
  };
  for (const f of job.files) { feed(f.name); feed('\u0000'); feed(f.content); feed('\u0001'); }
  feed(job.topModule); feed('\u0002'); feed(job.entryName);
  for (const e of job.bindingErrors ?? []) { feed('\u0004'); feed(e); }
  for (const a of job.bindingAnchors ?? []) { feed('\u0005'); feed(`${a.file}:${a.line ?? ''}`); }
  return `${job.files.length}:${h >>> 0}`;
}

export function createAutoRecompile(deps: AutoRecompileDeps): AutoRecompileHandle {
  const delay = deps.delayMs ?? 300;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let pending = false;          // in-flight 期间又来的拍：run 落沿并跑
  let waitingCompile = false;   // 闸2 攒着：编译中 bail 的那一拍，交 onCompileEnd 接手（⛔ 自食——finally 再 run 会转圈）
  let lastSig: string | null = null;
  let disposed = false;

  const run = async (): Promise<void> => {
    if (disposed) return;
    if (running) { pending = true; return; }   // 闸1 的 in-flight 半边：这一拍并进下一次
    running = true;
    try {
      if (disposed) return;
      if (!(await deps.isOn())) return;                     // 闸3：关着＝零触发
      if (disposed) return;
      if (deps.isCompiling()) { waitingCompile = true; return; }   // 闸2：不叠加，攒给落沿
      waitingCompile = false;
      const job = await deps.recompute();
      if (disposed || !job) return;
      const sig = closureSignature(job);
      if (sig === lastSig) return;   // 指纹闸：闭包内容没变＝不相干保存，⛔ 惊动编译
      // r19 E10 前半：recompute 这扇窗里用户的手动编译可能已起跑（compiling 翻真）——这拍 push
      // 进去＝在飞枪被顶掉（19 号档病理：拨代作废手动枪 ⇒ CompileBusy ⇒ 双输＋清台假失败脸）。
      // ⛔ 先动 lastSig 再让路：交 waitingCompile，落沿 onCompileEnd→run() 重算闭包再比指纹
      // （重算幂等、指纹未消费 ⇒ 这一拍的保存不丢，只是等编译落沿再走）。
      if (deps.isCompiling()) { waitingCompile = true; return; }
      lastSig = sig;
      deps.push(job);
    } finally {
      running = false;
      if (pending && !disposed) {
        pending = false;
        void run();
      }
    }
  };

  return {
    tick: () => {
      if (disposed) return;
      if (timer) clearTimeout(timer);   // 闸1 的 debounce 半边：连发吸收成一拍
      timer = setTimeout(() => { timer = null; void run(); }, delay);
    },
    onCompileEnd: () => {
      if (disposed || !waitingCompile) return;
      waitingCompile = false;
      void run();
    },
    dispose: () => {
      disposed = true;
      if (timer) { clearTimeout(timer); timer = null; }
    },
  };
}
