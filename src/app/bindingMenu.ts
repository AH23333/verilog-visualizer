/**
 * R456／报障⑦：桌面壳「右键绑定系统」——把装上插件后的 VS Code 那套绑定交互搬进统一树。
 *
 * 形态基准＝ `extension/package.json` 的 `menus["explorer/context"]` 绑定组：
 *   部件绑定… / 检查绑定完整性 / 写全绑定配置 / 打开绑定配置 / 固化自动绑定。
 *   规格见 `docs/BINDING_CAPABILITY_INVENTORY_2026-11-08.md`（§1 两级 QuickPick、§2 总览、§5 失败提示）。
 *
 * 后端能力全部复用既有主人（⛔ 新造 RPC）：
 *   读表 `getHost().getAllBindings(doc)`、写表 `getHost().setDocBindings(doc, map)`、
 *   读源 `bridgeReadSource`、列候选 `bridgeListSources/bridgeListDocs`、实例解析 `parseVerilogInstances`、
 *   弹窗 `showPick`（自绘 QuickInput，⛔ VS Code QuickPick 的"第二颗顶没"问题）、
 *   固化 `bridgeMaterializeBindings`（原 ExplorerOps 那颗，菜单里保留）。
 *
 * 与扩展壳两处**有意形差**（不装）：
 *   · 写表走 `setDocBindings`（文档目录层，v0.4 只覆写本文档条目）；清除绑定因该通道的空值
 *     语义是「忽略」(规格 §0 ①)，改走「直接改目录层 .verilogviz.json」并在 UI 说清。
 *   · 「检查绑定完整性」是本文件作用域（规格 §8 边界自知：全层账归画布提示条/audit 命令）。
 */
import { getHost } from '../lib/host/host';
import {
  bridgeListSources, bridgeListDocs, bridgeReadSource, bridgeReadAnyText, bridgeWriteTextFile,
} from '../lib/host/desktop';
import { parseVerilogInstances } from '../lib/verilogParse';
import { isSandboxPath, isVerilogPath } from '../../shared/verilogDomain';
import { showPick, type QuickPickItem } from './quickInput/quickInputService';
import { t } from '../i18n';
import { baseOf, dirOfRel, foldBindingRows, djsInstanceTally, type BindingRow } from './bindingRows';
export { dirOfRel, foldBindingRows, djsInstanceTally } from './bindingRows';
export type { BindingRow } from './bindingRows';

export const META_FILE = '.verilogviz.json';

export interface BindingData {
  docRel: string;
  dir: string;
  rows: BindingRow[];
  parts: string[];
  metaPath: string;
}

/** 读一份文档的绑定现场（实例/生效表/候选/表路径）。失败抛宿主原文，由调用方上屏。 */
export async function loadBindingData(docRel: string): Promise<BindingData> {
  const sandbox = isSandboxPath(docRel);
  const body = sandbox ? await bridgeReadAnyText(docRel) : await bridgeReadSource(docRel);
  const tally = sandbox
    ? djsInstanceTally(body.content)
    : (() => {
      const m = new Map<string, number>();
      for (const n of parseVerilogInstances(body.content)) m.set(n, (m.get(n) ?? 0) + 1);
      return m;
    })();
  const [sources, docs, recorded] = await Promise.all([
    bridgeListSources().catch(() => ({ sources: [] as string[], total: 0, truncated: false })),
    bridgeListDocs().catch(() => ({ docs: [] as string[], total: 0, truncated: false })),
    // getHost() 是异步探测（host.ts 的探测纪律）⇒ 先 await 再取方法，⛔ 在 Promise 上直接点。
    getHost().then((h) => h.getAllBindings(docRel)).catch(() => ({} as Record<string, string>)),
  ]);
  // 规格 §5「候选分域」：.v 只列编译域，.djs 只列沙盒域；跨域值只能手编配置。
  const parts = (sandbox ? docs.docs : sources.sources)
    .filter((p: string) => p !== docRel && (sandbox ? isSandboxPath(p) : isVerilogPath(p)));
  const dir = dirOfRel(docRel);
  return {
    docRel,
    dir,
    rows: foldBindingRows(docRel, tally, recorded, parts),
    parts,
    metaPath: dir ? `${dir}/${META_FILE}` : META_FILE,
  };
}

