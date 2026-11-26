import { useEffect, useState } from 'react'
import './App.css'

// The backend lives on a DIFFERENT origin (port 4000) than this page (port 5173).
// The browser only lets this fetch succeed because the backend answers with
//   Access-Control-Allow-Origin: http://localhost:5173
// (that header comes from cors({ origin: env.CORS_ORIGIN }) in backend/server.js).
// VITE_API_URL is optional (e.g. VITE_API_URL=http://localhost:4100 npm run dev);
// Vite only exposes env vars that start with VITE_ to browser code.
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000'
const HEALTH_URL = `${API_URL}/health`

function App() {
  const [health, setHealth] = useState(null) // { status, uptime, timestamp }
  const [error, setError] = useState(null)

  useEffect(() => {
    // AbortController cancels the request if the component unmounts
    // (React StrictMode mounts twice in development).
    const controller = new AbortController()

    fetch(HEALTH_URL, { signal: controller.signal })
      .then((res) => {
        // 503 = backend alive but database down: the body still says why.
        if (!res.ok && res.status !== 503) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then(setHealth)
      .catch((err) => {
        if (err.name === 'AbortError') return
        // A CORS rejection and "server is down" look the same from JS:
        // "TypeError: Failed to fetch". Check the browser console for details.
        setError(err.message)
      })

    return () => controller.abort()
  }, [])

  return (
    <main className="page">
      <h1>Inkwell</h1>
      <p className="subtitle">Frontend coming in step 7.</p>

      <section className="card" aria-live="polite">
        {error && (
          <p className="status status--down">
            Backend status: unreachable <code>({error})</code>
            <br />
            <small>Is the backend running on port 4000?</small>
          </p>
        )}
        {!error && !health && <p className="status">Backend status: checking…</p>}
        {health && (
          <>
            <p className={`status ${health.status === 'ok' ? 'status--ok' : 'status--down'}`}>
              Backend status: {health.status}
            </p>
            <p className="meta">Database: {health.db ?? 'n/a'}</p>
            <p className="meta">
              Uptime {health.uptime.toFixed(1)}s · checked at{' '}
              {new Date(health.timestamp).toLocaleTimeString()}
            </p>
          </>
        )}
      </section>
    </main>
  )
}

export default App
