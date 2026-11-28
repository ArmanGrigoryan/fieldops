"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

const key = (id: string) => `fieldops:draft:${id}`;
/** Browser storage can be missing or blocked (private mode): every access is wrapped and the page works without it. */
function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

const subscribe = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};
/** True while the browser reports no connection. */
export const useOffline = () => useSyncExternalStore(subscribe, () => !navigator.onLine, () => false);

/** Shows a notice while the device is offline. The app does not work offline: it says so instead of pretending. */
export function OfflineBanner({ text }: { text: string }) {
  const offline = useOffline();
  if (!offline) return null;
  return <p className="rounded bg-yellow-100 p-2 text-sm font-semibold text-yellow-900" role="status" data-testid="offline-banner">{text}</p>;
}

/**
 * A note field whose text is kept on this device while it is being typed (the only offline feature, because it is the only one that can
 * be made reliable). The draft is cleared after the server confirmed the note; while offline the send is blocked and the draft stays.
 */
export function NoteDraft({ jobId, action, label, placeholder, submit, hint, offlineText }: {
  jobId: string;
  action: (fd: FormData) => void | Promise<void>;
  label: string;
  placeholder: string;
  submit: string;
  hint: string;
  offlineText: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const offline = useOffline();
  useEffect(() => {
    const sent = safe(() => sessionStorage.getItem(`${key(jobId)}:sent`), null);
    if (sent) {
      safe(() => sessionStorage.removeItem(`${key(jobId)}:sent`), null);
      if (new URLSearchParams(location.search).has("ok")) safe(() => localStorage.removeItem(key(jobId)), null);
    }
    const draft = safe(() => localStorage.getItem(key(jobId)), null);
    if (draft && ref.current && !ref.current.value) ref.current.value = draft;
  }, [jobId]);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!navigator.onLine) return e.preventDefault();
        safe(() => sessionStorage.setItem(`${key(jobId)}:sent`, "1"), null);
      }}
      className="grid gap-2"
    >
      <label className="label" htmlFor={`note-${jobId}`}>{label}</label>
      <textarea
        ref={ref}
        id={`note-${jobId}`}
        name="text"
        rows={3}
        className="field"
        placeholder={placeholder}
        minLength={2}
        maxLength={500}
        required
        data-testid="note-text"
        onInput={(e) => {
          const v = e.currentTarget.value;
          safe(() => (v ? localStorage.setItem(key(jobId), v) : localStorage.removeItem(key(jobId))), null);
        }}
      />
      <p className="text-xs text-muted">{hint}</p>
      {offline && <p className="text-sm font-semibold text-danger" role="alert">{offlineText}</p>}
      <button className="btn btn-ghost" disabled={offline} data-testid="note-submit">{submit}</button>
    </form>
  );
}