/** 一级行的 detail（与扩展壳 §3 的措辞同义：已录出处 / 自动同名未录入 / 未绑定）。 */
export function rowDetail(r: BindingRow): string {
  if (r.recorded) {
    const scope = r.recordedScope === 'local' ? t('已录（本文件）') : t('已录（全局裸键）');
    return t('{scope} → {value}', { scope, value: r.recorded });
  }
  if (r.auto) return t('自动同名 → {value}（未录入；选部件即固化为本文件记录）', { value: r.auto });
  return t('未绑定——选一个部件文件写入本文件记录');
}

export interface BindingActionDeps {
  /** 结果/错误上屏（ExplorerOps 的 transient 注行） */
  note: (msg: string) => void;
  /** 打开一份工程内文件（走 ideBus kind:'src'） */
  openFile: (rel: string) => void;
  /** 表改动后失效目录（让树/画布重读） */
  onChanged: (dirs: string[]) => void;
}

/** 把一条绑定写进本文档目录表；清除＝直接改表（setDocBindings 的空值语义是「忽略」，见头注）。
 *  UI-132：清除**本文件前缀键**时绝不动全局裸键——那是其他文档仍在用的规则；
 *  即使本文件曾有覆盖，删掉覆盖后也应回落到全局裸键。 */
async function writeBinding(
  data: BindingData,
  name: string,
  value: string | null,
): Promise<void> {
  if (value !== null) {
    await (await getHost()).setDocBindings(data.docRel, { [name]: value });
    return;
  }
  let text = '{}\n';
  try { text = (await bridgeReadAnyText(data.metaPath)).content; } catch { /* 表不在＝从空对象起 */ }
  let obj: Record<string, unknown>;
  // R643：BOM 剥除（jsonc.ts:85 正本纪律）——记事本存过的绑定表被谎报「不是合法 JSON」⛔（表在且合法）。
  try { obj = JSON.parse(text.replace(/^\uFEFF/, '')) as Record<string, unknown>; } catch { throw new Error(t('绑定配置不是合法 JSON，先修好再改：{path}', { path: data.metaPath })); }
  const bindings = (obj.bindings && typeof obj.bindings === 'object' ? obj.bindings : {}) as Record<string, unknown>;
  delete bindings[`${data.docRel}::${name}`];
  obj.bindings = bindings;
  await bridgeWriteTextFile(data.metaPath, `${JSON.stringify(obj, null, 2)}\n`, true);
}

/**
 * 「部件绑定…」两级弹窗：一级实例清单（标注已录/自动同名/未绑定）＋打开配置行，
 * 二级部件候选单（返回行／清除行／当前生效高亮）。选中即写表，写完给一句回执。
 * 两次 showPick 串联（自绘 QuickInput 每次结算即卸载，⛔ VS Code QuickPick 单实例限制）。
 */
export async function openBindingPicker(docRel: string, deps: BindingActionDeps): Promise<void> {
  const data = await loadBindingData(docRel);
  if (!data.rows.length) {
    deps.note(t('{name} 里没有需要绑定的实例。', { name: baseOf(docRel) }));
    return;
  }
  // 两级清单循环形（2026-11-23 用户报障：「← 返回实例清单」实际整窗退出——旧形
  //   `!second || back → return`；且第二级 placeHolder 早写着「Esc＝返回」＝UI 在撒谎）。
  //   现形：第二级 Esc/返回＝回实例清单继续开着；写/清完也回清单（row.recorded 就地更新，
  //   行明细现新态）；只有第一级 Esc（＝完成）退出。
  for (;;) {
    const first = await showPick<QuickPickItem>({
      title: t('部件绑定：{name}', { name: baseOf(docRel) }),
      placeHolder: t('选实例改绑定；Esc＝完成'),
      items: [
        ...data.rows.map((r) => ({
          id: `inst:${r.name}`, label: r.name,
          description: r.count > 1 ? `×${r.count}` : undefined,
          detail: rowDetail(r),
        })),
        { id: 'open-config', label: t('打开绑定配置（{file} 手改）', { file: META_FILE }), detail: data.metaPath },
      ],
    });
    if (!first) return;
    if (first.id === 'open-config') { await openBindingConfig(docRel, deps); return; }
    const row = data.rows.find((r) => `inst:${r.name}` === first.id);
    if (!row) continue;
    const current = row.recorded || row.auto || '';
    const second = await showPick<QuickPickItem>({
      title: t('「{inst}」绑定到部件', { inst: row.name }),
      placeHolder: current ? t('当前生效：{value}；Esc＝返回', { value: current }) : t('选部件文件；Esc＝返回'),
      items: [
        { id: 'back', label: t('← 返回实例清单') },
        ...(row.recorded && row.recordedScope === 'local' ? [{ id: 'clear', label: t('清除绑定（删掉记录「{value}」）', { value: row.recorded }) }] : []),
        ...data.parts.map((p) => ({
          id: `part:${p}`, label: p,
          description: p === current ? t('当前生效') : undefined,
        })),
      ],
    });
    if (!second || second.id === 'back') continue;
    if (second.id === 'clear') {
      await writeBinding(data, row.name, null);
      // UI-132：本地覆盖被删后，生效项回落到全局裸键（若还在）；绑定行必须当场
      // 显示回落结果，⛔ 一律置“未绑定”骗用户全局规则也没了。
      row.local = null;
      row.recorded = row.global;
      row.recordedScope = row.global ? 'global' : undefined;
      deps.note(row.global
        ? t('已清除「{inst}」在本文件的覆盖；回落到全局裸键 → {value}。', { inst: row.name, value: row.global })
        : t('已清除「{inst}」的绑定记录。', { inst: row.name }));
    } else {
      const value = second.id.slice('part:'.length);
      await writeBinding(data, row.name, value);
      row.local = value;
      row.recorded = value;
      row.recordedScope = 'local';
      deps.note(t('已写入「{inst}」→ {file}（{table}）。', { inst: row.name, file: value, table: data.metaPath }));
    }
    deps.onChanged([data.dir]);
  }
}

