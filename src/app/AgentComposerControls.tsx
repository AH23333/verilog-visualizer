import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { t } from '../i18n';
import { claimEsc, escBelongsTo, releaseEsc } from './keyboardGuards';
import { errorText } from './errorText';
import type { AgentAttachment } from './useAgentAttachments';
import { configureOpencodePermission } from './useAgentConnection';

export type { AgentAttachment } from './useAgentAttachments';

export interface AgentComposerControlsProps {
  backend: string;
  model: string | null | undefined;
  models: Array<{ id: string; label: string; connected: boolean; isDefault: boolean }>;
  modelsError: string;
  permissionMode: string | null | undefined;
  disabled?: boolean;
  attachments: AgentAttachment[];
  onAddFile(): void;
  onAddPath(): void;
  onRemove(path: string): void;
  onModelChange(id: string): void;
  onPermissionChange(mode: string): void;
  onManageModels(): void;
  /** AI 面板：把输入框行插在「附件行」与「权限/模型行」之间——输入区紧贴添加文件/路径。 */
  beforeSettings?: ReactNode;
  /** AI 面板：发送/停止与「添加文件/添加路径」同排，右侧对齐。 */
  attachmentActions?: ReactNode;
}

interface MenuOption {
  id: string;
  label: string;
  description?: string;
  disabled?: boolean;
  selected?: boolean;
}

interface MenuConfirmation {
  message: string;
  accept(): void;
  cancel(): void;
}

const triggerStyle: CSSProperties = {
  flex: '1 1 0', minWidth: 24, height: 24, display: 'inline-flex', alignItems: 'center', gap: 3,
  padding: '1px 4px', border: '1px solid var(--ide-border-strong)', borderRadius: 4,
  background: 'transparent', color: 'var(--ide-chrome-fg)', fontFamily: 'inherit', fontSize: 11,
  cursor: 'pointer', textAlign: 'left',
};
const actionStyle: CSSProperties = {
  flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 3, height: 24,
  padding: '1px 7px', border: '1px solid var(--ide-border-strong)', borderRadius: 4,
  background: 'transparent', color: 'var(--ide-chrome-fg)', fontFamily: 'inherit', fontSize: 11,
  cursor: 'pointer', whiteSpace: 'nowrap',
};
const menuStyle: CSSProperties = {
  position: 'absolute', bottom: 'calc(100% + 4px)', left: 0, width: 240, maxWidth: '100%',
  maxHeight: 208, overflowY: 'auto', boxSizing: 'border-box', zIndex: 2200,
  background: 'var(--ide-menu)', border: '1px solid var(--ide-menu-border)', borderRadius: 4,
  boxShadow: 'var(--ide-shadow)', padding: 3,
};

