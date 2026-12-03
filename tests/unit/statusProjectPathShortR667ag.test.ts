import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667ag（c55）：状态栏工程目录只念末两段。
 * 旧形把整串 `D:\…\verilog-visualizer\src-tauri` 铺在左半行；
 * 工程目录颗的用途是认工程，末两段足够，完整路径由 title 保留。
 */
describe('R667ag 状态栏工程路径收短', () => {
  const shell = read('src/app/IdeShell.tsx');

  it('读数取路径末两段', () => {
    expect(shell).toContain("split(/[\\\\/]/).filter(Boolean).slice(-2).join('\\\\')");
    expect(shell).toContain('projectRootLabel');
  });

  it('完整路径进 title', () => {
    expect(shell).toContain('title={status?.projectRoot ?? undefined}');
  });
});
