import { useEffect, useId, useRef, useState, type CSSProperties, type JSX } from 'react';
import { t } from '../i18n';
import { errorText } from './errorText';

export interface AgentConnectionModel {
  id: string;
  label?: string;
}

export type AgentConnectionModelInput = string | AgentConnectionModel;

/** 供应商目录由调用方传入；组件不维护第二份预设名单。 */
export interface AgentConnectionProvider {
  id: string;
  label: string;
  /** 预设端点；缺省或空串表示自定义模式。 */
  url?: string;
  /** 可显式标记自定义模式，例如预填了示例地址的自定义供应商。 */
  custom?: boolean;
  models?: readonly AgentConnectionModelInput[];
  description?: string;
}

export interface AgentConnectionDraft {
  providerId: string;
  baseUrl: string;
  /** null＝保留已设密钥；''＝显式清除；非空串＝替换。绝不把已存密钥填回此字段。 */
  apiKey: string | null;
  model: string;
}

export interface AgentConnectionConfigProps {
  providers: readonly AgentConnectionProvider[];
  draft: AgentConnectionDraft;
  /** 全局模型目录；会与所选供应商的 models 合并。 */
  models?: readonly AgentConnectionModelInput[];
  apiKeyPresent?: boolean;
  modelsError?: string;
  disabled?: boolean;
  onDraftChange(draft: AgentConnectionDraft): void;
  /** 只请求调用方刷新模型目录，不在组件内访问后端。 */
  onProviderChange?(providerId: string): void;
  onTest(draft: AgentConnectionDraft): Promise<string | void>;
  onSave(draft: AgentConnectionDraft): Promise<string | void>;
}

interface NormalizedModel {
  id: string;
  label: string;
}

interface Feedback {
  phase: 'idle' | 'pending' | 'ok' | 'error';
  draftKey: string;
  message: string;
}

const rootStyle: CSSProperties = {
  width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box',
  display: 'flex', flexDirection: 'column', flexWrap: 'wrap', gap: 5,
  padding: 7, border: '1px solid var(--ide-border-strong, var(--vscode-panel-border, #454545))',
  borderRadius: 4, background: 'var(--ide-menu, var(--vscode-sideBar-background, #252526))',
  color: 'var(--ide-chrome-fg, var(--vscode-editor-foreground, #ddd))',
  fontFamily: 'inherit', fontSize: 11,
};

const fieldStyle: CSSProperties = {
  width: '100%', minWidth: 0, maxWidth: '100%',
  display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6,
};

const labelStyle: CSSProperties = {
  flex: '0 0 auto', minWidth: 0,
  color: 'var(--ide-chrome-muted, var(--vscode-descriptionForeground, #aaa))',
};

const controlStyle: CSSProperties = {
  flex: '1 1 150px', minWidth: 0, maxWidth: '100%', height: 24,   /* R628：23→24＝全窗点击目标地板 */
  padding: '1px 6px', border: '1px solid var(--ide-border-strong, var(--vscode-input-border, #555))',
  borderRadius: 3, background: 'var(--ide-input, var(--vscode-input-background, #3c3c3c))',
  color: 'var(--ide-editor-fg, var(--vscode-input-foreground, #ddd))',
  fontFamily: 'inherit', fontSize: 11, boxSizing: 'border-box',
};

const buttonStyle: CSSProperties = {
  flex: '0 0 auto', height: 24, padding: '1px 9px',
  border: '1px solid var(--ide-border-strong, var(--vscode-input-border, #555))',
  borderRadius: 3, background: 'transparent',
  color: 'var(--ide-chrome-fg, var(--vscode-editor-foreground, #ddd))',
  fontFamily: 'inherit', fontSize: 11, cursor: 'pointer', whiteSpace: 'nowrap',
};

const primaryButtonStyle: CSSProperties = {
  ...buttonStyle,
  background: 'var(--ide-button-bg, #0e639c)',
  color: 'var(--ide-button-fg, #fff)',
};

const feedbackStyle: CSSProperties = {
  flex: '1 1 120px', minWidth: 0, maxWidth: '100%',
  overflowWrap: 'anywhere', whiteSpace: 'pre-wrap',
};

