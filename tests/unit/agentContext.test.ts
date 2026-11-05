/**
 * Agent 地基线·批②块⑤：工作现场采集的尺（反向自证＝逐格断言形状——摘掉帽咬注记/排除集/
 * 截断标记任一格，对应断言当场红；⛔ 只断「返回了东西」那一族哑尺）。
 *
 * 覆盖面：
 *  · walkContextTree（BFS 小帽走树）：收全/排除集同源/文件帽/目录帽/深度跳层照注；
 *  · workbenchFocus 台账：注册→活动→现问／注销／活动格不是 src／改名后 path 现读；
 *  · clipSelectionText：空＝null、超帽截断＋truncated；
 *  · collectAgentContext：focus＋tree 双段形状、走树炸＝tree 缺席 focus 照在（⛔ 拦发话）。
 */
import { describe, it, expect } from 'vitest';
import {
  walkContextTree, collectAgentContext,
  CONTEXT_TREE_FILE_CAP, CONTEXT_TREE_DIR_CAP,
  type ContextChildren,
} from '../../src/app/agentContext';
import {
  registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel,
  currentFocus, clipSelectionText, FOCUS_SELECTION_CAP,
} from '../../src/app/workbenchFocus';
import { SCAN_DEPTH } from '../../shared/projectScan';

/** 假树：路径 → 直接子层（缺席＝空层）。 */
type Tree = Record<string, ContextChildren>;
const lister = (tree: Tree) => async (p: string): Promise<ContextChildren> => tree[p] ?? { dirs: [], files: [] };
const dir = (rel: string): { rel: string; name: string } => ({ rel, name: rel.split('/').pop() ?? rel });
const file = (rel: string): { rel: string } => ({ rel });

describe('walkContextTree（块⑤：工程树走查）', () => {
  it('全树收全＋BFS 稳定序；排除集同源（node_modules/dist/target/点开头跳）', async () => {
    const tree: Tree = {
      '': { dirs: [dir('src'), dir('node_modules'), dir('.git')], files: [file('README.md')] },
      src: { dirs: [dir('src/rtl'), dir('dist')], files: [file('src/a.v')] },
      'src/rtl': { dirs: [], files: [file('src/rtl/top.v'), file('src/rtl/sub.sv')] },
      node_modules: { dirs: [], files: [file('node_modules/x.js')] },
      '.git': { dirs: [], files: [file('.git/HEAD')] },
      dist: { dirs: [], files: [file('dist/bundle.js')] },
    };
    const out = await walkContextTree(lister(tree));
    expect(out.truncated).toBe(false);
    expect(out.truncatedBy).toBe(null);
    // BFS 序：根文件 → src 层 → src/rtl 层；排除集三颗＋点开头一颗都没进
    expect(out.files).toEqual(['README.md', 'src/a.v', 'src/rtl/top.v', 'src/rtl/sub.sv']);
  });

  it('文件帽咬：超过 200 颗即停＋truncatedBy=files（⛔ 静默截断）', async () => {
    const files = Array.from({ length: CONTEXT_TREE_FILE_CAP + 50 }, (_, i) => file(`f${String(i).padStart(3, '0')}.v`));
    const out = await walkContextTree(lister({ '': { dirs: [], files } }));
    expect(out.files.length).toBe(CONTEXT_TREE_FILE_CAP);
    expect(out.truncated).toBe(true);
    expect(out.truncatedBy).toBe('files');
  });

  it('目录帽咬：超过 120 层访问即停＋truncatedBy=dirs', async () => {
    const tree: Tree = { '': { dirs: [], files: [] } };
    for (let i = 0; i < CONTEXT_TREE_DIR_CAP + 30; i++) {
      tree[''].dirs.push(dir(`d${i}`));
      tree[`d${i}`] = { dirs: [], files: [file(`d${i}/x.v`)] };
    }
    const out = await walkContextTree(lister(tree));
    expect(out.truncated).toBe(true);
    expect(out.truncatedBy).toBe('dirs');
    expect(out.files.length).toBeLessThan(CONTEXT_TREE_DIR_CAP + 30);
  });

  it('深度跳层照注：深过 SCAN_DEPTH 的目录不进＋truncatedBy=depth（没硬停也注）', async () => {
    // 链：a(1) → a/b(2) → … 直到深 11；文件每级一颗
    const tree: Tree = { '': { dirs: [dir('a')], files: [] } };
    let rel = 'a';
    for (let depth = 1; depth <= SCAN_DEPTH + 2; depth++) {
      const child = `${rel}/c`;
      tree[rel] = { dirs: depth <= SCAN_DEPTH + 1 ? [dir(child)] : [], files: [file(`${rel}/f.v`)] };
      rel = child;
    }
    const out = await walkContextTree(lister(tree));
    expect(out.truncated).toBe(true);
    expect(out.truncatedBy).toBe('depth');
    // 目录层深 ≥ SCAN_DEPTH 的那层没进：它的文件不在清单里
    expect(out.files.some((f) => f.split('/').filter(Boolean).length > SCAN_DEPTH)).toBe(false);
    expect(out.files.length).toBeGreaterThan(0);
  });
});

