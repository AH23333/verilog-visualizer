// 单位主人：一句"多少字节"只许由这一颗尺回答（#170／R238）。
// 为什么要单独一颗：JS 的 `String.length` 数的是 **UTF-16 单位**，而 Rust `str::len()` 数的是 **UTF-8 字节**——
// 同一句"单行超 1048576B 帽"、同一颗账上的 `bytes`，两壳各数各的（中文 3 倍、emoji 2 单位对 4 字节）。
// 凡字段名或文案里带 `B`／`KB`／`字节`，取值一律过这里（`tests/unit/byteUnits.test.ts` 逐颗扫生产域）。
export function utf8Bytes(s: string): number {
  return new TextEncoder().encode(s).length;
}

/** 一份回包的 UTF-8 字节数：帽**按字节的标签绑**，⛔ 拿 `.length` 当字节——那样 256KB 的帽实际放过 768KB 正文。 */
export function jsonUtf8Bytes(value: unknown): number {
  return utf8Bytes(JSON.stringify(value) ?? 'null');
}
