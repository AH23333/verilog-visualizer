// R482（2026-11-14）：审查档 GRAPH_EXPR_MCP_DESIGN §7 余下 P2 两颗真病收口。
//  §7-2  userTools 保留前缀判据过宽：p.slice(0,-1) 去点后 startsWith，把
//        graphite/resume/systolic/hostmap/graphexpr/reset/compiler… 等**合法裸名**误拒。
//  §7-9-1 compileClosure 主环用真值性 `if (!content)` 区分「预填正文」与「待读」——
//        预填项正文为空串时误入重读路径（合成名盘上不存在 ⇒ 静默丢档）。这颗用
//        doMock 把 djsToVerilog 打回空串，是**旧形必红**的真行为钉（⛔ 只钉源码形状）。
//        同族 `if (!entryText)` 也一并改成「入口那一项」，但如实标注：现行主环里
//        入口为空 ⇒ 零例化 ⇒ 无后续队列项，这一维**不可达**，属防御性收口（对照臂而非红钉）。
// 本档按仓纪律「先红后绿」：真病有旧形必红的证人，防御收口有对照臂＋源码钉。
// 两壳对称：userTools 的 Rust 镜像与 TS 正本同吃 shared/userToolsFixtures.json。
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { validateManifest, UserToolReject } from '../../shared/userTools';

const BUILTIN = ['graph.read', 'sys.listTools', 'fs.writeTextFile'];
const good = (name: string) => ({
  name, title: 't', version: 'v1.0.0', inputSchema: {}, returns: '{ok}',
  selfTest: { input: {}, expectShape: { ok: true } },
});

