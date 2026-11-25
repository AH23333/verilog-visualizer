import type { IOHost, IOItem } from '../components/IOPanel';

export type SandboxBit = 0 | 1;
export type SandboxInputValues = Readonly<Record<string, SandboxBit>>;

export interface SandboxWaveChannel {
  name: string;
  bits: number;
}

export interface SandboxWaveSample {
  tick: number;
  values: Record<string, string>;
}

/** IOHost 的同一颗实例；只补一个精确写值入口，不另存输入状态。 */
export interface SandboxIOHost extends IOHost {
  setInput(id: string, value: SandboxBit): void;
}

export interface SandboxCircuitDriver {
  updateGates?: () => void;
}

/**
 * 适配层只接收 SandboxCanvas 已有的对象/回调。ref 保持可写，以便直接复用 React ref；
 * 适配层自身不创建仿真、输入或波形状态。
 */
export interface SandboxSimObservationHost {
  ioHost: SandboxIOHost;
  runningRef: { current: boolean };
  circuitRef: { current: SandboxCircuitDriver | null };
  getSpeedMs: () => number;
  waveGetChannels: () => SandboxWaveChannel[];
  /** 快照取原始值，不推进 WaveformPanel 的 tick 时间轴。 */
  waveGetValues: () => Record<string, string> | null;
  /** 波形面板同款采样入口；readWave 原样透传它的 tick。 */
  waveGetSample: () => SandboxWaveSample | null;
  afterInputsChanged?: () => void;
}

export interface SandboxNetSnapshot extends SandboxWaveChannel {
  value: string;
}

export interface SandboxSimSnapshot {
  running: boolean;
  paused: boolean;
  speedMs: number;
  inputs: IOItem[];
  outputs: IOItem[];
  nets: SandboxNetSnapshot[];
}

export interface SandboxSetInputsResult {
  updated: Array<{ pin: string; value: SandboxBit }>;
  inputs: IOItem[];
}

export interface SandboxWaveReading {
  channels: SandboxWaveChannel[];
  sample: SandboxWaveSample | null;
}

export interface SandboxSimObservation {
  snapshot(): SandboxSimSnapshot;
  setInputs(inputs: SandboxInputValues): SandboxSetInputsResult;
  readWave(): SandboxWaveReading;
}

function observationError(message: string): Error {
  return new Error(`[sandboxSimObservation] ${message}`);
}

function requireCircuit(host: SandboxSimObservationHost): SandboxCircuitDriver {
  const circuit = host.circuitRef.current;
  if (!circuit) throw observationError('Sandbox simulation is not ready');
  return circuit;
}

/** sim.snapshot：运行态/速度来自现有 ref 与设置源，信号值来自现有 IOHost/波形桥。 */
export function snapshotSandboxSimulation(host: SandboxSimObservationHost): SandboxSimSnapshot {
  requireCircuit(host);
  const running = host.runningRef.current;
  const channels = host.waveGetChannels();
  const values = host.waveGetValues();
  return {
    running,
    paused: !running,
    speedMs: host.getSpeedMs(),
    inputs: host.ioHost.listInputs(),
    outputs: host.ioHost.listOutputs(),
    nets: channels.map((channel) => ({
      ...channel,
      value: values?.[channel.name] ?? 'x',
    })),
  };
}

/** sim.setInputs：先整批校验，再精确写 0/1，并立即驱动同一个 digitaljs Circuit。 */
export function setSandboxSimulationInputs(
  host: SandboxSimObservationHost,
  inputs: SandboxInputValues,
): SandboxSetInputsResult {
  if (typeof inputs !== 'object' || inputs === null || Array.isArray(inputs)) {
    throw observationError('inputs must be an object mapping input pins to 0 or 1');
  }

  const entries = Object.entries(inputs);
  for (const [pin, value] of entries) {
    if (value !== 0 && value !== 1) {
      throw observationError(`Input "${pin}" must be 0 or 1; received ${String(value)}`);
    }
  }

  const available = host.ioHost.listInputs();
  const knownPins = new Set(available.map((item) => item.id));
  for (const [pin] of entries) {
    if (!knownPins.has(pin)) throw observationError(`Unknown sandbox input pin "${pin}"`);
  }

  const updated = entries.map(([pin, value]) => ({ pin, value }));
  if (updated.length === 0) return { updated, inputs: available };

  const circuit = requireCircuit(host);
  if (typeof circuit.updateGates !== 'function') {
    throw observationError('Sandbox simulation cannot update gates');
  }
  for (const change of updated) host.ioHost.setInput(change.pin, change.value);
  circuit.updateGates();
  host.afterInputsChanged?.();
  return { updated, inputs: host.ioHost.listInputs() };
}

/** sim.readWave：只透传 WaveformPanel 正在使用的两个回调，不复制通道或采样算法。 */
export function readSandboxSimulationWave(host: SandboxSimObservationHost): SandboxWaveReading {
  return {
    channels: host.waveGetChannels(),
    sample: host.waveGetSample(),
  };
}
