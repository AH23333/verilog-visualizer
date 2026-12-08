/**
 * 安装包必须带得动 opencode：二进制与 LICENSE 进 Tauri resources，且落在 sidecar 的
 * `repoRoot/node_modules/opencode-ai/bin` 解析位——只打 sidecar 脚本＝安装版 ENOENT。
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../..');
const conf = JSON.parse(readFileSync(resolve(ROOT, 'src-tauri/tauri.conf.json'), 'utf8'));
const resources = conf.bundle.resources as Record<string, string>;
const sidecar = readFileSync(resolve(ROOT, 'sidecar/opencode-agent.mjs'), 'utf8');

describe('opencode 随安装包分发', () => {
  it('Tauri resources 带二进制与许可证，目标位保持仓内布局', () => {
    expect(resources['../node_modules/opencode-ai/bin/opencode.exe']).toBe('node_modules/opencode-ai/bin/opencode.exe');
    expect(resources['../node_modules/opencode-ai/LICENSE']).toBe('node_modules/opencode-ai/LICENSE');
    expect(existsSync(resolve(ROOT, 'node_modules/opencode-ai/bin/opencode.exe')), '开发树缺 opencode 二进制，打包前置不成立').toBe(true);
  });

  it('sidecar 从安装根按同一布局解析：resource 的 repoRoot＝sidecar 的上一级', () => {
    expect(sidecar).toContain("const local = path.join(repoRoot, 'node_modules', 'opencode-ai', 'bin', exe);");
    expect(sidecar).toContain("const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');");
    // 目标位＝repoRoot 下的相对路径；Rust 把 sidecar 放 <install>/sidecar/opencode-agent.mjs。
    expect(resources['../sidecar/opencode-agent.mjs']).toBe('sidecar/opencode-agent.mjs');
  });
});
