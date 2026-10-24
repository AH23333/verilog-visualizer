import { useEffect, useState } from 'react';
import {
  bridgeConfigProvenance, bridgeStatus,
  type ConfigProvenance, type ShellStatus,
} from '../lib/host/desktop';
import { t } from '../i18n';

/**
 * R200／#120 前半：桌面壳那张"看得见设置"的脸——**只读**。
 *
 * 为什么先只做只读这一半：这四段读数（`getConfig` 的出处／当前值／`ignored` ＋ `status` 的
 * `agent`/`audit`/`override`/`grants`）**早就在两壳出口里在场**，此前只是没人把它们聚到一处——
 * 缺的只是脸，⛔ 缺数据。真要"就地改一颗设置"就得开第 20 颗 RPC（写面＋闸＋账＋契约＋schema），
 * 那是 API 层一次真扩张，另立一刀（#120 后半）。
 *
 * 两条底线（都是本仓记过的脸）：
 *  · ⛔ 由界面自己拼默认值冒充"用户的配置"（#116 那颗假权威）——所以每颗值旁边都跟着出处那一档；
 *  · ⛔ 静默——`ignored` 里每颗键都说得出为什么没认（#172「帽咬了而那句不上屏」的配置版）。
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

export default function SettingsPanel({ onClose }: { onClose: () => void }) {
  const [cfg, setCfg] = useState<ConfigProvenance | null>(null);
  const [st, setSt] = useState<ShellStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    // 两条出口各问一次；失败要说出来（⛔ catch 掉就顶一句"没设置"——那是把读不到说成没配）
    void bridgeConfigProvenance().then(setCfg).catch((e) => setErr(String((e as Error)?.message ?? e)));
    void bridgeStatus().then(setSt).catch(() => { /* 姿态那三段留空，下面按"没读到"念 */ });
  }, []);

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
        <span style={{ fontWeight: 600, fontSize: 13 }}>{t('设置与姿态（只读）')}</span>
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
              {rows.map(([k, v]) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <code>{k}</code><span>{val(v)}</span>
                </div>
              ))}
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
          {t('这块只读：要改这几颗，VS Code 侧走原生设置界面，桌面侧目前改那份档——就地改是下一刀（#120 后半）。')}
        </div>
      </div>
    </div>
  );
}
