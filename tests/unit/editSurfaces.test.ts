// @vitest-environment node
// ============================================================================
// 编辑面判据（2026-11-08 深测续扫·调度线）：
//   ① 编码往返（本档正主）：非 UTF-8 在档（GBK/UTF-16）被整写/追加＝静默毁档族——
//      读降级（替换符）→ 改 → 写回＝原字节换替换符形态；append＝造混编码文件。
//      闸＝fail-closed BAD_REQUEST 指路转存，盘字节原封。
//      正件族（UTF-8 中文/纯 ASCII/UTF-8 BOM/新建）⛔ 误杀。
//   ② 引证在案（既有钉覆盖，⛔ 重测）：拖拽（F1/F3/G3 树内移动＋F4 OS 拖入）、
//      重命名随迁（G1 文件路跨目录 `../`／目录路前缀族／Explorer F2 补账／fs.move agent 路）、
//      超大文件（写 2MB TOO_LARGE／读 2MB／parseFile 256KB 截标／search 超帽跳读）。
// ============================================================================
import { describe, it, expect, beforeEach, vi } from 'vitest';

type Stub = typeof import('./vscodeApiStub');
let vscode: Stub;

const ROOT = 'D:/p';

beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file(ROOT), name: 'p', index: 0 }] });
});

const rootUri = () => vscode.Uri.file(ROOT);

/** 直接写原始字节进内存盘（⛔ 走 seedText——那颗是文本编码路径，造不出 GBK 烂字节） */
async function seedBytes(rel: string, bytes: number[]): Promise<void> {
  await vscode.workspace.fs.writeFile(vscode.Uri.file(`${ROOT}/${rel}`), new Uint8Array(bytes));
}
const diskBytes = async (rel: string): Promise<Uint8Array> =>
  vscode.workspace.fs.readFile(vscode.Uri.file(`${ROOT}/${rel}`));

// GBK「中文」：0xD6 0xD0 0xC4 0xC4——首两字节就不是合法 UTF-8 序列（0xD0 不是续字节）
const GBK = [0xD6, 0xD0, 0xC4, 0xC4, 0x0A];
const UTF16LE_BOM = [0xFF, 0xFE, 0x61, 0x00, 0x62, 0x00];

describe('编码往返：非 UTF-8 在档的写面闸（fail-closed，⛔ 静默毁档）', () => {
  it('GBK 在档整写 ⇒ BAD_REQUEST 指路转存，盘字节原封', async () => {
    await seedBytes('old.v', GBK);
    const { writeSourceText } = await import('../../extension/src/toolsFs');
    const err = await writeSourceText(rootUri(), 'old.v', 'module a; endmodule\n', true).catch((e) => e);
    expect(String(err?.code ?? err)).toContain('BAD_REQUEST');
    expect(String(err?.message ?? err)).toContain('UTF-8');
    expect([...(await diskBytes('old.v'))], '拒了就不许动盘（毁档就发生在这一笔下）').toEqual(GBK);
  });

  it('UTF-16（带 BOM）在档整写 ⇒ 同闸拒', async () => {
    await seedBytes('old.v', UTF16LE_BOM);
    const { writeSourceText } = await import('../../extension/src/toolsFs');
    const err = await writeSourceText(rootUri(), 'old.v', 'module a; endmodule\n', true).catch((e) => e);
    expect(String(err?.code ?? err)).toContain('BAD_REQUEST');
    expect([...(await diskBytes('old.v'))]).toEqual(UTF16LE_BOM);
  });

  it('GBK 在档追加 ⇒ 同闸拒（⛔ 造混编码文件）', async () => {
    await seedBytes('old.v', GBK);
    const { appendSourceText } = await import('../../extension/src/toolsFs');
    const err = await appendSourceText(rootUri(), 'old.v', '// tail\n').catch((e) => e);
    expect(String(err?.code ?? err)).toContain('BAD_REQUEST');
    expect([...(await diskBytes('old.v'))]).toEqual(GBK);
  });

  it('正件：UTF-8 中文档整写照过（⛔ 把中文 UTF-8 当 GBK 误杀）', async () => {
    const { writeSourceText } = await import('../../extension/src/toolsFs');
    await seedBytes('cn.v', Array.from(new TextEncoder().encode('// 模块甲：计数器\nmodule c; endmodule\n')));
    const r = await writeSourceText(rootUri(), 'cn.v', '// 模块甲：改\nmodule c2; endmodule\n', true);
    expect(r.created).toBe(false);
    expect(new TextDecoder().decode(await diskBytes('cn.v'))).toContain('模块甲：改');
  });

  it('正件：纯 ASCII／UTF-8 BOM／新建三颗照常（闸只管「在档且非法」）', async () => {
    const { writeSourceText } = await import('../../extension/src/toolsFs');
    await seedBytes('ascii.v', Array.from(new TextEncoder().encode('module a; endmodule\n')));
    await expect(writeSourceText(rootUri(), 'ascii.v', 'module b; endmodule\n', true)).resolves.toBeTruthy();
    await seedBytes('bom.v', [0xEF, 0xBB, 0xBF, ...Array.from(new TextEncoder().encode('module x; endmodule\n'))]);
    await expect(writeSourceText(rootUri(), 'bom.v', 'module y; endmodule\n', true)).resolves.toBeTruthy();
    await expect(writeSourceText(rootUri(), 'new.v', 'module n; endmodule\n', true)).resolves.toMatchObject({ created: true });
  });

  it('正件：UTF-8 中文档追加照过（合并后仍是合法 UTF-8）', async () => {
    const { appendSourceText } = await import('../../extension/src/toolsFs');
    await seedBytes('cn.v', Array.from(new TextEncoder().encode('// 头部\nmodule c; endmodule\n')));
    await expect(appendSourceText(rootUri(), 'cn.v', '// 尾巴：注\n')).resolves.toBeTruthy();
    expect(new TextDecoder().decode(await diskBytes('cn.v'))).toContain('尾巴：注');
  });
});
