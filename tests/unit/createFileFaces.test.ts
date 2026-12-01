/**
 * R456 · 挂账「createFile 三面语义不一致」的**判明与登记钉**。
 *
 * 审查报告 §7 把三处行为写成同一颗工具的分叉，现读盘上代码判明其实是**两颗不同契约**：
 *  · MCP `fs.createFile`（桌面 mcpserver.rs::fs_create_file_tool ⇔ 扩展壳 toolsFs.ts →
 *    examples.ts::createVerilogFile）：收「建议名」→ 消毒 → 补后缀 → `(n)` 让位（unique_name），
 *    name 含 `/` 时 verilog 支**隐式建子目录**。两壳逐字同形。用途＝「给我建一颗能建的档」。
 *  · RPC `createFile`（protocol.rs::create_file_at，shared/apiRequired.json 的 methods 段）：
 *    收精确 `path` + `content`，**同名拒、父目录不在拒、.djs 拒**。用途＝精确落盘、不静默顶掉。
 *
 * ⇒ 语义差异是设计上的（建议名 vs 精确路径），⛔ 强行「统一」会把两颗都改坏。
 *    本尺把这条结论钉成可读证据：任何人想合并两颗语义，先得改这里并说出替代契约。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string): string => readFileSync(join(__dirname, '..', '..', p), 'utf8').replace(/\r\n/g, '\n');
const json = (p: string): Record<string, unknown> => JSON.parse(read(p));

describe('createFile：两颗契约，⛔ 当成分叉去「统一」', () => {
  it('MCP 面是 fs.createFile（在契约 tools 册、mcp 必填名册），RPC 面是 createFile（在 methods 段）', () => {
    const api = json('extension/api/vv-api.defaults.json') as { tools?: Record<string, { surfaces?: string[] }> };
    expect(api.tools?.['fs.createFile'], 'MCP 那颗要在契约 tools 册').toBeDefined();
    expect(api.tools?.['fs.createFile']?.surfaces, 'MCP 那颗要对 mcp 面开放').toContain('mcp');
    expect(api.tools?.['createFile'], '裸名 createFile ⛔ 该是 MCP 工具（它是 RPC 方法名）').toBeUndefined();

    const req = json('shared/apiRequired.json') as { methods?: string[]; mcp?: Record<string, unknown> };
    // `createFile` 是桌面 deskLocal RPC（不在共享 24 颗 methods 名册里）——正因如此它才容易被
    // 误读成「MCP fs.createFile 的第三面」。真正的位置是 protocol.rs 的 RPC 路由表。
    expect(req.methods, '共享 methods 是两壳共有的 24 颗；createFile 是桌面本地 RPC ⛔ 在其中').not.toContain('createFile');
    expect(read('src-tauri/src/protocol.rs'), '桌面 RPC 路由要有 createFile').toContain('"createFile" => create_file_at(');
    expect(req.mcp?.['fs.createFile'], 'MCP 必填名册要有 fs.createFile').toBeDefined();
    expect(req.mcp?.['createFile'], 'RPC 方法 ⛔ 该进 mcp 必填名册').toBeUndefined();
  });

  it('两壳 MCP 实现同形：unique_name 让位 + verilog 支隐式建子目录', () => {
    const rust = read('src-tauri/src/mcpserver.rs');
    const ts = read('extension/src/examples.ts');
    expect(rust, '桌面 MCP 走 unique_name').toContain('let final_name = crate::protocol::unique_name(&dir_path, &name)');
    expect(ts, '扩展壳 MCP 走 uniqueName').toContain('const finalName = await uniqueName(dirUri, name)');
    expect(rust, '桌面 verilog 支建子目录').toContain('std::fs::create_dir_all(dir_path.join(parent))');
    expect(ts, '扩展 verilog 支建子目录').toContain('createDirectory(vscode.Uri.joinPath(dirUri');
  });

  it('RPC 那颗是精确落盘：同名拒、父目录不在拒（语义正当，⛔ 被「统一」掉）', () => {
    const rs = read('src-tauri/src/protocol.rs');
    const i = rs.indexOf('fn create_file_at(');
    expect(i, 'RPC 实现体不在').toBeGreaterThan(0);
    const body = rs.slice(i, i + 3000);
    expect(body, '同名要拒（不会静默顶掉）').toContain('已在盘上');
    expect(body, '父目录不在要拒（⛔ 隐式建夹）').toContain('父目录不在');
    expect(body, '.djs 归 newDoc').toContain('.djs 是画布文档域');
  });
});
