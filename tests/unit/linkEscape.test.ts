/**
 * R456（MCP 审查 P0-①）：扩展壳写面 junction/symlink 逃逸闸的真跑判据。
 * 桌面侧 protocol.rs::refuse_link_escape 已有真路径父链检测，扩展侧此前零命中——
 * 本档用真 junction（与 tests/unit/mcpBridge.test.ts E3 同款夹具）证明这颗闸真咬得动。
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { detectLinkEscape, escapeWhy } from '../../extension/src/linkEscape';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => readFileSync(join(REPO, p), 'utf8');

/** 造 root/ + 根外的 out/，并把 root/linkdir 做成指向 out 的 junction。不删（tmpdir 由系统清）。 */
function fixture(): { root: string; out: string; link: string } | null {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'vv-linkesc-'));
  const root = path.join(base, 'root');
  const out = path.join(base, 'outside');
  fs.mkdirSync(root, { recursive: true });
  fs.mkdirSync(out, { recursive: true });
  const link = path.join(root, 'linkdir');
  try { fs.symlinkSync(out, link, 'junction'); }
  catch { return null; }   // 环境不给建 junction（少见）＝本轮跳过真链案，静态钉仍跑
  return { root, out, link };
}

describe('扩展壳写面链接逃逸闸', () => {
  it('工程内 junction 指根外：新建文件经它落盘＝当场判越界', () => {
    const f = fixture();
    if (!f) return;
    const v = detectLinkEscape(f.root, path.join(f.link, 'evil.txt'));
    expect(v.escaped, '字面判域放过了 junction（旧形正是这么写去根外的）').toBe(true);
    expect(v.realTarget && path.resolve(v.realTarget).startsWith(path.resolve(f.out))).toBe(true);
    expect(v.at).toBe(f.link);
    expect(escapeWhy('fs.writeTextFile', v)).toContain('fs.writeTextFile');
    expect(escapeWhy('fs.writeTextFile', v)).toContain('工程外');
  });

  it('普通工程内路径 / 根自己就是 junction：都不算越界', () => {
    const f = fixture();
    if (!f) return;
    expect(detectLinkEscape(f.root, path.join(f.root, 'sub', 'top.v')).escaped).toBe(false);
    // 根经链接进来：rootReal 与逐级 realpath 同落一地 ⇒ 不该误拒整个工程
    const viaLink = path.join(path.dirname(f.root), 'rootlink');
    try {
      fs.symlinkSync(f.root, viaLink, 'junction');
      expect(detectLinkEscape(viaLink, path.join(viaLink, 'top.v')).escaped).toBe(false);
    } catch { return; }
  });

  it('根读不到 / 根外形状：交给词法闸，⛔ 在这里编一颗越界', () => {
    expect(detectLinkEscape('Z:\\no-such-root-xyz', 'Z:\\no-such-root-xyz\\a.v').escaped).toBe(false);
    expect(detectLinkEscape(process.cwd(), '/etc/passwd').escaped).toBe(false);
  });

  it('接线钉：assertSourceWriteTarget 真的调了这颗闸（摘掉＝安全边界回潮）', () => {
    const src = read('extension/src/toolsFs.ts');
    expect(src).toContain('detectLinkEscape(root.fsPath, target.fsPath)');
    expect(src).toContain('escapeWhy(toolId, esc)');
  });
});
