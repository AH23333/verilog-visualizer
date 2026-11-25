// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  readSandboxSimulationWave,
  setSandboxSimulationInputs,
  snapshotSandboxSimulation,
  type SandboxBit,
  type SandboxSimObservationHost,
} from '../../src/sandbox/sandboxSimObservation';

function makeHost() {
  const inputValues = new Map<string, string>([['a', '0'], ['b', '1']]);
  const updateGates = vi.fn();
  const afterInputsChanged = vi.fn();
  const host: SandboxSimObservationHost = {
    ioHost: {
      listInputs: vi.fn(() => ['a', 'b'].map((id) => ({
        id,
        label: id.toUpperCase(),
        type: 'Input',
        value: inputValues.get(id) ?? 'x',
        bits: 1,
      }))),
      listOutputs: vi.fn(() => [{
        id: 'q', label: 'Q', type: 'Lamp', value: '1', bits: 1,
      }]),
      toggleInput: vi.fn(),
      toggleInputBit: vi.fn(),
      setInput: vi.fn((id: string, value: SandboxBit) => {
        inputValues.set(id, String(value));
      }),
    },
    runningRef: { current: true },
    circuitRef: { current: { updateGates } },
    getSpeedMs: vi.fn(() => 40),
    waveGetChannels: vi.fn(() => [
      { name: 'clk', bits: 1 },
      { name: 'q', bits: 1 },
    ]),
    waveGetValues: vi.fn(() => ({ clk: '0', q: '1' })),
    waveGetSample: vi.fn(() => ({ tick: 12, values: { clk: '0', q: '1' } })),
    afterInputsChanged,
  };
  return { host, updateGates, afterInputsChanged };
}

describe('sandbox sim observation adapter', () => {
  it('setInputs writes both 0 and 1, then drives the existing circuit once', () => {
    const { host, updateGates, afterInputsChanged } = makeHost();

    const result = setSandboxSimulationInputs(host, { a: 1, b: 0 });

    expect(host.ioHost.setInput).toHaveBeenNthCalledWith(1, 'a', 1);
    expect(host.ioHost.setInput).toHaveBeenNthCalledWith(2, 'b', 0);
    expect(updateGates).toHaveBeenCalledTimes(1);
    expect(afterInputsChanged).toHaveBeenCalledTimes(1);
    expect(result.updated).toEqual([
      { pin: 'a', value: 1 },
      { pin: 'b', value: 0 },
    ]);
    expect(result.inputs.map((item) => item.value)).toEqual(['1', '0']);
  });

  it('rejects an unknown pin before mutating any input', () => {
    const { host, updateGates } = makeHost();

    expect(() => setSandboxSimulationInputs(host, { a: 1, missing: 0 }))
      .toThrow('Unknown sandbox input pin "missing"');
    expect(host.ioHost.setInput).not.toHaveBeenCalled();
    expect(updateGates).not.toHaveBeenCalled();
  });

  it('rejects values outside the 0/1 boundary', () => {
    const { host, updateGates } = makeHost();

    for (const value of [-1, 2, Number.NaN, '1']) {
      expect(() => setSandboxSimulationInputs(host, { a: value } as never))
        .toThrow('Input "a" must be 0 or 1');
    }
    expect(host.ioHost.setInput).not.toHaveBeenCalled();
    expect(updateGates).not.toHaveBeenCalled();
  });

  it('snapshots paused state, speed, IO values and real internal-net samples', () => {
    const { host, updateGates } = makeHost();
    host.runningRef.current = false;

    expect(snapshotSandboxSimulation(host)).toEqual({
      running: false,
      paused: true,
      speedMs: 40,
      inputs: [
        { id: 'a', label: 'A', type: 'Input', value: '0', bits: 1 },
        { id: 'b', label: 'B', type: 'Input', value: '1', bits: 1 },
      ],
      outputs: [
        { id: 'q', label: 'Q', type: 'Lamp', value: '1', bits: 1 },
      ],
      nets: [
        { name: 'clk', bits: 1, value: '0' },
        { name: 'q', bits: 1, value: '1' },
      ],
    });
    expect(host.waveGetSample).not.toHaveBeenCalled();
    expect(updateGates).not.toHaveBeenCalled();
  });

  it('readWave passes through the existing channel and sample objects', () => {
    const { host } = makeHost();
    const channels = [{ name: 'bus', bits: 4 }];
    const sample = { tick: 31, values: { bus: '1010' } };
    host.waveGetChannels = vi.fn(() => channels);
    host.waveGetSample = vi.fn(() => sample);

    const result = readSandboxSimulationWave(host);

    expect(result.channels).toBe(channels);
    expect(result.sample).toBe(sample);
    expect(host.waveGetChannels).toHaveBeenCalledTimes(1);
    expect(host.waveGetSample).toHaveBeenCalledTimes(1);
  });
});
