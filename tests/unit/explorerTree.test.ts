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
  /** pasteInto 的**整个函数体**（锚→收尾那颗 `};`），⛔ 魔法字数窗口：R436 现读那颗「移进自己」的
   *  诚实文案已被 M3 那批的改动推到 1879 字处，旧的 1800 窗口把它捞在外面＝尺红而产品没坏。
   *  窗口由函数边界算，加几行注释/几颗判据都⛔ 再把句子挤出去（同 windowOpenMode 那把尺的修法）。 */
  const pasteBody = (): string => {
    const src = readFileSync(join(REPO, 'src', 'app', 'ExplorerOps.tsx'), 'utf8');
    const at = src.indexOf('const pasteInto');
    expect(at, 'pasteInto 没了——本尺的锚要跟着搬').toBeGreaterThan(0);
    const end = src.indexOf('\n  };', at);
    expect(end, 'pasteInto 的收尾锚没了（函数搬进别的缩进层？）——⛔ 退回魔法字数').toBeGreaterThan(at);
    return src.slice(at, end + 5).split('\n').filter((l) => !l.trimStart().startsWith('//')).join('\n');   // 先抹注释——注释掉判据 ≠ 接上线
  };
  it('pasteInto 的 cut 支走 isDescendantTarget（事前拦＋诚实文案，⛔ 宿主原始 OS 错）', () => {
    const seg = pasteBody();
    expect(seg, 'cut 支没落子树判据（拖拽链有、粘贴链漏的那格回来了）').toContain('isDescendantTarget(p, dir)');
    expect(seg, '被拦的要有一句人话（现成键：不能把文件夹移进它自己里面。）').toContain('不能把文件夹移进它自己里面。');
  });
  it('pasteInto 的 copy 支同挡（C4：a/copy-of-a 嵌套副本——VS Code 同款拒绝；动作各说一句 ⛔ 错归因）', () => {
    const seg = pasteBody();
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

describe('hunt-多选批量：M3 剪切留板 / M4 目录台账按颗摘 / M12 零成功不空刷', () => {
  const segOf = (file: string, anchor: string, span: number): string => {
    const src = readFileSync(join(REPO, 'src', 'app', file), 'utf8');
    const at = src.indexOf(anchor);
    expect(at, `${file} 的锚「${anchor}」没了——本尺的锚要跟着搬`).toBeGreaterThan(0);
    return src.slice(at, at + span).split('\n').filter((l) => !l.trimStart().startsWith('//')).join('\n');   // 先抹注释——注释掉判据 ≠ 接上线
  };

  it('M3：剪切清板只在全成时（failures/blocked 任一非空＝板留着＋保留句并进同一条 flash）', () => {
    const seg = segOf('ExplorerOps.tsx', 'const pasteInto', 2600);
    expect(seg, '清板条件（全成才清——旧形恒清＝没移走的没法重试・R666g F1 板迁 explorerClipboard 后仍同源）').toContain("clipRef.current === c && failures.length === 0 && blocked.length === 0) clipRef.current = null;");
    expect(seg, '保留句并进失败那句（⛔ 另发一颗 flash 盖掉清单——单 toast 后盖前）').toContain("+ keepNote);");
    expect(seg, 'keepNote 在 cut＋有未成就时非空').toContain("c.mode === 'cut' && (failures.length > 0 || blocked.length > 0) ? t('（剪贴板保留着——没移走的可再粘一次）') : '';");
    const en = readFileSync(join(REPO, 'src', 'i18n', 'en.ts'), 'utf8');
    expect(en).toContain("'（剪贴板保留着——没移走的可再粘一次）'");
  });

  it('M4：多选删目录的台账摘除按颗判（dirRels——isDir 在多选恒 false＝旧判据一次没跑）', () => {
    const ops = readFileSync(join(REPO, 'src', 'app', 'ExplorerOps.tsx'), 'utf8');
    expect(ops, 'DialogState delete 形带 dirRels（多选里哪些 target 是目录）').toContain('dirRels?: string[]');
    expect(ops, 'openUnifiedDelete 多选分支传 dirRels').toContain('dirRels: selInfo.filter((s) => s.isDir).map((s) => s.rel)');
    const seg = segOf('ExplorerOps.tsx', "d.mode === 'delete'", 1600);
    expect(seg, 'commit 循环按颗判（dirRels 含的目录摘台账——死 rel 不再残留）').toContain('d.dirRels?.includes(d.targets[i])');
  });

  it('M12：onMove 有真落定才两刷（landed 标志——旧判据 dirs 恒非空＝零成功也空刷）', () => {
    // R497（wb39 C-1）追记：窗口 4200→5200——C-1 分脸在 onMove 内加了行，旧窗口够不到底
    // （锚与判据原样，只是加长观察窗）。
    const seg = segOf('UnifiedTree.tsx', 'const onMove', 5200);
    expect(seg, 'landed 标志声明').toContain('let landed = false;');
    expect(seg, '真落定记账').toContain('landed = true;');
    expect(seg, '两刷条件化（零成功成功＝⛔ 空刷状态栏——头注原话兑现）').toMatch(/if \(landed\) \{\s*\n\s*onFsChanged\?\.\(\);\s*\n\s*invalidateDirs/);
    expect(seg, '旧恒真判据摘除').not.toContain('if (dirs.size > 0) onFsChanged?.();');
  });

  it('R497 wb39 C-1：覆盖移动删源失败分脸（copy 已落＝两份说破＋照实刷）', () => {
    const seg = segOf('UnifiedTree.tsx', 'const onMove', 5000);
    expect(seg, '半边脸台账在册').toContain('const partials: string[] = [];');
    expect(seg, 'copy 落定记号（删源失败前的盘面真值）').toContain('copyLanded = true;');
    expect(seg, 'catch 分脸（半边进 partials，⛔ 混进「没能移动」装源没动过）').toContain('if (copyLanded) {');
    expect(seg, '半边也是真落定（目标层已多一份＝要刷，⛔ 树不动装没发生）').toMatch(/if \(copyLanded\) \{\s*\n\s*landed = true;/);
    expect(seg, '半边脸汇总键').toContain("t('有 {n} 颗覆盖移动删源失败——目标已是两份，请手动处理源：', { n: partials.length })");
    const en = readFileSync(join(REPO, 'src', 'i18n', 'en.ts'), 'utf8');
    expect(en).toContain("'有 {n} 颗覆盖移动删源失败——目标已是两份，请手动处理源：'");
  });
});
