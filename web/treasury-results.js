for (const link of document.querySelectorAll("[data-treasury-verify]")) {
  const status = document.getElementById(link.getAttribute("aria-describedby"));
  link.addEventListener("click", async (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !status) return;
    event.preventDefault();
    if (link.getAttribute("aria-busy") === "true") return;
    link.setAttribute("aria-busy", "true");
    status.removeAttribute("data-state");
    status.textContent = "Checking the report signature and both market signals…";
    try {
      const response = await fetch(link.href, { signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error("Verification endpoint unavailable.");
      const result = await response.json();
      const verified = result.ok === true && result.signature?.digestMatches === true &&
        result.signature?.signerMatches === true && result.signals?.length === 2;
      status.dataset.state = verified ? "ok" : "error";
      status.textContent = verified
        ? link.dataset.chains === "solana"
          ? "Verified signature, 2 signals and 2 finalized payments."
          : "Verified signature and 2 Telegraph signals."
        : "The report could not be verified. Check the signed JSON and retry.";
    } catch {
      status.dataset.state = "error";
      status.textContent = "Verification is temporarily unavailable. Try again.";
    } finally {
      link.removeAttribute("aria-busy");
    }
  });
}
