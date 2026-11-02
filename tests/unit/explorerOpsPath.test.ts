/**
 * R421 测试面补齐：ExplorerOps 的路径处理纯函数（复制路径/删除标题/让位命名的共用底座）。
 * 此前只有 r369/r370 浏览器活闸摸过 UI 面——`absPath` 折形、`nameOfId` 三族截法、
 * `conflictFreeCopyName` 的「副本 (n)」起号这些字符串语义从未被 vitest 钉过。
 * ⚠ 桥全 mock（本文件只测纯函数，⛔ 让 tauri 模块进射程）；产品侧改动＝六颗 helper 加 `export`
 *   关键字（行为逐字不变）。locale 缺省 zh-CN ⇒ t('副本') 回原文「副本」。
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../src/lib/host/desktop', () => ({
  bridgeChildrenOf: vi.fn(),
  bridgeCopyPath: vi.fn(),
  bridgeCreateFile: vi.fn(),
  bridgeCreateFolder: vi.fn(),
  bridgeNewDoc: vi.fn(),
  bridgeRenamePath: vi.fn(),
  bridgeDeletePath: vi.fn(),
  bridgeSetDocRole: vi.fn(),
  bridgeMaterializeBindings: vi.fn(),
  bridgeRevealPath: vi.fn(),
}));

import {
  absPath, parentDirOf, nameOfId, nameOfPath, dirOfId, conflictFreeCopyName,
} from '../../src/app/ExplorerOps';

describe('absPath：rel → 绝对路径（复制路径用——桌面壳正本 Windows，统一折 `\`）', () => {
  it('①普通拼接＋rel 的 `/` 全折成 `\`', () => {
    expect(absPath('D:\\proj', 'a/b.v')).toBe('D:\\proj\\a\\b.v');
  });
  it('②根尾斜杠（单/双、正/反）先裁——⛔ 拼出 `D:\\proj\\\\a`', () => {
    expect(absPath('D:\\proj\\', 'a')).toBe('D:\\proj\\a');
    expect(absPath('D:/proj/', 'x/y')).toBe('D:/proj\\x\\y');
  });
  it('③rel 无目录段＝根层文件', () => {
    expect(absPath('D:\\proj', 'top.v')).toBe('D:\\proj\\top.v');
  });
});

describe('parentDirOf / nameOfPath：rel 的两半拆解（失效链提示＋确认框标题）', () => {
  it('④parentDirOf：末 `/` 前＝父目录；根层文件＝空串（空串＝工程根）', () => {
    expect(parentDirOf('a/b/c.v')).toBe('a/b');
    expect(parentDirOf('b.v')).toBe('');
    expect(parentDirOf('a/')).toBe('a');
  });
  it('⑤nameOfPath：末段名；无斜杠＝整名；尾斜杠（pop 出空串）回落整串', () => {
    expect(nameOfPath('a/b.v')).toBe('b.v');
    expect(nameOfPath('x')).toBe('x');
    expect(nameOfPath('a/')).toBe('a/');
  });
});

describe('树 id 族的截法（nameOfId / dirOfId——三族契约的显示层半边）', () => {
  it('⑥叶子三族同式：截到首个 `:` 之后取末段', () => {
    expect(nameOfId('src:sub/top.v')).toBe('top.v');
    expect(nameOfId('doc:readme.md')).toBe('readme.md');
    expect(nameOfId('u:sub/top.v')).toBe('top.v');
    expect(nameOfId('src:top.v')).toBe('top.v');
  });
  it('⑦文件夹 `dir:<kind>:<path>`：kind 段自己也带冒号——第二个 `:` 之后才是路径', () => {
    expect(nameOfId('dir:src:sub/deep')).toBe('deep');
    expect(nameOfId('dir:u:a/b')).toBe('b');
    expect(nameOfId('dir:doc:x')).toBe('x');
  });
  it('⑧dirOfId：按 kind 长度定截点（src/doc 三字符、u 一字符）', () => {
    expect(dirOfId('dir:src:sub/deep', 'src')).toBe('sub/deep');
    expect(dirOfId('dir:doc:x', 'doc')).toBe('x');
    expect(dirOfId('dir:u:a/b', 'u')).toBe('a/b');
  });
});

describe('conflictFreeCopyName：copy 粘贴的让位命名（VS Code 语义・仓内 ` (n)` 先例）', () => {
  it('⑨不撞名＝原名直通', () => {
    expect(conflictFreeCopyName('a.v', new Set(['b.v']))).toBe('a.v');
    expect(conflictFreeCopyName('a.v', new Set())).toBe('a.v');
  });
  it('⑩首撞→「name 副本.ext」——扩展名保原样（lastIndexOf 切，`a.b.v` 只切末段）', () => {
    expect(conflictFreeCopyName('a.v', new Set(['a.v']))).toBe('a 副本.v');
    expect(conflictFreeCopyName('a.b.v', new Set(['a.b.v']))).toBe('a.b 副本.v');
  });
  it('⑪再撞→「name 副本 (1).ext」起号，连撞连升', () => {
    const taken2 = new Set(['a.v', 'a 副本.v']);
    expect(conflictFreeCopyName('a.v', taken2)).toBe('a 副本 (1).v');
    const taken3 = new Set(['a.v', 'a 副本.v', 'a 副本 (1).v']);
    expect(conflictFreeCopyName('a.v', taken3)).toBe('a 副本 (2).v');
  });
  it('⑫点首名判据＝末个点在 0：`.gitignore` 整名加后缀（目录式）；`.verilogviz.json` 仍按文件切 `.json`', () => {
    expect(conflictFreeCopyName('.gitignore', new Set(['.gitignore']))).toBe('.gitignore 副本');
    expect(conflictFreeCopyName('.verilogviz.json', new Set(['.verilogviz.json']))).toBe('.verilogviz 副本.json');
    expect(conflictFreeCopyName('folder', new Set(['folder']))).toBe('folder 副本');
  });
});
