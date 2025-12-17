import '@ton/test-utils';
import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { Address, toNano } from '@ton/core';
import { compile } from '@ton/blueprint';
import { JettonMinter } from '../wrappers/JettonMinter';
import { JettonWallet } from '../wrappers/JettonWallet';
import { buildJettonOffchainContent } from '../wrappers/utils/jettonContent';

describe('Tolk Jetton (Minter + Wallet)', () => {
  let blockchain: Blockchain;
  let deployer: SandboxContract<TreasuryContract>;
  let alice: SandboxContract<TreasuryContract>;
  let bob: SandboxContract<TreasuryContract>;

  let minter: SandboxContract<JettonMinter>;
  let walletCode: any;

  async function openWallet(owner: Address) {
    const walletAddress = await minter.getWalletAddress(owner);
    return blockchain.openContract(JettonWallet.createFromAddress(walletAddress));
  }

  beforeEach(async () => {
    blockchain = await Blockchain.create();
    deployer = await blockchain.treasury('deployer');
    alice = await blockchain.treasury('alice');
    bob = await blockchain.treasury('bob');

    // Compile once per test to ensure we always use the current contract code.
    walletCode = await compile('JettonWallet');
    const minterCode = await compile('JettonMinter');

    const content = buildJettonOffchainContent('https://example.com/jetton.json');

    minter = blockchain.openContract(
      JettonMinter.createFromConfig(
        {
          totalSupply: 0n,
          adminAddress: deployer.address,
          content,
          jettonWalletCode: walletCode,
        },
        minterCode,
      ),
    );

    const deployRes = await minter.sendDeploy(deployer.getSender(), toNano('0.2'));
    expect(deployRes.transactions).toHaveTransaction({
      from: deployer.address,
      to: minter.address,
      deploy: true,
      success: true,
    });
  });

  it('mints jettons to a new wallet', async () => {
    const mintAmount = 1000n;

    await minter.sendMint(deployer.getSender(), {
      value: toNano('0.3'),
      recipient: alice.address,
      jettonAmount: mintAmount,
      tonAmount: toNano('0.05'),
      sendExcessesTo: deployer.address,
    });

    const data = await minter.getJettonData();
    expect(data.totalSupply).toEqual(mintAmount);

    const wallet = await openWallet(alice.address);
    const wdata = await wallet.getWalletData();

    expect(wdata.jettonBalance).toEqual(mintAmount);
    expect(wdata.ownerAddress.equals(alice.address)).toBe(true);
    expect(wdata.minterAddress.equals(minter.address)).toBe(true);
  });

  it('burn decreases total supply', async () => {
    const mintAmount = 500n;

    await minter.sendMint(deployer.getSender(), {
      value: toNano('0.3'),
      recipient: alice.address,
      jettonAmount: mintAmount,
      tonAmount: toNano('0.05'),
      sendExcessesTo: deployer.address,
    });

    const wallet = await openWallet(alice.address);

    const burnAmount = 200n;
    await wallet.sendBurn(alice.getSender(), {
      value: toNano('0.15'),
      jettonAmount: burnAmount,
      sendExcessesTo: alice.address,
    });

    const dataAfter = await minter.getJettonData();
    expect(dataAfter.totalSupply).toEqual(mintAmount - burnAmount);

    const wdataAfter = await wallet.getWalletData();
    expect(wdataAfter.jettonBalance).toEqual(mintAmount - burnAmount);
  });

  it('transfers jettons (Alice -> Bob) and auto-deploys Bob wallet', async () => {
    const mintAmount = 1000n;

    await minter.sendMint(deployer.getSender(), {
      value: toNano('0.3'),
      recipient: alice.address,
      jettonAmount: mintAmount,
      tonAmount: toNano('0.05'),
      sendExcessesTo: deployer.address,
    });

    const aliceWallet = await openWallet(alice.address);

    const transferAmount = 250n;
    await aliceWallet.sendTransfer(alice.getSender(), {
      value: toNano('0.25'),
      jettonAmount: transferAmount,
      to: bob.address,
      sendExcessesTo: alice.address,
      // Wrapper defaults:
      // - forwardTonAmount = 0
      // - forwardPayload = 1-bit remainder (non-empty, required by wallet)
    });

    const bobWallet = await openWallet(bob.address);
    const bobData = await bobWallet.getWalletData();
    expect(bobData.jettonBalance).toEqual(transferAmount);

    const aliceData = await aliceWallet.getWalletData();
    expect(aliceData.jettonBalance).toEqual(mintAmount - transferAmount);
  });

  it('rejects transfer to non-basechain recipient and keeps sender balance unchanged', async () => {
    const mintAmount = 1000n;

    await minter.sendMint(deployer.getSender(), {
      value: toNano('0.3'),
      recipient: alice.address,
      jettonAmount: mintAmount,
      tonAmount: toNano('0.05'),
      sendExcessesTo: deployer.address,
    });

    const aliceWallet = await openWallet(alice.address);

    // Non-basechain (workchain != 0) should be rejected by the wallet contract.
    const fakeRecipient = new Address(-1, Buffer.alloc(32, 1));

    const before = await aliceWallet.getWalletData();
    expect(before.jettonBalance).toEqual(mintAmount);

    const res = await aliceWallet.sendTransfer(alice.getSender(), {
      value: toNano('0.25'),
      jettonAmount: 123n,
      to: fakeRecipient,
      sendExcessesTo: alice.address,
    });

    // The wallet throws, so the transaction is not successful.
    expect(res.transactions).toHaveTransaction({
      from: alice.address,
      to: aliceWallet.address,
      success: false,
    });

    // Because the wallet transaction reverted, storage should remain unchanged.
    const after = await aliceWallet.getWalletData();
    expect(after.jettonBalance).toEqual(mintAmount);
  });

});
