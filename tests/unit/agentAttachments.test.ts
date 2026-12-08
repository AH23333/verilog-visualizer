/**
 * Agent 附件与共享 composer 控件行为闸（node 环境，无新增 DOM/test-renderer 依赖）。
 * 附件路真跑 useAgentAttachments + quickInput 队列 + 注入文件桥；控件路用最小 hook 运行台
 * 执行真实组件/事件处理器；发送路真跑 agentAdapterRun，在采集窗内追加下一轮附件防错清。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  isValidElement, type Dispatch, type MutableRefObject, type ReactElement, type ReactNode,
  type SetStateAction,
} from 'react';
import credentialFiles from '../../shared/credentialFiles.json';

/* ── 依赖隔离：保留真实 quickInput/quickOpen/agentContext 纯逻辑，只换外部桥与宿主 ── */

const mocks = vi.hoisted(() => ({
  bridgeChildrenOf: vi.fn(),
  collect: vi.fn(),
  contextEnabled: vi.fn(() => false),
  hostRun: vi.fn(),
  hostConfigure: vi.fn(),
  confirm: vi.fn(),
}));

vi.mock('../../src/i18n', () => ({
  t: (key: string, vars?: Record<string, string | number>) => key.replace(/\{(\w+)\}/g, (m, name) => name in (vars ?? {}) ? String(vars?.[name]) : m),
}));
vi.mock('../../src/lib/host/vscodeHost', () => ({ rpc: vi.fn() }));
vi.mock('../../src/lib/host/desktop', () => ({
  bridgeChildrenOf: mocks.bridgeChildrenOf,
  bridgeStatus: vi.fn(async () => ({ agent: { rows: [] } })),
  desktopInvoke: vi.fn(async () => undefined),
  desktopAgentAbort: vi.fn(async () => false),
  desktopAgentRunState: vi.fn(async () => 'unknown'),
}));
vi.mock('../../src/lib/host/agentHost', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/lib/host/agentHost')>()),
  getAgentHost: vi.fn(async () => ({ id: 'test', configure: mocks.hostConfigure, run: mocks.hostRun })),
}));
vi.mock('../../src/lib/host/approvalClient', () => ({
  claimApprovalSurface: () => {},
  getInlineApprovalSnapshot: () => [],
  onApprovalSettled: () => () => {},
  subscribeInlineApprovals: () => () => {},
}));
vi.mock('../../src/app/agentContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/app/agentContext')>()),
  collectAgentContext: mocks.collect,
  isContextInjectEnabled: mocks.contextEnabled,
}));
vi.mock('../../src/app/DiffReviewCard', () => ({ default: () => null }));
vi.mock('../../src/app/CheckpointDock', () => ({ CheckpointDock: () => null }));
vi.mock('../../src/app/threadStore', () => ({
  aiThreadStorage: { getSessionBinding: vi.fn(async () => ({ localThreadId: 'default', sessionMode: 'latest' })), bindOcSession: vi.fn(async () => true) },
  subscribeAiThreadReset: () => () => {},
  subscribeAiThreadPersistWarn: () => () => {},
}));
vi.mock('../../src/app/ideBus', () => ({ requestIdeOpen: vi.fn() }));
vi.mock('../../src/hooks/useTransientNote', () => ({
  useTransientNote: () => ({ note: null, flashNote: () => {}, holdNote: () => {} }),
}));
vi.mock('@assistant-ui/react', () => ({
  AssistantRuntimeProvider: () => null,
  AuiIf: () => null,
  ComposerPrimitive: { Send: () => null },
  MessagePrimitive: { Parts: () => null },
  ThreadPrimitive: { Root: () => null },
  useLocalRuntime: () => ({}),
}));
vi.mock('@assistant-ui/react-markdown', () => ({
  MarkdownTextPrimitive: () => null,
  memoizeMarkdownComponents: () => ({}),
}));

/* ── 最小 hook 运行台：让真实 hook/组件在 node 里可执行、可重渲染、可触发 effect ── */

interface HookHost {
  useState<T>(initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>];
  useRef<T>(initial: T): MutableRefObject<T>;
  useCallback<T>(callback: T, deps: readonly unknown[]): T;
  useMemo<T>(factory: () => T, deps: readonly unknown[]): T;
  useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  useId(): string;
}

const hookHost = vi.hoisted(() => ({ current: null as HookHost | null }));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useState: <T>(initial: T | (() => T)) => {
      if (!hookHost.current) throw new Error('useState 运行台未安装');
      return hookHost.current.useState(initial);
    },
    useRef: <T>(initial: T) => {
      if (!hookHost.current) throw new Error('useRef 运行台未安装');
      return hookHost.current.useRef(initial);
    },
    useCallback: <T>(callback: T, deps: readonly unknown[]) => {
      if (!hookHost.current) throw new Error('useCallback 运行台未安装');
      return hookHost.current.useCallback(callback, deps);
    },
    useMemo: <T>(factory: () => T, deps: readonly unknown[]) => {
      if (!hookHost.current) throw new Error('useMemo 运行台未安装');
      return hookHost.current.useMemo(factory, deps);
    },
    useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) => {
      if (!hookHost.current) throw new Error('useEffect 运行台未安装');
      hookHost.current.useEffect(effect, deps);
    },
    useId: () => {
      if (!hookHost.current) throw new Error('useId 运行台未安装');
      return hookHost.current.useId();
    },
  };
});

type SlotKind = 'state' | 'ref' | 'callback' | 'memo' | 'effect' | 'id';
interface HookSlot {
  kind: SlotKind;
  initialized: boolean;
  value?: unknown;
  set?: (value: unknown) => void;
  deps?: readonly unknown[];
  effect?: () => void | (() => void);
  cleanup?: void | (() => void);
}

