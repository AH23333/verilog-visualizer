import { useEffect, useRef } from 'react';
import type { Attachment, CreateAttachment } from '@assistant-ui/react';
import { createAgentContextAttachment, readAgentContextAttachment, type AgentAttachment } from './useAgentAttachments';

export interface AgentComposerQuote {
  text: string;
  messageId: string;
}

export interface AgentComposerDraft {
  version: 1;
  text: string;
  quote: AgentComposerQuote | null;
  attachments: AgentAttachment[];
}

interface ComposerState {
  text: string;
  quote: AgentComposerQuote | undefined;
  attachments: readonly Attachment[];
}

export interface AgentComposerDraftComposer {
  getState(): ComposerState;
  setText(text: string): void;
  setQuote(quote: AgentComposerQuote | undefined): void;
  addAttachment(attachment: CreateAttachment): Promise<void>;
  clearAttachments(): Promise<void>;
  subscribe(callback: () => void): () => void;
}

function normalizeRoot(projectRoot: string): string {
  return projectRoot.trim().replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

export function composerDraftKey(projectRoot: string): string {
  const root = normalizeRoot(projectRoot);
  return root ? `vv.ai.composerDraft.v1:${root}` : '';
}

function checkedAttachment(value: unknown): AgentAttachment | null {
  if (!value || typeof value !== 'object' || !('path' in value) || !('kind' in value)) return null;
  if (typeof value.path !== 'string' || (value.kind !== 'file' && value.kind !== 'dir')) return null;
  return readAgentContextAttachment({
    ...createAgentContextAttachment({ path: value.path, kind: value.kind }),
    status: { type: 'complete' },
  });
}

export function parseComposerDraft(raw: string | null): AgentComposerDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<AgentComposerDraft> | null;
    if (!value || value.version !== 1 || typeof value.text !== 'string' || value.text.length > 200_000) return null;
    const quote = value.quote;
    if (quote !== undefined && quote !== null
      && (typeof quote.text !== 'string' || typeof quote.messageId !== 'string' || quote.text.length > 200_000)) return null;
    if (value.attachments !== undefined && !Array.isArray(value.attachments)) return null;
    const attachments = (value.attachments ?? []).slice(0, 20).flatMap((item) => {
      const checked = checkedAttachment(item);
      return checked ? [checked] : [];
    });
    return {
      version: 1,
      text: value.text,
      quote: quote && typeof quote.text === 'string' && typeof quote.messageId === 'string'
        ? { text: quote.text, messageId: quote.messageId }
        : null,
      attachments,
    };
  } catch {
    return null;
  }
}

function currentDraft(composer: AgentComposerDraftComposer): AgentComposerDraft {
  const state = composer.getState();
  return {
    version: 1,
    text: state.text,
    quote: state.quote ? { text: state.quote.text, messageId: state.quote.messageId } : null,
    attachments: state.attachments.flatMap((attachment) => {
      const ref = readAgentContextAttachment(attachment);
      return ref ? [ref] : [];
    }),
  };
}

function isEmpty(draft: AgentComposerDraft): boolean {
  return draft.text.length === 0 && !draft.quote && draft.attachments.length === 0;
}

export function saveComposerDraft(composer: AgentComposerDraftComposer, projectRoot: string): void {
  const key = composerDraftKey(projectRoot);
  if (!key) return;
  try {
    const draft = currentDraft(composer);
    if (isEmpty(draft)) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // 草稿失明不应阻断聊天；下次仍可正常输入。
  }
}

export async function restoreComposerDraft(
  composer: AgentComposerDraftComposer,
  projectRoot: string,
  isCurrent: () => boolean = () => true,
): Promise<boolean> {
  const key = composerDraftKey(projectRoot);
  if (!key || !isCurrent() || !isEmpty(currentDraft(composer))) return false;
  let raw: string | null = null;
  try { raw = sessionStorage.getItem(key); } catch { return false; }
  const draft = parseComposerDraft(raw);
  if (!draft || isEmpty(draft) || !isCurrent()) return false;
  if (draft.text) composer.setText(draft.text);
  composer.setQuote(draft.quote ?? undefined);
  for (const attachment of draft.attachments) {
    if (!isCurrent()) return false;
    try { await composer.addAttachment(createAgentContextAttachment(attachment)); } catch { /* 单颗失效不拖累其余草稿 */ }
  }
  return isCurrent();
}

export function useAgentComposerDraft(composer: AgentComposerDraftComposer, projectRoot: string): void {
  const rootRef = useRef(projectRoot);
  const restoringRef = useRef(false);
  const restoreQueueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    const composerRef = composer;
    const previousRoot = rootRef.current;
    const changedRoot = !!previousRoot && !!projectRoot && normalizeRoot(previousRoot) !== normalizeRoot(projectRoot);
    rootRef.current = projectRoot;
    let live = true;
    restoringRef.current = true;
    const restore = restoreQueueRef.current.then(async () => {
      if (!live) return;
      if (changedRoot) {
        await composerRef.clearAttachments();
        if (!live) return;
        composerRef.setText('');
        composerRef.setQuote(undefined);
      }
      if (!live) return;
      await restoreComposerDraft(composerRef, projectRoot, () => live);
    });
    restoreQueueRef.current = restore.catch(() => undefined);
    void restore.finally(() => {
      if (!live) return;
      restoringRef.current = false;
      saveComposerDraft(composerRef, projectRoot);
    });
    const unsubscribe = composerRef.subscribe(() => {
      if (restoringRef.current) return;
      saveComposerDraft(composerRef, rootRef.current);
    });
    return () => {
      live = false;
      unsubscribe();
      if (!restoringRef.current) saveComposerDraft(composerRef, rootRef.current);
    };
  }, [composer, projectRoot]);
}
