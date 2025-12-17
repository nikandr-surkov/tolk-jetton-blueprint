import { beginCell, Cell } from '@ton/core';

/**
 * TEP-64 offchain content:
 * prefix 0x01 + uri tail string.
 */
export function buildJettonOffchainContent(uri: string): Cell {
  return beginCell().storeUint(0x01, 8).storeStringTail(uri).endCell();
}