function sameDeps(a: readonly unknown[] | undefined, b: readonly unknown[] | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
}

class HookHarness implements HookHost {
  private slots: HookSlot[] = [];
  private cursor = 0;
  private pending: Array<{ slot: HookSlot; effect: () => void | (() => void) }> = [];
  private dirty = false;

  private slot(kind: SlotKind): HookSlot {
    const index = this.cursor++;
    if (!this.slots[index]) this.slots[index] = { kind, initialized: false };
    const slot = this.slots[index];
    if (slot.kind !== kind) throw new Error(`hook 顺序漂移：期待 ${kind}，实际 ${slot.kind}`);
    return slot;
  }

  useState<T>(initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
    const slot = this.slot('state');
    if (!slot.initialized) {
      const value = typeof initial === 'function' ? (initial as () => T)() : initial;
      slot.value = value;
      slot.set = (next: unknown) => {
        const value = typeof next === 'function' ? (next as (previous: unknown) => unknown)(slot.value) : next;
        if (!Object.is(value, slot.value)) { slot.value = value; this.dirty = true; }
      };
      slot.initialized = true;
    }
    return [slot.value as T, slot.set as Dispatch<SetStateAction<T>>];
  }

  useRef<T>(initial: T): MutableRefObject<T> {
    const slot = this.slot('ref');
    if (!slot.initialized) { slot.value = { current: initial }; slot.initialized = true; }
    return slot.value as MutableRefObject<T>;
  }

  useCallback<T>(callback: T, deps: readonly unknown[]): T {
    const slot = this.slot('callback');
    if (!slot.initialized || !sameDeps(slot.deps, deps)) {
      slot.value = callback;
      slot.deps = [...deps];
      slot.initialized = true;
    }
    return slot.value as T;
  }

  useMemo<T>(factory: () => T, deps: readonly unknown[]): T {
    const slot = this.slot('memo');
    if (!slot.initialized || !sameDeps(slot.deps, deps)) {
      slot.value = factory();
      slot.deps = [...deps];
      slot.initialized = true;
    }
    return slot.value as T;
  }

  useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void {
    const slot = this.slot('effect');
    if (!slot.initialized || !sameDeps(slot.deps, deps)) {
      slot.deps = deps === undefined ? undefined : [...deps];
      slot.effect = effect;
      slot.initialized = true;
      this.pending.push({ slot, effect });
    }
  }

  useId(): string {
    const slot = this.slot('id');
    if (!slot.initialized) { slot.value = 'agent-test-id'; slot.initialized = true; }
    return slot.value as string;
  }

  renderShallow<T>(render: () => T): T {
    this.cursor = 0;
    this.pending = [];
    this.dirty = false;
    const previous = hookHost.current;
    hookHost.current = this;
    try { return render(); } finally { hookHost.current = previous; }
  }

  flushEffects(): void {
    const pending = this.pending;
    this.pending = [];
    for (const { slot, effect } of pending) {
      slot.cleanup?.();
      const cleanup = effect();
      slot.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
    }
  }

  takeDirty(): boolean {
    const dirty = this.dirty;
    this.dirty = false;
    return dirty;
  }

  replayEffects(): void {
    for (const slot of this.slots) {
      if (slot.kind !== 'effect' || !slot.effect) continue;
      slot.cleanup?.();
      const cleanup = slot.effect();
      slot.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
    }
  }

  unmount(): void {
    for (const slot of this.slots) if (slot.kind === 'effect') slot.cleanup?.();
    this.slots = [];
  }
}

class HookView<T> {
  private value!: T;
  constructor(private readonly harness: HookHarness, private readonly renderFn: () => T) {}
  render(): T {
    this.value = this.harness.renderShallow(this.renderFn);
    this.harness.flushEffects();
    return this.value;
  }
  get current(): T { return this.value; }
  replayEffects(): void { this.harness.replayEffects(); }
  unmount(): void { this.harness.unmount(); }
}

/* ── 极简控件树运行台：执行嵌套 OptionMenu，挂 ref，再触发事件/effect ── */

type ElementProps = Record<string, unknown> & { children?: ReactNode; ref?: { current: unknown } };
type TestElement = ReactElement<ElementProps>;
interface FakeNode {
  focus: ReturnType<typeof vi.fn>;
  contains: ReturnType<typeof vi.fn>;
}

type DocumentListener = (event: unknown) => void;
class FakeDocument {
  private readonly listeners = new Map<string, Set<DocumentListener>>();
  addEventListener(type: string, listener: DocumentListener): void {
    const listeners = this.listeners.get(type) ?? new Set<DocumentListener>();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }
  removeEventListener(type: string, listener: DocumentListener): void { this.listeners.get(type)?.delete(listener); }
  emit(type: string, event: unknown): void { for (const listener of [...(this.listeners.get(type) ?? [])]) listener(event); }
  listenerCount(type: string): number { return this.listeners.get(type)?.size ?? 0; }
}

function fakeNode(): FakeNode { return { focus: vi.fn(), contains: vi.fn(() => false) }; }

function assignRef(element: TestElement): void {
  const ref = element.props.ref;
  if (!ref || typeof ref !== 'object' || !('current' in ref)) return;
  if (ref.current == null) ref.current = fakeNode();
}

