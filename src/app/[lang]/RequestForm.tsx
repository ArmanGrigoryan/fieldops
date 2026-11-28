"use client";

import { useActionState } from "react";
import { requestAction, type RequestState } from "./actions";

type Dict = Record<string, string> & { errors: Record<string, string> };

export function RequestForm({ lang, d, zones }: { lang: string; d: Dict; zones: { id: string; label: string }[] }) {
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
        <legend className="px-1 font-bold">{d.route}</legend>
        <div><label className="label" htmlFor="pickup">{d.pickup}</label><input id="pickup" name="pickup" className="field" required minLength={5} maxLength={120} /></div>
        <div><label className="label" htmlFor="drop">{d.drop}</label><input id="drop" name="drop" className="field" required minLength={5} maxLength={120} /></div>
        <div><label className="label" htmlFor="zone">{d.zone}</label><select id="zone" name="zone" className="field">{zones.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}</select><p className="mt-1 text-xs text-muted">{d.fee}</p></div>
        <div><label className="label" htmlFor="note">{d.note}</label><input id="note" name="note" className="field" maxLength={200} /></div>
      </fieldset>
      {msg && <p className="err" role="alert" data-testid="request-error">{msg}</p>}
      <p className="text-sm text-muted">{d.demoNote}</p>
      <button className="btn w-fit" disabled={pending} data-testid="request-submit">{pending ? d.submitting : d.submit}</button>
    </form>
  );
}
