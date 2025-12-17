import { Address, beginCell, Builder, Cell } from '@ton/core';

export const OP = {
  AskToTransfer: 0x0f8a7ea5,
  TransferNotificationForRecipient: 0x7362d09c,
  InternalTransferStep: 0x178d4519,
  ReturnExcessesBack: 0xd53276db,
  AskToBurn: 0x595f07bc,
  BurnNotificationForMinter: 0x7bdd97de,
  RequestWalletAddress: 0x2c76b973,
  ResponseWalletAddress: 0xd1735400,
  MintNewJettons: 0x00000015,
  ChangeMinterAdmin: 0x00000003,
  ChangeMinterContent: 0x00000004,
} as const;

export function storeNullableAddress(b: Builder, a: Address | null | undefined) {
  // Tolk `address?` = "internal or none" → encode null as addr_none (00)
  b.storeAddress(a ?? null);
  return b;
}


export function storeMaybeRef(b: ReturnType<typeof beginCell>, c: Cell | null | undefined) {
  if (c) {
    b.storeBit(1).storeRef(c);
  } else {
    b.storeBit(0);
  }
  return b;
}

/**
 * `RemainingBitsAndRefs` in Tolk is encoded as "whatever is left in the cell".
 * To create it from TypeScript, we append the slice of a cell to the message body.
 */
export function storeRemainder(b: ReturnType<typeof beginCell>, remainder: Cell) {
  const s = remainder.beginParse();
  b.storeSlice(s);
  return b;
}

export function emptyRemainderWithOneBit(): Cell {
  // The wallet contract currently asserts that remainingBitsCount() is non-zero
  // on AskToTransfer, so we keep a single 0-bit by default.
  return beginCell().storeBit(0).endCell();
}
