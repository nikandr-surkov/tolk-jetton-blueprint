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

export type JettonWalletConfig = {
  jettonBalance: bigint; // coins
  ownerAddress: Address;
  minterAddress: Address;
};

export function jettonWalletConfigToCell(config: JettonWalletConfig): Cell {
  // WalletStorage {
  //   jettonBalance: coins
  //   ownerAddress: address
  //   minterAddress: address
  // }
  return beginCell()
    .storeCoins(config.jettonBalance)
    .storeAddress(config.ownerAddress)
    .storeAddress(config.minterAddress)
    .endCell();
}

export class JettonWallet implements Contract {
  constructor(
    readonly address: Address,
    readonly init?: { code: Cell; data: Cell },
  ) {}

  static createFromAddress(address: Address) {
    return new JettonWallet(address);
  }

  static createFromConfig(config: JettonWalletConfig, code: Cell, workchain = 0) {
    const data = jettonWalletConfigToCell(config);
    const init = { code, data };
    const address = contractAddress(workchain, init);
    return new JettonWallet(address, init);
  }

  /**
   * Computes the wallet address exactly like the on-chain `calcAddressOfJettonWallet`.
   */
  static addressOf(owner: Address, minter: Address, walletCode: Cell, workchain = 0): Address {
    const data = jettonWalletConfigToCell({ jettonBalance: 0n, ownerAddress: owner, minterAddress: minter });
    return contractAddress(workchain, { code: walletCode, data });
  }

  async sendDeploy(provider: ContractProvider, via: Sender, value: bigint = toNano('0.05')) {
    await provider.internal(via, {
      value,
      sendMode: SendMode.PAY_GAS_SEPARATELY,
      body: beginCell().endCell(),
    });
  }

  async sendTransfer(
    provider: ContractProvider,
    via: Sender,
    args: {
      value?: bigint;
      queryId?: bigint;
      jettonAmount: bigint;
      to: Address;
      sendExcessesTo?: Address | null;
      customPayload?: Cell | null;
      forwardTonAmount?: bigint;
      forwardPayload?: Cell; // remainder bits+refs
    },
  ) {
    const value = args.value ?? toNano('0.1');
    const queryId = args.queryId ?? 0n;
    const forwardTonAmount = args.forwardTonAmount ?? 0n;
    const forwardPayload = args.forwardPayload ?? emptyRemainderWithOneBit();

    const body = beginCell()
      .storeUint(OP.AskToTransfer, 32)
      .storeUint(queryId, 64)
      .storeCoins(args.jettonAmount)
      .storeAddress(args.to);

    storeNullableAddress(body, args.sendExcessesTo ?? null);
    storeMaybeRef(body, args.customPayload ?? null);

    body.storeCoins(forwardTonAmount);
    storeRemainder(body, forwardPayload);

    await provider.internal(via, {
      value,
      sendMode: SendMode.PAY_GAS_SEPARATELY,
      body: body.endCell(),
    });
  }

  async sendBurn(
    provider: ContractProvider,
    via: Sender,
    args: {
      value?: bigint;
      queryId?: bigint;
      jettonAmount: bigint;
      sendExcessesTo?: Address | null;
      customPayload?: Cell | null;
    },
  ) {
    const value = args.value ?? toNano('0.08');
    const queryId = args.queryId ?? 0n;

    const body = beginCell()
      .storeUint(OP.AskToBurn, 32)
      .storeUint(queryId, 64)
      .storeCoins(args.jettonAmount);

    storeNullableAddress(body, args.sendExcessesTo ?? null);
    storeMaybeRef(body, args.customPayload ?? null);

    await provider.internal(via, {
      value,
      sendMode: SendMode.PAY_GAS_SEPARATELY,
      body: body.endCell(),
    });
  }

  async getWalletData(provider: ContractProvider) {
    const res = await provider.get('get_wallet_data', []);
    const r = res.stack as TupleReader;

    return {
      jettonBalance: r.readBigNumber(), // bigint
      ownerAddress: r.readAddress(),
      minterAddress: r.readAddress(),
      jettonWalletCode: r.readCell(),
    };
  }
}
