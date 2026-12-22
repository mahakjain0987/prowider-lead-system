export interface OverviewData {
  providers: { id: number; name: string; quota: number; used: number; totalLeads: number; isActive: boolean; subscriptionStatus: string }[];
  pendingLeads: { total: number; items: { id: string; serviceId: number; reason: string }[] };
  unsentNotifications: { total: number; items: { id: string; leadId: string; providerId: number; status: string; attempts: number; lastError: string | null }[] };
  paymentEvents: { eventId: string; providerId: number; type: string; outcome: string; receivedAt: string }[];
  emailFailure: boolean;
}

function Table({ head, rows }: { head: string[]; rows: (string | number | React.ReactNode)[][] }) {
  if (!rows.length) return <p className="muted">Nothing here.</p>;
  return (
    <div className="scroll">
      <table>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Overview({ data, onToggle }: { data: OverviewData; onToggle: (id: number, active: boolean) => void }) {
  return (
    <>
      <div className="card">
        <h2>Provider quotas</h2>
        <Table head={["Provider", "Used", "Remaining", "Total leads", "Subscription", "Status"]}
          rows={data.providers.map((p) => [p.name, `${p.used} / ${p.quota}`, p.quota - p.used, p.totalLeads, p.subscriptionStatus,
            <button key="t" className="secondary" onClick={() => onToggle(p.id, !p.isActive)}>
              {p.isActive ? "Active (deactivate)" : "Inactive (activate)"}
            </button>])} />
      </div>
      <div className="card">
        <h2>Pending allocations ({data.pendingLeads.total})</h2>
        <Table head={["Lead", "Service", "Reason"]}
          rows={data.pendingLeads.items.map((l) => [l.id, `Service ${l.serviceId}`, l.reason])} />
      </div>
      <div className="card">
        <h2>Unsent notifications ({data.unsentNotifications.total})</h2>
        <Table head={["Lead", "Provider", "Status", "Attempts", "Last error"]}
          rows={data.unsentNotifications.items.map((n) => [n.leadId, n.providerId, n.status, n.attempts, n.lastError ?? ""])} />
      </div>
      <div className="card">
        <h2>Payment event history</h2>
        <Table head={["Received", "Provider", "Type", "Outcome", "Event id"]}
          rows={data.paymentEvents.map((e) => [new Date(e.receivedAt).toLocaleTimeString(), e.providerId, e.type, e.outcome, e.eventId])} />
      </div>
    </>
  );
}
