import { useEffect, useState, type FormEvent } from "react";
import { api, storeAccessToken, type ApiError } from "../api/client";
import { RoadmapPage } from "./RoadmapPage";
import type { JobPostingItem } from "../types/assessment";

interface Library {
  jobs: { id: string; title: string; company: string; url: string }[];
  roadmaps: { id: string; jobId: string; skill: string | null; title: string; company: string; summary: string }[];
}

function clearSession() {
  for (const key of Object.keys(sessionStorage)) {
    if (key.startsWith("careerradar:")) sessionStorage.removeItem(key);
  }
}

export function AccountPage() {
  const [account, setAccount] = useState(sessionStorage.getItem("careerradar:account"));
  const [register, setRegister] = useState(false);
  const [library, setLibrary] = useState<Library | null>(null);
  const [active, setActive] = useState<{ job: JobPostingItem; skill: string; roadmapId: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!account) return;
    let current = true;
    api<Library>(`/users/${account}/library`).then(result => {
      if (current) setLibrary(result);
    }).catch((err: ApiError) => {
      if (!current) return;
      if (err.status === 401) {
        clearSession();
        setAccount(null);
      }
      setError(err.message);
    });
    return () => { current = false; };
  }, [account, refresh]);

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await api<{ id: string; accessToken: string }>(register ? "/auth/register" : "/auth/login", {
        method: "POST", body: JSON.stringify({ email: String(form.get("email")).trim(), password: form.get("password") }),
      });
      if (result.id !== sessionStorage.getItem("careerradar:userId")) clearSession();
      storeAccessToken(result.accessToken);
      sessionStorage.setItem("careerradar:userId", result.id);
      sessionStorage.setItem("careerradar:account", result.id);
      setAccount(result.id);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  async function action(work: () => Promise<void>) {
    setError("");
    setBusy(true);
    try { await work(); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  if (active) {
    const back = () => { setActive(null); setRefresh(n => n + 1); };
    return <RoadmapPage libraryRoadmapId={active.roadmapId} jobs={[active.job]} jobId={active.job.id} skillName={active.skill} liveMode
      onBackHome={back} onBackToGaps={back} onNavigateStep={back} />;
  }
  return <main className="mx-auto max-w-3xl space-y-6 p-6 sm:p-12">
    <a href="/" className="underline">Plotos home</a>
    <h1 className="text-3xl font-semibold">{account ? "My workspace" : register ? "Create an account" : "Sign in"}</h1>
    {error && <p role="alert">{error}</p>}
    {!account ? <form onSubmit={authenticate} className="max-w-sm space-y-5">
      <label className="block">Email<input className="block w-full border rounded p-2" name="email" type="email" required autoComplete="email" maxLength={254} /></label>
      <label className="block">Password<input className="block w-full border rounded p-2" name="password" type="password" required minLength={10} maxLength={256}
        autoComplete={register ? "new-password" : "current-password"} /></label>
      {register && <p>Use at least 10 characters.</p>}
      <button disabled={busy} className="hardware-button">{register ? "Create account" : "Sign in"}</button>
      <button disabled={busy} className="block underline" type="button" onClick={() => { setRegister(!register); setError(""); }}>
        {register ? "Sign in to an existing account" : "Create an account"}</button>
    </form> : <>
      <div className="flex gap-6"><a href="/live" className="underline">Start an assessment</a>
        <button disabled={busy} onClick={() => void action(async () => {
          try { await api("/auth/logout", { method: "POST" }); }
          catch (err) { if ((err as ApiError).status !== 401) throw err; }
          clearSession(); window.location.replace("/");
        })}>Sign out</button></div>
      {!library ? error ? <button onClick={() => { setError(""); setRefresh(n => n + 1); }}>Retry</button> : <p role="status">Loading workspace…</p> : <>
        <section><h2 className="text-xl font-semibold">Saved jobs</h2>
          {!library.jobs.length && <p>Your bookmarked jobs will appear here.</p>}
          <ul>{library.jobs.map(job => <li key={job.id} className="flex justify-between gap-4 border-b py-3">
            <a className="underline" href={job.url} target="_blank" rel="noreferrer">{job.title} · {job.company}</a>
            <button disabled={busy} onClick={() => void action(async () => {
              await api(`/users/${account}/saved-jobs/${job.id}`, { method: "DELETE" });
              setLibrary({ ...library, jobs: library.jobs.filter(item => item.id !== job.id) });
            })}>Remove</button></li>)}</ul>
        </section>
        <section><h2 className="text-xl font-semibold">Saved roadmaps</h2>
          {!library.roadmaps.length && <p>Your saved learning plans will appear here.</p>}
          <ul>{library.roadmaps.map(plan => <li key={plan.id} className="border-b py-3">
            <strong>{plan.skill || plan.title}</strong> · {plan.company}<p>{plan.summary}</p>
            <button className="underline" disabled={busy} onClick={() => void action(async () => {
              const job = await api<JobPostingItem>(`/jobs/${plan.jobId}`);
              setActive({ job, skill: plan.skill || plan.title, roadmapId: plan.id });
            })}>Open roadmap</button></li>)}</ul>
        </section>
      </>}
    </>}
  </main>;
}
