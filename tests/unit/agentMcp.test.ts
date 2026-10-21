/** R161 agent-MCP 缝单测（agentRuntime 是纯 node 模块，⛔ vscode 桩——独立文件保持轻）。 */
import { describe, it, expect, afterEach } from 'vitest';
import { buildClaudeMcpArgs } from '../../extension/src/agentRuntime';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

describe('R161 claude 默认走统一调用层（buildClaudeMcpArgs）', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vv-mcp-test-'));
  const server = path.join(tmp, 'mcp-server.cjs');
  afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

  it('server 在场：吐 --mcp-config + --strict-mcp-config，配置指向自家桥与本工程', () => {
    fs.writeFileSync(server, '// stub server');
    const args = buildClaudeMcpArgs('D:/proj/x', server, tmp);
    expect(args[0]).toBe('--mcp-config');
    expect(args[2]).toBe('--strict-mcp-config');
    const cfg = JSON.parse(fs.readFileSync(args[1], 'utf8'));
    expect(Object.keys(cfg.mcpServers)).toEqual(['verilog-visualizer']);
    expect(cfg.mcpServers['verilog-visualizer'].args).toEqual([server, '--project', 'D:/proj/x']);
    expect(typeof cfg.mcpServers['verilog-visualizer'].command).toBe('string');
  });

  it('server 不在场：回退空参（无桥裸跑，开发面 console 留痕，⛔ 上屏弹错）', () => {
    const args = buildClaudeMcpArgs('D:/proj/x', path.join(tmp, 'nope.cjs'), tmp);
    expect(args).toEqual([]);
  });
});