function OptionMenu({ id, label, options, onPick, onClose, confirmation, align = 'left' }: {
  id: string;
  label: string;
  options: MenuOption[];
  onPick(id: string): void;
  onClose(focusTrigger: boolean): void;
  confirmation?: MenuConfirmation;
  align?: 'left' | 'right';
}): React.JSX.Element {
  const listRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const acceptRef = useRef<HTMLButtonElement>(null);
  const hasConfirmation = confirmation !== undefined;
  const firstEnabled = options.findIndex((o) => !o.disabled);
  const selectedEnabled = options.findIndex((o) => o.selected && !o.disabled);
  const [active, setActive] = useState(selectedEnabled >= 0 ? selectedEnabled : firstEnabled);

  useEffect(() => {
    if (hasConfirmation) cancelRef.current?.focus();
    else listRef.current?.focus();
  }, [hasConfirmation]);

  const move = (delta: number): void => {
    if (options.length === 0) return;
    let i = active;
    for (let n = 0; n < options.length; n++) {
      i = (i + delta + options.length) % options.length;
      if (!options[i]?.disabled) { setActive(i); return; }
    }
  };
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(Math.max(0, firstEnabled)); }
    else if (e.key === 'End') {
      e.preventDefault();
      for (let i = options.length - 1; i >= 0; i--) if (!options[i]?.disabled) { setActive(i); break; }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const option = options[active];
      if (option && !option.disabled) onPick(option.id);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      onClose(true);
    }
  };

  return (
    <div style={{ ...menuStyle, ...(align === 'right' ? { left: 'auto', right: 0 } : null) }} data-vv-agent-menu="">
      <div
        ref={listRef}
        id={id}
        role="listbox"
        aria-label={label}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        aria-activedescendant={active >= 0 ? `${id}-opt-${active}` : undefined}
        style={{ outline: 'none', minWidth: 0 }}
      >
        {options.length === 0 ? (
          <div role="status" style={{ padding: '5px 7px', color: 'var(--ide-chrome-muted)', fontSize: 11 }}>{t('暂无可用模型')}</div>
        ) : options.map((option, i) => (
          <div
            key={option.id}
            id={`${id}-opt-${i}`}
            role="option"
            aria-selected={option.selected === true}
            aria-disabled={option.disabled || undefined}
            onMouseMove={() => { if (!option.disabled) setActive(i); }}
            onClick={() => { if (!option.disabled) onPick(option.id); }}
            style={{
              padding: '3px 6px', minHeight: 24, borderRadius: 3, cursor: option.disabled ? 'default' : 'pointer',
              background: i === active ? 'var(--ide-list-active)' : 'transparent',
              color: option.disabled ? 'var(--ide-chrome-muted)' : 'var(--ide-chrome-fg)',
              opacity: option.disabled ? 0.65 : 1, fontSize: 11, lineHeight: 1.45, overflowWrap: 'anywhere',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
              <span style={{ flex: '1 1 auto', minWidth: 0 }}>{option.label}</span>
              {option.selected && <span className="codicon codicon-check" style={{ fontSize: 12, flex: 'none' }} aria-hidden="true" />}
            </div>
            {option.description && <div style={{ color: i === active ? 'var(--ide-chrome-fg)' : 'var(--ide-chrome-muted)', fontSize: 10.5 }}>{option.description}</div>}
          </div>
        ))}
      </div>
      {confirmation && (
        <div
          data-workbench-ai-permission-confirm=""
          role="alertdialog"
          aria-modal="false"
          aria-label={confirmation.message}
          onKeyDown={(e) => {
            // R667la：确认层只两颗钮——Tab/Shift+Tab 在层内成环，⛔ 把焦点漏回背后输入区；
            // Esc 只退这一层（document 捕获相见下面 inConfirm 让路），菜单本体继续开着。
            if (e.key === 'Tab') {
              e.preventDefault();
              const target = e.shiftKey
                ? (document.activeElement === cancelRef.current ? acceptRef.current : cancelRef.current)
                : (document.activeElement === acceptRef.current ? cancelRef.current : acceptRef.current);
              target?.focus();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              confirmation.cancel();
              requestAnimationFrame(() => listRef.current?.focus());
            }
          }}
          style={{ borderTop: '1px solid var(--ide-border-strong)', marginTop: 3, padding: '6px 3px 3px', display: 'flex', flexDirection: 'column', gap: 6 }}
        >
          <div style={{ color: 'var(--ide-chrome-fg)', fontSize: 11, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{confirmation.message}</div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
            <button ref={cancelRef} type="button" data-workbench-ai-permission-confirm-cancel=""
              onClick={() => { confirmation.cancel(); listRef.current?.focus(); }} style={{ ...actionStyle, height: 24, padding: '0 7px', fontSize: 11 }}>
              {t('取消')}
            </button>
            <button ref={acceptRef} type="button" data-workbench-ai-permission-confirm-accept=""
              onClick={confirmation.accept} style={{ ...actionStyle, height: 24, padding: '0 8px', fontSize: 11, borderColor: 'var(--ide-accent)' }}>
              {t('确定')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Composer 输入框下方的常驻控制面：显式附件、权限、真实模型名册与配置入口。 */
export function AgentComposerControls({
  backend, model, models, modelsError, permissionMode, disabled = false,
  attachments, onAddFile, onAddPath, onRemove, onModelChange, onPermissionChange, onManageModels, beforeSettings, attachmentActions,
}: AgentComposerControlsProps): React.JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null);

  /** R667ts：移除附件后焦点先落到下一颗移除钮，没了落到「添加文件」——⛔ 掉回 body。 */
  const focusAfterAttachmentRemoval = (): void => {
    // R667vf：jsdom/无 rAF 宿主（测试与极简壳）没有 requestAnimationFrame——旧形直接调用
    // 会让「移除附件」这一枪整个炸掉；退回 0ms 定时器，焦点交接语义不变。
    const schedule = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (cb: FrameRequestCallback) => queueMicrotask(() => cb(performance.now()));
    schedule(() => {
      const root = rootRef.current;
      if (!root || typeof root.querySelector !== 'function') return;
      const next = root.querySelector<HTMLElement>('[data-workbench-ai-attachment-remove]');
      const add = root.querySelector<HTMLElement>('[data-workbench-ai-add-file]');
      (next ?? add)?.focus();
    });
  };
  const permissionTriggerRef = useRef<HTMLButtonElement>(null);
  const modelTriggerRef = useRef<HTMLButtonElement>(null);
  const [openMenu, setOpenMenu] = useState<'permission' | 'model' | null>(null);
  const [permissionConfirm, setPermissionConfirm] = useState(false);
  const [permissionError, setPermissionError] = useState('');
  const menuId = useId();
  const menuEscId = useId();
  const canChangePermission = backend === 'claude' || backend === 'opencode';

  const permissionOptions: MenuOption[] = backend === 'opencode' ? [
    { id: 'default', label: t('默认'), description: t('沿用内置 AI 与工程配置的权限规则') },
    { id: 'bypassPermissions', label: t('完全访问'), description: t('自动允许本工程内的编辑，其他保护不变') },
  ] : [
    { id: 'default', label: t('默认'), description: t('按 Claude 默认方式询问') },
    { id: 'acceptEdits', label: t('接受编辑'), description: t('自动接受文件编辑') },
    { id: 'plan', label: t('计划'), description: t('只读规划，不执行改动') },
    { id: 'auto', label: t('自动'), description: t('由 Claude 自动判断') },
    { id: 'dontAsk', label: t('不询问'), description: t('拒绝需要确认的操作') },
    { id: 'bypassPermissions', label: t('跳过权限'), description: t('关闭权限确认，风险最高') },
  ];
  const currentPermission = backend === 'opencode'
    ? (permissionMode === 'bypassPermissions' ? 'bypassPermissions' : 'default')
    : permissionMode?.trim() || 'default';
  const currentPermissionLabel = permissionOptions.find((o) => o.id === currentPermission)?.label
    ?? t('未知权限（{mode}）', { mode: currentPermission });
  // R667po：可见字与 aria-label 必须同源——不可改权限时钮上写「权限不适用/固定自动同意」，
  // 旧 aria-label 仍念「当前权限 · 默认」，语音控制念屏上文字点不中（axe label-content-name-mismatch）。
  const permissionFace = canChangePermission ? currentPermissionLabel : backend === 'aider' ? t('固定自动同意') : t('权限不适用');
  const currentModel = models.find((m) => m.id === model);
  const defaultModel = models.find((m) => m.isDefault);
  const modelLabel = backend === 'mock'
    ? t('模型不适用')
    : currentModel?.label ?? (model || (defaultModel ? t('默认 · {model}', { model: defaultModel.label }) : t('默认模型')));
  // R667at：模型 id 常带 provider 前缀，按钮只有一截宽——上屏只念最后一段。
  // R667qf：折字交给 CSS ellipsis，DOM 里保留全名——旧形先截成「Default mode…」，
  // aria-label 却是「Current model · Default model」，axe label-content-name-mismatch。
  const modelFace = (label: string): string => label.includes('/') ? label.slice(label.lastIndexOf('/') + 1) : label;
  const modelOptions: MenuOption[] = models.map((m) => ({
    id: m.id,
    label: m.label,
    description: [m.connected ? null : t('未接'), m.isDefault ? t('默认') : null].filter(Boolean).join(' · ') || undefined,
    disabled: !m.connected,
    selected: m.id === model || (!model && m.isDefault),
  }));
  if (model && !modelOptions.some((option) => option.id === model)) {
    modelOptions.unshift({ id: model, label: model, selected: true });
  }
  const canSwitchModel = backend === 'claude' || backend === 'opencode' || backend === 'aider';

  const closeMenu = useCallback((focusTrigger: boolean): void => {
    const which = openMenu;
    setOpenMenu(null);
    setPermissionConfirm(false);
    if (focusTrigger) (which === 'model' ? modelTriggerRef : permissionTriggerRef).current?.focus();
  }, [openMenu]);

  useEffect(() => {
    if (!openMenu) return;
    // R667uy：菜单也进全场 Esc 台账——旧形只挂 document 捕获、不查账：菜单开着时上层再弹
    // 快速输入/确认框，一颗 Esc 会先被这里 preventDefault 吞掉并关掉底下的菜单，上层反而不动。
    claimEsc(menuEscId);
    const onPointerDown = (e: PointerEvent): void => {
      if (!rootRef.current?.contains(e.target as Node)) closeMenu(false);
    };
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      // 确认层自己收 Esc（只退这一层，菜单继续开）——捕获相 ⛔ 抢先连坐关整张菜单。
      if ((e.target as HTMLElement | null)?.closest?.('[data-workbench-ai-permission-confirm]')) return;
      // 后开的上层消费者（快速输入/审批卡…）才是这颗 Esc 的主人，底下的菜单让路。
      if (!escBelongsTo(menuEscId)) return;
      e.preventDefault();
      e.stopPropagation();
      closeMenu(true);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      releaseEsc(menuEscId);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [openMenu, closeMenu, menuEscId]);

  useEffect(() => { if (disabled) { setOpenMenu(null); setPermissionConfirm(false); } }, [disabled]);

  const permissionQuestion = backend === 'opencode'
    ? t('完全访问（工程内）会自动允许修改本工程内的文件；不会自动执行终端命令，也不会放宽工程外访问。通过 MCP 删除、导入和系统操作仍会询问。确定继续吗？')
    : t('跳过权限会关闭 Claude 的权限确认，工具可直接执行。确定继续吗？');

  const applyPermission = async (mode: string): Promise<void> => {
    setPermissionError('');
    if (backend === 'opencode') {
      // AIPanel 的回调只接 Claude；这里直接走同一宿主配置面，再靠共享订阅刷新两处读取面。
      // ChatPanel 的回调本身已支持 opencode，故不再重复调用，避免同一选择 configure 两次。
      try {
        await configureOpencodePermission(mode);
        closeMenu(true);
      } catch (error) {
        setPermissionError(t('切换权限失败：{msg}', { msg: errorText(error) }));
      }
      return;
    }
    onPermissionChange(mode);
    closeMenu(true);
  };

  const pickPermission = (mode: string): void => {
    if (mode === 'bypassPermissions') {
      setPermissionConfirm(true);
      return;
    }
    void applyPermission(mode);
  };

  return (
    <div
      ref={rootRef}
      data-workbench-ai-composer-controls=""
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpenMenu(null); }}
      style={{ position: 'relative', flex: 'none', display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' }}
    >
      <style>{`
        [data-workbench-ai-composer-controls] button:focus-visible {
          outline: 2px solid var(--ide-accent) !important;
          outline-offset: 2px;
        }
        [data-workbench-ai-composer-controls] [role="listbox"]:focus-visible {
          outline: 2px solid var(--ide-accent) !important;
          outline-offset: -2px;
        }
        [data-workbench-ai-composer-controls] button:not(:disabled):not([aria-disabled='true']):hover {
          background: var(--ide-list-hover);
        }
        [data-workbench-ai-composer-controls] button[aria-disabled='true'] { cursor: default; }
        [data-workbench-ai-composer-controls] button[data-workbench-ai-add-file][aria-disabled='true'],
        [data-workbench-ai-composer-controls] button[data-workbench-ai-add-path][aria-disabled='true'],
        [data-workbench-ai-composer-controls] button[data-workbench-ai-attachment-remove][aria-disabled='true'],
        [data-workbench-ai-composer-controls] button[data-workbench-ai-manage-models][aria-disabled='true'] { opacity: 0.55; }
      `}</style>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 4, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4, flex: '1 1 auto', minWidth: 0 }}>
          <button type="button" data-workbench-ai-add-file="" aria-haspopup="dialog" aria-disabled={disabled || undefined}
            onClick={() => { if (!disabled) onAddFile(); }} style={actionStyle}>
            <span className="codicon codicon-add" style={{ fontSize: 12 }} aria-hidden="true" />{t('添加文件')}
          </button>
          <button type="button" data-workbench-ai-add-path="" aria-haspopup="dialog" aria-disabled={disabled || undefined}
            onClick={() => { if (!disabled) onAddPath(); }} style={actionStyle}>
            <span className="codicon codicon-folder" style={{ fontSize: 12 }} aria-hidden="true" />{t('添加路径')}
          </button>
          {attachments.map((attachment) => (
            <span key={attachment.path} data-workbench-ai-attachment={attachment.path} data-workbench-ai-context-chip=""
              title={`${attachment.kind === 'dir' ? t('目录') : t('文件')} · ${attachment.path}`}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 3, maxWidth: '100%', minWidth: 0,
                height: 24, padding: '0 2px 0 6px', boxSizing: 'border-box', borderRadius: 4,
                border: '1px solid var(--ide-border-strong)', background: 'var(--ide-list-inactive-sel)',
                color: 'var(--ide-chrome-fg)', fontSize: 11,
              }}>
              <span className={`codicon ${attachment.kind === 'dir' ? 'codicon-folder' : 'codicon-file'}`} style={{ fontSize: 12, flex: 'none' }} aria-hidden="true" />
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{attachment.path}</span>
              <button type="button" data-workbench-ai-attachment-remove="" aria-disabled={disabled || undefined}
                aria-label={t('移除 {path}', { path: attachment.path })} onClick={() => { if (disabled) return; onRemove(attachment.path); focusAfterAttachmentRemoval(); }}
                style={{ flex: 'none', width: 24, height: 24, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0, border: 0, borderRadius: 3, background: 'transparent', color: 'inherit', cursor: 'pointer' }}>
                <span className="codicon codicon-close" style={{ fontSize: 11 }} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
        {attachmentActions && <div data-workbench-ai-attachment-actions="" style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}>{attachmentActions}</div>}
      </div>
      {beforeSettings}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, width: '100%' }}>
        <div style={{ position: 'relative', flex: '1 1 0', minWidth: 24 }}>
          <button
            ref={permissionTriggerRef}
            type="button"
            data-workbench-ai-permission=""
            aria-haspopup={canChangePermission ? 'listbox' : undefined}
            aria-controls={openMenu === 'permission' ? `${menuId}-permission` : undefined}
            aria-expanded={canChangePermission ? openMenu === 'permission' : undefined}
            aria-label={`${t('当前权限')} · ${permissionFace}`}
            aria-disabled={disabled || !canChangePermission || undefined}
            title={canChangePermission
              ? t('当前权限：{mode}', { mode: currentPermissionLabel })
              : backend === 'aider'
                ? t('Aider 固定为自动同意，不再逐条询问')
                : t('演示模式没有权限档')}
            onClick={() => { if (disabled || !canChangePermission) return; setPermissionError(''); setPermissionConfirm(false); setOpenMenu((v) => v === 'permission' ? null : 'permission'); }}
            onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); if (disabled || !canChangePermission) return; setPermissionError(''); setPermissionConfirm(false); setOpenMenu('permission'); } }}
            style={{ ...triggerStyle, width: '100%', opacity: disabled || !canChangePermission ? 0.65 : 1, cursor: disabled || !canChangePermission ? 'default' : 'pointer' }}
          >
            <span className="codicon codicon-shield" style={{ fontSize: 12, flex: 'none' }} aria-hidden="true" />
            <span data-vv-trigger-label="" title={permissionFace} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {permissionFace}
            </span>
            {canChangePermission && <span data-vv-trigger-chevron="" className="codicon codicon-chevron-down" style={{ fontSize: 10, flex: 'none', transform: openMenu === 'permission' ? 'rotate(180deg)' : 'none', transition: 'transform 120ms ease' }} aria-hidden="true" />}
          </button>
          {openMenu === 'permission' && (
            <OptionMenu id={`${menuId}-permission`} label={t('当前权限')}
              options={permissionOptions.map((o) => ({ ...o, selected: o.id === currentPermission }))}
              onPick={pickPermission} onClose={closeMenu} align="left"
              confirmation={permissionConfirm ? {
                message: permissionQuestion,
                accept: () => void applyPermission('bypassPermissions'),
                cancel: () => setPermissionConfirm(false),
              } : undefined} />
          )}
        </div>
        <div style={{ position: 'relative', flex: '1 1 0', minWidth: 24 }}>
          <button
            ref={modelTriggerRef}
            type="button"
            data-workbench-ai-model-picker=""
            aria-haspopup={canSwitchModel ? 'listbox' : undefined}
            aria-controls={openMenu === 'model' ? `${menuId}-model` : undefined}
            aria-expanded={canSwitchModel ? openMenu === 'model' : undefined}
            aria-label={`${t('当前模型')} · ${modelLabel}`}
            aria-disabled={disabled || !canSwitchModel || undefined}
            title={modelsError || (canSwitchModel ? t('当前模型：{model}', { model: modelLabel }) : t('演示模式没有模型切换'))}
            onClick={() => { if (disabled || !canSwitchModel) return; setOpenMenu((v) => v === 'model' ? null : 'model'); }}
            onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); if (disabled || !canSwitchModel) return; setOpenMenu('model'); } }}
            style={{ ...triggerStyle, width: '100%', opacity: disabled || !canSwitchModel ? 0.65 : 1, cursor: disabled || !canSwitchModel ? 'default' : 'pointer' }}
          >
            <span className="codicon codicon-sparkle" style={{ fontSize: 12, flex: 'none' }} aria-hidden="true" />
            <span data-vv-trigger-label="" title={modelFace(modelLabel)} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{modelFace(modelLabel)}</span>
            {canSwitchModel && <span data-vv-trigger-chevron="" className="codicon codicon-chevron-down" style={{ fontSize: 10, flex: 'none', transform: openMenu === 'model' ? 'rotate(180deg)' : 'none', transition: 'transform 120ms ease' }} aria-hidden="true" />}
          </button>
          {openMenu === 'model' && (
            <OptionMenu id={`${menuId}-model`} label={t('选择模型')} options={modelOptions}
              onPick={(id) => { onModelChange(id); closeMenu(true); }} onClose={closeMenu} align="right" />
          )}
        </div>
        <button type="button" data-workbench-ai-manage-models="" aria-disabled={disabled || undefined}
          aria-label={t('模型管理')} title={t('模型管理')} onClick={() => { if (!disabled) onManageModels(); }}
          style={{ ...actionStyle, flex: '0 0 auto', padding: '1px 6px' }}>
          <span className="codicon codicon-settings" style={{ fontSize: 12 }} aria-hidden="true" /><span data-vv-manage-models-label="">{t('模型管理')}</span>
        </button>
      </div>
      {openMenu === 'permission' && permissionError && (
        <div role="alert" style={{ color: 'var(--ide-error)', fontSize: 11, overflowWrap: 'anywhere' }}>{permissionError}</div>
      )}
      {openMenu === 'model' && modelsError && (
        <div role="alert" style={{ color: 'var(--ide-error)', fontSize: 11, overflowWrap: 'anywhere' }}>{modelsError}</div>
      )}
    </div>
  );
}
