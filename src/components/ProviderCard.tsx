export interface Provider {
  id: number;
  name: string;
  services: string[];
  quota: number;
  remaining: number;
  totalLeads: number;
  isActive: boolean;
  subscriptionStatus: string;
  page: number;
  pageCount: number;
  leads: { id: string; name: string; mobile: string; city: string; service: string; description: string; receivedAt: string }[];
}

export function ProviderCard({ provider: p, onPage }: { provider: Provider; onPage: (page: number) => void }) {
  return (
    <section className="card">
      <h2>{p.name} {!p.isActive && <span className="badge">inactive</span>}</h2>
      <div className="muted">{p.services.join(", ")} · subscription: {p.subscriptionStatus.replace("_", " ")}</div>
      <p>Monthly quota <b>{p.quota}</b> · Total received <b>{p.totalLeads}</b> · Remaining <b>{p.remaining}</b></p>
      {p.leads.length === 0 && <div className="muted">No leads to show.</div>}
      {p.leads.map((lead) => (
        <div key={lead.id} className="lead">
          <b>{lead.name}</b> <span className="badge">{lead.service}</span>
          <div>{lead.mobile} · {lead.city}</div>
          <div>{lead.description}</div>
          <div className="muted">{new Date(lead.receivedAt).toLocaleString()}</div>
        </div>
      ))}
      {(p.pageCount > 1 || p.page > 1) && (
        <div className="row">
          <button className="secondary" disabled={p.page <= 1} onClick={() => onPage(p.page - 1)}>Previous</button>
          <span className="muted">Page {p.page} of {p.pageCount}</span>
          <button className="secondary" disabled={p.page >= p.pageCount} onClick={() => onPage(p.page + 1)}>Next</button>
        </div>
      )}
    </section>
  );
}
