"use client";

import { useActionState } from "react";
import { requestAction, type RequestState } from "./actions";

type Dict = Record<string, string> & { errors: Record<string, string> };

export function RequestForm({ lang, d, services }: { lang: string; d: Dict; services: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState<RequestState, FormData>(requestAction.bind(null, lang), null);
  const msg = state?.error ? (d.errors[state.error] ?? d.errors.generic) : null;
  return (
    <form action={action} className="grid gap-6">
      <fieldset className="card grid gap-4 md:grid-cols-2">
        <legend className="px-1 font-bold">{d.you}</legend>
        <div><label className="label" htmlFor="name">{d.name}</label><input id="name" name="name" autoComplete="name" className="field" required minLength={2} maxLength={60} /></div>
        <div><label className="label" htmlFor="email">{d.email}</label><input id="email" name="email" type="email" autoComplete="email" className="field" required maxLength={120} /></div>
      </fieldset>
      <fieldset className="card grid gap-4">
        <legend className="px-1 font-bold">{d.job}</legend>
        <div><label className="label" htmlFor="service">{d.service}</label><select id="service" name="service" className="field">{services.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></div>
        <div><label className="label" htmlFor="address">{d.address}</label><input id="address" name="address" autoComplete="street-address" className="field" required minLength={5} maxLength={140} /></div>
        <div><label className="label" htmlFor="description">{d.description}</label><textarea id="description" name="description" className="field" rows={4} required minLength={10} maxLength={600} /></div>
      </fieldset>
      {msg && <p className="err" role="alert" data-testid="request-error">{msg}</p>}
      <p className="text-sm text-muted">{d.privacyNote} {d.demoNote}</p>
      <button className="btn w-fit" disabled={pending} data-testid="request-submit">{pending ? d.submitting : d.submit}</button>
    </form>
  );
}
