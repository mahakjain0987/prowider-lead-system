"use client";
import { useState } from "react";
import { ProviderCard, type Provider } from "@/components/ProviderCard";
import { usePolling } from "@/components/usePolling";

const FIRST_PAGES = Array<number>(8).fill(1);

export default function Dashboard() {
  const [search, setSearch] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [pages, setPages] = useState(FIRST_PAGES);
  const query = new URLSearchParams({ search, pages: pages.join(","), ...(serviceId && { serviceId }) });
  const { data, error } = usePolling<{ providers: Provider[] }>(`/api/dashboard?${query}`, 2000);

  return (
    <>
      <h1>Provider dashboard</h1>
      <div className="row">
        <input aria-label="Search leads" placeholder="Search name, mobile, city, description" value={search}
          maxLength={80} size={40} onChange={(e) => { setSearch(e.target.value); setPages(FIRST_PAGES); }} />
        <select aria-label="Filter by service" value={serviceId}
          onChange={(e) => { setServiceId(e.target.value); setPages(FIRST_PAGES); }}>
          <option value="">All services</option>
          {[1, 2, 3].map((id) => <option key={id} value={id}>Service {id}</option>)}
        </select>
        <span className="muted">Updates automatically every 2 seconds</span>
      </div>
      {error && <p className="error">{error}</p>}
      {!data && !error && <p>Loading...</p>}
      <div className="grid">
        {data?.providers.map((p, i) => (
          <ProviderCard key={p.id} provider={p} onPage={(page) => setPages(pages.map((v, j) => (j === i ? page : v)))} />
        ))}
      </div>
    </>
  );
}