function renderNode(node: ReactNode, path: string, composer: ComposerHarness): ReactNode {
  if (Array.isArray(node)) return node.map((child, index) => renderNode(child, `${path}/${index}`, composer));
  if (!isValidElement(node)) return node;
  const element = node as TestElement;
  if (typeof element.type === 'function') {
    const component = element.type as (props: ElementProps) => ReactNode;
    const key = `${path}/${String(element.key ?? element.props.id ?? 'menu')}`;
    const child = composer.childHarness(key);
    composer.seen.add(key);
    const output = child.renderShallow(() => component(element.props));
    const rendered = renderNode(output, `${key}/out`, composer);
    child.flushEffects();
    return rendered;
  }
  const rendered = {
    ...element,
    props: { ...element.props, children: renderNode(element.props.children, `${path}/children`, composer) },
  } as TestElement;
  assignRef(rendered);
  return rendered;
}

class ComposerHarness {
  readonly parent = new HookHarness();
  private readonly children = new Map<string, HookHarness>();
  readonly seen = new Set<string>();
  tree!: ReactNode;

  constructor(public props: AgentComposerControlsProps) {}

  childHarness(key: string): HookHarness {
    let child = this.children.get(key);
    if (!child) { child = new HookHarness(); this.children.set(key, child); }
    return child;
  }

  render(): void {
    for (let pass = 0; pass < 10; pass++) {
      this.seen.clear();
      const raw = this.parent.renderShallow(() => AgentComposerControls(this.props));
      this.tree = renderNode(raw, 'root', this);
      this.parent.flushEffects();
      for (const [key, child] of this.children) {
        if (!this.seen.has(key)) { child.unmount(); this.children.delete(key); }
      }
      if (!this.parent.takeDirty()) return;
    }
    throw new Error('composer 重渲染未收敛');
  }

  update(patch: Partial<AgentComposerControlsProps>): void { this.props = { ...this.props, ...patch }; }
  unmount(): void {
    for (const child of this.children.values()) child.unmount();
    this.parent.unmount();
  }
}

/* ── 真实模块导入（必须在 vi.mock 之后） ── */

import { AgentComposerControls, type AgentComposerControlsProps } from '../../src/app/AgentComposerControls';
import { createAgentContextAttachment, useAgentAttachments, type AgentAttachment } from '../../src/app/useAgentAttachments';
import { normalizeAgentContextRefs } from '../../src/app/agentContext';
import { finishRequest, getActiveRequest } from '../../src/app/quickInput/quickInputService';
import { agentAdapterRun } from '../../src/app/AIPanel';
import type { Attachment, ChatModelRunResult, CompleteAttachment, CreateAttachment, ThreadUserMessage } from '@assistant-ui/react';

/* ── 测试辅助 ── */

const mountedHooks: Array<HookView<unknown>> = [];
const mountedComposers: ComposerHarness[] = [];
let document: FakeDocument;

function mountHook<T>(renderFn: () => T): HookView<T> {
  const view = new HookView(new HookHarness(), renderFn);
  view.render();
  mountedHooks.push(view as HookView<unknown>);
  return view;
}

class AttachmentComposerStub {
  private items: CompleteAttachment[] = [];
  private readonly listeners = new Set<() => void>();
  private sequence = 0;

  getState(): { attachments: readonly Attachment[] } { return { attachments: this.items }; }
  subscribe(callback: () => void): () => void {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }
  async addAttachment(input: CreateAttachment): Promise<void> {
    this.items = [...this.items, { ...input, type: input.type ?? 'file', id: input.id ?? `attachment-${++this.sequence}`, status: { type: 'complete' } }];
    this.notify();
  }
  getAttachmentByIndex(index: number): { remove(): Promise<void> } {
    const id = this.items[index]?.id;
    return { remove: async () => {
      this.items = this.items.filter((item) => item.id !== id);
      this.notify();
    } };
  }
  async clearAttachments(): Promise<void> {
    this.items = [];
    this.notify();
  }
  send(text: string): ThreadUserMessage {
    const message = { ...userMessage(text), attachments: this.items };
    this.items = [];
    this.notify();
    return message;
  }
  private notify(): void { for (const listener of [...this.listeners]) listener(); }
}

function mountAttachments(): HookView<ReturnType<typeof useAgentAttachments>> {
  const composer = new AttachmentComposerStub();
  return mountHook(() => useAgentAttachments(composer));
}

function contextAttachment(path: string, kind: AgentAttachment['kind'] = 'file'): CompleteAttachment {
  return { ...createAgentContextAttachment({ path, kind }), status: { type: 'complete' } };
}

function mountComposer(overrides: Partial<AgentComposerControlsProps> = {}): ComposerHarness {
  const props: AgentComposerControlsProps = {
    backend: 'claude',
    model: 'connected-a',
    models: [
      { id: 'connected-a', label: 'Connected A', connected: true, isDefault: true },
      { id: 'offline', label: 'Offline', connected: false, isDefault: false },
      { id: 'connected-b', label: 'Connected B', connected: true, isDefault: false },
    ],
    modelsError: '',
    permissionMode: 'default',
    attachments: [],
    onAddFile: vi.fn(),
    onAddPath: vi.fn(),
    onRemove: vi.fn(),
    onModelChange: vi.fn(),
    onPermissionChange: vi.fn(),
    onManageModels: vi.fn(),
    ...overrides,
  };
  const composer = new ComposerHarness(props);
  composer.render();
  mountedComposers.push(composer);
  return composer;
}

function elements(node: ReactNode): TestElement[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const element = node as TestElement;
  return [element, ...elements(element.props.children)];
}

function byData(composer: ComposerHarness, data: string): TestElement {
  const found = elements(composer.tree).find((element) => Object.prototype.hasOwnProperty.call(element.props, data));
  if (!found) throw new Error(`找不到 [${data}]`);
  return found;
}

