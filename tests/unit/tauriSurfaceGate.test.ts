/**
 * R457 审查落地钉：Tauri 侧三处结构不回潮。
 *
 * 用源码钉而非真机：本仓 Rust 是 Windows 朝向（命名管道 / MoveFileExW / explorer
 * raw_arg），常规门禁跑在 Node 侧；`rust-gate.yml` 负责编译期，本尺负责「形状在案」。
 * 每一格都指向 docs/wb-found/09-Tauri全量深度审查.md 的相应结论。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const mcp = read('src-tauri/src/mcpserver.rs');
const proto = read('src-tauri/src/protocol.rs');

describe('P1-3 · 递归拷贝不再静默丢链接（09 §3）', () => {
  it('copy_entry_rec 把 links 交回调用方，⛔ 再传临时 Vec::new()', () => {
    const i = mcp.indexOf('fn copy_entry_rec(');
    expect(i, '递归拷贝实现不在').toBeGreaterThan(0);
    const body = mcp.slice(i, i + 1800);
    expect(body, '签名要交回链接清单').toContain('Result<(u64, Vec<String>), String>');
    expect(body, '要真的收 links').toContain('let mut links: Vec<String> = Vec::new()');
    expect(body, 'walk_subtree 要吃这颗清单').toMatch(/&mut links,\s*\)\?/);
    expect(body, '旧形把清单丢进临时 Vec＝静默少拷回来了').not.toContain('&mut Vec::new())?');
    expect(body, '成功支要把清单带回').toContain('Ok((total, links))');
  });

  it('fs.duplicateFolder 按 copy_path_at 先例回包点名（非空才带，不动形状基准）', () => {
    const i = mcp.indexOf('fn fs_duplicate_folder_tool(');
    const body = mcp.slice(i, i + 3200);
    expect(body, '要接住 links').toContain('let (_bytes, links) = copy_entry_rec(');
    expect(body, '非空才带 links').toMatch(/if !links\.is_empty\(\) \{\s*reply\["links"\] = json!\(links\);\s*\}/);
    // 正本（copyPath）的同款点名必须在，否则两颗又分家
    const j = proto.indexOf('fn copy_path_at(');
    expect(proto.slice(j, j + 6000), 'copyPath 的 links 点名被摘了').toContain('if !links.is_empty()');
  });
});

describe('P1-2 · Rust 有自动化编译门（09 §4）', () => {
  it('独立 Windows rust-gate workflow 在场，且不破坏前端门禁', () => {
    const gate = read('.github/workflows/rust-gate.yml');
    expect(gate, '要跑在 Windows（Linux 编不过 win32 FFI）').toContain('runs-on: windows-latest');
    expect(gate).toContain('cargo check --manifest-path src-tauri/Cargo.toml --locked');
    expect(gate, '只在 Rust/名册变更时触发，别拖慢每次前端提交').toContain("'src-tauri/**'");
    expect(gate, '共享名册变更也要触发（include_str! 编译期吃进去）').toContain("'shared/**'");
    // ci.yml 仍是前端三件套，⛔ 被改成 Rust job
    const ci = read('.github/workflows/ci.yml');
    // R663e：满册 vitest 是 Windows 语义（cmd.exe 树杀/`D:` 夹具/named pipe/双壳对拍），
    // ubuntu 闸＝类别错误（四跑 22 假红定罪）——三件套改跑 windows-latest，cargo 面⛔ 混进来。
    expect(ci).toContain('runs-on: windows-latest');
    expect(ci).toContain('pnpm test');
    expect(ci, '前端闸⛔ 顺路背 cargo 编译成本（Rust 面归 rust-gate/Release）').not.toMatch(/^\s*run:.*cargo/m);
    expect(existsSync(join(ROOT, '.github/workflows/release.yml')), '发版链不能被摘').toBe(true);
  });
});

describe('P0 · 注入面现状在案（09 §2，修复后必须同步更新报告）', () => {
  it('route() 只做分道、不含 MCP 三闸；CSP 现状被记录在案', () => {
    const i = proto.indexOf('pub fn route(');
    expect(i).toBeGreaterThan(0);
    const body = proto.slice(i, i + 420);
    expect(body, '分道纯函数：vvh→Rpc/Doc/Handshake/Other').toContain('"req" => Route::Rpc');
    expect(body, 'route 里⛔ 该有闸（闸在 gates.rs，是 MCP 线专用）')
      .not.toMatch(/VV_MCP|surfaces|grants_effective|surface_open/);
    const conf = read('src-tauri/tauri.conf.json');
    expect(conf, 'csp:null 现状变了＝P0 已修，请同步 09 §2 与 §8').toContain('"csp": null');
    for (const f of ['index.html', 'app.html', 'doc.html', 'gates.html']) {
      expect(read(f), `${f} 加了 CSP meta＝P0 已修，请同步文档`).not.toContain('Content-Security-Policy');
    }
  });

  it('阶段 A 观测驱动用响应头下发 Report-Only（⛔ meta：浏览器整条忽略）', () => {
    const s = read('scripts/csp-observe.cjs');
    // R459 真机实测：Content-Security-Policy-Report-Only 不支持 <meta http-equiv>，
    // Edge 回 "was delivered via a <meta> element, which is disallowed. The policy has
    // been ignored." ⇒ 那版四入口 meta 产出 violations=0 的假绿。必须走 HTTP 响应头。
    expect(s, 'Report-Only 必须由响应头下发').toContain("headers['Content-Security-Policy-Report-Only']");
    expect(s, '不许退回 <meta> 下发（假绿）').not.toContain('http-equiv="Content-Security-Policy-Report-Only"');
    expect(s, '收 securitypolicyviolation 事件＝不再靠人肉抄 Console').toContain('securitypolicyviolation');
    for (const f of ['app.html', 'index.html', 'doc.html', 'gates.html']) {
      expect(s, `${f} 从观测名单里掉了`).toContain(`'${f}'`);
    }
    expect(s, '要能连 Tauri 真壳 WebView2 做 14 项人工点验').toContain('connectOverCDP');
  });
});