/** 「检查绑定完整性」：本文件作用域，齐＝正面确认，不齐＝列出未录实例并给下一步。 */
export async function auditBindings(docRel: string): Promise<string> {
  const data = await loadBindingData(docRel);
  const missing = data.rows.filter((r) => !r.recorded);
  if (!missing.length) return t('绑定配置是完整的（{name}：{n} 颗实例全部有记录）。', { name: baseOf(docRel), n: data.rows.length });
  const sample = missing.slice(0, 5).map((r) => r.name).join('、');
  return t('{name} 有 {n} 颗实例未录入绑定：{sample}{more}。用右键「写全绑定配置」或「部件绑定…」补齐。',
    { name: baseOf(docRel), n: missing.length, sample, more: missing.length > 5 ? '…' : '' });
}

/** 「写全绑定配置」：把本文件里所有「靠同名自动兜底、未录入」的实例一次性落表。 */
export async function completeBindings(docRel: string, deps: BindingActionDeps): Promise<string> {
  const data = await loadBindingData(docRel);
  const todo = data.rows.filter((r) => !r.recorded && r.auto);
  if (!todo.length) return t('没有需要固化的自动绑定（未录入的要么已按记录走，要么无同名可解）。');
  const map: Record<string, string> = {};
  for (const r of todo) map[r.name] = r.auto as string;
  await (await getHost()).setDocBindings(docRel, map);
  deps.onChanged([data.dir]);
  return t('已写全 {n} 条绑定到 {table}：{list}', {
    n: todo.length, table: data.metaPath, list: todo.slice(0, 3).map((r) => r.name).join('、'),
  });
}

/**
 * 「打开绑定配置」：开该目录的 .verilogviz.json（SourcePanel 对域外文件走 readAnyText）。
 * 2026-11-22 用户报障体验修：表是**首次写绑定才产生**的——旧形对缺表工程直开Missing 文件，
 * 编辑器正文只剩宿主原文（`源码没能读出来 [API_NOT_FOUND]…`）＝用户实感「绑定配置都打不开」。
 * 新形先探表：缺＝就地落一张空骨架表（overwrite:false＝create-only，与并发写不踩面）＋回执
 * 注行，然后照样开出来——开出来即能编辑；表在＝原样开。
 */
export async function openBindingConfig(docRel: string, deps: BindingActionDeps): Promise<void> {
  const dir = dirOfRel(docRel);
  const path = dir ? `${dir}/${META_FILE}` : META_FILE;
  let missing = false;
  try { await bridgeReadAnyText(path); } catch { missing = true; }
  if (missing) {
    await bridgeWriteTextFile(path, '{\n  "bindings": {}\n}\n', false);
    deps.onChanged([dir]);
    deps.note(t('这个目录还没有绑定表，已新建一张空骨架：{path}——用「部件绑定…」选部件即录入，「写全绑定配置」可一次落齐。', { path }));
  } else {
    deps.note(t('已打开绑定配置：{path}', { path }));
  }
  deps.openFile(path);
}
