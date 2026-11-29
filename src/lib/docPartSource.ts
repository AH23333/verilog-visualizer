// R465／#202（部件绑定全链·层2 的主人）：siblings → 伪 SandboxFile 的映射正主。
//
// 为什么从 DocApp.tsx 搬出来（不是审美）：编译画布的部件源挂载（`src/canvas/partSourceMount.ts`，
// 层1）要吃**同一颗**映射——两处各抄一份＝#153 那一族"同形注释自认同形"的漂移面；而组件文件
// 携 SandboxCanvas/jointjs/yosys 全家，单测（⑯）import 不动。逻辑逐字保留（原位＝DocApp.tsx
// 37-54 行，git 记录在案），只把 owner 注与 Sibling 类型一起随迁。
//
// role 的读法（本层修法的正题）：宿主 R456 起推送的字段**有则用**——字面 'circuit' 才降为
// 普通电路文档，其余（缺席/词表外大小写）一律缺省 'part'。这与桌面宿主 `doc_role_of`
// （`protocol.rs:700`：只认字面 "circuit"，缺省 part）和扩展壳 circuits 排除名单的缺省语义
// 同一颗——前端⛔ 再造第二套判词。
import { sandboxStore, type SandboxFile } from '../store/sandboxStore';

/** 宿主推送的兄弟文档（doc init/revert/siblings 信封的 `siblings` 行）。role＝R456 起宿主附。 */
export type Sibling = { name: string; content: string; role?: 'part' | 'circuit' };

/** siblings → 伪 SandboxFile。role 来自宿主（桌面＝本层 `.verilogviz.json` roles 段／
 *  扩展壳＝根表 circuits 名单折出的字段），缺省 part——与 doc 模式历史行为一致：兄弟 .djs
 *  优先当部件解析。同时并入本会话内新存的自定义部件（sandboxStore part），「保存为部件 → 放置」在
 *  文档模式里也自洽：同名列 siblings 优先（数组序在前，resolvePartRef 稳定取先）。
 *  会话内显式绑定（binds：celltype → 部件文件名，SandboxCanvas 经 doc.onBind 交来）
 *  命中的文件排在整个源列表**最前**——resolvePartRef 对同分候选按数组序稳定排序，
 *  排头即最高优先。绑定关系的落盘持久化留给宿主侧后续（需要宿主把绑定写进文档
 *  附属状态/工作区），这里先保证本会话内解析自洽。 */
export function makePartSource(siblings: Sibling[], binds: Map<string, string>, active?: Sibling | null) {
  const pseudo = (s: Sibling): SandboxFile =>
    ({ id: s.name, name: s.name, graphJson: s.content, updatedAt: 0, role: s.role === 'circuit' ? 'circuit' as const : 'part' as const });
  // R618／#37 落地（2026-11-29 用户拍板授权）：活动档自身入源。宿主 `siblings_of` 把本档
  // continue 掉（`protocol.rs:804`），回边指 active 时源里查无此名 ⇒ findPartCycle 首跳断链
  // （cycle-warn 哑火）＋ audit 落 hard 桶谎称「找不到对应部件」（r617 两幕真窗字据）。
  // 拼法＝同名时 active 版覆盖 siblings 版（眼前正文＝画布正在渲染的真值），条目排在数组尾；
  // 宿主侧 ⛔ 动（protocol.rs 在他人归属集，且语义上是前端拼法缺口）。
  const sibs: Sibling[] = active
    ? [...siblings.filter((s) => s.name !== active.name), active]
    : siblings;
  return () => {
    const bound: SandboxFile[] = [];
    for (const [, partName] of binds) {
      const sib = sibs.find((s) => s.name === partName);
      if (sib) { bound.push(pseudo(sib)); continue; }
      const sp = sandboxStore.list().find((f) => f.role === 'part' && f.name === partName);
      if (sp) bound.push(sp);
    }
    const rest = [
      ...sibs.map(pseudo),
      ...sandboxStore.list().filter((f) => f.role === 'part'),
    ].filter((f) => !bound.some((b) => b.id === f.id));
    return [...bound, ...rest];
  };
}
