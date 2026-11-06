/**
 * UI 拉齐批 B12：Explorer 自动 reveal 活动文件（VS Code explorer.autoReveal 缺省开）——纯逻辑层。
 *
 * 为什么独立一颗：「活动格是谁 → 树里哪颗 → 哪些目录要展开」是纯算子（⛔ React/dockview 依赖，
 * node 单测直跑）；时序与树 API 编排住 UnifiedTree（懒加载树：未载目录先 fetchDir、open 记账
 * 与数据解耦〔R369 台账同款〕、select/scrollTo 等行真在场——「渲染后驱动」⛔ 时序押注）。
 *
 * 口径（照 VS Code autoReveal，⛔ 自发明）：
 *   · 只 reveal，⛔ 乱折叠：祖先目录逐层开，用户已开的别支不收、已合的别支不开；
 *   · reveal 失败（文件被删/目录被截断帽咬）＝**静默**——它是增强不是承诺（VS Code 同款：
 *     活动文件不在树里时树就停在那，⛔ 弹错误脸吵用户）；
 *   · 触发＝活动格切换（src/doc 格）；树自己的点击开格回来的 reveal＝幂等 select 同一颗，无害。
 */
import { parentDir } from '../lib/vpath';

/** rel → 祖先目录链（**自根向下**——懒树的逐层展开序：上层数据落了下层行才在场）。
 *  根层文件＝空链（parentDir 契约：根目录回 ''——vpath 单主闸那颗）。 */
export function revealAncestorDirs(rel: string): string[] {
  const out: string[] = [];
  let d = parentDir(rel);
  while (d !== '') {
    out.unshift(d);
    d = parentDir(d);
  }
  return out;
}

/** 活动格 id/params → reveal 目标 rel（src 格〔id 前缀〕与 doc 格认 params.path；
 *  其余格（welcome/canvas/ai/keybindings）＝null——⛔ 编一颗（canvas 的 src 是编译源不是文件身份）。 */
export function revealTargetOfPanel(id: string, params: Record<string, unknown> | undefined): string | null {
  if (id.startsWith('src:') || id === 'doc') {
    const p = params?.path;
    if (typeof p === 'string' && p) return p;
  }
  return null;
}
