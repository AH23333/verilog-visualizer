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
  // R630／#237：驱动换代——sim.setInputs 走 delta 沉降（updateGatesNext 一帧），
  // ⛔ 整图强刷 updateGates（幕字据 r630t3：它把源头向量按引用灌进 1-bit 线）。
  // _pq.peek>=_tick＝队列已空＝simSettle 一发射完即 break（断言颗数干净）。
  const updateGatesNext = vi.fn();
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
      setInputVector: vi.fn((id: string, vector: string) => {
        inputValues.set(id, vector);
      }),
    },
    runningRef: { current: true },
    circuitRef: { current: { updateGates, updateGatesNext, _pq: { peek: () => 999 }, _tick: 0 } as any },
    getSpeedMs: vi.fn(() => 40),
    waveGetChannels: vi.fn(() => [
      { name: 'clk', bits: 1 },
      { name: 'q', bits: 1 },
    ]),
    waveGetValues: vi.fn(() => ({ clk: '0', q: '1' })),
    waveGetSample: vi.fn(() => ({ tick: 12, values: { clk: '0', q: '1' } })),
    afterInputsChanged,
  };
  return { host, updateGates, updateGatesNext, afterInputsChanged };
}

/** R578 夹具：真机实锤的形状——4 位 NumEntry 端口 `a` ＋ 1 位 `sel`（bitmix.v 那一发）。 */
function makeWideHost() {
  const inputValues = new Map<string, string>([['a', 'xxxx'], ['sel', '0']]);
  const updateGates = vi.fn();
  const updateGatesNext = vi.fn();
  const host: SandboxSimObservationHost = {
    ioHost: {
      listInputs: vi.fn(() => [
        { id: 'a', label: 'A', type: 'NumEntry', value: inputValues.get('a') ?? 'x', bits: 4 },
        { id: 'sel', label: 'SEL', type: 'Input', value: inputValues.get('sel') ?? 'x', bits: 1 },
      ]),
      listOutputs: vi.fn(() => [{ id: 'y', label: 'Y', type: 'NumDisplay', value: 'xxxx', bits: 4 }]),
      toggleInput: vi.fn(),
      toggleInputBit: vi.fn(),
      setInput: vi.fn((id: string, value: SandboxBit) => { inputValues.set(id, String(value)); }),
      setInputVector: vi.fn((id: string, vector: string) => { inputValues.set(id, vector); }),
    },
    runningRef: { current: true },
    circuitRef: { current: { updateGates, updateGatesNext, _pq: { peek: () => 999 }, _tick: 0 } as any },
    getSpeedMs: vi.fn(() => 40),
    waveGetChannels: vi.fn(() => [{ name: 'a', bits: 4 }, { name: 'y', bits: 4 }]),
    waveGetValues: vi.fn(() => ({ a: '0101', y: '0001' })),
    waveGetSample: vi.fn(() => ({ tick: 1, values: { a: '0101', y: '0001' } })),
  };
  return { host, updateGates, updateGatesNext, inputValues };
}

