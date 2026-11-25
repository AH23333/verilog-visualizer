/**
 * 宿主文件桥 → 编译闭包引擎的接线（R164 桌面壳编译通路）。
 *
 * 为什么画布要自己算闭包：`shared/compileClosure.ts` 那颗引擎已经是两颗壳共用的主人，
 * 而桌面壳⛔ 有 VS Code 编辑器标题栏的「编译并查看电路」按钮去推 `{vvh:'push',op:'compile'}`
 * ⇒ 独立桌面上"编译 Verilog"这件事从没发生过。补法⛔ 是在 Rust 里再写一遍闭包/绑定/`.djs` 转换
 * （第三份实现＝"两壳同源只覆盖一半"那一族），而是把引擎的 fs 与 i18n 接到画布已有的通道上：
 * `readText`＝`readSource` RPC，`bindingsFor`＝既有 `getAllBindings`，`t`＝前端字典。
 *
 * 于是 VS Code 壳照旧由宿主算好推单（那条路有 watch、有 Problems 锚点，⛔ 动），
 * 桌面壳走这颗文件；两边吃的是**同一份**判断，差别只在 fs 由谁递。
 */
import { buildClosure, type ClosureDeps, type CompileJob } from '../../shared/compileClosure';
import { baseName, stripVerilogExt } from '../../shared/verilogDomain';
import { t } from '../i18n';
import { bridgeMaterializeBindings, bridgeReadSource, bridgeReadSources } from './host/desktop';
import { getHost, type HostConfig } from './host/host';
import { rpc } from './host/vscodeHost';

/**
 * 以 `srcRel`（根相对源码名）为入口算出编译单。
 * 绑定的权威语义、`.djs` 部件转换、诊断锚点都在引擎里，这里只负责把宿主能力递进去。
 * 性能批①（2026-11-08）：`readTexts`＝`readSources` 批量 RPC——实例前沿一枪取回（串行 readText 的
 * N×9.8ms 回路开销塌成一层一枪）；宿主没这颗能力时引擎自动回逐颗旧形（⛔ 这半边⛔ 假设渠道在）。
 */
export async function compileSourceViaBridge(srcRel: string, cfg?: HostConfig | null): Promise<CompileJob> {
  // 宿主只收编译实参 `doc`；root/path/value 均不下发，凭据更不进入配置生成链。
  await rpc<{ done: string[] }>('materializeBindings', { doc: srcRel, configOnly: true });
  const deps: ClosureDeps = {
    readText: async (rel) => (await bridgeReadSource(rel)).content,
    readTexts: (rels) => bridgeReadSources(rels),
    bindingsFor: async (doc) => (await getHost()).getAllBindings(doc),
    topModuleFromConfig: cfg?.compile?.topModule || undefined,
    entryBase: stripVerilogExt(baseName(srcRel)),
    t,
  };
  let job = await buildClosure(srcRel, deps);
  const hasMissing = (): boolean => !!job.bindingErrors?.some((e) => e.includes('[BINDING_MISSING]'));
  // 与扩展编译入口同尺：每轮至少新增一条绑定，300 轮封顶；解不到的错误仍交严格闭包如实报。
  for (let pass = 0; pass < 300 && hasMissing(); pass++) {
    const receipt = await bridgeMaterializeBindings(srcRel);
    if (!receipt.done.length) break;
    job = await buildClosure(srcRel, deps);
  }
  return job;
}
