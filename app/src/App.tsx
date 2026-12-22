import { useEffect, useState } from "react";

export default function App() {
  const [health, setHealth] = useState("checking");

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d: { status: string }) => setHealth(d.status))
      .catch(() => setHealth("offline"));
  }, []);

  return (
    <div className="shell">
      <header className="shell__bar">
        <span className="shell__brand">Font Designer</span>
        <span className="shell__status">server: {health}</span>
      </header>
      <main className="shell__stage">
        <div>
          <p className="specimen" aria-hidden="true">Ag</p>
          <p className="specimen__caption">Projects will appear here.</p>
        </div>
      </main>
    </div>
  );
}