describe('sandbox sim observation adapter', () => {
  it('setInputs writes both 0 and 1, then settles the existing circuit (R630：delta 一帧・⛔ 整图强刷)', () => {
    const { host, updateGates, updateGatesNext, afterInputsChanged } = makeHost();

    const result = setSandboxSimulationInputs(host, { a: 1, b: 0 });

    expect(host.ioHost.setInput).toHaveBeenNthCalledWith(1, 'a', 1);
    expect(host.ioHost.setInput).toHaveBeenNthCalledWith(2, 'b', 0);
    expect(updateGatesNext).toHaveBeenCalledTimes(1);
    // #237 回归围栏：updateGates（全量强刷）把源头向量按引用灌进下游 1-bit 线——
    // 修后 setInputs 路上它一颗都不许响。
    expect(updateGates).not.toHaveBeenCalled();
    expect(afterInputsChanged).toHaveBeenCalledTimes(1);
    expect(result.updated).toEqual([
      { pin: 'a', value: 1 },
      { pin: 'b', value: 0 },
    ]);
    expect(result.inputs.map((item) => item.value)).toEqual(['1', '0']);
  });

  it('resolves unique labels to stable input ids', () => {
    const { host, updateGates, updateGatesNext, afterInputsChanged } = makeHost();

    const result = setSandboxSimulationInputs(host, { A: 1, B: 0 });

    expect(host.ioHost.setInput).toHaveBeenNthCalledWith(1, 'a', 1);
    expect(host.ioHost.setInput).toHaveBeenNthCalledWith(2, 'b', 0);
    expect(updateGatesNext).toHaveBeenCalledTimes(1);
    expect(updateGates).not.toHaveBeenCalled();
    expect(afterInputsChanged).toHaveBeenCalledTimes(1);
    expect(result.updated).toEqual([
      { pin: 'a', value: 1 },
      { pin: 'b', value: 0 },
    ]);
  });

  it('rejects an ambiguous label before mutating any input', () => {
    const { host, updateGates } = makeHost();
    host.ioHost.listInputs = vi.fn(() => [
      { id: 'dev1', label: 'en', type: 'Button', value: '0', bits: 1 },
      { id: 'dev2', label: 'en', type: 'Button', value: '0', bits: 1 },
    ]);

    expect(() => setSandboxSimulationInputs(host, { en: 1 }))
      .toThrow('Ambiguous sandbox input label "en"');
    expect(host.ioHost.setInput).not.toHaveBeenCalled();
    expect(updateGates).not.toHaveBeenCalled();
  });

  it('rejects two keys that resolve to the same input before mutating', () => {
    const { host, updateGates } = makeHost();

    expect(() => setSandboxSimulationInputs(host, { a: 1, A: 0 }))
      .toThrow('Duplicate sandbox input target "a"');
    expect(host.ioHost.setInput).not.toHaveBeenCalled();
    expect(updateGates).not.toHaveBeenCalled();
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

  // R578／真机实锤：GLM 在真窗里发 `sim.setInputs {a:5,b:3,sel:0}` 打 4 位按位混合器，被旧闸一句
  // `Input "a" must be 0 or 1; received 5` 拒死——用户在面板里敲得进的数，agent⛔ 敲不进（仿真段断点）。
  it('R578：多位端口（bits>1）收范围内整数＝按位宽展开写向量', () => {
    const { host, updateGates, updateGatesNext, inputValues } = makeWideHost();

    const result = setSandboxSimulationInputs(host, { a: 5, sel: 0 });

    expect(host.ioHost.setInputVector).toHaveBeenCalledTimes(1);
    expect(host.ioHost.setInputVector).toHaveBeenCalledWith('a', '0101');
    expect(host.ioHost.setInput).toHaveBeenCalledWith('sel', 0);   // 单位端口老语义原样
    expect(updateGatesNext).toHaveBeenCalledTimes(1);
    expect(updateGates).not.toHaveBeenCalled();
    expect(result.updated).toEqual([{ pin: 'a', value: '0101' }, { pin: 'sel', value: 0 }]);
    expect(inputValues.get('a')).toBe('0101');
  });

  it('R578：多位端口给 0/1 仍走老语义（整条全 0／全 1），⛔ 借修法偷改既有契约', () => {
    const { host } = makeWideHost();

    setSandboxSimulationInputs(host, { a: 1 });

    expect(host.ioHost.setInput).toHaveBeenCalledWith('a', 1);
    expect(host.ioHost.setInputVector).not.toHaveBeenCalled();
  });

  it('R578：多位端口收 01 位串（等长或更短补高位）', () => {
    const { host } = makeWideHost();

    const result = setSandboxSimulationInputs(host, { a: '1010' });
    expect(result.updated).toEqual([{ pin: 'a', value: '1010' }]);

    const short = setSandboxSimulationInputs(host, { a: '11' });
    expect(short.updated).toEqual([{ pin: 'a', value: '0011' }]);
  });

  it('R578：越界值与非整数整批拒，⛔ 一颗都不写', () => {
    const cases: Array<Record<string, unknown>> = [{ a: 16 }, { a: -1 }, { a: 1.5 }, { a: '10101' }, { a: 'zz' }, { a: 5, sel: 2 }];
    for (const inputs of cases) {
      const { host, updateGates } = makeWideHost();
      expect(() => setSandboxSimulationInputs(host, inputs as never))
        .toThrow(/收 0\.\.15 的整数|must be 0 or 1/);
      expect(host.ioHost.setInputVector).not.toHaveBeenCalled();
      expect(host.ioHost.setInput).not.toHaveBeenCalled();
      expect(updateGates).not.toHaveBeenCalled();
    }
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