// 密钥只写：保存后宿主刷新把草稿密钥重置为 null（保留已存密钥），这非用户编辑，⛔ 让它抹掉刚成功的确认，故耦合键不含 apiKey。
// 同理，宿主保存后会把 baseUrl 的尾斜杠、opencode 模型的 vv-custom/ 前缀规范化回写——等价草稿，⛔ 让确认条当场消失。
function draftKey(draft: AgentConnectionDraft): string {
  const baseUrl = draft.baseUrl.trim().replace(/\/+$/, '');
  const model = draft.model.trim().replace(/^vv-custom\//, '');
  return JSON.stringify([draft.providerId, baseUrl, model]);
}

/** 空端点（或显式 custom）即自定义模式；未选供应商也保留手填路。 */
export function isCustomConnectionProvider(provider: AgentConnectionProvider | undefined): boolean {
  return provider?.custom === true || !provider?.url?.trim();
}

/** 切供应商时换端点、丢掉上一家的手输密钥，避免误发给新服务。 */
export function connectionDraftForProvider(
  draft: AgentConnectionDraft,
  providerId: string,
  providers: readonly AgentConnectionProvider[],
): AgentConnectionDraft {
  const provider = providers.find((item) => item.id === providerId);
  const first = provider?.models?.[0];
  const model = typeof first === 'string' ? first : first?.id ?? '';
  return { ...draft, providerId, baseUrl: provider?.url ?? '', apiKey: null, model };
}

/** 全局目录在前保留富标签，供应商预设补缺；模型值始终允许手输。 */
export function collectConnectionModels(
  models: readonly AgentConnectionModelInput[] | undefined,
  provider: AgentConnectionProvider | undefined,
): NormalizedModel[] {
  const result: NormalizedModel[] = [];
  const seen = new Set<string>();
  for (const item of [...(models ?? []), ...(provider?.models ?? [])]) {
    const normalized = typeof item === 'string' ? { id: item, label: item } : item;
    const id = normalized.id.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push({ id, label: normalized.label?.trim() || id });
  }
  return result;
}

/** 错误照实展示，但若回调误把密钥拼进错误句，先遮掉再上屏；空错误落「未知原因」。 */
export function connectionErrorMessage(error: unknown, apiKey: string | null | undefined): string {
  const raw = error instanceof Error ? error.message : String(error);
  const masked = apiKey ? raw.split(apiKey).join('***') : raw;
  return errorText(new Error(masked));
}

/** 共享连接配置：受控草稿、VS Code 紧凑控件面、320px 窄栏可换行。 */
export function AgentConnectionConfig({
  providers, draft, models = [], apiKeyPresent = false, modelsError = '', disabled = false,
  onDraftChange, onProviderChange, onTest, onSave,
}: AgentConnectionConfigProps): JSX.Element {
  const id = useId();
  const provider = providers.find((item) => item.id === draft.providerId);
  const custom = isCustomConnectionProvider(provider);
  const modelOptions = collectConnectionModels(models, provider);
  const currentKey = draftKey(draft);
  // 58-1：显式清除态没有可用密钥——「测试连接」不能拿旧密钥假装测新配置，也不能弹
  // 「请先填写 API key」吓人；与保存（清除）分开：保存仍可执行，测试钮暂禁。
  const clearPending = apiKeyPresent && draft.apiKey === '';
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const requestRef = useRef(0);
  const busyRef = useRef(false);
  const [testFeedback, setTestFeedback] = useState<Feedback>({ phase: 'idle', draftKey: currentKey, message: '' });
  const [saveFeedback, setSaveFeedback] = useState<Feedback>({ phase: 'idle', draftKey: currentKey, message: '' });

  useEffect(() => () => {
    requestRef.current += 1;
    busyRef.current = false;
  }, []);

  const pending = testFeedback.phase === 'pending' || saveFeedback.phase === 'pending';
  const controlsDisabled = disabled || pending;
  const visibleTest = testFeedback.draftKey === currentKey ? testFeedback : null;
  const visibleSave = saveFeedback.draftKey === currentKey ? saveFeedback : null;

  const updateDraft = (next: AgentConnectionDraft): void => {
    requestRef.current += 1;
    const key = draftKey(next);
    setTestFeedback({ phase: 'idle', draftKey: key, message: '' });
    setSaveFeedback({ phase: 'idle', draftKey: key, message: '' });
    onDraftChange(next);
  };

  const chooseProvider = (providerId: string): void => {
    updateDraft(connectionDraftForProvider(draft, providerId, providers));
    onProviderChange?.(providerId);
  };

  const testConnection = async (): Promise<void> => {
    if (disabled || clearPending || busyRef.current || (custom && !draft.baseUrl.trim())) return;
    const snapshot = { ...draft };
    const key = draftKey(snapshot);
    const request = ++requestRef.current;
    busyRef.current = true;
    setTestFeedback({ phase: 'pending', draftKey: key, message: t('测试中…') });
    try {
      const message = await onTest(snapshot);
      if (request !== requestRef.current) return;
      if (draftKey(draftRef.current) !== key) {
        setTestFeedback({ phase: 'idle', draftKey: draftKey(draftRef.current), message: '' });
        return;
      }
      setTestFeedback({ phase: 'ok', draftKey: key, message: message || t('连接可用') });
    } catch (error) {
      if (request !== requestRef.current) return;
      const message = connectionErrorMessage(error, snapshot.apiKey) || t('连接测试没有响应，请检查服务是否已启动。');
      setTestFeedback({
        phase: 'error', draftKey: draftKey(draftRef.current),
        message: t('连接测试失败：{err}', { err: message }),
      });
    } finally {
      if (request === requestRef.current) busyRef.current = false;
    }
  };

  const save = async (): Promise<void> => {
    if (disabled || busyRef.current) return;
    const snapshot = { ...draft };
    const request = ++requestRef.current;
    busyRef.current = true;
    setSaveFeedback({ phase: 'pending', draftKey: draftKey(snapshot), message: t('写入中…') });
    try {
      await onSave(snapshot);
      if (request !== requestRef.current) return;
      setSaveFeedback({ phase: 'ok', draftKey: draftKey(draftRef.current), message: t('已保存。') });
    } catch (error) {
      if (request !== requestRef.current) return;
      const message = connectionErrorMessage(error, snapshot.apiKey) || t('错误');
      setSaveFeedback({
        phase: 'error', draftKey: draftKey(draftRef.current),
        message: t('保存供应商配置失败：{msg}', { msg: message }),
      });
    } finally {
      if (request === requestRef.current) busyRef.current = false;
    }
  };

  return (
    <div data-workbench-ai-connection-config="" style={rootStyle}>
      <style>{`
        [data-workbench-ai-connection-config] input:focus-visible,
        [data-workbench-ai-connection-config] select:focus-visible,
        [data-workbench-ai-connection-config] button:focus-visible {
          outline: 1px solid var(--ide-accent, var(--vscode-focusBorder, #007fd4)) !important;
          outline-offset: -1px;
        }
        [data-workbench-ai-connection-config] button:not(:disabled):hover {
          background: var(--ide-list-hover, var(--vscode-list-hoverBackground, #333));
        }
        [data-workbench-ai-connection-config] [data-workbench-ai-connection-save]:not(:disabled):hover {
          background: var(--ide-button-hover-bg, #1177bb);
        }
        [data-workbench-ai-connection-config] button:disabled,
        [data-workbench-ai-connection-config] button[aria-disabled='true'] {
          opacity: 0.6;
          cursor: default;
        }
        [data-workbench-ai-connection-config] input[aria-disabled='true'],
        [data-workbench-ai-connection-config] select[aria-disabled='true'] {
          opacity: 0.7;
          cursor: default;
        }
      `}</style>

      <div style={fieldStyle}>
        <label htmlFor={`${id}-provider`} style={labelStyle}>{t('供应商')}</label>
        <select
          id={`${id}-provider`}
          data-workbench-ai-connection-provider=""
          value={draft.providerId}
          aria-disabled={controlsDisabled || undefined}
          title={t('选择常见供应商会自动填入接口地址和候选模型；选「自定义端点…」可填写任意 OpenAI 兼容地址。下方字段仍可手动修改。')}
          onChange={(event) => { if (!controlsDisabled) chooseProvider(event.target.value); }}
          style={controlStyle}
        >
          {!providers.some((item) => item.id === '') && <option value="">{t('（未选择——请在下方手动填写）')}</option>}
          {providers.map((item) => (
            <option key={item.id} value={item.id} title={item.description}>{item.label}</option>
          ))}
          {provider === undefined && draft.providerId !== '' && <option value={draft.providerId}>{draft.providerId}</option>}
        </select>
      </div>

      {custom && (
        <div style={fieldStyle}>
          <label htmlFor={`${id}-baseurl`} style={labelStyle}>{t('接口地址')}</label>
          <input
            id={`${id}-baseurl`}
            data-workbench-ai-connection-baseurl=""
            type="url"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={draft.baseUrl}
            readOnly={controlsDisabled}
            aria-disabled={controlsDisabled || undefined}
            placeholder={t('https://api.example.com/v1')}
            title={t('OpenAI 兼容接口地址，可填写本地服务；自定义模式必填。')}
            onChange={(event) => { if (!controlsDisabled) updateDraft({ ...draft, baseUrl: event.target.value }); }}
            style={controlStyle}
          />
        </div>
      )}

      <div style={fieldStyle}>
        <label htmlFor={`${id}-model`} style={labelStyle}>{t('模型')}</label>
        <input
          id={`${id}-model`}
          data-workbench-ai-connection-model=""
          value={draft.model}
          readOnly={controlsDisabled}
          aria-disabled={controlsDisabled || undefined}
          list={`${id}-models`}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder={t('模型名（留空＝默认）')}
          onChange={(event) => { if (!controlsDisabled) updateDraft({ ...draft, model: event.target.value }); }}
          style={controlStyle}
        />
        <datalist id={`${id}-models`} data-workbench-ai-connection-models="">
          {modelOptions.map((model) => <option key={model.id} value={model.id}>{model.label}</option>)}
        </datalist>
      </div>

      <div style={fieldStyle}>
        <label htmlFor={`${id}-apikey`} style={labelStyle}>{t('密钥')}</label>
        <input
          id={`${id}-apikey`}
          data-workbench-ai-connection-apikey=""
          type="password"
          value={draft.apiKey ?? ''}
          readOnly={controlsDisabled}
          aria-disabled={controlsDisabled || undefined}
          autoComplete="new-password"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder={apiKeyPresent
            ? draft.apiKey === ''
              ? t('保存将清除已设密钥')
              : t('已设 · 留空不改')
            : t('sk-…（保存到系统安全凭据，不写入工程）')}
          title={t('所选服务的 API 密钥——仅保存到系统安全凭据存储，不写入工程、日志或状态。')}
          onChange={(event) => { if (!controlsDisabled) updateDraft({ ...draft, apiKey: event.target.value }); }}
          style={controlStyle}
        />
        {(apiKeyPresent || Boolean(draft.apiKey)) && (
          <button
            type="button"
            data-workbench-ai-connection-apikey-clear=""
            aria-disabled={controlsDisabled || undefined}
            onClick={() => {
              if (controlsDisabled) return;
              // 58-1：''＝显式清除态（保存才执行）；再点一次撤回为 null（保留已设密钥）。
              updateDraft({ ...draft, apiKey: draft.apiKey === '' ? null : '' });
            }}
            style={buttonStyle}
          >
            {draft.apiKey === '' ? t('撤销清除') : t('清除')}
          </button>
        )}
        {apiKeyPresent && draft.apiKey === '' && (
          <div data-workbench-ai-connection-apikey-clear-pending="" role="status" style={{ ...feedbackStyle, color: 'var(--ide-warning, var(--vscode-editorWarning-foreground, #b26b00))' }}>
            {t('保存后将清除已设密钥')}
          </div>
        )}
      </div>

      {modelsError && (
        <div data-workbench-ai-connection-models-error="" role="alert" style={{ ...feedbackStyle, color: 'var(--ide-error, var(--vscode-errorForeground, #f44))' }}>
          {t('读取模型列表失败：{msg}（仍可手动填写模型）', { msg: modelsError })}
        </div>
      )}

      <div style={{ ...fieldStyle, justifyContent: 'flex-end' }}>
        <button
          type="button"
          data-workbench-ai-connection-test=""
          aria-disabled={controlsDisabled || clearPending || (custom && !draft.baseUrl.trim()) || undefined}
          aria-busy={testFeedback.phase === 'pending' || undefined}
          onClick={() => void testConnection()}
          style={buttonStyle}
        >
          {testFeedback.phase === 'pending' ? t('测试中…') : t('测试连接')}
        </button>
        <button
          type="button"
          data-workbench-ai-connection-save=""
          aria-disabled={controlsDisabled || undefined}
          aria-busy={saveFeedback.phase === 'pending' || undefined}
          onClick={() => void save()}
          style={primaryButtonStyle}
        >
          {saveFeedback.phase === 'pending' ? t('写入中…') : visibleSave?.phase === 'ok' ? t('已保存并启用') : t('保存并启用')}
        </button>
        {visibleTest && visibleTest.phase !== 'idle' && (
          <span
            data-workbench-ai-connection-test-status=""
            data-state={visibleTest.phase === 'pending' ? 'testing' : visibleTest.phase}
            role={visibleTest.phase === 'error' ? 'alert' : 'status'}
            style={{
              ...feedbackStyle,
              color: visibleTest.phase === 'error'
                ? 'var(--ide-error, var(--vscode-errorForeground, #f44))'
                : visibleTest.phase === 'ok'
                  ? 'var(--ide-success, var(--vscode-charts-green, #6c6))'
                  : 'var(--ide-chrome-muted, var(--vscode-descriptionForeground, #aaa))',
            }}
          >
            {visibleTest.phase === 'ok' ? '✓ ' : visibleTest.phase === 'error' ? '✗ ' : ''}{visibleTest.message}
          </span>
        )}
        {visibleSave && visibleSave.phase !== 'idle' && (
          <span
            data-workbench-ai-connection-save-status=""
            data-state={visibleSave.phase === 'pending' ? 'saving' : visibleSave.phase}
            role={visibleSave.phase === 'error' ? 'alert' : 'status'}
            style={{
              ...feedbackStyle,
              color: visibleSave.phase === 'error'
                ? 'var(--ide-error, var(--vscode-errorForeground, #f44))'
                : visibleSave.phase === 'ok'
                  ? 'var(--ide-success, var(--vscode-charts-green, #6c6))'
                  : 'var(--ide-chrome-muted, var(--vscode-descriptionForeground, #aaa))',
            }}
          >
            {visibleSave.message}
          </span>
        )}
      </div>
    </div>
  );
}
