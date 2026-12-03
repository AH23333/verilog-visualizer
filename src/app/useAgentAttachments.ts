import { useCallback, useEffect, useRef, useState } from 'react';
import type { Attachment, CompleteAttachment, CreateAttachment } from '@assistant-ui/react';
import { t } from '../i18n';
import { bridgeChildrenOf } from '../lib/host/desktop';
import { integrityDirHit } from '../../shared/projectScan';
import { QUICKOPEN_RENDER_CAP, walkQuickOpenFiles } from './quickOpen';
import { showInput, showPick } from './quickInput/quickInputService';

export interface AgentAttachment {
  path: string;
  kind: 'file' | 'dir';
}

const ATTACHMENT_LIMIT = 20;
const CONTEXT_ATTACHMENT_TYPE = 'agent-context';
const CONTEXT_PART_NAME = 'agent-context';

interface AgentAttachmentComposer {
  getState(): { attachments: readonly Attachment[] };
  addAttachment(attachment: CreateAttachment): Promise<void>;
  getAttachmentByIndex(index: number): { remove(): Promise<void> };
  clearAttachments(): Promise<void>;
  subscribe(callback: () => void): () => void;
}

const CREDENTIAL_NAMES = new Set([
  '.env', '.envrc', '.npmrc', '.pypirc', '.netrc', '.git-credentials', '.gitconfig',
  'credentials', 'credentials.json', 'application_default_credentials.json',
  'api.json', 'api.grants.json', 'auth.json', 'token.json', 'service-account.json',
  'secrets.json', '.secrets', 'id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519',
]);
const CREDENTIAL_EXTENSIONS = ['.pem', '.key', '.p12', '.pfx', '.jks', '.keystore'];

type CheckedPath = { ok: true; path: string } | { ok: false; error: string };

/** 统一成工程根相对路径；绝对路径、盘符、URL、越界段与凭据档在这里直接拒绝。 */
function checkPath(raw: string): CheckedPath {
  const value = raw.trim();
  if (!value) return { ok: false, error: t('路径不能为空。') };
  if ([...value].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127)) {
    return { ok: false, error: t('路径包含无效字符。') };
  }
  if (value.startsWith('/') || value.startsWith('\\') || /^[A-Za-z]:/.test(value) || /^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(value)) {
    return { ok: false, error: t('只能添加工程内的相对路径，不能使用绝对路径、盘符或 URL。') };
  }
  if (value.startsWith('~')) return { ok: false, error: t('请使用工程内的相对路径，不要使用 ~ 开头的路径。') };

  const segments = value.replace(/\\/g, '/').split('/');
  if (segments.some((s) => s === '..')) return { ok: false, error: t('路径不能包含“..”。') };
  const kept = segments.filter((s) => s !== '' && s !== '.');
  if (kept.length === 0) return { ok: false, error: t('工程根会自动作为上下文，无需重复添加；请选择具体文件或目录。') };
  const path = kept.join('/');
  if (integrityDirHit(path.toLowerCase(), true)) {
    return { ok: false, error: t('不能添加 .git 或 .vv 目录。') };
  }
  const base = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  if (base.startsWith('.env.') || CREDENTIAL_NAMES.has(base) || CREDENTIAL_EXTENSIONS.some((ext) => base.endsWith(ext))) {
    return { ok: false, error: t('不能添加密钥、令牌或环境变量等凭据文件。') };
  }
  return { ok: true, path };
}

function sameRel(a: string, b: string): boolean {
  return a.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '') === b.replace(/^\.\//, '').replace(/\/+$/, '');
}

export function createAgentContextAttachment(attachment: AgentAttachment): Omit<CompleteAttachment, 'status'> {
  return {
    id: `agent-context:${attachment.path}`,
    type: CONTEXT_ATTACHMENT_TYPE,
    name: attachment.path,
    contentType: 'application/vnd.verilog-visualizer.context+json',
    content: [{ type: 'data', name: CONTEXT_PART_NAME, data: { path: attachment.path, kind: attachment.kind } }],
  };
}

export function readAgentContextAttachment(attachment: Attachment): AgentAttachment | null {
  if (attachment.type !== CONTEXT_ATTACHMENT_TYPE || attachment.status.type !== 'complete') return null;
  const content = attachment.content;
  if (!content) return null;
  const part = content.find((p) => p.type === 'data' && p.name === CONTEXT_PART_NAME);
  if (!part || part.type !== 'data') return null;
  const data: unknown = part.data;
  if (!data || typeof data !== 'object' || !('path' in data) || !('kind' in data)) return null;
  if (typeof data.path !== 'string' || (data.kind !== 'file' && data.kind !== 'dir')) return null;
  const checked = checkPath(data.path);
  return checked.ok ? { path: checked.path, kind: data.kind } : null;
}

async function attachmentKind(path: string): Promise<AgentAttachment['kind'] | null> {
  const cut = path.lastIndexOf('/');
  const parent = cut < 0 ? '' : path.slice(0, cut);
  const children = await bridgeChildrenOf(parent);
  if (children.dirs.some((d) => sameRel(d.rel, path))) return 'dir';
  if (children.files.some((f) => sameRel(f.rel, path))) return 'file';
  return null;
}