function byRole(composer: ComposerHarness, role: string): TestElement {
  const found = elements(composer.tree).find((element) => element.props.role === role);
  if (!found) throw new Error(`找不到 role=${role}`);
  return found;
}

function text(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(text).join('');
  if (!isValidElement(node)) return '';
  return text((node as TestElement).props.children);
}

function option(composer: ComposerHarness, label: string): TestElement {
  const found = elements(composer.tree).find((element) => element.props.role === 'option' && text(element).includes(label));
  if (!found) throw new Error(`找不到选项 ${label}`);
  return found;
}

function click(composer: ComposerHarness, element: TestElement): void {
  (element.props.onClick as ((event: unknown) => void) | undefined)?.({});
  composer.render();
}

function keyDown(composer: ComposerHarness, element: TestElement, key: string): { preventDefault: ReturnType<typeof vi.fn>; stopPropagation: ReturnType<typeof vi.fn> } {
  const event = { key, preventDefault: vi.fn(), stopPropagation: vi.fn() };
  (element.props.onKeyDown as ((event: unknown) => void) | undefined)?.(event);
  composer.render();
  return event;
}

function triggerRef(composer: ComposerHarness, data: string): { current: FakeNode } {
  return byData(composer, data).props.ref as { current: FakeNode };
}

const fileTree: Record<string, { dirs?: Array<{ rel: string; name: string }>; files: Array<{ rel: string; name: string }>; truncated?: boolean }> = {
  '': {
    dirs: [{ rel: 'src', name: 'src' }],
    files: [
      { rel: 'top.v', name: 'top.v' },
      ...Array.from({ length: 25 }, (_, index) => ({ rel: `f${index}.v`, name: `f${index}.v` })),
    ],
  },
  src: {
    dirs: [{ rel: 'src/rtl', name: 'rtl' }],
    files: [
      { rel: 'src/top.v', name: 'top.v' },
      { rel: 'src/readme.md', name: 'readme.md' },
    ],
  },
  'src/rtl': { files: [{ rel: 'src/rtl/counter.sv', name: 'counter.sv' }] },
};

async function submitPath(view: HookView<ReturnType<typeof useAgentAttachments>>, value: string) {
  const pending = view.current.addPath();
  const request = getActiveRequest();
  expect(request?.kind, '添加路径必须走 showInput').toBe('input');
  if (request?.kind !== 'input') throw new Error('缺少 input 请求');
  finishRequest(request, value);
  await pending;
  view.render();
  return request;
}

function userMessage(text: string): ThreadUserMessage {
  return {
    id: `m-${text}`,
    createdAt: new Date(0),
    role: 'user',
    content: [{ type: 'text', text }],
    attachments: [],
    metadata: { custom: {} },
  };
}

function startAdapter(text: string, attachments: readonly CompleteAttachment[] = []): AsyncGenerator<ChatModelRunResult, void> {
  const message = { ...userMessage(text), attachments };
  return agentAdapterRun({ messages: [message], runConfig: {}, abortSignal: new AbortController().signal, context: {}, unstable_getMessage: () => message });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.bridgeChildrenOf.mockReset().mockImplementation(async (path: string) => ({ dirs: [], ...(fileTree[path] ?? { files: [] }) }));
  mocks.collect.mockReset().mockResolvedValue({ focus: null, tree: null });
  mocks.contextEnabled.mockReset().mockReturnValue(false);
  mocks.hostRun.mockReset().mockResolvedValue(undefined);
  mocks.confirm.mockReset().mockReturnValue(true);
  document = new FakeDocument();
  vi.stubGlobal('document', document);
  // R622 停闸（useAgentStop.track→supported）读 window.__TAURI__ 判壳内核可用——缺这颗＝
  // agentAdapterRun 整轮在 track 处静默收场（同 chatReviewFace 垫窗先例・EventTarget 形
  // 供 onAgentEvent 的 message 订阅落点）。
  vi.stubGlobal('window', Object.assign(new EventTarget(), { confirm: mocks.confirm, __TAURI__: { core: { invoke: () => Promise.resolve(undefined) } } }));
});

afterEach(() => {
  for (let request = getActiveRequest(); request; request = getActiveRequest()) finishRequest(request, undefined);
  for (const view of mountedHooks.splice(0)) view.unmount();
  for (const composer of mountedComposers.splice(0)) composer.unmount();
  vi.unstubAllGlobals();
});

/* ── 附件 hook：真实 quickInput + 文件桥 ── */

