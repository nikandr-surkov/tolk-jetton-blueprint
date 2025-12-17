import {
  Address,
  beginCell,
  Cell,
  Contract,
  ContractProvider,
  Sender,
  SendMode,
  contractAddress,
  toNano,
  TupleReader,
} from '@ton/core';
import { OP, emptyRemainderWithOneBit, storeMaybeRef, storeNullableAddress, storeRemainder } from './utils/messages';
import { JettonWallet } from './JettonWallet';

export type JettonMinterConfig = {
  totalSupply: bigint; // coins
  adminAddress: Address;
  content: Cell;
  jettonWalletCode: Cell;
};

export function jettonMinterConfigToCell(config: JettonMinterConfig): Cell {
  // MinterStorage {
  //   totalSupply: coins
  //   adminAddress: address
  //   content: cell
  //   jettonWalletCode: cell
  // }
  // In practice `cell` is stored as a reference.
  return beginCell()
    .storeCoins(config.totalSupply)
    .storeAddress(config.adminAddress)
    .storeRef(config.content)
    .storeRef(config.jettonWalletCode)
    .endCell();
}

export class JettonMinter implements Contract {
  constructor(
    readonly address: Address,
    readonly init?: { code: Cell; data: Cell },
  ) { }

  static createFromAddress(address: Address) {
    return new JettonMinter(address);
  }

  static createFromConfig(config: JettonMinterConfig, code: Cell, workchain = 0) {
    const data = jettonMinterConfigToCell(config);
    const init = { code, data };
    const address = contractAddress(workchain, init);
    return new JettonMinter(address, init);
  }

  async sendDeploy(provider: ContractProvider, via: Sender, value: bigint = toNano('0.1')) {
    await provider.internal(via, {
      value,
      sendMode: SendMode.PAY_GAS_SEPARATELY,
      body: beginCell().endCell(),
    });
  }

  /**
   * Mint jettons (admin-only).
   *
   * - `tonAmount` is forwarded by the minter to the (possibly auto-deployed) wallet.
   * - `value` should be >= tonAmount + some extra for fees.
   */
  async sendMint(
    provider: ContractProvider,
    via: Sender,
    args: {
      value?: bigint;
      queryId?: bigint;
      recipient: Address;
      jettonAmount: bigint;
      tonAmount?: bigint;
      sendExcessesTo?: Address | null;
      customPayload?: Cell | null; // not used in this implementation, kept for compatibility
      forwardTonAmount?: bigint;
      forwardPayload?: Cell;
    },
  ) {
    const queryId = args.queryId ?? 0n;
    const tonAmount = args.tonAmount ?? toNano('0.05');
    const value = args.value ?? (tonAmount + toNano('0.08'));
    const forwardTonAmount = args.forwardTonAmount ?? 0n;
    const forwardPayload = args.forwardPayload ?? emptyRemainderWithOneBit();

    // Build InternalTransferStep (transferInitiator is null for mint)
    const internalTransfer = beginCell()
      .storeUint(OP.InternalTransferStep, 32)
      .storeUint(queryId, 64)
      .storeCoins(args.jettonAmount);

    storeNullableAddress(internalTransfer, null); // transferInitiator = null → addr_none
    storeNullableAddress(internalTransfer, args.sendExcessesTo ?? null);

    internalTransfer.storeCoins(forwardTonAmount);
    storeRemainder(internalTransfer, forwardPayload);

    const internalTransferCell = internalTransfer.endCell();

    const body = beginCell()
      .storeUint(OP.MintNewJettons, 32)
      .storeUint(queryId, 64)
      .storeAddress(args.recipient)
      .storeCoins(tonAmount)
      .storeRef(internalTransferCell);

    await provider.internal(via, {
      value,
      sendMode: SendMode.PAY_GAS_SEPARATELY,
      body: body.endCell(),
    });
  }

  async sendChangeAdmin(
    provider: ContractProvider,
    via: Sender,
    args: { value?: bigint; queryId?: bigint; newAdmin: Address },
  ) {
    const body = beginCell()
      .storeUint(OP.ChangeMinterAdmin, 32)
      .storeUint(args.queryId ?? 0n, 64)
      .storeAddress(args.newAdmin)
      .endCell();

    await provider.internal(via, {
      value: args.value ?? toNano('0.05'),
      sendMode: SendMode.PAY_GAS_SEPARATELY,
      body,
    });
  }

  async sendChangeContent(
    provider: ContractProvider,
    via: Sender,
    args: { value?: bigint; queryId?: bigint; newContent: Cell },
  ) {
    const body = beginCell()
      .storeUint(OP.ChangeMinterContent, 32)
      .storeUint(args.queryId ?? 0n, 64)
      .storeRef(args.newContent)
      .endCell();

    await provider.internal(via, {
      value: args.value ?? toNano('0.05'),
      sendMode: SendMode.PAY_GAS_SEPARATELY,
      body,
    });
  }

  async getJettonData(provider: ContractProvider) {
    const res = await provider.get('get_jetton_data', []);
    const r = res.stack as TupleReader;

    return {
      totalSupply: r.readBigNumber(),
      mintable: r.readBoolean(),
      adminAddress: r.readAddress(),
      jettonContent: r.readCell(),
      jettonWalletCode: r.readCell(),
    };
  }

  async getWalletAddress(provider: ContractProvider, owner: Address): Promise<Address> {
    const res = await provider.get('get_wallet_address', [
      { type: 'slice', cell: beginCell().storeAddress(owner).endCell() },
    ]);
    return (res.stack as TupleReader).readAddress();
  }

  walletAddressOf(owner: Address, walletCode: Cell): Address {
    return JettonWallet.addressOf(owner, this.address, walletCode);
  }
}
