/**
 * P1（审查线 D1 的防再发尺·扩展壳翼）：**注册表运行时真身**声明的每一条类型路径 ⇔
 * `shared/apiRequired.json` 的 `mcpArgTypes` 段（生成物正本）。
 *
 * 那颗缺陷的原形：扩展壳 fs.writeTextFile 的 schema 没声明 `overwrite`＝执行闸 `badTypePaths`
 * 看不见它，`"yes"` 被静默折 false 还真落档（桌面 BAD_ARGS＝两壳两张脸）。桌面翼那把尺
 * （`mcp_schemas_declared_types_match_the_shared_roster`）量桌面注册表现算；这把量扩展壳
 * 运行时真身——两把对同一颗正本，谁漂了红谁。
 * 反向自证：从 fs.writeTextFile 的 schema 摘掉 overwrite 声明 ⇒ 定点格红。
 */
// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { declaredTypePaths, type SchemaNode } from '../../shared/apiProbe';

type Stub = typeof import('./vscodeApiStub');
let vscode: Stub;
const roster = JSON.parse(readFileSync('shared/apiRequired.json', 'utf8')).mcpArgTypes as Record<string, Record<string, string | string[]>>;

const ctx = () => ({
  subscriptions: [] as any[],
  extensionUri: vscode.Uri.file('D:/vv-studio/vscode/extensions/verilog-visualizer'),
  globalStorageUri: vscode.Uri.file('C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode'),
  extensionMode: 1,
});

const norm = (t: string | string[]): string => (Array.isArray(t) ? [...t].sort().join('|') : t);
const normPaths = (o: Record<string, string | string[]>): [string, string][] =>
  Object.entries(o).map(([k, v]) => [k, norm(v)] as [string, string]).sort(([a], [b]) => (a < b ? -1 : 1));

beforeAll(async () => {
  process.env.VV_MCP = 'off';
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine({
    appRoot: 'D:/vv-studio/vscode',
    workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }],
  });
  const ext = await import('../../extension/src/extension');
  ext.activate(ctx() as never);
  await new Promise((r) => setTimeout(r, 0));
});

describe('mcpArgTypes 册 ⇔ 扩展壳注册表运行时真身（P1 形状闸的防再发尺）', () => {
  it('册里每一颗：扩展壳声明的类型路径与册逐条相等（含嵌套与数组形 union）', async () => {
    const { getTool } = await import('../../extension/src/toolRegistry');
    const ids = Object.keys(roster).sort();
    expect(ids.length, '册子颗数（生成物，⛔ 空册＝尺聋了）').toBeGreaterThanOrEqual(40);
    const missing: string[] = [];
    const drift: string[] = [];
    for (const id of ids) {
      const def = getTool(id);
      if (!def) { missing.push(id); continue; }
      const got = normPaths(declaredTypePaths(def.schema as SchemaNode));
      const want = normPaths(roster[id]);
      if (JSON.stringify(got) !== JSON.stringify(want)) {
        drift.push(`${id}: 扩展壳=${JSON.stringify(got)} 册=${JSON.stringify(want)}`);
      }
    }
    expect(missing, '这些共享面工具扩展壳注册表里没有').toEqual([]);
    expect(drift, '声明类型路径与册分家——改 schema 后重跑生成器（⛔ 手编册子）').toEqual([]);
  });

  it('D1 定点钉：fs.writeTextFile 的 overwrite 必须声明为 boolean（摘声明＝形状闸再度失明）', async () => {
    const { getTool } = await import('../../extension/src/toolRegistry');
    const got = declaredTypePaths(getTool('fs.writeTextFile')!.schema as SchemaNode);
    expect(got.overwrite, 'D1 复发：overwrite 从扩展壳 schema 消失（"yes" 又要被静默折 false 落档）').toBe('boolean');
  });

  it('D1 闭环实证：overwrite:"yes" 走 MCP 线当场 BAD_ARGS；合法 boolean 正常通过', async () => {
    vscode.seedText('D:/p/wt-target.v', 'module t; endmodule\n');
    vscode.state.modalChoice = '允许';
    const { handleMcpLine } = await import('../../extension/src/mcpBridge');
    const bad = JSON.parse(await handleMcpLine(ctx() as never,
      JSON.stringify({ id: 1, tool: 'fs.writeTextFile', args: { uri: 'wt-target.v', content: 'module t2; endmodule\n', overwrite: 'yes' } })));
    expect(bad.ok, `坏形状被放行＝P1 复发: ${JSON.stringify(bad)}`).toBe(false);
    expect(bad.code).toBe('BAD_ARGS');
    expect(String(bad.message)).toContain('overwrite');
    const good = JSON.parse(await handleMcpLine(ctx() as never,
      JSON.stringify({ id: 2, tool: 'fs.writeTextFile', args: { uri: 'wt-target.v', content: 'module t2; endmodule\n', overwrite: true } })));
    expect(good.ok, `合法 boolean 被打死＝兼容性收紧过火: ${JSON.stringify(good)}`).toBe(true);
  });
});
