import { useMemo, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { baseName, dirOf, type SandboxFile } from '../store/sandboxStore';
import { t } from '../i18n';   // S2-7：可见面文案过 t()（弹窗标题区两处直出被质检揪出）
import { useEscapeClose } from '../lib/useEscapeClose';
import { useDialogFocus } from '../lib/useDialogFocus';

/**
 * 沙盒「绑定...」文件级对话框（R100）—— 样式与编译模式 BindingDialog **完全一致**
 * （同一套主题令牌：--bg-elevated/--radius-xl/24px 28px 内边距/--shadow-lg、
 * 同样的「绑定名 → 部件文件」select 行布局、同款 取消/确定 按钮）。
 *
 * 数据：扫文件 graphJson 里 type==='Subcircuit' 的实例，聚合出绑定名（celltype）；
 * 每行一个下拉选部件文件。确认后写 file.partBindings（gateSystem 解析时最高优先），
 * 重新打开文件后生效 —— 与编译模式「绑定已保存，重新编译后生效」同语义。
 */

export interface FileBindingPart {
  id: string;
  name: string;
  folder: string;
}

interface Props {
  fileName: string;
  isPart: boolean;
  /** 绑定名（celltype）列表（含出现次数） */
  celltypes: { name: string; count: number }[];
  /** 可选部件文件 */
  parts: FileBindingPart[];
  /**
   * 额外部件源（doc 模式：gateSystem.getPartFileSource()，即宿主 siblings + 会话内
   * sandboxStore part 的合成源）。打开时与 `parts` 合并（按 id 去重、本源在前），
   * 普通沙盒模式不传 —— 候选仍只来自 `parts`，行为不变。
   */
  partSource?: () => SandboxFile[];
  /** 当前解析（自动打分）结果：绑定名 → 部件文件 id */
  autoMap: Record<string, string>;
  /** 已保存的显式绑定 */
  initial: Record<string, string>;
  onConfirm: (bindings: Record<string, string>) => void;
  onCancel: () => void;
}

export default function SandboxFileBindingDialog({
  fileName, isPart, celltypes, parts, partSource, autoMap, initial, onConfirm, onCancel,
}: Props) {
  // Esc 与点遮罩同一条出路：回调塞 ref、依赖表 []（父组件每次渲染新建箭头函数）。
  const panelRef = useDialogFocus<HTMLDivElement>();
  useEscapeClose(onCancel);
  // 候选部件 = partSource（doc 模式宿主源，排前）+ parts（普通沙盒模式唯一来源），
  // 按 id 去重。文件名显示与 refreshGates 同一规则：去扩展名 + 所在文件夹。
  const allParts: FileBindingPart[] = (() => {
    const out: FileBindingPart[] = (partSource?.() ?? []).map((f) => ({
      id: f.id,
      name: baseName(f.name).replace(/\.(djs|gate|json)$/i, ''),
      folder: dirOf(f),
    }));
    for (const p of parts) {
      if (!out.some((x) => x.id === p.id)) out.push(p);
    }
    return out;
  })();
  const [bindings, setBindings] = useState<Record<string, string>>(() => {
    const ini: Record<string, string> = { ...(initial || {}) };
    for (const ct of celltypes) {
      if (!ini[ct.name] && autoMap[ct.name]) ini[ct.name] = autoMap[ct.name];
    }
    return ini;
  });

  const handleSelect = (name: string, fileId: string) => {
    setBindings((prev) => {
      if (fileId === '') {
        const next = { ...prev };
        delete next[name];
        return next;
      }
      return { ...prev, [name]: fileId };
    });
  };

  const boundCount = useMemo(
    () => celltypes.filter((ct) => bindings[ct.name]).length,
    [celltypes, bindings],
  );

  return (
    // R971：280×360 下标题/说明加 100px 最小列表把页脚顶出视口 12px；列表允许收缩到 0，
    // 页脚回到 80vh 面板内。
    <div
      data-file-binding-dialog=""
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.55)',
        backdropFilter: 'blur(2px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10000,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        data-file-binding-panel=""
        aria-label={t('部件绑定：{name}', { name: fileName })}
        style={{
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-xl)',
          padding: '24px 28px',
          boxSizing: 'border-box',
          minWidth: 'min(520px, calc(100vw - 16px))',
          maxWidth: 'min(680px, calc(100vw - 16px))',
          maxHeight: '80vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: 'var(--shadow-lg)',
        }}
      >
        {/* Header —— 与编译模式 BindingDialog 同结构同令牌 */}
        <div data-file-binding-head="" style={{ marginBottom: 16, flexShrink: 0 }}>
          <h2 title={fileName} style={{ margin: 0, fontSize: 'var(--fs-xl)', fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {t('部件绑定：{name}', { name: fileName })}
          </h2>
          <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-md)', color: 'var(--text-secondary)' }}>
            {celltypes.length > 0
              ? t('发现 {count} 个绑定名（{n} 个实例）。为每个绑定名选择部件定义文件。', { count: celltypes.length, n: celltypes.reduce((a, b) => a + b.count, 0) })
              : t('这张电路没有子电路实例，无需绑定。')}
          </p>
        </div>

        <div data-file-binding-list="" style={{ flex: 1, overflow: 'auto', marginBottom: 16, minHeight: 0 }}>
          {/* 本文件自身是部件时（对齐编译模式 Defined Modules 段） */}
          {isPart && (
            <div style={{ marginBottom: 16 }}>
              <div style={{
                fontSize: 'var(--fs-md)', fontWeight: 600, color: 'var(--text-muted)',
                marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.5px',
              }}>
                {t('已定义部件 (1)')}
              </div>
              <div style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: '6px 8px', marginBottom: 4, borderRadius: 4, background: 'var(--input-bg)',
              }}>
                <code style={{
                  fontFamily: 'monospace', fontSize: 'var(--fs-lg)',
                  color: 'var(--success)', fontWeight: 600, minWidth: 100, maxWidth: '100%', overflowWrap: 'anywhere',
                }}>
                  {fileName.replace(/\.djs$/i, '')}
                </code>
                <span style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-md)' }}>{t('定义于')}</span>
                <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)' }}>{fileName}</span>
              </div>
            </div>
          )}

          {celltypes.length > 0 && (
            <div>
              <div style={{
                fontSize: 'var(--fs-md)', fontWeight: 600, color: 'var(--warning)',
                marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.5px',
              }}>
                {t('实例的绑定名')} ({celltypes.length})
              </div>
              {celltypes.map((ct) => {
                const boundFileId = bindings[ct.name];
                const boundPart = boundFileId ? allParts.find((p) => p.id === boundFileId) : undefined;
                const autoName = allParts.find((p) => p.id === autoMap[ct.name])?.name;
                return (
                  <div
                    key={ct.name}
                    data-binding-name={ct.name}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: 12,
                      rowGap: 4,
                      padding: '6px 8px',
                      marginBottom: 4,
                      borderRadius: 4,
                      background: boundPart ? 'color-mix(in srgb, var(--success) 5%, transparent)' : 'color-mix(in srgb, var(--warning) 8%, transparent)',
                      border: boundPart ? '1px solid color-mix(in srgb, var(--success) 15%, transparent)' : '1px solid color-mix(in srgb, var(--warning) 20%, transparent)',
                    }}
                  >
                    <code style={{
                      fontFamily: 'monospace', fontSize: 'var(--fs-lg)',
                      color: boundPart ? 'var(--success)' : 'var(--warning)',
                      fontWeight: 600, minWidth: 100, maxWidth: '100%', overflowWrap: 'anywhere',
                    }}>
                      {ct.name}
                    </code>
                    <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                      ×{ct.count}
                    </span>
                    <span style={{ color: 'var(--text-muted)', display: 'inline-flex' }}><ArrowRight aria-hidden="true" size={14} /></span>
                    <select
                      aria-label={t('为 {name} 选择部件文件', { name: ct.name })}
                      value={boundFileId || ''}
                      onChange={(e) => handleSelect(ct.name, e.target.value)}
                      style={{
                        flex: '1 1 180px',
                        minWidth: 0,
                        maxWidth: '100%',
                        padding: '4px 8px',
                        fontSize: 'var(--fs-md)',
                        background: 'var(--input-bg)',
                        color: 'var(--text)',
                        border: '1px solid var(--border)',
                        borderRadius: 4,
                      }}
                    >
                      <option value="">
                        {autoName ? t('自动：{name}', { name: autoName }) : t('-- 选择部件文件 --')}
                      </option>
                      {allParts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.folder ? t('{name}（{folder}/）', { name: p.name, folder: p.folder }) : p.name}
                        </option>
                      ))}
                    </select>
                    {boundPart && (
                      <span data-bound="" style={{ fontSize: 'var(--fs-sm)', color: 'var(--success)', whiteSpace: 'nowrap' }}>
                        <Check aria-hidden="true" size={12} /> {t('已绑定')}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {celltypes.length === 0 && (
            <div role="status" style={{ padding: 16, textAlign: 'center', color: 'var(--text-muted)', fontSize: 'var(--fs-lg)' }}>
              {t('没有可绑定的子电路实例。')}
            </div>
          )}
        </div>

        {/* Buttons —— 与编译模式同款 */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexShrink: 0 }}>
          <button type="button"
            onClick={onCancel}
            data-vv-cancel
            style={{
              padding: '6px 18px',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
              background: 'var(--surface)',
              color: 'var(--text)',
              cursor: 'pointer',
              fontSize: 'var(--fs-md)',
              fontWeight: 500,
            }}
          >
            {t('取消')}
          </button>
          <button type="button"
            onClick={() => onConfirm(bindings)}
            data-vv-ok
            style={{
              padding: '6px 18px',
              border: 'none',
              borderRadius: 'var(--radius-md)',
              background: 'var(--button-bg)',
              color: 'var(--button-fg)',
              cursor: 'pointer',
              fontSize: 'var(--fs-md)',
              fontWeight: 600,
            }}
          >
            {boundCount ? t('确定（{count}）', { count: boundCount }) : t('确定')}
          </button>
        </div>
      </div>
    </div>
  );
}
