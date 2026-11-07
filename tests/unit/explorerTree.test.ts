/**
 * R421 测试面补齐：explorer 层级树合成器（src/app/explorerTree.ts）的纯逻辑单测。
 * 此前该文件只有 ideShell.test.ts ⑧ 的源码文本断言＋一颗 import 冒烟——建树防御
 * （`..` 整条跳过・文件/目录同名冲突先到者得・`__proto__` 段名安全）从未被行为级钉住，
 * 恰是最容易回归的地方。纯函数、零 DOM、零桥——本刀⛔ 动产品逻辑。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { relOfUnifiedLeaf, relOfUnifiedDir, relOfUnifiedId, dragTargetPath, isDescendantTarget } from '../../src/app/explorerTree';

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
