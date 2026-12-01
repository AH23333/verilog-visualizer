import type { IOHost, IOItem } from '../components/IOPanel';
import { simSettle } from '../lib/simStepOnce';   // R630／#237：驱动走 delta 沉降，⛔ updateGates 整图强刷

export type SandboxBit = 0 | 1;
/**
 * R578：一颗输入的取值。`0 | 1`＝老语义（多位端口＝整条全 0／全 1，⛔ 改）；
 * 位宽 > 1 的端口另收「范围内的整数」与「01 位串」——真机实锤：4 位 NumEntry 端口
 * 发 `a: 5` 被旧闸一句 `must be 0 or 1` 拒掉＝用户在面板里能敲的数，agent⛔ 敲不进。
 */
export type SandboxInputValue = SandboxBit | number | string;
export type SandboxInputValues = Readonly<Record<string, SandboxInputValue>>;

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
  /** R578：多位端口整条写位串（owner＝SandboxCanvas 的 `sbWriteInputVec`，与 setInput 同芯）。 */
  setInputVector(id: string, vector: string): void;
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
  /** `0 | 1`＝单位语义（多位端口＝整条全 0／全 1）；R578 起多位端口可回整条位串。 */
  updated: Array<{ pin: string; value: SandboxBit | string }>;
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

/** sim.setInputs：先整批校验（R578 起含位宽），再精确写值，并立即驱动同一个 digitaljs Circuit。 */
export function setSandboxSimulationInputs(
  host: SandboxSimObservationHost,
  inputs: SandboxInputValues,
): SandboxSetInputsResult {
  if (typeof inputs !== 'object' || inputs === null || Array.isArray(inputs)) {
    throw observationError('inputs must be an object mapping input pins to 0 or 1');
  }

  const entries = Object.entries(inputs);
  // R578：位宽判据要跟「目标解析」用同一份名册（面板那份），所以 listInputs 提到校验之前——
  // 它是读操作，⛔ 破坏「任何一颗不合格就一颗都不写」的原子性（写全在第二个循环）。
  const available = host.ioHost.listInputs();
  const knownPins = new Set(available.map((item) => item.id));
  const resolvedTargets = new Set<string>();
  const updated: Array<{ pin: string; value: SandboxBit | string }> = [];
  for (const [pin, value] of entries) {
    let target = pin;
    let item = available.find((it) => it.id === target);
    if (!knownPins.has(target)) {
      const matches = available.filter((it) => it.label === pin);
      if (matches.length > 1) {
        throw observationError(`Ambiguous sandbox input label "${pin}"; use one of ids: ${matches.map((it) => it.id).join(', ')}`);
      }
      item = matches[0];
      target = item?.id ?? '';
      if (!target) {
        throw observationError(`Unknown sandbox input pin "${pin}"; available ids: ${available.map((it) => it.id).join(', ') || '(none)'}`);
      }
    }
    if (resolvedTargets.has(target)) throw observationError(`Duplicate sandbox input target "${target}"`);
    resolvedTargets.add(target);

    // 0/1＝老语义原样保留（多位端口＝整条全 0／全 1），⛔ 借 R578 顺手改语义。
    if (value === 0 || value === 1) { updated.push({ pin: target, value }); continue; }
    const bits = Math.max(1, Math.trunc(Number((item as { bits?: unknown })?.bits ?? 1) || 1));
    // 单位端口⛔ 收多位值——报错串沿用旧形逐字不动（p99「outside the 0/1 boundary」钉的就是它）。
    if (bits <= 1) throw observationError(`Input "${pin}" must be 0 or 1; received ${String(value)}`);
    const max = bits >= 31 ? Number.MAX_SAFE_INTEGER : (1 << bits) - 1;
    const rangeHint = `Input "${pin}" (${bits} bits) 收 0..${max} 的整数或 ${bits} 位以内的 01 位串；received ${String(value)}`;
    if (typeof value === 'number') {
      if (!Number.isInteger(value) || value < 0 || value > max) throw observationError(rangeHint);
      updated.push({ pin: target, value: value.toString(2).padStart(bits, '0') });
      continue;
    }
    if (typeof value === 'string' && /^[01]+$/.test(value) && value.length <= bits) {
      updated.push({ pin: target, value: value.padStart(bits, '0') });
      continue;
    }
    throw observationError(rangeHint);
  }
  if (updated.length === 0) return { updated, inputs: available };

  const circuit = requireCircuit(host);
  // R630：驱动换了正芯，闸语改判「能沉降」——_engine.updateGatesNext 或顶层 updateGatesNext
  //（simSettle 的两条腿），⛔ 再拿 updateGates 当存在性判据（它已不在驱动路上）。
  const eng: any = (circuit as any)?._engine || circuit;
  if (typeof eng.updateGatesNext !== 'function' && typeof (circuit as any).updateGatesNext !== 'function') {
    throw observationError('Sandbox simulation cannot update gates');
  }
  for (const change of updated) {
    if (change.value === 0 || change.value === 1) host.ioHost.setInput(change.pin, change.value);
    else host.ioHost.setInputVector(change.pin, change.value);   // R578：多位端口整条写
  }
  // R630／#237 正案：驱动从 `circuit.updateGates()` 换成 simSettle（delta 沉降）。
  // 实锤（.tmpbuild/r630t3.out.log t2-identity）：updateGates() 全量强刷会把源头
  // 向量对象**按引用**灌进下游 1-bit 线（cmp 图 eq 线 sig 与 NumEntry 输出
  // sameRefAsA:true＝bits 声明 4）⇒ 1-bit 口读出 4 位镜像值、单步/再灌值后
  // 读数冻结。updateGatesNext 队列只消费事件增量，⛔ 整图改写——与波形面板、
  // stepOnceOn 同一族驱动。
  simSettle(circuit, 24);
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
