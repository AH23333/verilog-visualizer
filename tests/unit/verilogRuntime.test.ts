import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { yosys2digitaljs, io_ui } from 'yosys2digitaljs/core';

vi.mock('yosys2digitaljs/core', () => ({
  yosys2digitaljs: vi.fn(() => ({ devices: {}, connectors: [], subcircuits: {} })),
  io_ui: vi.fn(() => {}),
}));

const files = (marker: string) => [{ name: 'top.v', content: `module top; // ${marker}\nendmodule` }];

function installYosys() {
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
      callMain: () => {
        if (aborted) throw new Error('Aborted runtime reused');
        const content = disk.get('/input_0.v')!;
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
  return factory;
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
