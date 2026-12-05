# Stablecoin Treasury Intelligence (#51)

Countersign monitors whether a treasury can meet a USD redemption using its available USDC. It combines dated issuer reserve disclosures, two paid Telegraph USDC/USD observations, and the portfolio's own liquidity assumptions. Each live observation produces a signed JSON memo with the inputs, findings, signal hashes and receipt records.

[Video walkthrough](https://countersign.ink/confidential.html#treasury-video) · [Transaction evidence](treasury-transactions.json)

The included portfolio is illustrative. It has 980,000 USDC at the wallet, 200,000 USDC deployed in two protocol positions, and a USD 1 million redemption request. Only 50,000 USDC of the deployed positions is marked immediately withdrawable. The check shows which risks would change the decision: the redemption can be covered at a price near par, but fails under a 5% depeg or if the protocol withdrawals are unavailable.

## Recorded testnet run, December 3, 2026

The [signed report](treasury-2026-12-03-9ad477ce.json) used the lower of the paid [Kraken price, 0.999600 USD](https://devnode.telegraphprotocol.com/engine/v1/signal/0x07abd2a18c4f011ec21ff2b9cc33019bbd96a260bb1ea674d655e1f8176c144f) and [Coinbase price, 1.000000 USD](https://devnode.telegraphprotocol.com/engine/v1/signal/0x16b67f947b51b442a562780819149e40da4232707d7b1018b1a650070619ff4e). Both purchases together cost 0.02 test USDC in Sepolia escrow. The CLI independently rechecked the report digest, signature and both committed signals after the run.

Each December 3 purchase has a 0.01 test USDC receipt included in Telegraph epoch 109. The published protocol state root matches the successful `submitEpoch` transaction in Ethereum Sepolia block 12263559. The payer also made a separate pilot purchase in that batch. The two receipts below identify the 0.02 test USDC charged for this recorded run. [Sepolia epoch settlement](https://eth-sepolia.blockscout.com/tx/0x75fffbccd2cdb183e982c2598cd4dbb43c336d380d5493e5bb23b246a49e4df5) · [Telegraph block 109](https://devnode.telegraphprotocol.com/v1/blocks/109) · [Kraken receipt proof](https://devnode.telegraphprotocol.com/v1/blocks/109/deliveries/0x2b3e9354e981a4255aec2211c6877a7cce7310e0e5c2813e454125c6bf0c2a32) · [Coinbase receipt proof](https://devnode.telegraphprotocol.com/v1/blocks/109/deliveries/0x51c43890cdb189d53bdbf5a395543d6b8d5afb6b9d448d3365e7ecb12bbcad23)

| Scenario | Available USD | Shortfall against USD 1,000,000 | Result |
|---|---:|---:|---|
| Observed spot, declared withdrawals available | 1,029,588.00 | 0.00 | COVERED |
| Further 5% USDC price decline | 978,108.60 | 21,891.40 | REVIEW |
| All protocol withdrawals paused | 979,608.00 | 20,392.00 | REVIEW |

The snapshot purchase and disclosure data are real. The portfolio, redemption request and stress scenarios are illustrative.

## Reproduce

```sh
npm install
npm run treasury -- example
npm run treasury -- quote
```

`example` uses illustrative market prices and does not buy data or require a wallet. `quote` requests two free prices for the Telegraph checks. To buy fresh quotes and sign the report, use the [wallet and testnet escrow setup](../README.md#run-it-in-10-minutes) and run:

```sh
npm run treasury -- run
npm run cs -- verify examples/treasury-2026-12-03-9ad477ce.json
```

`run` buys at most two calls for 0.01 test USDC each, using Ethereum Sepolia escrow by default. It verifies the node records, receipts, request, payer and independent venue identities before using a price. Reports are written outside the public memos directory because a real portfolio may be confidential. An unavailable, stale or conflicting quote leaves a signed REVIEW report with its errors and an unsuccessful command exit.

To take two successive readings in the foreground, use:

```sh
npm run treasury -- watch --count 2 --interval-seconds 900
```

The monitor reloads the inputs each round and writes a new signed report. It is bounded to at most 12 rounds, uses the project's daily cap, and does not submit transfers or withdrawals. Run one paid monitor or test at a time with the same escrow and local spending ledger.

## Pay for quotes on Solana Devnet

Set `STARTUP_SOLANA_KEYPAIR_FILE` to a local JSON keypair funded with Circle Devnet test USDC, as in the [Startup example](startup-investment.md). Keep the existing Countersign signing key configured. Run:

```sh
npm run treasury -- quote --network solana
npm run treasury -- run --network solana
```

`watch` also accepts `--network solana`. The client uses Solana Devnet x402 exact and verifies a distinct finalized test-USDC transfer for each quote. The report records the Solana payer separately from the EIP-191 report signer. Verification with `npm run cs -- verify` checks the payment behind each signal. The reserve and portfolio calculations still run locally.

The [recorded Solana Devnet run](treasury-2026-12-03-a85576d4.json) bought two prices for 0.02 test USDC on December 3, 2026: 0.999500 from Kraken and 1.000000 from Coinbase. The signed report links each Telegraph signal to its own finalized transfer. [Kraken transfer](https://explorer.solana.com/tx/2N2vLAMNCY49X7trLbtJTtqCz9TSoRZhUTqQdiFEUm4xGc8E2T2oKroAjaJRAULZe8jz4gGjmaC3zp8JWRwLqJtd?cluster=devnet) · [Coinbase transfer](https://explorer.solana.com/tx/y5kdkpqFzifvkwedwjrhNn6di6zEKiJBmSrmGb2h1tFhxRvfidN6WETK8ibN7amaZjtYgpXYRxy2oyDUjJak6TA?cluster=devnet)

The same illustrative redemption was covered at spot (USD 1,029,485 available). The 5% depeg scenario left a USD 21,989.25 shortfall, and a protocol withdrawal freeze left a USD 20,490.00 shortfall.

## Source and policy

- [Issuer reserve evidence](treasury-usdc-reserves.json) transcribes two dated figures from Circle's October examination report, published November 25, 2026. It records both reserves and circulation. Net circulation change is the difference between those two snapshots, not gross redemptions. A report older than 45 days triggers REVIEW. Replace the file with a newer dated report using `--reserves` when available.
- The direct [issuer redemption terms](https://www.circle.com/legal/usdc-terms) describe different eligibility and redemption conditions. The model uses the secondary market price and declared withdrawable balances. It does not assume the operator can redeem directly with Circle or at par.
- Kraken and Coinbase data are purchased from separate Telegraph providers. The analysis uses the lower price when the committed quotes are at most 15 minutes old and within 50 basis points. It caps valuation at par and flags a verified deviation at or above 50 basis points. Quote freshness uses the node-committed signal timestamp and allows up to 60 seconds of clock skew.
- `--portfolio` accepts the same shape as the [example](treasury-portfolio.json), with USDC and USD balances as integer cents and a depeg haircut in basis points. Protocol balances and availability are operator inputs. The tool does not attest to custody, protocol exit liquidity, or the portfolio's eligibility for direct issuer redemption.

The existing [Arcium workspace](https://countersign.ink/confidential.html#demo) is a separate private SOL stress check. This USDC monitor runs in the CLI and does not send portfolio balances to Telegraph.
