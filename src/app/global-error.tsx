"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 flex items-center justify-center p-6 font-sans text-slate-900">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <h1 className="text-lg font-bold text-slate-900">Application Error</h1>
          <p className="text-sm text-slate-600">
            MediFlow encountered an unexpected error. Your stored data has not been affected.
          </p>
          {error.digest && (
            <p className="text-xs font-mono text-slate-400">Reference: #{error.digest}</p>
          )}
          <button
            type="button"
            onClick={() => reset()}
            className="w-full py-2.5 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
          >
            Reload Application
          </button>
        </div>
      </body>
    </html>
  );
}
