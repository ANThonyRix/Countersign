# Solana Supplier Escrow

Countersign connects signed shipment decisions to supplier payment on Solana Devnet. Two HOLD scenarios kept funds in escrow. A separate reviewed case released 1 test USDC exactly once. Repeating the release request returned the original transaction.

[Working demo](https://countersign.ink/procurement.html#solana) · [Walkthrough video](https://countersign.ink/media/solana-devnet-live.mp4) · [Reproduction guide](../../examples/solana-settlement.md)

- [Signed release memo](https://countersign.ink/api/memos/commodities-2026-11-24-devnet-release) and [memo verification](https://countersign.ink/api/memos/commodities-2026-11-24-devnet-release/verify).
- [Recorded settlement proof](../../examples/solana-devnet/settlement-proof.json).
- [Devnet deposit](https://explorer.solana.com/tx/5T5qVYeNUCzG2ok3NgxM7bNh287Jpihj54hecPARpRHp7oCLA87UNCMo5FjN9NQR5y4wShxivmMAgCTfF2DxRWv8?cluster=devnet) and [finalized release](https://explorer.solana.com/tx/22u5PeXVBWJm13mNoS9ksXYDnR72PT7KDFfx2aubVQLWDt5wuWgdbUAGvHcfyvg53nE3B4Z8NvUJo5XMf2bzHfzy?cluster=devnet).

The settlement run uses Telegraph intelligence already purchased on Ethereum Sepolia. The guide provides test-wallet setup and the steps for a fresh Devnet run.
