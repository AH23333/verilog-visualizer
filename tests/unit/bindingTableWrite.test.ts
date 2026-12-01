/**
 * 5b92277 同尺（绑定完整性④·扩展壳半）尺：绑定表坏成 null 时**写面如实拒 不会静默重建**——
 *  ① readMetaForWrite 三案真跑（缺席建一张〔合法支照旧〕／在场读不动拒＋盘字节原样〔⛔ 盖写〕
 *    ／JSON 坏拒／非对象拒）；
 *  ② 好表照旧（在用的绑定一颗不丢——静默抹的反义案）；
 *  ③ 写面三处换臂接线钉（setBindingInDir／setDocBindings／putBindingsInDir）＋根表 readMeta
 *    同臂（togglePartRole／migrate 根表支全族入座）；
 *  ④ 读面口径不动（bindingsForFile 对坏表跳过〔⛔ 抛〕＋readMetaAt 对坏表照回 null——
 *    「读面⛔ 拒成 Err 是另一颗的账」在案）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';

const stub = vscode as unknown as {
  resetMachine: (patch?: { workspaceFolders?: Array<{ uri: unknown; name: string; index: number }> }) => void;
  seedText: (p: string, text: string) => void;
  Uri: { file: (p: string) => unknown };
  workspace: { fs: { readFile: (u: unknown) => Promise<Uint8Array> } };
};
const ROOT = 'D:/proj';
const read = (p: string): string => readFileSync(join(__dirname, '..', '..', p), 'utf8');
const readDisk = async (rel: string): Promise<string> =>
  new TextDecoder().decode(await stub.workspace.fs.readFile(stub.Uri.file(`${ROOT}/${rel}`)));

beforeEach(() => {
  stub.resetMachine({ workspaceFolders: [{ uri: stub.Uri.file(ROOT), name: 'proj', index: 0 }] });
});

/** 最小 ExtensionContext（projectRoot 走 workspaceFolders[0]——余键照 extensionHost 形）。 */
const ctx = () => ({
  subscriptions: [] as never[],
  extensionUri: stub.Uri.file('D:/ext'),
  globalStorageUri: stub.Uri.file('D:/global'),
} as never);

describe('5b92277 同尺 ①：readMetaForWrite 三案真跑（写面公开臂打入）', () => {
  it('缺席＝建一张（setBindingInDir 合法支照旧——绑定落进新表）', async () => {
    const { setBindingInDir } = await import('../../extension/src/sandboxFiles');
    await setBindingInDir(ctx(), '', 'counter', 'lib/counter.djs');
    const disk = JSON.parse(await readDisk('.verilogviz.json')) as { bindings: Record<string, string> };
    expect(disk.bindings.counter, '缺席建表＋绑定落进').toBe('lib/counter.djs');
  });
  it('JSON 坏＝如实拒（HANDLER_ERROR 点名表路径＋修法）＋**盘字节原样**（⛔ 静默抹空盖写）', async () => {
    const bad = '{oops 这不是 json';
    await stub.seedText(`${ROOT}/.verilogviz.json`, bad);
    const { setBindingInDir } = await import('../../extension/src/sandboxFiles');
    // 拒约捕获（TS 5.8 CFA 会把 try/catch 赋值的变量窄成 never——.then 两路绕开，语义同一颗）
    const err = await setBindingInDir(ctx(), '', 'counter', 'lib/counter.djs').then(
      () => null as null,
      (e: unknown) => e as { code?: string; message?: string; hint?: string },
    );
    expect(err?.code, '坏表拒码').toBe('HANDLER_ERROR');
    expect(err?.message, '点名表与「不会静默重建」').toContain('.verilogviz.json');
    expect(err?.message).toContain('不会静默重建');
    expect(err?.hint, '修法（修好或删掉重建）').toContain('删掉它');
    expect(await readDisk('.verilogviz.json'), '坏表字节原样（没被盖写——数据没二次损坏）').toBe(bad);
  });
  it('非对象＝同拒（形状坏）；好表＝在用的绑定一颗不丢（静默抹的反义案）', async () => {
    await stub.seedText(`${ROOT}/.verilogviz.json`, '[1,2]');
    const { setBindingInDir } = await import('../../extension/src/sandboxFiles');
    await expect(setBindingInDir(ctx(), '', 'counter', 'lib/counter.djs')).rejects.toMatchObject({ code: 'HANDLER_ERROR' });
    await stub.seedText(`${ROOT}/.verilogviz.json`, JSON.stringify({ circuits: [], bindings: { adder: 'lib/adder.djs' }, customKey: { keep: 1 } }) + '\n');
    await setBindingInDir(ctx(), '', 'counter', 'lib/counter.djs');
    const disk = JSON.parse(await readDisk('.verilogviz.json')) as { bindings: Record<string, string>; customKey: { keep: number } };
    expect(disk.bindings.adder, '旧绑定还在（没被抹成空表再盖写）').toBe('lib/adder.djs');
    expect(disk.bindings.counter, '新绑定落进').toBe('lib/counter.djs');
    expect(disk.customKey, '_extra 私货保序（好表私货不丢）').toEqual({ keep: 1 });
  });
});

