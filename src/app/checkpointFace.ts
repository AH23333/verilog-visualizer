/**
 * R589（A）：检查点**触发器那张脸**的纯逻辑（CheckpointDock 只负责把它画上去）。
 *
 * 立案原委：`list` 此前只在点开坞那一刻拉，于是坞外那颗钮永远无从报「这一档有几颗／最新是哪颗／
 * 退回到哪儿」——真窗读数只剩两个字：`text="回滚"`、`aria-label=null`（`.tmpbuild/r589-base.log`）。
 * 而坞里其实躺着十几颗（`vvCpRewind=34:session`…）＝信息全断在最外层。
 *
 * 抽成 .ts 的规矩（同 `checkpointRewind.ts`）：单测⛔ import 组件档（house 现例＝读源码锚 or 纯函数），
 * 所以把「该说什么」放这儿真判，把「怎么画」留在 tsx。
 *
 * 三条诚实线：
 *  · `list === null`＝还没问到／问失败 ⇒ **⛔ 报数**（更⛔ 报 0——「没问到」与「一颗没有」是两回事）；
 *  · `list.length === 0`＝真的一颗没有 ⇒ 明说「这一档还没记到检查点」；
 *  · 名册顺序⛔ 假设 ⇒ 最新那颗按 `id` 降序现认。
 */
import { t } from '../i18n';
import type { CheckpointView } from './CheckpointInbox';

export interface CheckpointFace {
  /** 钮上那串字（名册在场才带颗数）。 */
  text: string;
  /** 屏读名（颗数在场才补，缺席时与 `text` 同＝⛔ 念成「回滚 · null」。 */
  aria: string;
  /** 悬停句： base 说明 ＋ 现读到的名册状态。 */
  title: string;
  /** 这颗脸是否报了数（测试与真窗共用的判据）。 */
  counted: boolean;
}

const baseTip = (): string => t('检查点回滚：每条消息前自动留一个还原点（代码和会话），三种退法');

export function newestCheckpoint(list: readonly CheckpointView[]): CheckpointView | null {
  return list.length ? list.reduce((a, b) => (b.id > a.id ? b : a), list[0]) : null;
}

export function checkpointFace(list: readonly CheckpointView[] | null, err: string | null, blocked: boolean): CheckpointFace {
  if (blocked) {
    return {
      text: list === null ? t('回滚') : `${t('回滚')} · ${list.length}`,
      aria: t('回滚'),
      title: t('回滚或分支处理中，请等当前操作落定。'),
      counted: false,
    };
  }
  if (list === null) {
    // R667cm：名册还没回来时旧脸只有「回滚」两个字，和空闲态长得一模一样；加省略号＋屏读句，
    // 让「正在读」与「读失败」都能从脸上分出来（失败态另有 title 指路，点开重试）。
    return {
      text: err ? t('回滚') : t('回滚…'),
      aria: err ? t('回滚') : t('正在读取检查点'),
      title: `${baseTip()}｜${err ? t('检查点暂时读不到——点开重试。') : t('正在读取检查点…')}`,
      counted: false,
    };
  }
  if (list.length === 0) {
    return { text: `${t('回滚')} · 0`, aria: t('回滚'), title: `${baseTip()}｜${t('这一档还没记到检查点。')}`, counted: true };
  }
  const n = newestCheckpoint(list);
  return {
    text: `${t('回滚')} · ${list.length}`,
    aria: t('回滚（共 {n} 个检查点）', { n: list.length }),
    title: `${baseTip()}｜${t('共 {n} 个 · 最新＝第 {id} 号（第 {m} 条消息前）· 点开选退到哪一颗。', { n: list.length, id: n?.id ?? 0, m: n?.userOrdinal ?? 0 })}`,
    counted: true,
  };
}
