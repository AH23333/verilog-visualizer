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
// R633 在其前加**内容 digest 快路**（digestDisk 注入）：账名行盘快照与上轮全同时连重算都省——
// 判据仍是内容字节（⛔ mtime），失灵自动落回上面的重算替身，正确性面零增减。
//
// 纯逻辑抽在这颗（依赖全注入）＝三闸可单测真跑（tests/unit/autoRecompile.test.ts），⛔ 靠真机碰运气。
import type { CompileJob } from '../../shared/compileClosure';
import { closureSignature, closureDigestPaths } from '../../shared/compileClosure';   // X17（20 号档）：指纹主人搬进 shared（两壳共主）——这里经原路 re-export，既有 import 面（tests/unit/autoRecompile.test.ts 那格）零动

export { closureSignature };   // 台架/桌面侧既有 import 路径不变（主人在 shared/compileClosure.ts）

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
  /**
   * R633 快路：按点名行读盘滚内容 digest＋接线侧自带的绑定维（R635：meta 非 readSources
   * 射程，绑定表以 getAllBindings 快照进账——这颗闸只管比对，覆盖行集由接线侧定义）。
   * 整批不成回 null＝快路失灵回全量（⛔ 假跳）。
   * 缺席＝旧形逐拍照全量（存量调用面/测试零漂移）。
   */
  digestDisk?: (paths: string[]) => Promise<string | null>;
}

export interface AutoRecompileHandle {
  /** 一拍 fsChanged（watch 拍广播进来即调；debounce 归这颗管） */
  tick: () => void;
  /** compiling 落沿喊一声：pending 攒着没跑的补跑（闸2 的另一半——不叠加但也不丢） */
  onCompileEnd: () => void;
  dispose: () => void;
}

export function createAutoRecompile(deps: AutoRecompileDeps): AutoRecompileHandle {
  const delay = deps.delayMs ?? 300;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let pending = false;          // in-flight 期间又来的拍：run 落沿并跑
  let waitingCompile = false;   // 闸2 攒着：编译中 bail 的那一拍，交 onCompileEnd 接手（⛔ 自食——finally 再 run 会转圈）
  let lastSig: string | null = null;
  let lastPaths: string[] | null = null;   // R633：快路账名（上张闭包 files∪refs∪entry）
  let lastDigest: string | null = null;    // 同名册的上回盘快照 digest（null＝没账，首拍必全量）
  let ledgerSeq = 0;                       // R635：落账轮次牌（异步回包只对最新轮有效）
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
      // R633 快路（桌面腿补平扩展壳的路径射程闸）：上张账名的盘快照与 digest 逐字节全同
      // ＝不相干保存——materialize／bindings 链／闭包 parse 整段零跑。误跳不可能：
      // digest 覆盖的正是决定闭包内容的全部字节（源文件＋绑定表快照，接线侧补进行里——R635）。
      // 快路自身失灵（digestDisk 缺席／账没立／回 null）＝落回全量旧形，⛔ 当"没变"用。
      if (deps.digestDisk && lastPaths && lastDigest !== null) {
        const d = await deps.digestDisk(lastPaths);
        if (disposed) return;
        if (d !== null && d === lastDigest) return;   // 命中＝零重算零 push（⛔ 动 lastSig）
      }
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
      // R633 落账：账名＝这张闭包 files∪refs∪entry，digest＝**走 digestDisk 同一读路**现读
      // 盘快照（快路比对与落账比对必须同函数同行集——⛔ 拿 job 正文滚另份 digest，绑定快照会
      // 两口径恒差）。异步补账不堵 push；读不成＝null＝下拍保守走全量。
      if (deps.digestDisk) {
        lastPaths = closureDigestPaths(job);
        const seq = ++ledgerSeq;   // R635 轮次牌：晚到的旧落账作废——旧 digest 配新账名＝账体错位
        void deps.digestDisk(lastPaths).then(
          (d) => { if (!disposed && seq === ledgerSeq) lastDigest = d; },
          () => { /* 落账炸＝留旧账：内容真变了下拍快路必差走全量；没变少跑一轮无害 */ },
        );
      }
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
