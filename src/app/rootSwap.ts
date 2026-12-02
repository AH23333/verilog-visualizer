/**
 * 批次⑮／§6-B：同窗换根的 TS 侧名册与失败文案映射（纯模块——⛔ DOM、⛔ 桥，单测直接 import 真跑）。
 *
 * 真身住 Rust（`main.rs::swap_project_root`，aef7b7f 落地）：同进程原子换根，要么整体成功、
 * 要么旧根原样（⛔ 半切换）。本文件只登记两件事：
 *  ① 拒单小码名册——**必须与 Rust 信封前缀逐字同套**（`validate_new_root` 与 `swap_root_core`
 *     打头的那三颗；证人＝tests/unit/rootSwap.test.ts 的源码钉，改一边忘另一边当场红。
 *     R666a：`root-empty` 已退役——IDE 语义下打开任意目录（含空）合法，空根换入后
 *     空态引导由 welcome 格 Home 兜〔初始化 .vv 骨架／新建文件〕）；
 *  ② 失败小码 → 可操作文案（用户红线：⛔「换根失败」一句了事——每颗码要说出下一步做什么）。
 *
 * ⚠ 为什么单独一颗文件而⛔ 住 openWindowDecision.ts：那颗 import 桌面桥（模块装载即装审批/状态角标，
 * 吃 DOM），node 单测够不着；映射是纯逻辑，必须能被真跑而不是源码正则糊过去。
 */
import { t } from '../i18n';

/** 拒单小码（设计 §2・R666a 撤 root-empty 后三颗）。Rust 信封形如 `root-not-readable: 那颗目录不在盘上：…`（诚实信封：小码打头＋可读文案）。 */
export const ROOT_SWAP_CODES = ['root-not-readable', 'root-not-directory', 'watcher-failed'] as const;
export type RootSwapCode = (typeof ROOT_SWAP_CODES)[number];

/** `swap_project_root` 成功回包（main.rs Ok 臂原样；⚠ 泛型实参⛔ 带分号——vscodeShell 那把尺的先例）。 */
export interface RootSwapOk {
  generation: number;
  root: string;
  configProvenance: string;
  /** 「记住上次工程」写不成＝不致命但当面说（Rust 原句，⛔ 在这里翻——那是宿主的事实陈述）。 */
  warning: string | null;
}

/** 这串拒单是不是已知换根码？认不出＝命令没注册（旧壳构建）等环境问题 → 走诚实回退，⛔ 冒充"换根失败"。 */
export function isSwapRejection(msg: string): boolean {
  return ROOT_SWAP_CODES.some((c) => msg.startsWith(`${c}:`));
}

/** 码 → 可操作的下一步（每颗一个分支，⛔ 一句通用话糊多档）。''＝认不出的码（诚实腿）。 */
export function swapHintFor(code: RootSwapCode | ''): string {
  if (code === 'root-not-readable') return t('看看那颗目录还在不在、当前用户有没有读权限。');
  if (code === 'root-not-directory') return t('工程根得是一颗文件夹而不是文件——重新挑一颗目录。');
  if (code === 'watcher-failed') return t('新根的自动刷新没起来——可以再试一次，或改走新窗口打开。');
  return t('宿主没点名原因——可以再试一次，或改走新窗口打开。');
}

/**
 * 失败文案（旧根此刻**原样可用**——Rust 回滚保证，这句要当面讲清，⛔ 让用户猜有没有坏）。
 * 宿主原句剥掉小码前缀后带上（那是真因，⛔ 被我们的话术盖掉），再接可操作提示。
 *
 * R589（C）：三段各占一行（⛔ 挤成一句长串）。真窗账＝那张 notice 脸是 `max-width:420px` ＋
 * `white-space:pre-line`（`src/app/notice.ts:78`），而旧形把「原因＋下一步＋安全声明」用句号串成
 * 一整段 90～130 字的中文墙（当年 `root-empty` 那颗的 hint 自己就 55 字・R666a 已退役）⇒ 12px/1.5 下 7～9 行连续灰字，
 * 最要紧的「下一步做什么」埋在中间。换行符在这张脸上真落地（`pre-line`），Home 那张也补了同一尺。
 * ⛔ 把 `\n` 写进词条键（表里带裸换行＝易漂且 i18n 闸按字面比），分段在运行时拼。
 */
export function swapFailureMessage(whyRaw: string): string {
  const code = ROOT_SWAP_CODES.find((c) => whyRaw.startsWith(`${c}:`)) ?? '';
  const host = code ? whyRaw.slice(code.length + 1).trim() : whyRaw.trim();
  return [
    t('换根失败：{why}', { why: host || code }),
    swapHintFor(code),
    t('（旧根原样保留，一切照常。）'),
  ].join('\n');
}
