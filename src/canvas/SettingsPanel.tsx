import { useEffect, useState } from 'react';
import {
  bridgeConfigProvenance, bridgeStatus, bridgeUpdateConfig,
  type ConfigProvenance, type ShellStatus,
} from '../lib/host/desktop';
import { VV_SPECS, type VVSpec } from '../../shared/hostConfig';
import { t } from '../i18n';

/**
 * R200／#120 前半＋R203／#155 后半：那张"看得见设置"的脸，从只读长出**就地改一颗**。
 *
 * 只读那一半（§8AQ）的规矩原样继承：⛔ 由界面自己拼默认值冒充"用户的配置"（#116 那颗假权威）
 * ——每颗值旁边跟的还是**宿主交回的折法**；⛔ 静默——`ignored` 里每颗键都说得出为什么没认。
 *
 * 可编辑那一半（本批）：改一颗存一颗（per-key commit）——控件一动就走第 21 颗 RPC `updateConfig`，
 * 写前验证在宿主的折叠主人（类型/名单/上下限不合＝拒单带 why，⛔ 写进去再靠 ignored 念——
 * 那是"写成了却没生效"的陷阱形状）。回包＝新鲜 getConfig 同形：一次往返把"改完的那颗"与
 * "整张刷新"都带上。被拒时**那一行**报宿主那句（⛔ 静默回落＝回落的脸是"没改成"，
 * 与 #154「改了没生效」同一族）；行与行互不牵连（⛔ 一颗全局错误条——两行先后被拒会互相盖）。
 *
 * 名字⛔ 同义的两颗读数分得开写：`audit.pending` 在桌面恒 0（一枪一行直写、⛔ 内存缓冲），
 * `audit.ready` 桌面答"账目录在不在盘上"而扩展壳答"开户没开户"（束8 登记的同名⛔ 同义）。
 */

const WHY: Record<string, string> = {
  type: '类型不对',
  range: '超出可用范围',
  enum: '不在名单里',
  unknown: '没这颗键（拼错？）',
};

const SOURCE: Record<string, string> = {
  'project-file': '工程那份文件',
  'host-settings': 'VS Code 设置（含用户级）',
  defaults: '没那份文件，这轮全是默认值',
  unreadable: '那份档读不成',
};

/** 一颗值怎么念：字符串空＝"没说"；布尔/数字照实。⛔ 在这里补默认值（默认由宿主交）。 */
function val(v: unknown): string {
  if (v === undefined || v === null) return '—';
  if (v === '') return t('（空＝没说）');
  if (typeof v === 'boolean') return v ? t('开') : t('关');
  return String(v);
}

/** 15 颗那颗 spec 的查表（按相对名）；控件全按 spec 长脸——⛔ 在界面里第二份类型/名单/上下限。 */
const SPEC_BY_KEY = new Map(VV_SPECS.map((s: VVSpec) => [s.key, s]));

/** 数字/文本那两种要一颗**本地草稿**的控件：输入途中⛔ 逐键发 RPC（一串半截数字＝一串拒单噪声），
 *  失焦或回车才交一颗。回包换值后草稿跟着宿主的折法走（⛔ 拿本地猜的当真值）。 */
function DraftField({ spec, v, busy, commit }: {
  spec: VVSpec; v: unknown; busy: boolean; commit: (value: string | number | boolean) => void;
}) {
  const shown = v === undefined || v === null ? '' : String(v);
  const [draft, setDraft] = useState(shown);
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setDraft(shown); }, [shown, focused]);
  const fire = () => {
    setFocused(false);
    if (spec.type === 'number') {
      if (draft.trim() === '' || !Number.isFinite(Number(draft))) { setDraft(shown); return; }   // 半截/空数字＝本地噪声，⛔ 出门
      if (Number(draft) !== v) commit(Number(draft));
      return;
    }
    if (draft !== shown) commit(draft);   // blankMeansUnset：草稿空串＝"没说"照交（宿主摘键）
  };
  const w = { width: 110, background: 'var(--vscode-input-background, #3c3c3c)', color: 'inherit', border: '1px solid var(--vscode-input-border, #555)', borderRadius: 3, padding: '1px 4px' };
  return (
    <input
      type={spec.type === 'number' ? 'number' : 'text'}
      data-testid={`set-${spec.key}`}
      style={w}
      value={draft}
      disabled={busy}
      min={spec.type === 'number' ? spec.min : undefined}
      max={spec.type === 'number' ? spec.max : undefined}
      onFocus={() => setFocused(true)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={fire}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
    />
  );
}

