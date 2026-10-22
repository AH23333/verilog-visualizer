/** R161 agent-MCP 缝单测（agentRuntime 是纯 node 模块，⛔ vscode 桩——独立文件保持轻）。 */
import { describe, it, expect, afterEach } from 'vitest';
import {
  buildClaudeMcpArgs, agentPosture, claudeArgs, PERMISSION_MODES, NATIVE_WRITE_TOOLS,
} from '../../extension/src/agentRuntime';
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

/**
 * R188・§4#13 那颗安全账：产品自己 spawn 的 agent⛔ 再一路 `bypassPermissions`。
 * 那一档按官方说法 "skips all safety checks"，而 `-p`（无头）里没人能答允——等于把这套统一调用层的
 * 四道闸与 `.vv/audit` 账整个绕过去，而账上只看得出"跑了一次 agent"，看不出它当时有多大面。
 * 这一档问三件事：①默认姿态是什么（`default`＋摘原生写面）②放开要说得出且要进账 ③两壳与注册表⛔ 各拿一份名单。
 */
const ROOT = path.resolve(__dirname, '..', '..');
const readAt = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const rustList = (src: string, name: string): string[] => {
  const m = new RegExp(`pub const ${name}: \\[&str; \\d+\\] = \\[([^\\]]*)\\]`).exec(src);
  return m ? m[1].split(',').map((s) => s.trim().replace(/^"|"$/g, '')).filter(Boolean) : [];
};

describe('R188 agent 姿态（默认有闸，放开＝显式选择＋上屏＋进账）', () => {
  it('默认＝default 档且有闸（⛔ 配置的人不该拿到一把全开的枪）', () => {
    const p = agentPosture('claude', {});
    expect(p).toMatchObject({ mode: 'default', gated: true, unknown: false, nativeTools: true });
    expect(agentPosture('claude', { permissionMode: 'plan' }).gated).toBe(true);
  });
  it('放开只有显式 `bypassPermissions` 一颗路；名单外的拼错回落 default 且如实报 unknown', () => {
    expect(agentPosture('claude', { permissionMode: 'bypassPermissions' })).toMatchObject({ mode: 'bypassPermissions', gated: false });
    const typo = agentPosture('claude', { permissionMode: 'bypass-premissions' });
    expect(typo, '拼错⛔ 静默收下＝那道闸其实⛔ 存在').toMatchObject({ mode: 'default', unknown: true, gated: true });
    expect(typo.requested).toBe('bypass-premissions');   // 那句话要能说出用户写的原文
  });
  it('argv 形状：`--disallowedTools` 后面一颗工具名一个 token（拼成逗号一坨＝fail-open 的那副脸）', () => {
    const gated = claudeArgs('hi', agentPosture('claude', {}), []);
    const i = gated.indexOf('--disallowedTools');
    expect(i, '有闸姿态却没摘原生写面＝这句话是假的').toBeGreaterThan(-1);
    expect(gated.slice(i + 1, i + 1 + NATIVE_WRITE_TOOLS.length)).toEqual(NATIVE_WRITE_TOOLS);
    expect(gated[i + 1 + NATIVE_WRITE_TOOLS.length], '那颗写面名单被拼成了一坨').toBeUndefined();
    expect(gated.filter((a) => a.includes(',')), 'token 里出现逗号＝那是一条⛔ 命中的工具名').toEqual([]);
    // 反件：放开那一档⛔ 带这颗旗标（带了＝屏幕上喊"全开"而 argv 其实在收窄，两句话对不上）
    const loose = claudeArgs('hi', agentPosture('claude', { permissionMode: 'bypassPermissions' }), ['--mcp-config', 'f.json']);
    expect(loose).not.toContain('--disallowedTools');
    expect(loose.slice(-2)).toEqual(['--mcp-config', 'f.json']);   // 桥那颗仍在末尾
  });
  it('aider 那一路如实报"无闸"（`--yes-always` 就是改动全自动接受）；mock 没有原生工具面', () => {
    expect(agentPosture('aider', {})).toMatchObject({ gated: false, nativeTools: true, mode: '--yes-always' });
    expect(agentPosture('mock', {})).toMatchObject({ nativeTools: false });
  });
  it('两壳＋注册表三份名单逐颗相等（⛔ 让某一头自己漂＝面板说的与 argv 做的对不上）', () => {
    const tsModes = [...PERMISSION_MODES];
    const rust = readAt('src-tauri/src/agent.rs');
    const tsTools = [...NATIVE_WRITE_TOOLS];
    expect(tsModes.length, '名单空了＝尺聋').toBeGreaterThanOrEqual(5);
    expect(rustList(rust, 'PERMISSION_MODES'), 'Rust 那份与 TS 不等').toEqual(tsModes);
    expect(rustList(rust, 'NATIVE_WRITE_TOOLS'), 'Rust 摘的那几颗与 TS 不等').toEqual(tsTools);
    const registry = new RegExp("permissionMode: \\{[^}]*enum: \\[([^\\]]*)\\]").exec(readAt('extension/src/dispatch.ts'));
    expect(registry, 'RPC 名册里那颗 permissionMode 的 enum 不见了（面板那格与运行期脱钩）').not.toBeNull();
    expect((registry?.[1] ?? '').split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean),
      '名册那份 enum 与真名单不等').toEqual(tsModes);
  });
  it('Rust 侧⛔ 再硬编 bypassPermissions 当默认（它现在吃 agent_posture 的那一颗）', () => {
    const rust = readAt('src-tauri/src/agent.rs');
    expect(rust, 'Rust 又回到一路 bypassPermissions＝两壳的安全默认岔开').not.toContain('"bypassPermissions".to_string()');
    expect(rust).toContain('posture.mode.clone()');
    expect(rust).toContain('a.push("--disallowedTools".to_string())');
  });
});
