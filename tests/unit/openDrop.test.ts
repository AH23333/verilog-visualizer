/**
 * UI 拉齐批 B72 闸：打开与拖放——
 *  ① externalDrop 纯逻辑（二进制判据／行 id → 目标目录／拷入编排〔读文→判二进制→createFile，逐颗独立〕／汇报句）；
 *  ② 接线源码钉（资源管理器节体三事件＋高亮类／编辑区两事件＋拷入并打开链／窗级兜底两区让路／欢迎页新建行）；
 *  ③ 读数钉（编辑区页内拖开链在册〔批次⑫-A③〕；最近工程链在册——重启可点开＝openProjectWindow(plainPath(r)) 同一颗）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  isLikelyBinaryText, dropDirOfRowId, copyOsFilesIntoProject, copyOutcomeLine, type OsFileLike,
} from '../../src/app/externalDrop';

describe('B72 ①：externalDrop 纯逻辑', () => {
  it('二进制判据：NUL／U+FFFD＝坏形状；普通文本放行', () => {
    expect(isLikelyBinaryText('module a; endmodule')).toBe(false);
    expect(isLikelyBinaryText('a\0b')).toBe(true);
    expect(isLikelyBinaryText('中文正文�尾部')).toBe(true);
  });
  it('行 id → 目标目录：目录行＝自身、文件行＝父目录、空白/注伪行＝工程根', () => {
    expect(dropDirOfRowId(null)).toBe('');
    expect(dropDirOfRowId('dir:u:sub/x')).toBe('sub/x');
    expect(dropDirOfRowId('u:a/b.v')).toBe('a');
    expect(dropDirOfRowId('u:top.v')).toBe('');
    expect(dropDirOfRowId('note:sub')).toBe('');
  });
  it('拷入编排：文本拷进、二进制跳过、带路径名跳过、读失败与写失败各归各账（逐颗独立）', async () => {
    const files: OsFileLike[] = [
      { name: 'a.v', text: () => Promise.resolve('module a; endmodule') },
      { name: 'b.bin', text: () => Promise.resolve('x\0y') },
      { name: 'sub/c.v', text: () => Promise.resolve('module c; endmodule') },
      { name: 'd.v', text: () => Promise.reject(new Error('read denied')) },
      { name: 'e.v', text: () => Promise.resolve('module e; endmodule') },
    ];
    const calls: Array<[string, string]> = [];
    const outcome = await copyOsFilesIntoProject('sub', files, (rel, content) => {
      calls.push([rel, content]);
      if (rel.endsWith('e.v')) return Promise.reject(new Error('write denied'));
      return Promise.resolve({ path: rel });
    });
    expect(calls, '只有 a/e 两颗走到 createFile（e 写拒）').toEqual([
      ['sub/a.v', 'module a; endmodule'],
      ['sub/e.v', 'module e; endmodule'],
    ]);
    expect(outcome.copied).toEqual([{ name: 'a.v', path: 'sub/a.v' }]);
    expect(outcome.skipped).toEqual(['b.bin', 'sub/c.v']);
    expect(outcome.failed).toEqual(['d.v', 'e.v']);
  });
  it('汇报句：空账＝空串；三段照实拼（拷进/跳过/失败）', () => {
    expect(copyOutcomeLine({ copied: [], skipped: [], failed: [] }, '工程根')).toBe('');
    const line = copyOutcomeLine({
      copied: [{ name: 'a.v', path: 'a.v' }], skipped: ['b.bin'], failed: ['d.v'],
    }, '工程根');
    expect(line).toContain('已拷进 1 个文件到 工程根');
    expect(line).toContain('跳过 1 个（二进制或名字不合法）：b.bin');
    expect(line).toContain('1 个没能拷入：d.v');
  });
});

describe('B72 ②：接线源码钉', () => {
  it('资源管理器节体三事件＋高亮类＋失效链', () => {
    const tree = readFile('src/app/UnifiedTree.tsx');
    expect(tree).toContain('onDragOver={onOsDragOver}');
    expect(tree).toContain('onDragLeave={onOsDragLeave}');
    expect(tree).toContain('onDrop={onOsDrop}');
    expect(tree).toContain('ide-sec-osdrop');
    expect(tree).toContain('copyOsFilesIntoProject(dir, files');
    expect(tree).toContain('invalidateDirs([dir])');
  });
  it('编辑区两事件＋拷入并打开链', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('dropOsFilesIntoEditor');
    expect(shell).toContain('copyOsFilesIntoProject(');
    expect(shell).toContain('isDocRel(c.path)) openDoc(c.path);');
    expect(shell).toContain('openSource(c.path);');
  });
  it('窗级兜底两区让路（⛔ 抢资源管理器/编辑区的枪）', () => {
    const guard = readFile('src/app/dragOpen.ts');
    expect(guard).toContain('[data-workbench-section="u"], .ide-editor-host');
    expect(guard).toContain('inHandledZone');
  });
  it('欢迎页四件套之「新建」行＋高亮样式钉', () => {
    const home = readFile('src/app/Home.tsx');
    expect(home).toContain('data-home-new-doc');
    expect(home).toContain('onClick={createDoc}');
    const css = readFile('src/app/ide.css');
    expect(css).toContain('.ide-sec-body.ide-sec-osdrop');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'已拷进 {n} 个文件到 {dir}':");
    expect(en).toContain("'跳过 {n} 个（二进制或名字不合法）：{names}':");
    expect(en).toContain("'{n} 个没能拷入：{names}':");
    expect(en).toContain('系统文件请拖到侧栏「资源管理器」');
  });
});

describe('B72 ③：读数钉（既有链在册）', () => {
  it('编辑区页内拖开链在册（批次⑫-A③：leaves → openDoc/openSource 分流）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('const rels = getDraggingLeaves();');
    expect(shell).toContain('if (isDocRel(rel)) openDoc(rel);');
  });
  it('最近工程重启可点开（Home 行 → openProjectWindow(plainPath(r)) 同一颗决策臂）', () => {
    const home = readFile('src/app/Home.tsx');
    expect(home).toContain('data-home-recent-item');
    expect(home).toContain('openProjectWindow(plainPath(r))');
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