describe('useAgentAttachments：添加路与安全边界', () => {
  it('无 runtime composer 的独立聊天面仍可添加、去重、移除与清空本地附件', async () => {
    const view = mountHook(() => useAgentAttachments());
    await submitPath(view, 'src/top.v');
    await submitPath(view, 'src/top.v');
    expect(view.current.attachments).toEqual([{ path: 'src/top.v', kind: 'file' }]);
    expect(view.current.error).toContain('已经在上下文');
    await view.current.remove('src/top.v');
    view.render();
    expect(view.current.attachments).toEqual([]);
    await submitPath(view, 'src');
    await view.current.clear();
    view.render();
    expect(view.current.attachments).toEqual([]);
    expect(view.current.error).toBeNull();
  });

  it('空工程「没有可添加的文件」是行动回执：6s 自退，不常驻', async () => {
    vi.useFakeTimers();
    try {
      mocks.bridgeChildrenOf.mockImplementation(async () => ({ dirs: [], files: [] }));
      const view = mountAttachments();
      const pending = view.current.addFile();
      await pending;
      view.render();
      expect(view.current.error).toContain('工程里没有可添加的文件');
      vi.advanceTimersByTime(6000);
      view.render();
      expect(view.current.error).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('添加文件走 walkQuickOpenFiles + showPick，选中后才落库', async () => {
    const view = mountAttachments();
    const pending = view.current.addFile();
    await vi.waitFor(() => expect(getActiveRequest()?.kind).toBe('pick'));
    const request = getActiveRequest();
    if (request?.kind !== 'pick') throw new Error('缺少 pick 请求');
    expect(request.o.anchor).toBe('vv-agent-add-file');
    expect(request.o.matchOn).toBe('label');
    expect(request.o.items.map((item) => item.id)).toEqual(expect.arrayContaining(['top.v', 'src/top.v', 'src/rtl/counter.sv']));
    expect(view.current.attachments).toEqual([]);
    finishRequest(request, { id: 'src/top.v', label: 'src/top.v' });
    await pending;
    view.render();
    expect(view.current.attachments).toEqual([{ path: 'src/top.v', kind: 'file' }]);
    expect(view.current.error).toBeNull();
  });

  it('StrictMode 双挂后仍能打开文件选择器', async () => {
    const view = mountAttachments();
    view.replayEffects();
    const pending = view.current.addFile();
    await vi.waitFor(() => expect(getActiveRequest()?.kind).toBe('pick'));
    const request = getActiveRequest();
    if (request?.kind !== 'pick') throw new Error('缺少 pick 请求');
    finishRequest(request, { id: 'top.v', label: 'top.v' });
    await pending;
    view.render();
    expect(view.current.attachments).toEqual([{ path: 'top.v', kind: 'file' }]);
  });

  it('添加路径走 showInput，并按文件桥真实区分文件/目录', async () => {
    const view = mountAttachments();
    const pending = view.current.addPath();
    const request = getActiveRequest();
    if (request?.kind !== 'input') throw new Error('缺少 input 请求');
    expect(request.o.anchor).toBe('vv-agent-add-path');
    expect(request.o.validate?.('src/top.v')).toBeNull();
    expect(request.o.validate?.('src')).toBeNull();
    finishRequest(request, 'src/top.v');
    await pending;
    view.render();
    expect(view.current.attachments).toEqual([{ path: 'src/top.v', kind: 'file' }]);
    await submitPath(view, 'src');
    expect(view.current.attachments).toEqual([
      { path: 'src/top.v', kind: 'file' },
      { path: 'src', kind: 'dir' },
    ]);
    expect(mocks.bridgeChildrenOf).toHaveBeenCalledWith('src');
    expect(mocks.bridgeChildrenOf).toHaveBeenCalledWith('');
  });

  it('工程根 . 明确拒绝且不落库；不存在的路径同样拒绝', async () => {
    const view = mountAttachments();
    const root = await submitPath(view, '.');
    expect(root.o.validate?.('.')).toContain('工程根会自动作为上下文');
    expect(view.current.attachments).toEqual([]);
    expect(view.current.error).toContain('工程根会自动作为上下文');
    await submitPath(view, 'src/missing.v');
    expect(view.current.attachments).toEqual([]);
    expect(view.current.error).toContain('路径不存在：src/missing.v');
  });

  it('绝对路径/UNC/盘符/URL/home/父目录跳转/.git/.vv 在 validate 与提交两道都拒', async () => {
    const view = mountAttachments();
    const rejected = [
      '/etc/passwd', '\\server\\share\\a.v', 'C:/Windows/win.ini', 'c:secret',
      'https://example.test/a.v', '~/a.v', '../a.v', 'src/../a.v',
      '.git/config', 'src/.GIT/objects/x', '.vv/snapshots/1/a.v', 'src/.VV/x',
    ];
    for (const value of rejected) {
      const pending = view.current.addPath();
      const request = getActiveRequest();
      if (request?.kind !== 'input') throw new Error('缺少 input 请求');
      expect(request.o.validate?.(value), value).not.toBeNull();
      finishRequest(request, value); // 故意绕过 UI validate，钉提交侧复核
      await pending;
      view.render();
      expect(view.current.attachments, value).toEqual([]);
      expect(view.current.error, value).not.toBeNull();
      if (value === '~/a.v') expect(view.current.error, value).toContain('~ 开头');
    }
  });

  it('凭据档在 validate 与提交两道都拒（大小写与深层路径同样适用）', async () => {
    const view = mountAttachments();
    const rejected = [
      '.env', '.ENV', '.env.production', '.npmrc', '.git-credentials', 'credentials.json',
      'application_default_credentials.json', 'api.json', 'auth.json', 'token.json',
      'service-account.json', 'secrets.json', '.ssh/id_rsa', 'tls/server.pem', 'src/top.key',
      'src/top.p12', 'src/top.pfx', 'src/top.jks', 'src/top.keystore',
    ];
    for (const value of rejected) {
      const pending = view.current.addPath();
      const request = getActiveRequest();
      if (request?.kind !== 'input') throw new Error('缺少 input 请求');
      expect(request.o.validate?.(value), value).not.toBeNull();
      finishRequest(request, value);
      await pending;
      view.render();
      expect(view.current.attachments, value).toEqual([]);
      expect(view.current.error, value).toContain('凭据');
    }
  });

  it('归一后按路径去重；删除与 clear 走同一份 ref 账', async () => {
    const view = mountAttachments();
    await submitPath(view, './src//top.v/');
    await submitPath(view, 'src\\top.v');
    expect(view.current.attachments).toEqual([{ path: 'src/top.v', kind: 'file' }]);
    expect(view.current.error).toContain('已经在上下文');
    await view.current.remove('src/top.v');
    view.render();
    expect(view.current.attachments).toEqual([]);
    await submitPath(view, 'src');
    await view.current.clear();
    view.render();
    expect(view.current.attachments).toEqual([]);
    expect(view.current.error).toBeNull();
  });

  it('第 20 颗可加，第 21 颗拒绝且不挤掉旧附件', async () => {
    const view = mountAttachments();
    for (let index = 0; index < 20; index++) await submitPath(view, `f${index}.v`);
    expect(view.current.attachments).toHaveLength(20);
    await submitPath(view, 'f20.v');
    expect(view.current.attachments).toHaveLength(20);
    expect(view.current.attachments.at(-1)).toEqual({ path: 'f19.v', kind: 'file' });
    expect(view.current.error).toContain('最多只能添加 20 个');
  });

  it('发送归一与共享凭据表同源：恶意 refs 全拒，安全似名不误伤', () => {
    const credentialRefs = credentialFiles.cases
      .filter((entry) => entry.hit)
      .map((entry) => ({ path: entry.path, kind: 'file' as const }));
    expect(normalizeAgentContextRefs(credentialRefs)).toEqual([]);
    expect(normalizeAgentContextRefs(
      credentialFiles.cases.filter((entry) => !entry.hit).map((entry) => ({ path: entry.path, kind: 'file' as const })),
    )).toEqual(credentialFiles.cases.filter((entry) => !entry.hit).map((entry) => ({ path: entry.path, kind: 'file' })));
  });
});

/* ── 消息附件：真跑 adapter，钉目标用户消息自带 refs 与输入框临时状态隔离 ── */

describe('agentAdapterRun：消息附件快照', () => {
  it('标准发送把附件交给消息并清空 composer；采集窗内新增的下一轮附件既不入旧轮，也不被旧轮清掉', async () => {
    const composer = new AttachmentComposerStub();
    await composer.addAttachment(createAgentContextAttachment({ path: 'src/top.v', kind: 'file' }));
    const sent = composer.send('first round');
    expect(composer.getState().attachments).toEqual([]);

    let release!: (value: unknown) => void;
    mocks.contextEnabled.mockReturnValue(true);
    mocks.collect.mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    const generator = startAdapter('first round', sent.attachments);
    const first = generator.next();
    await vi.waitFor(() => expect(mocks.collect).toHaveBeenCalledTimes(1));

    await composer.addAttachment(createAgentContextAttachment({ path: 'src/readme.md', kind: 'file' }));
    release({ focus: null, tree: null });
    const frame = await first;
    expect(frame.done).toBe(false);
    expect(mocks.hostRun).toHaveBeenCalledTimes(1);
    expect(mocks.hostRun.mock.calls[0]?.[2]).toEqual({
      focus: null,
      tree: null,
      refs: [{ path: 'src/top.v', kind: 'file' }],
    });
    expect(sent.attachments.map((attachment) => attachment.name)).toEqual(['src/top.v']);
    expect(composer.getState().attachments.map((attachment) => attachment.name)).toEqual(['src/readme.md']);
    expect((await generator.next()).value).toMatchObject({ status: { type: 'complete' } });
  });

  it('Edit/Regenerate 只读最后一颗用户消息的 refs；旧消息与 composer 临时附件都不能串入', async () => {
    const composer = new AttachmentComposerStub();
    await composer.addAttachment(createAgentContextAttachment({ path: 'draft/not-sent.v', kind: 'file' }));
    const older = { ...userMessage('older'), attachments: [contextAttachment('old/not-target.v')] };
    const target = { ...userMessage('target'), attachments: [contextAttachment('src/target.v')] };
    const generator = agentAdapterRun({
      messages: [older, target], runConfig: {}, abortSignal: new AbortController().signal,
      context: {}, unstable_getMessage: () => target,
    });
    expect((await generator.next()).value).toMatchObject({ status: { type: 'running' } });
    expect(mocks.hostRun.mock.calls[0]?.[2]).toEqual({
      focus: null, tree: null, refs: [{ path: 'src/target.v', kind: 'file' }],
    });
    expect(composer.getState().attachments.map((attachment) => attachment.name)).toEqual(['draft/not-sent.v']);
    expect((await generator.next()).value).toMatchObject({ status: { type: 'complete' } });
  });

  it('历史附件在发送边界复核；凭据与越界 refs 不因持久化绕过准入', async () => {
    const generator = startAdapter('safe', [
      contextAttachment('.env'),
      contextAttachment('../secret.v'),
      contextAttachment('src/top.v'),
    ]);
    await generator.next();
    expect(mocks.hostRun.mock.calls[0]?.[2]).toEqual({
      focus: null, tree: null, refs: [{ path: 'src/top.v', kind: 'file' }],
    });
    await generator.next();
  });
});

/* ── 共享 composer：真实组件处理器 + 菜单键盘/焦点/外部点击 ── */

describe('AgentComposerControls：共享控件行为', () => {
  it('添加/移除/管理按钮透传，aria-disabled 同时锁住附件与模型/权限操作', () => {
    const composer = mountComposer({
      disabled: true,
      attachments: [{ path: 'src/top.v', kind: 'file' }],
    });
    for (const data of [
      'data-workbench-ai-add-file', 'data-workbench-ai-add-path', 'data-workbench-ai-attachment-remove',
      'data-workbench-ai-permission', 'data-workbench-ai-model-picker', 'data-workbench-ai-manage-models',
    ]) expect(byData(composer, data).props['aria-disabled'], data).toBe(true);

    click(composer, byData(composer, 'data-workbench-ai-add-file'));
    click(composer, byData(composer, 'data-workbench-ai-add-path'));
    click(composer, byData(composer, 'data-workbench-ai-attachment-remove'));
    click(composer, byData(composer, 'data-workbench-ai-manage-models'));
    expect(composer.props.onAddFile).not.toHaveBeenCalled();
    expect(composer.props.onAddPath).not.toHaveBeenCalled();
    expect(composer.props.onRemove).not.toHaveBeenCalled();
    expect(composer.props.onManageModels).not.toHaveBeenCalled();

    composer.update({ disabled: false });
    composer.render();
    click(composer, byData(composer, 'data-workbench-ai-add-file'));
    click(composer, byData(composer, 'data-workbench-ai-add-path'));
    click(composer, byData(composer, 'data-workbench-ai-attachment-remove'));
    click(composer, byData(composer, 'data-workbench-ai-manage-models'));
    expect(composer.props.onAddFile).toHaveBeenCalledTimes(1);
    expect(composer.props.onAddPath).toHaveBeenCalledTimes(1);
    expect(composer.props.onRemove).toHaveBeenCalledWith('src/top.v');
    expect(composer.props.onManageModels).toHaveBeenCalledTimes(1);
  });

  it('bypassPermissions 菜单内二次确认：取消不写入，确认才提交并归还焦点', () => {
    const composer = mountComposer();
    const trigger = triggerRef(composer, 'data-workbench-ai-permission');
    click(composer, byData(composer, 'data-workbench-ai-permission'));
    click(composer, option(composer, '跳过权限'));
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(composer.props.onPermissionChange).not.toHaveBeenCalled();
    expect(text(byData(composer, 'data-workbench-ai-permission-confirm'))).toContain('工具可直接执行');
    expect(byRole(composer, 'listbox')).toBeDefined();

    click(composer, byData(composer, 'data-workbench-ai-permission-confirm-cancel'));
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(composer.props.onPermissionChange).not.toHaveBeenCalled();
    expect(elements(composer.tree).some((element) => element.props['data-workbench-ai-permission-confirm'] !== undefined)).toBe(false);
    expect(byRole(composer, 'listbox')).toBeDefined();

    click(composer, option(composer, '跳过权限'));
    click(composer, byData(composer, 'data-workbench-ai-permission-confirm-accept'));
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(composer.props.onPermissionChange).toHaveBeenCalledTimes(1);
    expect(composer.props.onPermissionChange).toHaveBeenCalledWith('bypassPermissions');
    expect(elements(composer.tree).some((element) => element.props.role === 'listbox')).toBe(false);
    expect(trigger.current.focus).toHaveBeenCalledTimes(1);
  });

  it('普通权限选择不弹确认，model mock 后端禁用切换与权限菜单', () => {
    const composer = mountComposer();
    click(composer, byData(composer, 'data-workbench-ai-permission'));
    click(composer, option(composer, '计划'));
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(composer.props.onPermissionChange).toHaveBeenCalledWith('plan');

    const mock = mountComposer({ backend: 'mock' });
    expect(byData(mock, 'data-workbench-ai-permission').props['aria-disabled']).toBe(true);
    expect(byData(mock, 'data-workbench-ai-model-picker').props['aria-disabled']).toBe(true);
  });

  it('权限/模型菜单各自贴住触发钮，展开时箭头翻转', () => {
    const composer = mountComposer();
    click(composer, byData(composer, 'data-workbench-ai-model-picker'));
    const style = byData(composer, 'data-vv-agent-menu').props.style as { left?: unknown; right?: unknown };
    expect(style.left).toBe('auto');
    expect(style.right).toBe(0);
    const chevrons = elements(composer.tree).filter((element) => element.props['data-vv-trigger-chevron'] !== undefined);
    expect(chevrons.some((element) => (element.props.style as { transform?: string } | undefined)?.transform === 'rotate(180deg)')).toBe(true);

    const src = readFileSync(resolve(__dirname, '../../src/app/AgentComposerControls.tsx'), 'utf8');
    for (const [trigger, menu] of [
      ['data-workbench-ai-permission=""', "openMenu === 'permission' &&"],
      ['data-workbench-ai-model-picker=""', "openMenu === 'model' &&"],
    ] as const) {
      const at = src.indexOf(trigger);
      const close = src.indexOf('</div>', at);
      const menuAt = src.indexOf(menu, at);
      expect(at, `${trigger} 不在册`).toBeGreaterThan(-1);
      expect(menuAt, `${menu} 没挂进触发钮容器`).toBeGreaterThan(at);
      expect(menuAt, `${menu} 挂到了容器外`).toBeLessThan(close);
    }
  });

  it('未接模型 aria-disabled，点击不能选；键盘从首个可用项起并可回车选择', () => {
    const composer = mountComposer();
    click(composer, byData(composer, 'data-workbench-ai-model-picker'));
    const offline = option(composer, 'Offline');
    expect(offline.props['aria-disabled']).toBe(true);
    click(composer, offline);
    expect(composer.props.onModelChange).not.toHaveBeenCalled();
    const listbox = byRole(composer, 'listbox');
    expect(String(listbox.props['aria-activedescendant'])).toContain('opt-0');
    keyDown(composer, listbox, 'Enter');
    expect(composer.props.onModelChange).toHaveBeenCalledWith('connected-a');
  });

  it('全部模型未接时 Enter 不选；当前手配模型即使不在名册也保持可选', () => {
    const offline = mountComposer({
      model: null,
      models: [{ id: 'offline', label: 'Offline', connected: false, isDefault: false }],
    });
    click(offline, byData(offline, 'data-workbench-ai-model-picker'));
    keyDown(offline, byRole(offline, 'listbox'), 'Enter');
    expect(offline.props.onModelChange).not.toHaveBeenCalled();

    const manual = mountComposer({ model: 'custom-manual' });
    click(manual, byData(manual, 'data-workbench-ai-model-picker'));
    const current = option(manual, 'custom-manual');
    expect(current.props['aria-selected']).toBe(true);
    expect(current.props['aria-disabled']).toBeUndefined();
    click(manual, current);
    expect(manual.props.onModelChange).toHaveBeenCalledWith('custom-manual');
  });

  it('Escape 捕获关闭并归还焦点，且阻止事件继续冒泡', () => {
    const composer = mountComposer();
    const trigger = triggerRef(composer, 'data-workbench-ai-model-picker');
    click(composer, byData(composer, 'data-workbench-ai-model-picker'));
    expect(document.listenerCount('keydown')).toBe(1);
    const event = { key: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() };
    document.emit('keydown', event);
    composer.render();
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(event.stopPropagation).toHaveBeenCalledTimes(1);
    expect(elements(composer.tree).some((element) => element.props.role === 'listbox')).toBe(false);
    expect(trigger.current.focus).toHaveBeenCalledTimes(1);
    expect(document.listenerCount('keydown')).toBe(0);
  });

  it('outside pointerdown 关闭，root 内点击不关；blur 到 root 外才关闭', () => {
    const composer = mountComposer();
    const root = byData(composer, 'data-workbench-ai-composer-controls').props.ref as { current: FakeNode };
    click(composer, byData(composer, 'data-workbench-ai-model-picker'));
    const outside = {};
    document.emit('pointerdown', { target: outside });
    composer.render();
    expect(root.current.contains).toHaveBeenCalledWith(outside);
    expect(elements(composer.tree).some((element) => element.props.role === 'listbox')).toBe(false);

    click(composer, byData(composer, 'data-workbench-ai-model-picker'));
    const inside = {};
    root.current.contains.mockReturnValue(true);
    document.emit('pointerdown', { target: inside });
    composer.render();
    expect(byRole(composer, 'listbox')).toBeDefined();
    root.current.contains.mockReturnValue(false);
    (byData(composer, 'data-workbench-ai-composer-controls').props.onBlur as ((event: unknown) => void) | undefined)?.({
      currentTarget: root.current,
      relatedTarget: outside,
    });
    composer.render();
    expect(elements(composer.tree).some((element) => element.props.role === 'listbox')).toBe(false);
  });

  it('菜单键盘全流程：↓/↑ 跳禁用项并回卷、Home/End、Space/Enter、Tab 归还焦点', () => {
    const composer = mountComposer();
    const trigger = triggerRef(composer, 'data-workbench-ai-model-picker');
    const open = keyDown(composer, byData(composer, 'data-workbench-ai-model-picker'), 'ArrowDown');
    expect(open.preventDefault).toHaveBeenCalledTimes(1);
    let listbox = byRole(composer, 'listbox');
    const listRef = listbox.props.ref as { current: FakeNode };
    expect(listRef.current.focus).toHaveBeenCalledTimes(1);
    expect(String(listbox.props['aria-activedescendant'])).toContain('opt-0');

    keyDown(composer, listbox, 'ArrowDown');
    listbox = byRole(composer, 'listbox');
    expect(String(listbox.props['aria-activedescendant'])).toContain('opt-2');
    keyDown(composer, listbox, 'ArrowDown');
    expect(String(byRole(composer, 'listbox').props['aria-activedescendant'])).toContain('opt-0');
    keyDown(composer, byRole(composer, 'listbox'), 'ArrowUp');
    expect(String(byRole(composer, 'listbox').props['aria-activedescendant'])).toContain('opt-2');
    keyDown(composer, byRole(composer, 'listbox'), 'Home');
    expect(String(byRole(composer, 'listbox').props['aria-activedescendant'])).toContain('opt-0');
    keyDown(composer, byRole(composer, 'listbox'), 'End');
    expect(String(byRole(composer, 'listbox').props['aria-activedescendant'])).toContain('opt-2');
    keyDown(composer, byRole(composer, 'listbox'), ' ');
    expect(composer.props.onModelChange).toHaveBeenLastCalledWith('connected-b');

    click(composer, byData(composer, 'data-workbench-ai-model-picker'));
    trigger.current.focus.mockClear();
    const tab = keyDown(composer, byRole(composer, 'listbox'), 'Tab');
    expect(elements(composer.tree).some((element) => element.props.role === 'listbox')).toBe(false);
    expect(tab.preventDefault).toHaveBeenCalledTimes(1);
    expect(trigger.current.focus).toHaveBeenCalledTimes(1);

    click(composer, byData(composer, 'data-workbench-ai-model-picker'));
    keyDown(composer, byRole(composer, 'listbox'), 'ArrowDown');
    keyDown(composer, byRole(composer, 'listbox'), 'Enter');
    expect(composer.props.onModelChange).toHaveBeenLastCalledWith('connected-b');
  });

  it('运行中 disabled 关闭已开菜单并卸载 document 监听', () => {
    const composer = mountComposer();
    click(composer, byData(composer, 'data-workbench-ai-permission'));
    expect(document.listenerCount('keydown')).toBe(1);
    composer.update({ disabled: true });
    composer.render();
    expect(elements(composer.tree).some((element) => element.props.role === 'listbox')).toBe(false);
    expect(document.listenerCount('keydown')).toBe(0);
    expect(document.listenerCount('pointerdown')).toBe(0);
  });
});
