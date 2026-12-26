export default function HomePage() {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-12">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-xl">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
          <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
          Phase 0 Scaffold Ready
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Krikbuzz Live</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">
          Mobile-first real-time cricket match centre. Live scoreboard, ball-by-ball replay,
          predictions, fan chat, and grounded AI coming online phase by phase.
        </p>
        <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-400">
          <span className="font-semibold text-slate-200">API Health target:</span>{' '}
          <code className="text-emerald-300">{apiUrl}/api/health</code>
        </div>
      </div>
    </main>
  );
}