describe('R482 §7-2 保留前缀：误拒收口（真行为，⛔ 源码钉充数）', () => {
  // 审查档点名的四颗 + 同族 covering：每个前缀各挑一颗「以去点前缀开头」的合法裸名。
  const legalNames = [
    'resume',        // res.  → res
    'systolic',      // sys.  → sys
    'hostmap',       // host. → host
    'graphexpr',     // graph.→ graph
    'graphite',      // 夹具旧案当作「该拒」的那颗，其实是合法名
    'reset',         // res.  短名
    'compiler',      // compile.
    'projector',     // project.
    'fsmhelper',     // fs.
    'bindingstable', // bindings.
    'circuitsim',    // circuits.
    'username',      // user.（不带点 ⇒ 不撞「user. 前缀双写」判据）
  ];
  for (const name of legalNames) {
    it(`合法裸名「${name}」应放行（旧形误拒＝撞保留前缀）`, () => {
      expect(validateManifest(good(name), BUILTIN).name).toBe(name);
    });
  }

  it('真撞保留前缀（带点全名、不撞内置表）仍拒，且人话点名「撞保留前缀」——设计稿 A2 的 sys.x 正身', () => {
    // ⚠ graph.read 在 BUILTIN 表里，按既有顺序先命中「撞内置」（见下一格对照）。
    // 这里挑不在表里的带点名，才会走到保留前缀判据。
    for (const name of ['sys.ping', 'fs.custom', 'graph.mine', 'host.query', 'compile.fast', 'res.lookup', 'bindings.dump', 'circuits.scan', 'project.new']) {
      let err: unknown;
      try { validateManifest(good(name), BUILTIN); } catch (e) { err = e; }
      expect(err, `${name}：该拒没拒`).toBeInstanceOf(UserToolReject);
      expect(String((err as Error).message), name).toContain('撞保留前缀');
    }
  });

  it('撞内置名册仍优先于保留前缀（大小写归一，既有顺序⛔ 变）', () => {
    let err: unknown;
    try { validateManifest(good('graph.read'), BUILTIN); } catch (e) { err = e; }
    expect(String((err as Error).message)).toContain('撞内置');
    expect(() => validateManifest(good('Graph.Read'), BUILTIN)).toThrowError(/撞内置/);
  });

  it('「user.」双写判据不受影响（顺序在前，仍报双写）', () => {
    expect(() => validateManifest(good('user.netcount'), BUILTIN)).toThrowError(/双写/);
  });

  it('两壳源码钉：判据吃**完整带点前缀**，⛔ 再去点；Rust 镜像同形', () => {
    const ts = readFileSync('shared/userTools.ts', 'utf8');
    const rs = readFileSync('src-tauri/src/user_tools.rs', 'utf8');
    expect(ts).not.toMatch(/startsWith\(p\.slice\(0,\s*-1\)\)/);
    expect(rs).not.toMatch(/starts_with\(p\.trim_end_matches\('\.'\)\)/);
    expect(ts).toMatch(/RESERVED_PREFIXES\.some\(\(p\) => name\.startsWith\(p\)\)/);
    expect(rs).toMatch(/RESERVED_PREFIXES\.iter\(\)\.any\(\|p\| name\.starts_with\(p\)\)/);
    // 顺序钉：保留前缀必须排在形状闸**之前**，否则带点名先被形状拒、这条判据又成死码。
    const tsPrefix = ts.indexOf('name.startsWith(p)');
    const tsShape = ts.indexOf('^[a-z][a-z0-9]{0,31}$', ts.indexOf('validateManifest'));
    expect(tsPrefix, 'TS 保留前缀判据在场').toBeGreaterThan(-1);
    expect(tsPrefix).toBeLessThan(tsShape);
    const rsPrefix = rs.indexOf('name.starts_with(p)');
    const rsShape = rs.indexOf('name_re()', rs.indexOf('fn validate_manifest'));
    expect(rsPrefix, 'Rust 保留前缀判据在场').toBeGreaterThan(-1);
    expect(rsPrefix).toBeLessThan(rsShape);
  });

  it('成对夹具已经把这族写成「合法名放行 + 带点真撞仍拒」（防夹具自己把误拒钉成正解）', () => {
    const fx = JSON.parse(readFileSync('shared/userToolsFixtures.json', 'utf8')) as {
      manifestCases: Array<{ case: string; manifest: { name: string }; expect: Record<string, unknown> }>;
    };
    for (const name of ['resume', 'systolic', 'hostmap', 'graphexpr', 'graphite']) {
      const hit = fx.manifestCases.find((c) => c.manifest.name === name && c.expect.ok === true);
      expect(hit, `夹具缺「${name} 放行」案`).toBeTruthy();
    }
    const real = fx.manifestCases.find((c) => /保留前缀/.test(c.case) && c.expect.reject);
    expect(real, '夹具缺「带点真撞仍拒」案').toBeTruthy();
  });
});

// ── compileClosure：本档不静态 import，好让合成空串那格用 doMock 换掉 djsToVerilog ──
function fakeFs(files: Record<string, string>) {
  const reads: string[] = [];
  return {
    reads,
    readText: async (rel: string) => {
      reads.push(rel);
      if (!(rel in files)) throw new Error(`[API_NOT_FOUND] 源码不存在: ${rel}`);
      return files[rel];
    },
  };
}
function fakeBindings(byDir: Record<string, Record<string, string>>) {
  return {
    bindingsFor: async (ownerKey: string) => {
      const dir = ownerKey.includes('/') ? ownerKey.slice(0, ownerKey.lastIndexOf('/')) : '';
      const segs = dir ? dir.split('/') : [];
      const merged: Record<string, string> = {};
      for (let i = 0; i <= segs.length; i++) Object.assign(merged, byDir[segs.slice(0, i).join('/') ? `${segs.slice(0, i).join('/')}/_` : '_'] ?? {});
      return merged;
    },
  };
}
const fakeT = (key: string, params?: Record<string, string | number>) =>
  Object.entries(params ?? {}).reduce((acc, [k, v]) => acc.replace(`{${k}}`, String(v)), key);

const TOP_EMPTY = '';
const DEP_WITH_MODULE = 'module dep (input a, output y); assign y = a; endmodule\n';
const TOP_WITH_DEP = 'module top (input a, output y); dep u0 (.a(a), .y(y)); endmodule\n';