/** 一颗键的控件：布尔＝开关、enum（数字或字符串）＝下拉、数字＝带上下限的输入框、blankMeansUnset＝文本框。 */
function Control({ spec, v, busy, commit }: {
  spec: VVSpec; v: unknown; busy: boolean; commit: (value: string | number | boolean) => void;
}) {
  const tid = `set-${spec.key}`;
  if (spec.type === 'boolean') {
    return <input type="checkbox" data-testid={tid} checked={v === true} disabled={busy}
      onChange={(e) => commit(e.target.checked)} style={{ accentColor: 'var(--vscode-button-background, #0e639c)' }} />;
  }
  if (spec.enumOf) {
    const cur = v === undefined || v === null ? String(spec.def) : String(v);
    return (
      <select data-testid={tid} value={cur} disabled={busy}
        style={{ background: 'var(--vscode-dropdown-background, #3c3c3c)', color: 'inherit', border: '1px solid var(--vscode-input-border, #555)', borderRadius: 3, padding: '1px 2px' }}
        onChange={(e) => commit(spec.type === 'number' ? Number(e.target.value) : e.target.value)}>
        {spec.enumOf.map((o) => <option key={String(o)} value={String(o)}>{String(o)}</option>)}
      </select>
    );
  }
  return <DraftField spec={spec} v={v} busy={busy} commit={commit} />;
}

