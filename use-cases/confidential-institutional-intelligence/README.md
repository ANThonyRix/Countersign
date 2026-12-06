# Confidential Institutional Intelligence

Countersign helps fund operators assess redemption liquidity while keeping portfolio amounts encrypted during calculation. The Solana Devnet demo uses Arcium to apply a 20% SOL price stress. The resulting COVERED and REVIEW decisions are tied to verifiable execution records.

[Working demo](https://countersign.ink/confidential.html#demo) · [Walkthrough video](https://countersign.ink/media/confidential-devnet.mp4) · [Reproduction guide](../../examples/confidential-liquidity.md)

| Recorded result | Signed report | Finalized callback |
|---|---|---|
| COVERED | [Signed JSON](../../examples/confidential-0d3082ff70bb98b8d897d765b3323f4b.json) | [Solana Explorer](https://explorer.solana.com/tx/4TFGrcUR2jgjSxmh6Jteg8kjkgd8aaJXNeM1vivHu1KVhMCs5MmRSi42kjEXL3FPt3VdmMPRpm3XhoEzVg67eb1w?cluster=devnet) |
| REVIEW, 67.26 USDC shortfall | [Signed JSON](../../examples/confidential-d94527345a929bc987e6a96bf419bb80.json) | [Solana Explorer](https://explorer.solana.com/tx/4LP2bSbLh1ik1Q2DozkqnU4dF8ueZYLbCjPqizYYb68ejsoXsBNSFxo4cPGtm8V5BqKoXuzW8xzPbJiJLdu8KMEE?cluster=devnet) |

Both runs reused the same two SOL/USD quotes, purchased from independent sources for 0.02 test USDC total. [Signed market data](../../examples/confidential-market-2026-11-25-69dc7da8.json).