describe('R482 §7-9-1 compileClosure 真值性哨兵（一颗真病＋同族防御收口）', () => {
  it('对照臂：入口空文件 ⇒ 顶层名仍走入口兜底（防御收口⛔ 改坏正常路径；本格旧形也绿，⛔ 冒充红钉）', { timeout: 20000 }, async () => {
    const { buildClosure } = await import('../../shared/compileClosure');
    const fs = fakeFs({ 'src/empty.v': TOP_EMPTY, 'parts/dep.v': DEP_WITH_MODULE });
    const bd = fakeBindings({ 'src/_': { dep: 'parts/dep.v' } });
    // 让入口正文里真的有例化，同时又要「入口正文为空」——用一份空文件 + 配置顶层名兜底：
    // 顶层名三级兜底第一档没有配置，第二档吃 entryText，第三档＝入口去域名。
    const job = await buildClosure('src/empty.v', { readText: fs.readText, bindingsFor: bd.bindingsFor, entryBase: 'empty', t: fakeT });
    expect(job.topModule, '空入口不该报出依赖的 module 名').toBe('empty');
  });

  it('入口有 module 且正文以空串开头不会误判（对照臂：真值性修法⛔ 改坏正常路径）', { timeout: 20000 }, async () => {
    const { buildClosure } = await import('../../shared/compileClosure');
    const fs = fakeFs({ 'src/top.v': TOP_WITH_DEP, 'parts/dep.v': DEP_WITH_MODULE });
    const bd = fakeBindings({ 'src/_': { dep: 'parts/dep.v' } });
    const job = await buildClosure('src/top.v', { readText: fs.readText, bindingsFor: bd.bindingsFor, entryBase: 'top', t: fakeT });
    expect(job.topModule).toBe('top');
    expect(job.files.map((f) => f.name).sort()).toEqual(['parts/dep.v', 'src/top.v']);
  });

  it('预填正文的空串合成档⛔ 静默丢档：哨兵改成 content===undefined 后整颗仍入闭包', { timeout: 20000 }, async () => {
    vi.resetModules();
    vi.doMock('../../shared/djsVerilog', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../../shared/djsVerilog')>()),
      djsToVerilog: () => ({ verilog: '', errors: [] }),
    }));
    const { buildClosure } = await import('../../shared/compileClosure');
    const cells = [
      { id: 'i1', type: 'Input', net: 'a' }, { id: 'o1', type: 'Output', net: 'y' },
      { id: 'w', isLink: true, source: { id: 'i1', port: 'out' }, target: { id: 'o1', port: 'in' } },
    ];
    const fs = fakeFs({ 'src/top.v': 'module top (input a, output y); bit u0 (.a(a), .y(y)); endmodule\n', 'lib/bit.djs': JSON.stringify({ cells }) });
    const bd = fakeBindings({ 'src/_': { bit: 'lib/bit.djs' } });
    const job = await buildClosure('src/top.v', { readText: fs.readText, bindingsFor: bd.bindingsFor, entryBase: 'top', t: fakeT });
    expect(job.bindingErrors, job.bindingErrors?.join('\n')).toBeUndefined();
    const synth = job.files.find((f) => f.name === 'lib/bit.bit.v');
    expect(synth, `空串合成档没进闭包：${job.files.map((f) => f.name).join(' ')}`).toBeTruthy();
    expect(synth!.content).toBe('');
    vi.doUnmock('../../shared/djsVerilog');
    vi.resetModules();
  });

  it('两处源码钉：主环哨兵是 `=== undefined`，entryText 按「入口那一项」取而非真值性', () => {
    const src = readFileSync('shared/compileClosure.ts', 'utf8');
    expect(src).toMatch(/if \(content === undefined\)/);
    expect(src).not.toMatch(/if \(!content\)/);
    expect(src).toMatch(/if \(item\.name === entry\) entryText = content;/);
    expect(src).not.toMatch(/if \(!entryText\) entryText = content;/);
  });
});