describe('5b92277 同尺 ④：读面口径不动（⛔ 拒成 Err 是另一颗的账）', () => {
  it('bindingsForFile 对坏表＝跳过（⛔ 抛）；readMetaAt 对坏表＝null（原样）', async () => {
    await stub.seedText(`${ROOT}/.verilogviz.json`, '{oops');
    const { bindingsForFile, readMetaAt } = await import('../../extension/src/sandboxFiles');
    await expect(bindingsForFile(ctx(), 'src/top.djs')).resolves.toEqual({});
    await expect(readMetaAt(ctx(), '')).resolves.toBeNull();
  });
});

describe('5b92277 同尺 ③：写面三处换臂接线钉（不会静默重建回潮）', () => {
  const sf = read('extension/src/sandboxFiles.ts');
  it('三处写面＋根表 readMeta 全走 readMetaForWrite；读面 readMetaAt 原样', () => {
    const arm = "await readMetaForWrite(context, dir);";
    expect((sf.match(new RegExp(arm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) ?? []).length,
      '写面三处（setBindingInDir／setDocBindings／putBindingsInDir）').toBe(3);
    expect(sf, '根表臂（togglePartRole／migrate 根表支全族入座）').toContain('return readMetaForWrite(context, \'\');');
    expect(sf, '旧形静默抹不再（三处全灭）').not.toContain("(await readMetaAt(context, dir)) || { circuits: [], bindings: {} }");
    expect(sf, '读面 readMetaAt 原样（catch null——⛔ 拒成 Err 是另一颗的账）').toContain('} catch { return null; }');
    expect(sf, '坏表拒单点名表路径').toContain('绑定表「${metaPathOf(dirRel)}」读不懂（JSON 损坏）');
    expect(sf, '缺席支＝建一张（FileNotFound／ENOENT 兜底两判）').toContain("code === 'FileNotFound' || /ENOENT|no such file/i.test(msg)");
  });
});

describe('编译配置保形补齐（ensureDirMeta）', () => {
  it('缺席＝在调用方目录建最小表，只含 circuits/bindings', async () => {
    const { ensureDirMeta } = await import('../../extension/src/sandboxFiles');
    const uri = await ensureDirMeta(ctx(), 'src');
    expect(String(uri?.path)).toContain('/src/.verilogviz.json');
    expect(JSON.parse(await readDisk('src/.verilogviz.json'))).toEqual({ circuits: [], bindings: {} });
  });

  it('已有完整表＝零改写（用户字节原样）', async () => {
    const raw = '{\n  "custom": {"keep": true},\n  "bindings": {"child": "child.v"},\n  "circuits": []\n}\n';
    await stub.seedText(`${ROOT}/.verilogviz.json`, raw);
    const { ensureDirMeta } = await import('../../extension/src/sandboxFiles');
    expect(await ensureDirMeta(ctx(), '')).toBeNull();
    expect(await readDisk('.verilogviz.json')).toBe(raw);
  });

  it('缺字段＝只补缺失项，未知字段与已有绑定不丢', async () => {
    await stub.seedText(`${ROOT}/.verilogviz.json`, JSON.stringify({ custom: { keep: 1 }, bindings: { child: 'user/child.v' } }));
    const { ensureDirMeta } = await import('../../extension/src/sandboxFiles');
    await ensureDirMeta(ctx(), '');
    expect(JSON.parse(await readDisk('.verilogviz.json'))).toEqual({
      custom: { keep: 1 }, circuits: [], bindings: { child: 'user/child.v' },
    });
  });

  it('坏表＝拒绝且盘字节原样，不会静默重建', async () => {
    const bad = '{broken';
    await stub.seedText(`${ROOT}/.verilogviz.json`, bad);
    const { ensureDirMeta } = await import('../../extension/src/sandboxFiles');
    await expect(ensureDirMeta(ctx(), '')).rejects.toMatchObject({ code: 'HANDLER_ERROR' });
    expect(await readDisk('.verilogviz.json')).toBe(bad);
  });
});