/** Composer 的标准外部附件；随用户消息持久化，adapter 只读目标消息，不碰输入框临时状态。 */
export function useAgentAttachments(composer?: AgentAttachmentComposer): {
  attachments: AgentAttachment[];
  addFile(): Promise<void>;
  addPath(): Promise<void>;
  remove(path: string): Promise<void>;
  clear(): Promise<void>;
  error: string | null;
} {
  const [localAttachments, setLocalAttachments] = useState<readonly CompleteAttachment[]>([]);
  const [, setComposerVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const pendingRef = useRef(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    if (!composer) return () => { aliveRef.current = false; pendingRef.current = false; };
    const unsubscribe = composer.subscribe(() => setComposerVersion((version) => version + 1));
    return () => { aliveRef.current = false; pendingRef.current = false; unsubscribe(); };
  }, [composer]);

  const sourceAttachments = composer?.getState().attachments ?? localAttachments;
  const attachments = sourceAttachments.flatMap((attachment) => {
    const ref = readAgentContextAttachment(attachment);
    return ref ? [ref] : [];
  });

  const append = useCallback(async (attachment: AgentAttachment): Promise<void> => {
    const current = sourceAttachments.flatMap((item) => {
      const ref = readAgentContextAttachment(item);
      return ref ? [ref] : [];
    });
    if (current.some((a) => a.path === attachment.path)) {
      setError(t('这个路径已经在上下文里了。'));
      return;
    }
    if (current.length >= ATTACHMENT_LIMIT) {
      setError(t('最多只能添加 20 个文件或路径。'));
      return;
    }
    try {
      if (composer) await composer.addAttachment(createAgentContextAttachment(attachment));
      else setLocalAttachments((items) => [...items, { ...createAgentContextAttachment(attachment), status: { type: 'complete' } }]);
      if (aliveRef.current) setError(null);
    } catch (err) {
      if (aliveRef.current) setError(err instanceof Error ? err.message : String(err));
    }
  }, [composer, sourceAttachments]);

  const addFile = useCallback(async (): Promise<void> => {
    if (pendingRef.current) { setError(t('已有文件或路径选择正在进行，请先完成或取消。')); return; }
    pendingRef.current = true;
    setError(null);
    try {
      const scan = await walkQuickOpenFiles(bridgeChildrenOf);
      if (!aliveRef.current) return;
      if (scan.files.length === 0) { setError(t('工程里没有可添加的文件。')); return; }
      const shown = scan.files.slice(0, QUICKOPEN_RENDER_CAP);
      const clipped = scan.truncated || scan.files.length > shown.length;
      const picked = await showPick({
        title: t('添加文件'),
        placeHolder: clipped
          ? t('文件清单只列前 {shown}/{scanned} 项；更多路径请用“添加路径”。', { shown: shown.length, scanned: scan.files.length })
          : t('搜索工程文件…'),
        items: shown.map((path) => ({ id: path, label: path })),
        matchOn: 'label',
        anchor: 'vv-agent-add-file',
      });
      if (!aliveRef.current || !picked) return;
      const checked = checkPath(picked.id);
      if (!checked.ok) { setError(checked.error); return; }
      await append({ path: checked.path, kind: 'file' });
    } catch (err) {
      if (aliveRef.current) setError(t('无法读取工程文件清单：{msg}', { msg: String((err as Error)?.message || err).slice(0, 180) }));
    } finally {
      pendingRef.current = false;
    }
  }, [append]);

  const addPath = useCallback(async (): Promise<void> => {
    if (pendingRef.current) { setError(t('已有文件或路径选择正在进行，请先完成或取消。')); return; }
    pendingRef.current = true;
    setError(null);
    try {
      const value = await showInput({
        title: t('添加路径'),
        prompt: t('输入工程内的文件或目录相对路径。'),
        placeHolder: t('例如 src/top.v 或 src'),
        confirmLabel: t('添加'),
        anchor: 'vv-agent-add-path',
        validate: (raw) => {
          const checked = checkPath(raw);
          return checked.ok ? null : checked.error;
        },
      });
      if (!aliveRef.current || value === undefined) return;
      const checked = checkPath(value);
      if (!checked.ok) { setError(checked.error); return; }
      let kind: AgentAttachment['kind'] | null;
      try {
        kind = await attachmentKind(checked.path);
      } catch {
        setError(t('无法确认路径“{path}”，请检查文件桥后重试。', { path: checked.path }));
        return;
      }
      if (!aliveRef.current) return;
      if (!kind) { setError(t('路径不存在：{path}', { path: checked.path })); return; }
      await append({ path: checked.path, kind });
    } finally {
      pendingRef.current = false;
    }
  }, [append]);

  const remove = useCallback(async (path: string): Promise<void> => {
    const index = sourceAttachments.findIndex((attachment) => readAgentContextAttachment(attachment)?.path === path);
    if (index < 0) return;
    try {
      if (composer) await composer.getAttachmentByIndex(index).remove();
      else setLocalAttachments((items) => items.filter((_, itemIndex) => itemIndex !== index));
      if (aliveRef.current) setError(null);
    } catch (err) {
      if (aliveRef.current) setError(err instanceof Error ? err.message : String(err));
    }
  }, [composer, sourceAttachments]);

  const clear = useCallback(async (): Promise<void> => {
    if (attachments.length === 0) return;
    try {
      if (composer) await composer.clearAttachments();
      else setLocalAttachments([]);
      if (aliveRef.current) setError(null);
    } catch (err) {
      if (aliveRef.current) setError(err instanceof Error ? err.message : String(err));
    }
  }, [attachments, composer]);

  return { attachments, addFile, addPath, remove, clear, error };
}
