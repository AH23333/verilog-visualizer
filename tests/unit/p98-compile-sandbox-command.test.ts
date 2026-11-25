// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  CANVAS_COMMANDS,
  COMPILE_COPY_TO_SANDBOX,
  copyCompileCanvasToSandbox,
  parseCanvasPush,
} from '../../src/canvas/canvasCommands';

const push = (args: Record<string, unknown> = {}) => ({
  vvh: 'push', op: 'canvasCmd', cmd: COMPILE_COPY_TO_SANDBOX, id: 'p98-copy', args,
});

describe('p98 compile-canvas copy command', () => {
  it('keeps the legacy 10-command roster while parsing the compile-only command', () => {
    expect(CANVAS_COMMANDS).toHaveLength(10);
    expect(CANVAS_COMMANDS).not.toContain(COMPILE_COPY_TO_SANDBOX);
    expect(parseCanvasPush(push({ canvas: 'compile' }))).toEqual({
      id: 'p98-copy', cmd: COMPILE_COPY_TO_SANDBOX, args: { canvas: 'compile' },
    });
  });

  it('writes the stripped main graph first, then every collected subpart, and returns landed paths', async () => {
    const events: string[] = [];
    const writeFiles = vi.fn(async (files: Array<{ name: string; content: string }>) => {
      events.push('write');
      expect(files).toEqual([
        { name: 'top/top_sandbox', content: 'main-without-inline' },
        { name: 'top/adder', content: '{"cells":[]}' },
        { name: 'top/mux', content: '{"cells":[]}' },
      ]);
      return ['top/top_sandbox.djs', 'top/adder.djs', 'top/mux.djs'];
    });
    const result = await copyCompileCanvasToSandbox('top', 'top_sandbox', {
      getGraphJson: () => '{"cells":[{"data":{"inlineJson":"old"}}]}',
      hasCompiledCircuit: () => true,
      collectParts: async () => {
        events.push('collect');
        return [
          { name: 'top/adder', content: '{"cells":[]}' },
          { name: 'top/mux', content: '{"cells":[]}' },
        ];
      },
      stripInlineJson: (graphJson) => {
        events.push('strip');
        expect(graphJson).toContain('inlineJson');
        return 'main-without-inline';
      },
      writeFiles,
    });
    expect(result).toEqual({
      ok: true, written: ['top/top_sandbox.djs', 'top/adder.djs', 'top/mux.djs'],
    });
    expect(events).toEqual(['collect', 'strip', 'write']);
    expect(writeFiles).toHaveBeenCalledTimes(1);
  });

  it('returns a structured no-compiled-circuit failure without collecting or writing', async () => {
    const collectParts = vi.fn(async () => []);
    const writeFiles = vi.fn(async () => []);
    const result = await copyCompileCanvasToSandbox('top', 'top_sandbox', {
      getGraphJson: () => null,
      hasCompiledCircuit: () => false,
      collectParts,
      stripInlineJson: (s) => s,
      writeFiles,
    });
    expect(result).toEqual({
      ok: false, reason: 'no-compiled-circuit', message: 'No compiled circuit is available; compile the Verilog first.',
    });
    expect(collectParts).not.toHaveBeenCalled();
    expect(writeFiles).not.toHaveBeenCalled();
  });

  it.each(['collect', 'write'] as const)('preserves the real %s error for the host ack', async (stage) => {
    const result = await copyCompileCanvasToSandbox('top', 'top_sandbox', {
      getGraphJson: () => '{"cells":[]}',
      hasCompiledCircuit: () => true,
      collectParts: async () => {
        if (stage === 'collect') throw new Error('collect exploded');
        return [];
      },
      stripInlineJson: (s) => s,
      writeFiles: async () => {
        if (stage === 'write') throw new Error('partially written: top/top_sandbox.djs');
        return ['top/top_sandbox.djs'];
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected copy failure');
    expect(result.reason).toBe('copy-failed');
    expect(result.message).toBe(stage === 'collect' ? 'collect exploded' : 'partially written: top/top_sandbox.djs');
  });

  it('does not turn a malformed host result into a fake success', async () => {
    const result = await copyCompileCanvasToSandbox('top', 'top_sandbox', {
      getGraphJson: () => '{"cells":[]}',
      hasCompiledCircuit: () => true,
      collectParts: async () => [],
      stripInlineJson: (s) => s,
      writeFiles: async () => ({ written: [] }),
    });
    expect(result).toEqual({
      ok: false,
      reason: 'copy-failed',
      message: 'copyToSandbox did not return a non-empty array of landed paths',
    });
  });
});
