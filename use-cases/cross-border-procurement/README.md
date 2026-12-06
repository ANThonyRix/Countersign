# Cross-Border Procurement

Countersign helps buyers review supplier and shipment evidence before releasing payment. This demo uses an Alibaba.com sourcing scenario. It compares the order's container and delivery deadline with the terminal record and produces a signed report the buyer or an escrow system can verify.

[Working demo](https://countersign.ink/procurement.html) · [Walkthrough video](https://countersign.ink/media/procurement-live.mp4) · [Reproduction guide](../../examples/procurement-live.md) · [Cross-border sourcing case](../../examples/cross-border-sourcing.md)

Two Ethereum Sepolia runs bought 17 Telegraph checks for 0.17 test USDC. A mismatched container held the payment. A matching container passed the shipment check and payment stayed on hold pending authenticated originals and supplier registry evidence.

- [Container mismatch report](../../examples/commodities-2026-11-23-3435f1fa.json) and [matching container report](../../examples/commodities-2026-11-24-8712c156.json).
- Takar independently verified a Countersign HOLD and used it in a REVIEW round for MEGASTAR. The Finlandia verification independently confirmed a deal-specific HOLD after the deal had auto-released. [MEGASTAR REVIEW receipt](https://takar-telegraph.vercel.app/receipts/trade-assurance/deal-2-2026-11-29T02-32-47-801Z.json) · [Finlandia verification](https://github.com/PugarHuda/takar/blob/main/receipts/countersign/verify-finlandia-v6-2.json).
- Praman independently verified two signed memos for its #12 procurement workflow. Both dry runs blocked payment. [Praman verification and decisions](https://github.com/VishAlgoDev/praman-desk/blob/main/evidence/countersign-demo-po-011w-receipts.json).
