import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { yosys2digitaljs, io_ui } from 'yosys2digitaljs/core';

vi.mock('yosys2digitaljs/core', () => ({
  yosys2digitaljs: vi.fn(() => ({ devices: {}, connectors: [], subcircuits: {} })),
  io_ui: vi.fn(() => {}),
}));

const files = (marker: string) => [{ name: 'top.v', content: `module top; // ${marker}\nendmodule` }];

function installYosys() {
  let lastScript = '';
  let lastInput = '';
  const factory = vi.fn(async (options: { print?: (message: string) => void; printErr?: (message: string) => void }) => {
    const stdout = options.print;
    const stderr = options.printErr;
    const disk = new Map<string, string>();
    let aborted = false;
    return {
      FS: {
        writeFile: (path: string, content: string) => disk.set(path, content),
        readFile: (path: string) => {
          if (!disk.has(path)) throw new Error(`File not found: ${path}`);
          return disk.get(path)!;
        },
        unlink: (path: string) => disk.delete(path),
        readdir: () => [...disk.keys()],
      },
      callMain: (args: string[] = []) => {
        lastScript = disk.get(args[0] ?? '') ?? '';
        if (aborted) throw new Error('Aborted runtime reused');
        const content = disk.get('/input_0.v')!;
        lastInput = content;
        stdout?.(content);
        if (content.includes('BROKEN')) {
          aborted = true;
          stderr?.('/input_0.v:2: ERROR: syntax error, unexpected token');
          throw new Error('Exception catching is disabled');
        }
        stderr?.('Finished synthesis');
        disk.set('/output.json', JSON.stringify({ modules: { top: { ports: {}, cells: {}, netnames: {} } } }));
        disk.set('/output_netlist.v', 'module top; endmodule');
      },
    };
  });
  vi.stubGlobal('window', { Yosys: factory });
  return Object.assign(factory, { lastScript: () => lastScript, lastInput: () => lastInput });
}

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

