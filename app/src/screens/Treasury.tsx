import { useState } from "react";
import fleet from "../../../docs/review/fleet.json";
import order from "../../../examples/invoice-allocation/order.json";
import { treasury } from "../../../sdk/review/treasury";
import { shortId } from "../lib/format";
import { REPO_URL } from "../lib/constants";
import { Logo } from "../ui/Logo";
import { Tx } from "../ui/parts";

// Illustrate only the invoice-key check. The separate database example
// verifies the full signed transactions and arbitrates competing writers.
function InvoiceExample() {
  const [credit, setCredit] = useState({ allocated: false, message: "Illustration only. No funds move." });
  function tryInvoice(id: number) {
    setCredit((previous) => {
      if (id !== order.invoice)
        return { ...previous, message: "Hold. This invoice has no reservation for that credit." };
      return {
        allocated: true,
        message: previous.allocated
          ? "Already allocated. The credit is counted once."
          : "Allocated to INV-" + id + ". Payment still needs a separate receipt.",
      };
    });
  }
  const invoice = order.invoice;
  return (
    <section className="allocation">
      <div>
        <div className="kicker">Separate example · Local model</div>
        <h2>One credit, one invoice</h2>
        <p>
          The treasury reserved this {order.credit} BILL credit for INV-{invoice} before funding in this
          model. The swap signature alone identifies no invoice or vendor.
        </p>
        <p>
          <a href={REPO_URL + "/blob/main/docs/review/invoice-relay.md#invoice-202"}>
            Recorded funding and separate payment ↗
          </a>
        </p>
      </div>
      <div>
        <b>Which invoice can claim this credit?</b>
        <div className="row">
          {[invoice + 1, invoice].map((id) => (
            <button className="btn ink" key={id} onClick={() => tryInvoice(id)}>
              INV-{id}
            </button>
          ))}
        </div>
        <p role="status">
          {credit.message} <strong>Credits allocated · {Number(credit.allocated)}</strong>
        </p>
      </div>
    </section>
  );
}

export function Treasury() {
  const [model] = useState(() => treasury(fleet));
  const [updated, apply] = useState(false);
  const rows = model?.rows(updated);
  const count = rows?.filter((r) => r.decision === "owner-review").length;
  return (
    <main className="review fleet treasury">
      <header>
        <Logo />
        <a href="#/fleet/fresh">← Fleet replay</a>
      </header>
      <p className="kicker">Optional · Local model · No wallet</p>
      <h1>Which orders need review?</h1>
      <p>Six synthetic orders each select one pool. The recorded Fleet approval selected only pool 1.</p>
      {!rows ? (
        <p role="alert">Hold. Fleet evidence unavailable.</p>
      ) : (
        <>
          <section className="queue">
            <div className="queue-actions">
              <h2 role="status">
                {count} of {rows.length} need review
              </h2>
              <button className="btn gold" onClick={() => apply(!updated)}>
                {updated ? "Reset" : "Apply shared update"}
              </button>
            </div>
            <table aria-label="Synthetic orders by selected pool">
              <thead>
                <tr>
                  <th>Pool</th>
                  <th>Code</th>
                  <th>Decision</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={row.pool}>
                    <th scope="row" title={row.pool}>
                      {row.control ? "Direct" : "Pool " + (i + 1)} <small>{shortId(row.pool)}</small>
                    </th>
                    <td>H1 → {row.changed ? "H2" : "H1"}</td>
                    <td>
                      <span className={row.decision}>{row.decision}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Matching pins or a better price never authorize execution. Review changed code with the owner.
              Signing again does not revoke an earlier approval.
            </p>
          </section>
          <div className="queue-links">
            <b>Recorded Testnet receipts</b>
            <Tx hash={fleet.stale.receipt.hash} label="Pool 1 · #4204 ↗" />
            <Tx hash={fleet.unchanged.receipt.hash} label="Direct control ↗" />
            <Tx hash={fleet.fresh.receipt.hash} label="Fresh approval ↗" />
          </div>
        </>
      )}
      <InvoiceExample />
    </main>
  );
}