describe('workbenchFocus（块⑤：当前文件/选区台账）', () => {
  it('注册→活动→现问；**粘性**：非 src 格抢焦点不清（AI 输入框发话时活动格恒是 AI 面板）；关格注销才清', () => {
    registerSourceEditor('src:a.v', { path: () => 'a.v', selection: () => null });
    setActiveSourcePanel('src:a.v');
    expect(currentFocus()).toEqual({ path: 'a.v', selection: null });
    // 点进 AI 输入框/欢迎页＝活动格非 src——焦点**粘住**（⛔ 直读活动格＝特性整颗哑掉）
    setActiveSourcePanel('ai');
    setActiveSourcePanel('welcome');
    expect(currentFocus()?.path).toBe('a.v');
    // 活动格换成一颗没注册的 src 格（编辑器还在装）＝照实缺席（⛔ 编一颗）
    setActiveSourcePanel('src:loading.v');
    expect(currentFocus()).toBe(null);
    setActiveSourcePanel('src:a.v');
    unregisterSourceEditor('src:a.v');          // 关格注销——那颗文件真关了才清
    expect(currentFocus()).toBe(null);
  });

  it('改名 retarget：格 id 照旧、path 现读（⛔ 快照）', () => {
    let cur = 'old.v';
    registerSourceEditor('src:old.v', { path: () => cur, selection: () => null });
    setActiveSourcePanel('src:old.v');
    cur = 'new.v';   // 改名只换 pathRef，格 id 不动（dockview 面板 id 只读）
    expect(currentFocus()?.path).toBe('new.v');
    unregisterSourceEditor('src:old.v');
  });

  it('选区读数随行；clipSelectionText：空串＝null、超帽截断＋truncated 真', () => {
    registerSourceEditor('src:b.v', {
      path: () => 'b.v',
      selection: () => clipSelectionText('module m;\nendmodule\n', 3, 5),
    });
    setActiveSourcePanel('src:b.v');
    expect(currentFocus()?.selection).toEqual({ startLine: 3, endLine: 5, text: 'module m;\nendmodule\n', truncated: false });
    unregisterSourceEditor('src:b.v');

    expect(clipSelectionText('', 1, 1)).toBe(null);
    const big = clipSelectionText('x'.repeat(FOCUS_SELECTION_CAP + 100), 1, 9);
    expect(big?.truncated).toBe(true);
    expect(big?.text.length).toBe(FOCUS_SELECTION_CAP);
  });
});

describe('collectAgentContext（块⑤：采集壳）', () => {
  it('focus＋tree 双段形状；走树炸＝tree 缺席 focus 照在（⛔ 拦发话）', async () => {
    registerSourceEditor('src:c.v', { path: () => 'c.v', selection: () => null });
    setActiveSourcePanel('src:c.v');
    const ok = await collectAgentContext(lister({ '': { dirs: [], files: [file('c.v')] } }));
    expect(ok.focus).toEqual({ path: 'c.v', selection: null });
    expect(ok.tree?.files).toEqual(['c.v']);
    expect(ok.recentChanges).toBeUndefined();   // Rust 段——前端⛔ 填

    const boom = await collectAgentContext(async () => { throw new Error('RPC 炸'); });
    expect(boom.focus?.path).toBe('c.v');       // focus 不陪树殉
    expect(boom.tree).toBe(null);
    unregisterSourceEditor('src:c.v');
  });
});