describe('Yosys runtime ownership', () => {
  it('captures initialization-bound stdout and stderr without retaining previous compile logs', async () => {
    const factory = installYosys();
    const { compileVerilog } = await import('../../src/lib/verilog');
    const first = await compileVerilog(files('FIRST'));
    const second = await compileVerilog(files('SECOND'));
    expect(first.yosysLog).toContain('FIRST');
    expect(first.yosysLog).toContain('Finished synthesis');
    expect(second.yosysLog).toContain('SECOND');
    expect(second.yosysLog).not.toContain('FIRST');
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it('preserves the real error and rebuilds an aborted instance on the next compile', async () => {
    const factory = installYosys();
    const { compileVerilog, YosysCompileError } = await import('../../src/lib/verilog');
    const failed = await compileVerilog(files('BROKEN')).catch((error) => error);
    expect(failed).toBeInstanceOf(YosysCompileError);
    expect(failed.message).toBe('/input_0.v:2: ERROR: syntax error, unexpected token');
    expect(failed.yosysLog).toContain('BROKEN');
    expect(failed.yosysLog).toContain('syntax error');
    const recovered = await compileVerilog(files('RECOVERED'));
    expect(recovered.yosysLog).toContain('RECOVERED');
    expect(recovered.yosysLog).not.toContain('syntax error');
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it('does not hand an aborted instance to another compile awaiting the same initialization', async () => {
    const factory = installYosys();
    const { compileVerilog } = await import('../../src/lib/verilog');
    const results = await Promise.allSettled([
      compileVerilog(files('BROKEN')),
      compileVerilog(files('QUEUED')),
    ]);
    expect(results[0].status).toBe('rejected');
    expect(results[1].status).toBe('fulfilled');
    if (results[1].status === 'fulfilled') {
      expect(results[1].value.yosysLog).toContain('QUEUED');
      expect(results[1].value.yosysLog).not.toContain('BROKEN');
    }
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it('allows retry after initialization fails instead of caching a rejected promise', async () => {
    const factory = installYosys();
    factory.mockRejectedValueOnce(new Error('Wasm fetch failed'));
    const { compileVerilog } = await import('../../src/lib/verilog');
    await expect(compileVerilog(files('FIRST'))).rejects.toThrow('Wasm fetch failed');
    const recovered = await compileVerilog(files('RETRY'));
    expect(recovered.yosysLog).toContain('RETRY');
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it('retains initialization diagnostics and the original cause on rejection', async () => {
    const factory = installYosys();
    const cause = new Error('Wasm fetch failed');
    factory.mockImplementationOnce(async (options) => {
      options.printErr?.('Streaming compilation failed');
      throw cause;
    });
    const { compileVerilog, YosysCompileError } = await import('../../src/lib/verilog');
    const failed = await compileVerilog(files('FIRST')).catch((error) => error);
    expect(failed).toBeInstanceOf(YosysCompileError);
    expect(failed.message).toContain('Wasm fetch failed');
    expect(failed.yosysLog).toContain('Streaming compilation failed');
    expect(failed.cause).toBe(cause);
  });

  it.each([
    ['converter', yosys2digitaljs],
    ['IO conversion', io_ui],
  ] as const)('retains synthesis output and the original cause when %s fails', async (_, convert) => {
    installYosys();
    const cause = new TypeError('Unsupported circuit shape');
    vi.mocked(convert).mockImplementationOnce(() => { throw cause; });
    const { compileVerilog, YosysCompileError } = await import('../../src/lib/verilog');
    const failed = await compileVerilog(files('CONVERSION')).catch((error) => error);
    expect(failed).toBeInstanceOf(YosysCompileError);
    expect(failed.message).toContain('Unsupported circuit shape');
    expect(failed.yosysLog).toContain('Finished synthesis');
    expect(failed.yosysLog).toContain('CONVERSION');
    expect(failed.cause).toBe(cause);
  });
});

// ⑧-1：`compile.yosysOptions` / `compile.noOpt` 接线（用户裁决：接到拼装处，⛔ 自由文本入命令）
describe('Synthesis options wiring (⑧-1)', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  function installRecordingYosys() {
    const state = { argv: [] as string[][], script: '', disk: new Map<string, string>() };
    const factory = vi.fn(async (options: { print?: (message: string) => void; printErr?: (message: string) => void }) => {
      const stdout = options.print;
      const stderr = options.printErr;
      return {
        FS: {
          writeFile: (path: string, content: string) => state.disk.set(path, content),
          readFile: (path: string) => {
            if (!state.disk.has(path)) throw new Error(`File not found: ${path}`);
            return state.disk.get(path)!;
          },
          unlink: (path: string) => state.disk.delete(path),
          readdir: () => [...state.disk.keys()],
        },
        callMain: (args: string[]) => {
          state.argv.push([...args]);
          state.script = state.disk.get('/script.ys') ?? '';
          stdout?.('recording synthesis');
          stderr?.('Finished synthesis');
          state.disk.set('/output.json', JSON.stringify({ modules: { top: { ports: {}, cells: {}, netnames: {} } } }));
          state.disk.set('/output_netlist.v', 'module top; endmodule');
        },
      };
    });
    vi.stubGlobal('window', { Yosys: factory });
    return state;
  }

  it('parseYosysOptions：只收 -D define，其余 token 全进 rejected（⛔ 拼进命令）', async () => {
    const { parseYosysOptions } = await import('../../src/lib/verilog');
    expect(parseYosysOptions(undefined)).toEqual({ argv: [], rejected: [] });
    expect(parseYosysOptions('-D FOO=1 -DBAR -DQ=42')).toEqual({ argv: ['-D', 'FOO=1', '-DBAR', '-DQ=42'], rejected: [] });
    expect(parseYosysOptions('-s pwn.ys; rm -rf / -D 1BAD=x')).toEqual({
      argv: [],
      rejected: ['-s', 'pwn.ys;', 'rm', '-rf', '/', '-D 1BAD=x'],
    });
    expect(parseYosysOptions('-D')).toEqual({ argv: [], rejected: ['-D'] });
    expect(parseYosysOptions('-D FOO')).toEqual({ argv: ['-D', 'FOO'], rejected: [] });
  });

  it('默认（⛔ synthesis）＝今天的基线：四颗 opt、argv 只带脚本', async () => {
    const state = installRecordingYosys();
    const { compileVerilog } = await import('../../src/lib/verilog');
    const result = await compileVerilog(files('BASE'));
    expect(state.argv[0]).toEqual(['/script.ys']);
    expect(state.script.split('\n').filter((l) => l === 'opt')).toHaveLength(4);
    expect(state.script).not.toContain('opt_clean');
    expect(result.yosysOptionsIgnored).toEqual([]);
  });

  it('noOpt=true ⇒ 四颗 opt 全换固定字面量 opt_clean（⛔ 其它形状）', async () => {
    const state = installRecordingYosys();
    const { compileVerilog } = await import('../../src/lib/verilog');
    await compileVerilog(files('NOOPT'), undefined, { noOpt: true });
    const lines = state.script.split('\n');
    expect(lines.filter((l) => l === 'opt')).toHaveLength(0);
    expect(lines.filter((l) => l === 'opt_clean')).toHaveLength(4);
  });

  it('yosysOptions 的合法 define 进 argv（脚本文件之前），非法 token 丢弃并回报表', async () => {
    const state = installRecordingYosys();
    const { compileVerilog } = await import('../../src/lib/verilog');
    const result = await compileVerilog(files('DEF'), undefined, { yosysOptions: '-D SIM=1 -q pwn`whoami`.ys' });
    expect(state.argv[0]).toEqual(['-D', 'SIM=1', '/script.ys']);
    expect(result.yosysOptionsIgnored).toEqual(['-q', 'pwn`whoami`.ys']);
  });
});

describe('E7（19 号档·注入面）：compile.topModule 自由文本 ⛔ 裸拼 hierarchy -top', () => {
  it('越形 topModule（换行注入 exec）＝YosysCompileError 如实拒，yosys 根本没被拉起（先于 initYosys）', async () => {
    const factory = installYosys();
    const { compileVerilog, YosysCompileError } = await import('../../src/lib/verilog');
    const bad = await compileVerilog(files('INJECT'), 'top\nexec rm -rf /').catch((error) => error);
    expect(bad instanceof YosysCompileError, '如实拒（⛔ 静默改写/截断——「看起来在跑」比拒绝更危险）').toBe(true);
    expect(bad instanceof YosysCompileError ? bad.message : '', '报错带原文（用户看得见自己设置里写了什么）').toContain('exec rm -rf /');
    expect(bad instanceof YosysCompileError ? bad.message : '', '拒绝话术说破注入面').toContain('已拒绝');
    expect(factory, '注入面在拼装处收口——yosys 根本没被拉起').not.toHaveBeenCalled();
  });
});

describe('SystemVerilog 后缀/语法识别（2026-12-08 真机 `input logic` 语法错）', () => {
  it('`.sv` 后缀无条件走 `-sv`', async () => {
    const factory = installYosys();
    const { compileVerilog } = await import('../../src/lib/verilog');
    await compileVerilog([{ name: 'top.sv', content: 'module top; endmodule' }]);
    expect(factory.lastScript()).toContain('read_verilog -sv /input_0.v');
  });

  it('`.v` 后缀里出现 `input logic` / `always_ff` 也走 `-sv`', async () => {
    const factory = installYosys();
    const { compileVerilog } = await import('../../src/lib/verilog');
    await compileVerilog([{
      name: 'microcpu.v',
      content: 'module microcpu (input logic clk);\nalways_ff @(posedge clk) begin end\nendmodule',
    }]);
    expect(factory.lastScript()).toContain('read_verilog -sv /input_0.v');
  });

  it('纯 Verilog-2005 的 `.v` 仍走旧 frontend（不误开 -sv）', async () => {
    const factory = installYosys();
    const { compileVerilog } = await import('../../src/lib/verilog');
    await compileVerilog([{ name: 'top.v', content: 'module top; wire a; assign a = 1\'b0; endmodule' }]);
    expect(factory.lastScript()).toContain('read_verilog /input_0.v');
    expect(factory.lastScript()).not.toContain('read_verilog -sv');
  });

  it('注释里的 SV 关键字不误触发', async () => {
    const factory = installYosys();
    const { compileVerilog } = await import('../../src/lib/verilog');
    await compileVerilog([{ name: 'top.v', content: '// always_ff logic\nmodule top; endmodule' }]);
    expect(factory.lastScript()).toContain('read_verilog /input_0.v');
    expect(factory.lastScript()).not.toContain('read_verilog -sv');
  });

  it('标准/裸写 timescale 都按行抹掉，且保留原行号与字符位置', async () => {
    const factory = installYosys();
    const { compileVerilog } = await import('../../src/lib/verilog');
    const source = '`timescale 1ns / 1ps\nmodule top;\n  logic a;\nendmodule\n';
    await compileVerilog([{ name: 'microcpu.v', content: source }]);
    const input = factory.lastInput();
    expect(input).not.toContain('timescale');
    const lines = input.split('\n');
    expect(lines).toHaveLength(source.split('\n').length);
    expect(lines[0]).toBe(' '.repeat('`timescale 1ns / 1ps'.length));
    expect(lines[1]).toBe('module top;');
    expect(lines[2]).toBe('  logic a;');
    // SV 判定必须仍按原始源码看到 `logic`，strip 不得把 -sv 一起吞掉
    expect(factory.lastScript()).toContain('read_verilog -sv /input_0.v');
  });

  it('漏写反引号的裸 timescale（真机 microcpu.v 形态）也剥，保留行号', async () => {
    const factory = installYosys();
    const { compileVerilog } = await import('../../src/lib/verilog');
    const source = '// core\n\ntimescale 1ns / 1ps\nmodule top;\n  logic a;\nendmodule\n';
    await compileVerilog([{ name: 'microcpu.v', content: source }]);
    const input = factory.lastInput();
    expect(input).not.toContain('timescale');
    expect(input.split('\n')).toHaveLength(source.split('\n').length);
    expect(input.split('\n')[2]).toBe(' '.repeat('timescale 1ns / 1ps'.length));
    expect(input.split('\n')[3]).toBe('module top;');
  });
});
