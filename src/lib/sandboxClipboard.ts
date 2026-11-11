// AI生成
// 画布内复制粘贴的**字段保真收集器**（第十一轮 R11.1 抽出）。
//
// 为什么单独一颗：copySelection 原先内联在 SandboxCanvas 里，白名单只带
// type/position/bits/net/label/celltype/propagation/size/angle（＋注释 attrs/子电路
// subcircuitGraph）——对照三条既有通道（serializePaper 存盘 / loadCells 装载 /
// overlayAnnotations 展开图）漏了 mirror、ctorParams 整套（polarity/initial/constant/
// groups/slice/extend/rdports/wrports/states/trans_table/inputs/signed…）、memdataInit、
// order。后果＝Ctrl+C/V 与 Ctrl+D 粘贴出的器件丢镜像形状、丢控制脚、常量归零、
// Memory 端口配置与内容全丢、引脚序错乱。抽出成纯函数后这条通道的白名单与
// sandboxSerialize 同源对齐（均吃 deviceParams 的清单），并有 node 单测直钉。
import { DEVICE_PARAM_KEYS, paramValue, ctorParams } from './deviceParams';

/** 剪贴板里的一颗器件（pasteClipboard 的消费形状；字段尽量与 serializePaper 白名单同源） */
export interface ClipCell {
  idx: number | undefined;
  type: string;
  position: any;
  size: any;
  bits: any;
  net: string | undefined;
  label: string | undefined;
  celltype: string | undefined;
  order: number | undefined;
  memdataInit: any;
  mirror?: { h?: boolean; v?: boolean };
  /** 注释便签的文字活在 attrs（粘贴侧原样带回） */
  attrs?: any;
  /** 子电路的内嵌图（粘贴侧 buildInnerGraph 重建） */
  subcircuitGraph?: any;
  /** digitaljs 构造期参数整套（polarity/initial/constant/groups/…） */
  ctor?: Record<string, any>;
  [k: string]: any;
}

/** 剪贴板里的一条连线（端点记 idx，粘贴侧经 idMap 回指新 id） */
export interface ClipLink {
  from: number | undefined;
  to: number | undefined;
  fromPort: string | undefined;
  toPort: string | undefined;
}

export interface ClipPayload { cells: ClipCell[]; links: ClipLink[] }

/**
 * 收集选集器件与两端都在选集内的连线。
 * 白名单与 serializePaper 同源：DEVICE_PARAM_KEYS（angle/propagation＋ctor 名单）
 * 整套带上；mirror（cellMirror 的状态属性）与 order、memdataInit 显式补齐。
 */
export function collectClipboardCells(paper: any, selection: Set<string>): ClipPayload | null {
  if (!paper || !selection || !selection.size) return null;
  const all = paper.model.getCells().filter((c: any) => !c.isLink());
  const idxOf = new Map<string, number>();
  all.forEach((c: any, i: number) => idxOf.set(c.id, i));
  const cells: ClipCell[] = all
    .filter((c: any) => selection.has(c.id))
    .map((c: any) => {
      const type = String(c.get('type'));
      const cell: ClipCell = {
        idx: idxOf.get(c.id),
        type,
        position: c.get('position'),
        size: c.get('size'),
        bits: c.get('bits'),
        net: c.get('net'),
        label: c.get('label'),
        celltype: c.get('celltype'),
        order: c.get('order'),
        memdataInit: c.get('memdataInit'),
      };
      // 构造期参数整套（deviceParams 名单——与 loadCells/serializePaper 同一颗尺）：
      // polarity/initial/constant/groups/slice/extend/rdports/wrports/states/trans_table/
      // inputs/signed/fillx/words/offset/numbase/default_input/mirror。
      for (const k of DEVICE_PARAM_KEYS) {
        const v = paramValue(k, c);
        if (v != null) cell[k] = v;
      }
      if (cell.mirror && !(cell.mirror.h || cell.mirror.v)) delete cell.mirror;
      // 注释的文字活在 attrs.label.text——不带 attrs，复制粘贴会丢内容
      if (type === 'Annotation') cell.attrs = c.get('attrs');
      if (type === 'Subcircuit') cell.subcircuitGraph = c.get('subcircuitGraph');
      return cell;
    });
  const links: ClipLink[] = paper.model.getLinks()
    .filter((l: any) => selection.has(l.get('source')?.id) && selection.has(l.get('target')?.id))
    .map((l: any) => ({
      from: idxOf.get(l.get('source').id),
      to: idxOf.get(l.get('target').id),
      fromPort: l.get('source').port,
      toPort: l.get('target').port,
    }));
  return { cells, links };
}

/**
 * 粘贴侧的构造期参数打包：把剪贴板颗折回 spawnCell 的 extra 形状
 * （ctorParams 走 deviceParams 同一颗尺，memdataInit→memdata 构造期注入）。
 */
export function clipCellExtra(c: ClipCell): Record<string, any> | undefined {
  const extra = ctorParams(c);
  if (c.memdataInit != null) {
    // digitaljs 的 Memory.prepare() 只认构造属性 memdata（Mem3vl.fromJSON）——
    // 只带 memdataInit 的话副本全 x（loadCells 的 R28 根因链同一句）。
    extra.memdata = c.memdataInit;
    extra.memdataInit = c.memdataInit;
  }
  return Object.keys(extra).length ? extra : undefined;
}
