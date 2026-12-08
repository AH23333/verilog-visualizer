/**
 * 批次④：两条降级处理。
 *   ① classifyDiskError/diskGoneMessage 纯函数真跑（三态判定咬 os error 编号——本地化免疫；
 *      21 串咬 2 的边界、二进制两条来源、tooLarge/unknown 诚实腿）。
 *   ② 接线面源码钉（ideShell.test.ts 同族手法，独立文件⛔ 动共享夹具）：
 *      IdeShell 的 latch/横幅/三态脸/模态让路 + closeGuard 的互斥三腿。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { classifyDiskError, diskGoneMessage } from '../../src/app/externalChange';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `批次④ 文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

describe('classifyDiskError：读腿炸的三态判定（尺咬 os error 编号，⛔ 咬本地化句子）', () => {
  it('①被删＝os error 2/3（Windows/Unix 两种编号；含构建目录消失竞速）', () => {
    expect(classifyDiskError('[API_HANDLER_ERROR] 读 top.v 失败: The system cannot find the file specified. (os error 2)')).toBe('deleted');
    expect(classifyDiskError('[API_HANDLER_ERROR] 读 top.v 失败: No such file or directory (os error 2)')).toBe('deleted');
    expect(classifyDiskError('[API_NOT_FOUND] childrenOf 读不到 target/debug/.fingerprint（系统找不到指定的路径。 (os error 3)）')).toBe('deleted');
  });
  it('②换成目录＝os error 5（Windows 拒访问）/ 21（Unix Is a directory）', () => {
    expect(classifyDiskError('[API_HANDLER_ERROR] 读 a.json 失败: Access is denied. (os error 5)')).toBe('directory');
    expect(classifyDiskError('[API_HANDLER_ERROR] 读 a.json 失败: Is a directory (os error 21)')).toBe('directory');
  });
  it('③「os error 21」⛔ 被「os error 2」串咬（\\b 定界的回归钉）', () => {
    expect(classifyDiskError('Is a directory (os error 21)')).toBe('directory');
  });
  it('④变二进制两条来源：宿主 NUL 探针句（自家产）＋ std UTF-8 拒（域内 .v）', () => {
    expect(classifyDiskError('[API_BAD_REQUEST] readAnyText 没读：a.bin 是二进制文件——文本编辑器⛔ 冒充能看')).toBe('binary');
    expect(classifyDiskError('[API_HANDLER_ERROR] 读 top.v 失败: stream did not contain valid UTF-8')).toBe('binary');
  });
  it('⑤超帽＝tooLarge；判不出＝unknown（⛔ 硬归类）', () => {
    expect(classifyDiskError('[API_TOO_LARGE] readAnyText 没读：big.txt 共 3000000 字节超帽 2097152')).toBe('tooLarge');
    expect(classifyDiskError('[API_HANDLER_ERROR] 读 x 失败: 权限不够')).toBe('unknown');
    expect(classifyDiskError('')).toBe('unknown');
  });
});

describe('diskGoneMessage：三态实话句，判不出沿用旧通用句＋原文', () => {
  it('三态各给「编辑器里那份还在＋保存会怎样」，⛔ 把 OS 原文糊上脸', () => {
    expect(diskGoneMessage('deleted', 'raw')).toContain('这份文件在盘上已经没有了');
    expect(diskGoneMessage('directory', 'raw')).toContain('现在是目录、不是文件');
    expect(diskGoneMessage('binary', 'raw')).toContain('现在是二进制文件');
    expect(diskGoneMessage('deleted', 'raw'), '实话句不附原文').not.toContain('raw');
  });
  it('unknown/tooLarge＝旧通用句＋原始报错（诚实腿不裁）', () => {
    expect(diskGoneMessage('unknown', 'os 原文')).toContain('盘上这份文件读不出来了（可能已被删除或替换）：os 原文');
    expect(diskGoneMessage('tooLarge', '超帽原文')).toContain('超帽原文');
  });
});

describe('批次④ 源码钉：closeGuard 互斥三腿', () => {
  const cg = stripComments(read('src/app/closeGuard.ts'));
  it('开自己前等 quickInput 空闲（冲突框在场⛔ 压第二张 dialog）', () => {
    // 锚随主人搬（审查 C2 给这颗加了超时兜底：交回 boolean・超时仍继续弹但要如实说——旧锚「: Promise<void>」
    // 那一形已不在，判据一颗没松）：主人在场・空闲由 `getActiveRequest` 说・排队腿在 openDialog **之前**吃它。
    expect(cg, '等空闲那颗主人没了＝排队腿闭眼压第二张 dialog').toContain('export function whenQuickInputIdle(');
    expect(cg, '空闲判据＝队首结算（getActiveRequest 回 null），⛔ 换成别颗旗').toContain('if (!getActiveRequest())');
    const waitAt = cg.indexOf('await whenQuickInputIdle();');
    expect(waitAt, '排队腿⛔ 再不等 quickInput 空闲＝冲突框上压第二张 dialog').toBeGreaterThan(-1);
    expect(waitAt, '等空闲排到 openDialog 之后＝照样压一张，等个寂寞').toBeLessThan(cg.indexOf('return openDialog(name);'));
  });
  it('dialog 在场标志（消费端＝watch 对账腿让路）', () => {
    expect(cg).toContain('export function isCloseGuardDialogOpen(): boolean { return dialogVisible; }');
    expect(cg).toContain('dialogVisible = true;');
    expect(cg).toContain('dialogVisible = false;');
  });
  it('合成 Ctrl+S 轮询：用户正对冲突框做决定时⛔ 计超时（但楔死有天窗——④ 那批）', () => {
    expect(cg).toContain('while (Date.now() < deadline || getActiveRequest()) {');
    expect(cg, '人等框照延期（批次④语义不动）').toContain('deadline = Math.max(deadline, Date.now() + 5000);');
    expect(cg, '但永远等不行——楔死帽在案').toContain('if (Date.now() >= wedgeDeadline) {');
  });
});

describe('批次④ 源码钉：IdeShell 三态降级接线＋模态互斥', () => {
  const shell = stripComments(read('src/app/IdeShell.tsx'));
  it('latch＋横幅：同态连拍⛔ 刷 toast，读回即撤', () => {
    expect(shell).toContain('const [diskGone, setDiskGone] = useState<{ kind: DiskErrorKind; msg: string } | null>(null);');
    expect(shell).toContain('if (diskGoneLatchedRef.current !== kind) {');
    expect(shell).toContain('setDiskGone(null); diskGoneLatchedRef.current = null;');
    expect(shell).toContain('data-workbench-source-disk-gone');
  });
  it('三条炸腿（初读/保存前对账/watch 拍/手动重载）都走三态判据', () => {
    expect(shell).toContain('const openErrMsg = (raw: string): string => {');
    expect(shell).toContain('{openErrMsg(err)}');
    expect(shell, 'watch 拍炸腿').toContain('if (live) reportDiskGone(e);');
    expect(shell, '保存前对账炸腿（8 格缩进＝saveDirtyNow 独有）').toContain('\n        reportDiskGone(e);');
    expect(shell, '手动重载炸腿（6 格缩进＝doReloadFromDisk 独有）').toContain('\n      reportDiskGone(e);');
    expect(shell).toContain('const kind = classifyDiskError(w);');
    expect(shell).toContain('const msg = diskGoneMessage(kind, w);');
  });
  it('watch 对账让路 closeGuard dialog（模态互斥另一向）', () => {
    expect(shell).toContain('if (askOpenRef.current || isCloseGuardDialogOpen()) { recheckRef.current = true; return; }');
  });
  it('重载后版本号补拍：正文仍等于刚装载的那份才补基线（用户已输入则保脏）', () => {
    expect(shell).toContain('const loaded = model.getValue();');
    expect(shell).toContain('queueMicrotask(() => {');
    expect(shell).toContain('if (editorRef.current !== ed || model.getValue() !== loaded) return;');
    expect(shell).toContain('savedVersionIdRef.current = model.getVersionId();');
  });
});