export default function SettingsPanel({ onClose }: { onClose: () => void }) {
  const [cfg, setCfg] = useState<ConfigProvenance | null>(null);
  const [st, setSt] = useState<ShellStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);
  /** 每颗键自己那一行的状态：`busy`＝写在路上；字符串＝被拒时宿主那句（行级，⛔ 全局面一条）。 */
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [rowErr, setRowErr] = useState<Record<string, string>>({});

  useEffect(() => {
    // 两条出口各问一次；失败要说出来（⛔ catch 掉就顶一句"没设置"——那是把读不到说成没配）
    void bridgeConfigProvenance().then(setCfg).catch((e) => setErr(String((e as Error)?.message ?? e)));
    void bridgeStatus().then(setSt).catch(() => { /* 姿态那三段留空，下面按"没读到"念 */ });
  }, []);

  /** per-key commit：改一颗存一颗。回包＝新鲜 provenance（整张换）；被拒＝那一行报 why（⛔ 静默回落）。 */
  const commit = (key: string, value: string | number | boolean) => {
    setBusy((m) => ({ ...m, [key]: true }));
    setRowErr((m) => { const n = { ...m }; delete n[key]; return n; });
    bridgeUpdateConfig(key, value)
      .then((fresh) => {
        setCfg(fresh);
        setBusy((m) => { const n = { ...m }; delete n[key]; return n; });
      })
      .catch((e) => {
        setRowErr((m) => ({ ...m, [key]: String((e as Error)?.message ?? e) }));
        setBusy((m) => { const n = { ...m }; delete n[key]; return n; });
      });
  };

  const rows: Array<[string, unknown]> = cfg ? [
    ['compile.topModule', cfg.compile?.topModule],
    ['compile.yosysOptions', cfg.compile?.yosysOptions],
    ['compile.noFlatten', cfg.compile?.noFlatten],
    ['compile.noOpt', cfg.compile?.noOpt],
    ['compile.autoRecompile', cfg.compile?.autoRecompile],
    ['sandbox.gridSize', cfg.sandbox?.gridSize],
    ['sandbox.showGrid', cfg.sandbox?.showGrid],
    ['sandbox.snapToGrid', cfg.sandbox?.snapToGrid],
    ['sandbox.wireStyle', cfg.sandbox?.wireStyle],
    ['sandbox.defaultBits', cfg.sandbox?.defaultBits],
    ['sandbox.autoStartSim', cfg.sandbox?.autoStartSim],
    ['sandbox.simSpeedMs', cfg.sandbox?.simSpeedMs],
    ['sandbox.foldConstants', cfg.sandbox?.foldConstants],
    ['bindings.policy', cfg.bindings?.policy],
    ['agent.backend', cfg.agent?.backend],
  ] : [];
  const ignored = cfg?.ignored ?? [];
  const box: React.CSSProperties = {
    position: 'absolute', right: 8, top: 56, bottom: 8, width: 380, zIndex: 51,
    display: 'flex', flexDirection: 'column',
    background: 'var(--vscode-editor-background, #1e1e1e)',
    color: 'var(--vscode-editor-foreground, #ddd)',
    border: '1px solid var(--vscode-panel-border, #333)',
    borderRadius: 8, overflow: 'hidden',
  };
  const sec = { padding: '6px 10px', borderTop: '1px solid var(--vscode-panel-border, #333)' };

  return (
    <div style={box} data-testid="settings-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', borderBottom: '1px solid var(--vscode-panel-border, #333)' }}>
        <span style={{ fontWeight: 600, fontSize: 13 }}>{t('设置与姿态')}</span>
        <button onClick={onClose} data-testid="settings-close" style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: 14 }}>✕</button>
      </div>
      <div style={{ flex: 1, overflow: 'auto', fontSize: 12, lineHeight: 1.55 }}>
        {!cfg && <div style={{ padding: 10 }}>{err ? t('设置读不成：{msg}', { msg: err }) : t('在读…')}</div>}
        {cfg && (
          <>
            <div style={{ padding: '6px 10px' }}>
              <div>{t('出处')}：{SOURCE[cfg.sourceKind ?? 'defaults'] ?? t(String(cfg.sourceKind))}{cfg.sourcePath ? ` · ${cfg.sourcePath}` : ''}</div>
              {cfg.sourceError ? <div style={{ color: 'var(--vscode-errorForeground, #f88)' }}>{t('那份档读不成：{msg}', { msg: String(cfg.sourceError) })}</div> : null}
            </div>
            <div style={sec}>
              <div style={{ fontWeight: 600 }}>{t('当前值')}</div>
              {rows.map(([k, v]) => {
                const spec = SPEC_BY_KEY.get(k);
                const rs = rowErr[k];
                return (
                  <div key={k}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                      <code>{k}</code>
                      <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <span>{val(v)}</span>
                        {spec && <Control spec={spec} v={v} busy={!!busy[k]} commit={(value) => commit(k, value)} />}
                        {busy[k] ? <span style={{ opacity: 0.7 }}>{t('写入中…')}</span> : null}
                      </span>
                    </div>
                    {rs ? <div data-testid={`set-err-${k}`} style={{ color: 'var(--vscode-errorForeground, #f88)', paddingLeft: 8 }}>{t('被拒：{msg}', { msg: rs })}</div> : null}
                  </div>
                );
              })}
            </div>
            <div style={sec}>
              <div style={{ fontWeight: 600 }}>{ignored.length ? t('有 {n} 颗没认', { n: ignored.length }) : t('没认的键：0 颗')}</div>
              {ignored.map((i) => (
                <div key={i.key} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <code>{i.key}</code><span>{WHY[i.why] ?? i.why}</span>
                </div>
              ))}
            </div>
          </>
        )}
        {st?.agent && (
          <div style={sec}>
            <div style={{ fontWeight: 600 }}>{t('助手后端')}</div>
            <div>{t('现在答你的是')}：{st.agent.rows.find((r) => r.id === st.agent?.backend)?.label ?? st.agent.backend}</div>
            {st.agent.rows.map((r) => (
              <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span>{r.label}</span>
                <span style={{ opacity: 0.8 }}>{r.available ? t('现在就能用') : t('本机没找到 {bin}（或设 {env}）', { bin: r.bin, env: r.envKey })}</span>
              </div>
            ))}
            <div style={{ opacity: 0.8 }}>{st.agent.apiKeyPresent ? t('密钥：已填') : t('密钥：没填')}</div>
          </div>
        )}
        {st?.grants && (
          <div style={sec}>
            <div style={{ fontWeight: 600 }}>{t('授权档案（.vv/api.grants.json）')}</div>
            <div>{st.grants.present ? t('档案在场') : t('没那份档案')} · {st.grants.active ? t('白名单在生效') : t('白名单没在生效')}</div>
            {st.grants.boundSubjects.length ? <div>{t('绑了这些调用方')}: {st.grants.boundSubjects.join('/')}</div> : null}
            {st.grants.notes.map((n) => <div key={n} style={{ opacity: 0.8 }}>{n}</div>)}
          </div>
        )}
        {st?.audit && (
          <div style={sec}>
            <div style={{ fontWeight: 600 }}>{t('审计通道')}</div>
            <div>{st.audit.ready ? t('账目录在场') : t('账目录不在盘上')} · {t('审计丢账 {n} 行', { n: st.audit.lost })} · {t('在途 {n} 颗', { n: st.audit.pending })}</div>
            {st.audit.lastError ? <div style={{ color: 'var(--vscode-errorForeground, #f88)' }}>{String(st.audit.lastError)}</div> : null}
            <div style={{ opacity: 0.75 }}>{t('（桌面一枪一行直写，"在途"这颗恒 0——同形⛔ 同义）')}</div>
          </div>
        )}
        {st?.override && (
          <div style={sec}>
            <div style={{ fontWeight: 600 }}>{t('工程收窄')}</div>
            <div>{st.override.present ? t('那份档在场') : t('没那份档')} · {st.override.narrowed ? t('动过闸会读的字段') : t('没动过闸会读的字段')}</div>
            {st.override.closedSurfaces.length ? <div>{t('工程关掉了端点 {list}', { list: st.override.closedSurfaces.join('/') })}</div> : null}
            {st.override.rejects.length ? <div>{t('那份档有 {n} 颗没认', { n: st.override.rejects.length })}</div> : null}
          </div>
        )}
        {!st && cfg && <div style={sec}>{t('姿态读数没拿到（这轮⛔ 说它是什么）')}</div>}
        <div style={{ ...sec, opacity: 0.8 }}>
          {t('改一颗存一颗：写进工程 .vscode/settings.json（与手编同一份店）；被拒时那行带原因。')}
        </div>
      </div>
    </div>
  );
}
