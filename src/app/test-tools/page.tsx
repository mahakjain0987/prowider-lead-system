"use client";
import { useCallback, useState } from "react";
import { Overview, type OverviewData } from "@/components/Overview";

export default function TestTools() {
  const [token, setToken] = useState("");
  const [data, setData] = useState<OverviewData | null>(null);
  const [providerId, setProviderId] = useState(1);
  const [serviceId, setServiceId] = useState("");
  const [result, setResult] = useState<{ title: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const call = useCallback(async (path: string, body?: unknown) => {
    const response = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    return { ok: response.ok, status: response.status, json: await response.json() };
  }, [token]);

  async function refresh() {
    const response = await call("/api/admin/overview");
    setData(response.ok ? response.json : null);
    if (!response.ok) setResult({ title: `Error ${response.status}`, body: response.json.error.message });
    return response.ok;
  }

  async function run(title: string, path: string, body: unknown) {
    setBusy(true);
    try {
      const response = await call(path, body);
      setResult({ title: `${title}: HTTP ${response.status}`, body: JSON.stringify(response.json, null, 2) });
      await refresh();
    } catch {
      setResult({ title, body: "Could not reach the server" });
    } finally {
      setBusy(false);
    }
  }

  const button = (label: string, path: string, body: unknown) => (
    <button disabled={busy} onClick={() => run(label, path, body)}>{label}</button>
  );
  const generate = (count: number, label: string) =>
    button(label, "/api/admin/generate", { count, ...(serviceId && { serviceId: Number(serviceId) }) });
  const simulate = (scenario: string, label: string) =>
    button(label, "/api/admin/simulate", { providerId, scenario });

  if (!data) {
    return (
      <form className="card stack" onSubmit={async (e) => { e.preventDefault(); setResult(null); await refresh(); }}>
        <h1>Test tools</h1>
        <label>Admin token<input type="password" required value={token} onChange={(e) => setToken(e.target.value)} /></label>
        <button>Unlock</button>
        {result && <p className="error">{result.body}</p>}
      </form>
    );
  }

  return (
    <>
      <h1>Test tools</h1>
      <div className="card">
        <h2>Leads</h2>
        <div className="row">
          <select aria-label="Service for generated leads" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
            <option value="">Random service</option>
            {[1, 2, 3].map((id) => <option key={id} value={id}>Service {id}</option>)}
          </select>
          {generate(1, "Generate a test lead")}
          {generate(10, "Generate 10 at once")}
          {generate(20, "Generate 20 at once")}
        </div>
        <h2>Payments and webhooks</h2>
        <div className="row">
          <select aria-label="Provider" value={providerId} onChange={(e) => setProviderId(Number(e.target.value))}>
            {data.providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {simulate("success", "Successful payment")}
          {simulate("failure", "Failed payment")}
          {simulate("duplicate", "Duplicate webhooks")}
          {simulate("invalid_signature", "Invalid signature")}
        </div>
        <h2>Recovery</h2>
        <div className="row">
          {button(data.emailFailure ? "Email failure is ON (turn off)" : "Make emails fail", "/api/admin/providers",
            { emailFailure: !data.emailFailure })}
          {button("Retry pending allocations and notifications", "/api/admin/retry", {})}
          <button className="secondary" disabled={busy} onClick={() => refresh()}>Refresh</button>
          <button className="secondary" disabled={busy}
            onClick={() => window.confirm("Delete all leads and payments?") && run("Reset demo data", "/api/admin/reset", {})}>
            Reset demo data
          </button>
        </div>
      </div>
      {result && <div className="card"><h2>{result.title}</h2><pre>{result.body}</pre></div>}
      <Overview data={data} onToggle={(id, active) =>
        run(`${active ? "Activate" : "Deactivate"} provider ${id}`, "/api/admin/providers", { providerId: id, isActive: active })} />
    </>
  );
}
