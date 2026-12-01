import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Attachment, CreateAttachment } from '@assistant-ui/react';
import {
  composerDraftKey,
  parseComposerDraft,
  restoreComposerDraft,
  saveComposerDraft,
  type AgentComposerDraftComposer,
  type AgentComposerQuote,
} from '../../src/app/useAgentComposerDraft';
import { readAgentContextAttachment } from '../../src/app/useAgentAttachments';

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length(): number { return this.values.size; }
  clear(): void { this.values.clear(); }
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  key(index: number): string | null { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string): void { this.values.delete(key); }
  setItem(key: string, value: string): void { this.values.set(key, value); }
}

class FakeComposer implements AgentComposerDraftComposer {
  text = '';
  quote: AgentComposerQuote | undefined;
  attachments: Attachment[] = [];
  private listeners = new Set<() => void>();

  getState(): { text: string; quote: AgentComposerQuote | undefined; attachments: readonly Attachment[] } {
    return { text: this.text, quote: this.quote, attachments: this.attachments };
  }
  setText(text: string): void { this.text = text; this.emit(); }
  setQuote(quote: AgentComposerQuote | undefined): void { this.quote = quote; this.emit(); }
  async addAttachment(attachment: CreateAttachment): Promise<void> {
    this.attachments.push({ ...attachment, status: { type: 'complete' } } as Attachment);
    this.emit();
  }
  async clearAttachments(): Promise<void> { this.attachments = []; this.emit(); }
  subscribe(callback: () => void): () => void {
    this.listeners.add(callback);
    return () => { this.listeners.delete(callback); };
  }
  private emit(): void { for (const listener of this.listeners) listener(); }
}

beforeEach(() => {
  vi.stubGlobal('sessionStorage', new MemoryStorage());
});

describe('AI composer 草稿保留', () => {
  it('① 工程根规范化，空根不落盘', () => {
    expect(composerDraftKey('D:\\Projects\\Demo\\')).toBe('vv.ai.composerDraft.v1:d:/projects/demo');
    expect(composerDraftKey('  ')).toBe('');
  });

  it('② 保存并恢复未发送文本、引用与上下文附件', async () => {
    const root = 'D:/Projects/Draft';
    const first = new FakeComposer();
    first.text = '解释这段 Verilog\n';
    first.quote = { text: '原始消息', messageId: 'msg-1' };
    await first.addAttachment({
      id: 'agent-context:src/top.v',
      type: 'agent-context',
      name: 'src/top.v',
      contentType: 'application/vnd.verilog-visualizer.context+json',
      content: [{ type: 'data', name: 'agent-context', data: { path: 'src/top.v', kind: 'file' } }],
    });
    saveComposerDraft(first, root);

    const reopened = new FakeComposer();
    expect(await restoreComposerDraft(reopened, root)).toBe(true);
    expect(reopened.text).toBe(first.text);
    expect(reopened.quote).toEqual(first.quote);
    expect(reopened.attachments.map(readAgentContextAttachment)).toEqual([{ path: 'src/top.v', kind: 'file' }]);
  });

  it('③ 不覆盖用户已经输入的新内容', async () => {
    const root = 'D:/Projects/DraftNoOverwrite';
    const first = new FakeComposer();
    first.text = '旧草稿';
    saveComposerDraft(first, root);

    const current = new FakeComposer();
    current.text = '新内容';
    expect(await restoreComposerDraft(current, root)).toBe(false);
    expect(current.text).toBe('新内容');
  });

  it('④ 空草稿清档；坏档与凭据路径不恢复', async () => {
    const root = 'D:/Projects/DraftInvalid';
    const key = composerDraftKey(root);
    sessionStorage.setItem(key, JSON.stringify({
      version: 1,
      text: 'bad',
      quote: null,
      attachments: [{ path: '.env', kind: 'file' }],
    }));
    const composer = new FakeComposer();
    expect(await restoreComposerDraft(composer, root)).toBe(true);
    expect(composer.text).toBe('bad');
    expect(composer.attachments).toEqual([]);

    saveComposerDraft(new FakeComposer(), root);
    expect(sessionStorage.getItem(key)).toBeNull();
    expect(parseComposerDraft('{bad json')).toBeNull();
    expect(parseComposerDraft(JSON.stringify({ version: 2, text: 'future' }))).toBeNull();
  });

  it('⑤ 恢复被新工程或卸载取消时，不再继续追加旧附件', async () => {
    const root = 'D:/Projects/DraftCancel';
    const first = new FakeComposer();
    await first.addAttachment({
      id: 'agent-context:src/a.v', type: 'agent-context', name: 'src/a.v',
      contentType: 'application/vnd.verilog-visualizer.context+json',
      content: [{ type: 'data', name: 'agent-context', data: { path: 'src/a.v', kind: 'file' } }],
    });
    await first.addAttachment({
      id: 'agent-context:src/b.v', type: 'agent-context', name: 'src/b.v',
      contentType: 'application/vnd.verilog-visualizer.context+json',
      content: [{ type: 'data', name: 'agent-context', data: { path: 'src/b.v', kind: 'file' } }],
    });
    saveComposerDraft(first, root);

    const reopened = new FakeComposer();
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const entered = new Promise<void>((resolve) => { started = resolve; });
    const add = reopened.addAttachment.bind(reopened);
    reopened.addAttachment = async (attachment) => {
      started();
      await gate;
      await add(attachment);
    };
    let current = true;
    const restoring = restoreComposerDraft(reopened, root, () => current);
    await entered;
    current = false;
    release();
    expect(await restoring).toBe(false);
    expect(reopened.attachments.map(readAgentContextAttachment)).toEqual([{ path: 'src/a.v', kind: 'file' }]);
  });

  it('⑥ 不同工程根不串草稿', async () => {
    const first = new FakeComposer();
    first.text = '只属于 A';
    saveComposerDraft(first, 'D:/Projects/A');
    const other = new FakeComposer();
    expect(await restoreComposerDraft(other, 'D:/Projects/B')).toBe(false);
    expect(other.text).toBe('');
  });
});
