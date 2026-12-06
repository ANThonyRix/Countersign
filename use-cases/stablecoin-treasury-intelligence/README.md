# Stablecoin Treasury Intelligence (#51)

Countersign helps treasury and risk teams check whether USDC liquidity can cover redemptions. The demo combines Circle's reported reserves with a model portfolio and two independent paid USDC/USD quotes from Kraken and Coinbase. It runs on Ethereum Sepolia and Solana Devnet.

[Working demo](https://countersign.ink/confidential.html#treasury) · [Walkthrough video](https://countersign.ink/media/treasury-51.mp4) · [Setup and reproduction](../../examples/stablecoin-treasury.md)

The model covers a $1 million redemption at the observed price on both networks. A further 5% USDC price drop or a pause in protocol withdrawals leaves a shortfall. Each recorded run spent 0.02 test USDC on two quotes. The portfolio and stress conditions in the demo are modeled.

| Network | Signed result | Payment evidence |
|---|---|---|
| Ethereum Sepolia | [Report](../../examples/treasury-2026-12-03-9ad477ce.json) · [Verification](https://countersign.ink/api/memos/treasury-2026-12-03-9ad477ce/verify) | [Epoch 109 settlement](https://eth-sepolia.blockscout.com/tx/0x75fffbccd2cdb183e982c2598cd4dbb43c336d380d5493e5bb23b246a49e4df5) · [Delivery proofs](../../examples/treasury-transactions.json) |
| Solana Devnet | [Report](../../examples/treasury-2026-12-03-a85576d4.json) · [Verification](https://countersign.ink/api/memos/treasury-2026-12-03-a85576d4/verify) | [Kraken payment](https://explorer.solana.com/tx/2N2vLAMNCY49X7trLbtJTtqCz9TSoRZhUTqQdiFEUm4xGc8E2T2oKroAjaJRAULZe8jz4gGjmaC3zp8JWRwLqJtd?cluster=devnet) · [Coinbase payment](https://explorer.solana.com/tx/y5kdkpqFzifvkwedwjrhNn6di6zEKiJBmSrmGb2h1tFhxRvfidN6WETK8ibN7amaZjtYgpXYRxy2oyDUjJak6TA?cluster=devnet) |

From the repository root, run `npm install` and `npm run treasury -- example` for the no-wallet example. The guide covers funded testnet runs.
