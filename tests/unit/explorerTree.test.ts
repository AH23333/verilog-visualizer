/**
 * R421 测试面补齐：explorer 层级树合成器（src/app/explorerTree.ts）的纯逻辑单测。
 * 此前该文件只有 ideShell.test.ts ⑧ 的源码文本断言＋一颗 import 冒烟——建树防御
 * （`..` 整条跳过・文件/目录同名冲突先到者得・`__proto__` 段名安全）从未被行为级钉住，
 * 恰是最容易回归的地方。纯函数、零 DOM、零桥——本刀⛔ 动产品逻辑。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildExplorerTree, compareExplorerNodes,
  relOfUnifiedLeaf, relOfUnifiedDir, relOfUnifiedId,
  dragTargetPath, isDescendantTarget,
  type ExplorerNode,
} from '../../src/app/explorerTree';

const REPO = join(__dirname, '..', '..');

describe('统一树三族 id → 根相对路径（R387 契约）', () => {
  it('①叶子 u:<rel>／目录 dir:u:<dir>／诚实注 note:<dir> 各归各截', () => {
    expect(relOfUnifiedLeaf('u:sub/top.v')).toBe('sub/top.v');
    expect(relOfUnifiedLeaf('u:top.v')).toBe('top.v');
    expect(relOfUnifiedDir('dir:u:sub/deep')).toBe('sub/deep');
    expect(relOfUnifiedId('u:a/b.v')).toBe('a/b.v');
    expect(relOfUnifiedId('dir:u:a')).toBe('a');
    expect(relOfUnifiedId('note:node_modules')).toBe('node_modules');
  });

  it('②不是统一树的 id（src:/doc:/dir:src: 两节族）＝null——⛔ 拿两节 id 当统一树路径使', () => {
    expect(relOfUnifiedId('src:top.v')).toBeNull();
    expect(relOfUnifiedId('doc:circuit.djs')).toBeNull();
    expect(relOfUnifiedId('dir:src:sub')).toBeNull();
    expect(relOfUnifiedId('')).toBeNull();
    expect(relOfUnifiedId('u')).toBeNull();   // 差一颗冒号就不是叶子族
  });
});

describe('同层排序 comparator（VS Code explorer 缺省形）', () => {
  const dir = (name: string): ExplorerNode => ({ id: `dir:src:${name}`, name, children: [] });
  const leaf = (name: string): ExplorerNode => ({ id: `src:${name}`, name });

  it('③文件夹优先——判据＝children 数组在场', () => {
    expect(compareExplorerNodes(dir('z'), leaf('a'))).toBeLessThan(0);
    expect(compareExplorerNodes(leaf('a'), dir('z'))).toBeGreaterThan(0);
  });

  it('④同组内大小写不敏感字母序；全等＝0', () => {
    expect(compareExplorerNodes(leaf('Beta'), leaf('alpha'))).toBeGreaterThan(0);
    expect(compareExplorerNodes(dir('Doc'), dir('api'))).toBeGreaterThan(0);
    expect(compareExplorerNodes(leaf('Top.v'), leaf('top.v'))).toBe(0);
  });
});

describe('平铺 relpath → 层级树（buildExplorerTree）', () => {
  it('⑤基本形：目录合成＋叶子 id 逐字用原 relpath（前缀契约＝IdeShell 分流依据）', () => {
    const tree = buildExplorerTree(['sub/top.v', 'lib/alu.v', 'top.v'], 'src');
    expect(tree.map((n) => n.name)).toEqual(['lib', 'sub', 'top.v']);   // 文件夹优先
    const sub = tree[1]!;
    expect(sub.id).toBe('dir:src:sub');
    expect(sub.children).toEqual([{ id: 'src:sub/top.v', name: 'top.v' }]);
    expect(tree[2]!.id).toBe('src:top.v');
  });

  it('⑥doc 前缀独立成族——同 relpath 两节⛔ 撞 id', () => {
    expect(buildExplorerTree(['circuit.djs'], 'doc')[0]!.id).toBe('doc:circuit.djs');
  });

  it('⑦深层嵌套逐层排序：每层出表前文件夹优先＋字母序', () => {
    const tree = buildExplorerTree(['b/z.v', 'a/y.v', 'a/c/n.v', 'a/x.v'], 'src');
    expect(tree.map((n) => n.name)).toEqual(['a', 'b']);
    const a = tree[0]!;
    expect(a.children!.map((n) => n.name)).toEqual(['c', 'x.v', 'y.v']);
    expect(a.children![0]!.id).toBe('dir:src:a/c');
  });

  it('⑧反斜杠一并认下（Windows 宿主换形不碎）；id 仍逐字保原件', () => {
    const tree = buildExplorerTree(['sub\\top.v'], 'src');
    expect(tree[0]!.name).toBe('sub');
    expect(tree[0]!.children![0]).toEqual({ id: 'src:sub\\top.v', name: 'top.v' });
  });

  it('⑨空段（a//b、头尾斜杠）滤掉＝语义无损', () => {
    const tree = buildExplorerTree(['a//b.v', '/c.v'], 'src');
    expect(tree.map((n) => n.name)).toEqual(['a', 'c.v']);
    expect(tree[0]!.children![0].id).toBe('src:a//b.v');   // id 逐字保原件（契约）
  });

  it('⑩含 ./.. 段的条目整条跳过（半渲染比不渲染更误导——见源注）', () => {
    const tree = buildExplorerTree(['../x.v', './y.v', 'a/../b.v', 'ok.v'], 'src');
    expect(tree).toEqual([{ id: 'src:ok.v', name: 'ok.v' }]);
  });

  it('⑪脏清单防御：非字符串/空串整条跳过，⛔ 炸侧栏', () => {
    const dirty = ['', null, undefined, 42, 'good.v'] as unknown as string[];
    expect(buildExplorerTree(dirty, 'src')).toEqual([{ id: 'src:good.v', name: 'good.v' }]);
  });

  it('⑫重复 relpath 天然去重（段表同键同位）', () => {
    const tree = buildExplorerTree(['a.v', 'a.v', 'd/b.v', 'd/b.v'], 'src');
    expect(tree).toHaveLength(2);
    expect(tree[0]!.name).toBe('d');   // 文件夹优先
    expect(tree[0]!.children).toHaveLength(1);
  });

  it('⑬文件与文件夹同名冲突：先到者得，后来者整条跳过（两向都钉）', () => {
    const leafFirst = buildExplorerTree(['x', 'x/y.v'], 'src');
    expect(leafFirst).toEqual([{ id: 'src:x', name: 'x' }]);
    const dirFirst = buildExplorerTree(['x/y.v', 'x'], 'src');
    expect(dirFirst).toHaveLength(1);
    expect(dirFirst[0]!.children).toHaveLength(1);   // 'x' 叶子撞文件夹名——跳过
  });

  it('⑭`__proto__`/`constructor` 段名不污染原型（Map 段表——文件名可以是任何字符串）', () => {
    const tree = buildExplorerTree(['__proto__/a.v', 'constructor/b.v'], 'src');
    expect(tree.map((n) => n.name)).toEqual(['__proto__', 'constructor']);
    expect(({} as Record<string, unknown>)['a.v']).toBeUndefined();
    expect(([] as unknown as Record<string, unknown>)['b.v']).toBeUndefined();
  });

  it('⑮空清单＝空树（⛔ 抛）', () => {
    expect(buildExplorerTree([], 'src')).toEqual([]);
  });
});

describe('拖拽落点算式与循环护栏（R421／批次⑫-A——UnifiedTree.onMove 的两颗纯函数主人）', () => {
  it('⑯dragTargetPath：末段名落进目标目录／根层（target=\'\'）／原位判据', () => {
    expect(dragTargetPath('top.v', 'sub')).toBe('sub/top.v');
    expect(dragTargetPath('sub/top.v', 'sub/deep')).toBe('sub/deep/top.v');
    expect(dragTargetPath('sub/alpha.v', '')).toBe('alpha.v');           // 拖回根层
    expect(dragTargetPath('sub/deep/x.v', 'sub')).toBe('sub/x.v');
    expect(dragTargetPath('top.v', '')).toBe('top.v');                    // 原位＝返回值===rel（调用方 no-op）
    expect(dragTargetPath('sub', 'sub/deep')).toBe('sub/deep/sub');       // 目录颗同式（取末段名）
  });

  it('⑰isDescendantTarget：自己/直系子/隔代孙＝真；同前缀兄弟⛔ 咬（段界对齐）', () => {
    expect(isDescendantTarget('sub', 'sub')).toBe(true);                  // 拖进自己
    expect(isDescendantTarget('sub', 'sub/deep')).toBe(true);             // 直系子目录
    expect(isDescendantTarget('sub', 'sub/deep/inner')).toBe(true);       // 隔代孙
    expect(isDescendantTarget('sub', 'subx')).toBe(false);                // 同前缀兄弟——段界判据
    expect(isDescendantTarget('sub', 'subx/deep')).toBe(false);
    expect(isDescendantTarget('top.v', '')).toBe(false);                  // 文件颗对根层
    expect(isDescendantTarget('sub/top.v', 'sub')).toBe(false);           // 原位移动不算循环
    expect(isDescendantTarget('deep', 'sub/deep')).toBe(false);           // 末段撞名不同 rel——⛔ 误挡
    // 审查顺带修：大小写无关（Windows 不区分大小写——Sub 拖进 sub 必须拦住）
    expect(isDescendantTarget('Sub', 'sub')).toBe(true);
    expect(isDescendantTarget('Sub', 'sub/Deep')).toBe(true);
  });
});

// 审查 N1：剪切粘贴链（ExplorerOps.pasteInto）的「⛔ 移进自己/子树」判据必须接同一颗主人——
// 旧码只挡原位（to===p），撞上去的是宿主原始 OS 错（错归因脸）。行为钉在宿主侧（protocol.rs
// 的 C4 测试：renamePath/copyPath 的 dir_into_self）；这颗是 UI 接线的锚（⛔ 只测纯函数不接线的漏法）。
describe('剪切粘贴的子树拦截接线（审查 N1）', () => {
  it('pasteInto 的 cut 支走 isDescendantTarget（事前拦＋诚实文案，⛔ 宿主原始 OS 错）', () => {
    const src = readFileSync(join(REPO, 'src', 'app', 'ExplorerOps.tsx'), 'utf8');
    const at = src.indexOf('const pasteInto');
    expect(at, 'pasteInto 没了——本尺的锚要跟着搬').toBeGreaterThan(0);
    const seg = src.slice(at, at + 1800).split('\n').filter((l) => !l.trimStart().startsWith('//')).join('\n');   // 先抹注释——注释掉判据 ≠ 接上线
    expect(seg, 'cut 支没落子树判据（拖拽链有、粘贴链漏的那格回来了）').toContain('isDescendantTarget(p, dir)');
    expect(seg, '被拦的要有一句人话（现成键：不能把文件夹移进它自己里面。）').toContain('不能把文件夹移进它自己里面。');
  });
  it('pasteInto 的 copy 支同挡（C4：a/copy-of-a 嵌套副本——VS Code 同款拒绝；动作各说一句 ⛔ 错归因）', () => {
    const src = readFileSync(join(REPO, 'src', 'app', 'ExplorerOps.tsx'), 'utf8');
    const at = src.indexOf('const pasteInto');
    expect(at, 'pasteInto 没了——本尺的锚要跟着搬').toBeGreaterThan(0);
    const seg = src.slice(at, at + 2200).split('\n').filter((l) => !l.trimStart().startsWith('//')).join('\n');   // 先抹注释——注释掉判据 ≠ 接上线
    // copy 支（conflictFreeCopyName 那一族）也必须先过子树判据——判相邻行序列
    // （⛔ 窗口式捞：剪切支的同款判据就在楼上，捞宽了＝钝钉〔那课刚上过〕）。
    expect(seg, 'copy 支没落子树判据（造 a/copy-of-a 那格——判据要紧贴拷名行）')
      .toMatch(/if \(isDescendantTarget\(p, dir\)\) \{ blocked\.push\(name\); continue; \}\s*\n\s*const to = conflictFreeCopyName/);
    // 两族各一句（动作说错＝错归因）：cut＝移进、copy＝复制进
    expect(seg).toContain("c.mode === 'cut' ? t('不能把文件夹移进它自己里面。') : t('不能把文件夹复制进它自己里面。')");
    const en = readFileSync(join(REPO, 'src', 'i18n', 'en.ts'), 'utf8');
    expect(en).toContain("'不能把文件夹复制进它自己里面。'");
  });
});
