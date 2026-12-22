"use client";
import { useState } from "react";

const EMPTY = { name: "", mobile: "", city: "", serviceId: "", description: "" };
type FieldError = { field: string; message: string };

export default function RequestService() {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const bind = (key: keyof typeof EMPTY) => ({
    name: key,
    required: true,
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setForm({ ...form, [key]: e.target.value }),
  });
  const errorFor = (field: string) =>
    errors.filter((e) => e.field === field).map((e) => <span key={e.message} className="error">{e.message}</span>);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setErrors([]);
    setMessage(null);
    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...form, serviceId: Number(form.serviceId) }),
      });
      const body = await response.json();
      if (response.ok) {
        setForm(EMPTY);
        setMessage({ ok: true, text: `Thank you. Your enquiry #${body.leadId} has been received.` });
      } else {
        setErrors(body.error.details ?? []);
        setMessage({ ok: false, text: body.error.message });
      }
    } catch {
      setMessage({ ok: false, text: "Could not reach the server. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h1>Request a service</h1>
      <form className="stack" onSubmit={submit}>
        <label>Customer name<input {...bind("name")} maxLength={80} autoComplete="name" />{errorFor("name")}</label>
        <label>Mobile number<input {...bind("mobile")} type="tel" maxLength={20} placeholder="10-digit number" />{errorFor("mobile")}</label>
        <label>City<input {...bind("city")} maxLength={60} />{errorFor("city")}</label>
        <label>Service type
          <select {...bind("serviceId")}>
            <option value="" disabled>Select a service</option>
            {[1, 2, 3].map((id) => <option key={id} value={id}>Service {id}</option>)}
          </select>
          {errorFor("serviceId")}
        </label>
        <label>Description of the requirement<textarea {...bind("description")} rows={4} maxLength={1000} />{errorFor("description")}</label>
        <button disabled={busy}>{busy ? "Submitting..." : "Submit enquiry"}</button>
        {message && <p role="status" className={message.ok ? "success" : "error"}>{message.text}</p>}
      </form>
    </div>
  );
}
