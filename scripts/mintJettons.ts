import { Address, toNano } from '@ton/core';
import { compile, NetworkProvider } from '@ton/blueprint';
import { JettonMinter } from '../wrappers/JettonMinter';

/**
 * Mint jettons from the minter admin wallet.
 *
 * Usage:
 *   npx blueprint run mintJettons --testnet --tonconnect <MINTER_ADDRESS> <RECIPIENT_ADDRESS> <JETTON_AMOUNT>
 */
export async function run(provider: NetworkProvider, args: string[]) {
  const [minterAddressRaw, recipientRaw, jettonAmountRaw] = args;
  if (!minterAddressRaw || !recipientRaw || !jettonAmountRaw) {
    throw new Error('Args: <MINTER_ADDRESS> <RECIPIENT_ADDRESS> <JETTON_AMOUNT>');
  }

  const minterAddress = Address.parse(minterAddressRaw);
  const recipient = Address.parse(recipientRaw);
  const jettonAmount = BigInt(jettonAmountRaw);

  // Only needed for address calculations in wrapper / scripts
  await compile('JettonWallet');

  const minter = provider.open(JettonMinter.createFromAddress(minterAddress));

  await minter.sendMint(provider.sender(), {
    value: toNano('0.25'),
    recipient,
    jettonAmount,
    tonAmount: toNano('0.05'),
    sendExcessesTo: provider.sender().address ?? null,
  });

  await provider.waitForLastTransaction();
  console.log('Mint sent');
}
