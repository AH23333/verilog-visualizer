// R280 刀一 · 第二片：行为格（假盘四验）
// R280／#179 扩展壳回退网本体四验（桌面 snapshots.rs 六格的 TS 镜像；假盘跑、⛔ 真机依赖）。
// 语义＝网头文件那四条：覆盖留旧版／新建直写／根外直写／槽位父链与 seq 递增照桌面同形。
// 接线＝vitest 全局 alias `vscode`→vscodeApiStub（内存盘），同 extensionHost 的吃法。
import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('R280／#179 writeWithSnapshotFs：网本体', () => {
  let vscode: any;
  beforeEach(async () => {
    vi.resetModules();
    vscode = await import('vscode');
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/proj'), name: 'p', index: 0 }] });
  });
  const enc = new TextEncoder();
  const uri = (p: string) => vscode.Uri.file(p);
  const seed = async (p: string, s: string) => { await vscode.workspace.fs.writeFile(uri(p), enc.encode(s)); };
  const read = async (p: string) => new TextDecoder().decode(await vscode.workspace.fs.readFile(uri(p)));
  const exists = async (p: string) => { try { await vscode.workspace.fs.stat(uri(p)); return true; } catch { return false; } };

  it('覆盖留旧版：旧文进 .vv/snapshots/1/<rel>、index.jsonl 记一行、正文换新', async () => {
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/proj'), name: 'p', index: 0 }] });
    const { writeWithSnapshotFs } = await import('../../extension/src/snapshots');
    await seed('D:/proj/a.djs', 'OLD');
    await writeWithSnapshotFs(uri('D:/proj/a.djs'), enc.encode('NEW'));
    expect(await read('D:/proj/a.djs'), '正文换新').toBe('NEW');
    expect(await read('D:/proj/.vv/snapshots/1/a.djs'), '旧版进槽（seq 从 1 起⇔桌面 next_seq）').toBe('OLD');
    const idx = await read('D:/proj/.vv/snapshots/index.jsonl');
    const line = JSON.parse(idx.trim());
    expect([line.seq, line.rel, line.oldBytes, line.newBytes], 'index 行⇔桌面键序').toEqual([1, 'a.djs', 3, 3]);
    expect(typeof line.at, 'at 那颗存在（epoch 毫秒）').toBe('number');
  });
  it('新建走直写：没有上一版＝⛔ 留槽（⇔桌面 ② 支）', async () => {
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/proj'), name: 'p', index: 0 }] });
    const { writeWithSnapshotFs } = await import('../../extension/src/snapshots');
    await writeWithSnapshotFs(uri('D:/proj/new.djs'), enc.encode('FRESH'));
    expect(await read('D:/proj/new.djs')).toBe('FRESH');
    expect(await exists('D:/proj/.vv/snapshots/1/new.djs'), '新建档却留了槽＝桌面 ② 支分岔').toBe(false);
  });
  it('根外直写：workspace 之外的落点＝透传，⛔ 往这顶 .vv/ 塞别人的档（⇔桌面 ① 支）', async () => {
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/proj'), name: 'p', index: 0 }] });
    const { writeWithSnapshotFs } = await import('../../extension/src/snapshots');
    await seed('C:/elsewhere/x.djs', 'OUTER');
    await writeWithSnapshotFs(uri('C:/elsewhere/x.djs'), enc.encode('OUTER2'));
    expect(await read('C:/elsewhere/x.djs')).toBe('OUTER2');
    expect(await exists('D:/proj/.vv/snapshots/1/C:/elsewhere/x.djs'), '根外那颗被塞进本工程的槽').toBe(false);
  });
  it('深层档留目录形状＋seq 递增⇔桌面 slot=…/seq/rel', async () => {
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/proj'), name: 'p', index: 0 }] });
    const { writeWithSnapshotFs } = await import('../../extension/src/snapshots');
    await vscode.workspace.fs.createDirectory(uri('D:/proj/sub/deep'));
    await seed('D:/proj/sub/deep/b.v', 'B1');
    await writeWithSnapshotFs(uri('D:/proj/sub/deep/b.v'), enc.encode('B2'));
    expect(await read('D:/proj/.vv/snapshots/1/sub/deep/b.v'), '槽位保原相对名').toBe('B1');
    await writeWithSnapshotFs(uri('D:/proj/sub/deep/b.v'), enc.encode('B3'));
    expect(await read('D:/proj/.vv/snapshots/2/sub/deep/b.v'), '第二版槽按 seq 递增＝B2 的上一版').toBe('B2');
    expect(await read('D:/proj/sub/deep/b.v')).toBe('B3');
  });
  it('帽与 index 随剪：25 写后最老槽删、索引零幽灵行（⇔Rust cap 格 TS 镜像）', async () => {
    const { writeWithSnapshotFs } = await import('../../extension/src/snapshots');
    await seed('D:/proj/c.djs', 'v0');
    for (let k = 1; k <= 25; k++) await writeWithSnapshotFs(uri('D:/proj/c.djs'), new TextEncoder().encode('v' + k));
    const dirs = (await vscode.workspace.fs.readDirectory(uri('D:/proj/.vv/snapshots')) as Array<[string, number]>).filter(([n]) => /^\d+$/.test(n)).map((pair) => Number(pair[0])).sort((a, b) => a - b);
    expect(dirs.length, '活槽恰等于帽').toBe(20);
    expect(dirs[0], '最老三槽 seq1..3 必须已删').toBe(6);
    const idx = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri('D:/proj/.vv/snapshots/index.jsonl')));
    const lines = idx.trim().split('\n');
    expect(lines.length, 'index 行数随剪＝活槽数').toBe(20);
    expect(lines.map((ln) => Number((ln.match(/\u0022seq\u0022:(\d+)/) as RegExpMatchArray)[1])).some((s2) => s2 < 6), '幽灵行（seq<6 的槽已删而索引还指）').toBe(false);
  });
});