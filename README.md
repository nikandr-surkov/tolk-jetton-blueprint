# Tolk Jetton (Minter + Wallet) — TON Blueprint Guide

This repo is a complete, working Jetton implementation on TON:
- **Jetton Minter** + **Jetton Wallet** written in **Tolk**
- **Blueprint** build/deploy scripts
- **Sandbox + Jest** tests: mint, burn, transfer, and revert-safety checks

Use it as a reference repo / guide for building Jettons in Tolk.

---

## Requirements

- **Node.js** (LTS recommended)
- **npm**
- A TON wallet that supports **TonConnect** (for testnet deploy/mint)

---

## Install

```bash
npm i
```

---

## Build (compile Tolk)

```bash
npx blueprint build --all
```

Blueprint compiles Tolk using the configs in:

* `wrappers/JettonMinter.compile.ts`
* `wrappers/JettonWallet.compile.ts`

They use the new Tolk compile format:

```ts
export const compile = {
  lang: 'tolk',
  entrypoint: 'contracts/....tolk',
  withStackComments: true,
  withSrcLineComments: true,
  experimentalOptions: '',
};
```

---

## Run tests (Sandbox + Jest)

You can run tests either way:

```bash
npm test
# or
npx blueprint test
```

**Note:** `blueprint test` runs `npm test` under the hood. This repo sets `"test": "jest"`, so both commands work.
Avoid setting `"test": "blueprint test"` in `package.json`, or it will recurse.

---

## Project structure

* `contracts/` — Tolk sources
  `jetton-minter-contract.tolk`, `jetton-wallet-contract.tolk`, `messages.tolk`, `storage.tolk`, etc.
* `wrappers/` — TypeScript wrappers + compile configs
  `JettonMinter.ts`, `JettonWallet.ts`, plus `*.compile.ts`
* `scripts/` — Blueprint scripts for deploy/mint
* `tests/` — Sandbox tests

---

## IMPORTANT gotchas (Tolk + wrappers)

### 1) `address?` encoding in Tolk

In Tolk, `address?` is **“internal address OR none”**.
So in TypeScript you must encode it like this:

```ts
builder.storeAddress(addrOrNull); // null = addr_none
```

Do **NOT** encode nullable addresses as `storeBit(1/0) + address`, or message decoding can break (e.g. `Cell underflow`).

This repo already implements a correct helper:

* `storeNullableAddress(...)` in `wrappers/utils/messages.ts`

### 2) `forwardPayload` must not be empty

Wallet `AskToTransfer` asserts `forwardPayload.remainingBitsCount()`.

So the wrapper uses a safe default payload:

* `emptyRemainderWithOneBit()` (a single `0` bit)

If you pass your own payload, ensure it’s not empty.

### 3) Workchain restrictions

* Transfers require recipient to be on **BASECHAIN (workchain 0)**
* `RequestWalletAddress` can return `null` for non-basechain owners

---

## Jetton metadata (TEP-64 offchain content)

The deploy script uses offchain content (prefix `0x01` + URL):

```ts
buildJettonOffchainContent('https://example.com/jetton.json');
```

Before deploying your own Jetton, replace the URL with a real hosted JSON.

### Example `jetton.json`

Host this somewhere public (GitHub Pages, Vercel, IPFS gateway, etc.):

```json
{
  "name": "My Tolk Jetton",
  "symbol": "TOLK",
  "description": "Jetton example deployed from a Tolk + Blueprint guide repo",
  "decimals": 9,
  "image": "https://example.com/logo.png"
}
```

---

## Deploy to Testnet (TonConnect)

### 1) Get testnet TON

Switch your wallet to **Testnet** and get testnet TON (from a faucet).

### 2) Deploy

Edit `scripts/deployJettonMinter.ts` and set your metadata URL:

```ts
const content = buildJettonOffchainContent('https://YOUR_DOMAIN/jetton.json');
```

Then deploy:

```bash
npx blueprint run deployJettonMinter --testnet --tonconnect
```

After confirming in your wallet, you’ll see:

```
JettonMinter deployed at: EQ....
```

> You might also see an explorer link using `kQ...`. `EQ...` and `kQ...` can represent the same address in different “user-friendly” formats.

---

## Mint on Testnet (admin only)

The **admin** is the wallet that deployed the minter.

```bash
npx blueprint run mintJettons --testnet --tonconnect <MINTER_ADDRESS> <RECIPIENT_ADDRESS> <JETTON_AMOUNT>
```

Example (9 decimals convention: `1_000_000_000` = 1.0 jetton):

```bash
npx blueprint run mintJettons --testnet --tonconnect \
  EQ...MINTER \
  EQ...RECIPIENT \
  1000000000
```

### Notes about TON values

Mint forwards `tonAmount` from the minter to the recipient wallet.
If `tonAmount` is too small, the wallet deployment/processing may fail.

Default script values are chosen to be safe:

* `tonAmount: 0.05 TON`
* `value: 0.25 TON` (covers the outer tx + fees)

---

## Transfer jettons (from a wallet)

Example wrapper usage:

```ts
await aliceWallet.sendTransfer(aliceSender, {
  value: toNano('0.25'),
  jettonAmount: 250n,
  to: bobAddress,
  sendExcessesTo: aliceAddress,
});
```

The recipient wallet is **auto-deployed** if it doesn’t exist yet.

---

## Burn jettons (from a wallet)

```ts
await wallet.sendBurn(ownerSender, {
  value: toNano('0.15'),
  jettonAmount: 200n,
  sendExcessesTo: ownerAddress,
});
```

Burn reduces both:

* wallet balance
* minter total supply

---

## Security / Publishing checklist (READ BEFORE GITHUB)

### 🚨 Do NOT commit TonConnect session files

If you ever ran TonConnect locally, you may have files like:

* `temp/testnet/tonconnect.json`

They can contain session keys / connection state.

Before publishing:

1. Delete it:

```bash
rm -rf temp
```

2. Add to `.gitignore`:

```gitignore
temp
.temp
.tonconnect
*.tonconnect*
```

If you already committed such a file, purge it from git history before pushing public.

---

## Common issues

### `npm i` dependency conflict (`ERESOLVE`)

Keep `@ton/core`, `@ton/ton`, and `@ton/blueprint` on compatible versions (this repo already pins a compatible set).

### `Cell underflow` during transfer/burn/mint

Almost always caused by:

* wrong encoding of `address?`, or
* incorrectly writing `RemainingBitsAndRefs` (payload remainder)

Use the helpers in `wrappers/utils/messages.ts`.

### Wallet has 0 balance after mint

Check:

* you minted from the **admin** wallet
* `tonAmount` is large enough (try `0.05`)
* wrapper uses `storeNullableAddress` for all `address?` fields

---

## Author
### Nikandr Surkov
- 🌐 Website: https://nikandr.com
- 📺 YouTube: https://www.youtube.com/@NikandrSurkov
- 📢 Telegram Channel: https://t.me/NikandrApps
- 📱 Telegram: https://t.me/nikandr_s
- 💻 GitHub: https://github.com/nikandr-surkov
- 🐦 Twitter: https://x.com/NikandrSurkov
- 💼 LinkedIn: https://www.linkedin.com/in/nikandr-surkov/
- ✍️ Medium: https://medium.com/@NikandrSurkov

---

Built with ❤️ for the TON developer community