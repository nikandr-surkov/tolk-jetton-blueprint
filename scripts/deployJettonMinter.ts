import { toNano } from '@ton/core';
import { compile, NetworkProvider } from '@ton/blueprint';
import { JettonMinter } from '../wrappers/JettonMinter';
import { buildJettonOffchainContent } from '../wrappers/utils/jettonContent';

/**
 * Deploys the Jetton Minter.
 *
 * Usage:
 *   npx blueprint run deployJettonMinter --testnet --tonconnect
 */
export async function run(provider: NetworkProvider) {
  const sender = provider.sender();
  if (!sender.address) {
    throw new Error('Sender address is not available. Are you using TonConnect or Mnemonic provider?');
  }

  const jettonWalletCode = await compile('JettonWallet');
  const minterCode = await compile('JettonMinter');

  const content = buildJettonOffchainContent('https://example.com/jetton.json');

  const minter = provider.open(
    JettonMinter.createFromConfig(
      {
        totalSupply: 0n,
        adminAddress: sender.address,
        content,
        jettonWalletCode,
      },
      minterCode,
    ),
  );

  await minter.sendDeploy(sender, toNano('0.15'));
  await provider.waitForDeploy(minter.address);

  console.log('JettonMinter deployed at:', minter.address.toString());
}
