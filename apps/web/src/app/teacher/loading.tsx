export default function TeacherLoading() {
  return (
    <div className="page-shell">
      <header className="app-topbar">
        <div className="app-topbar-start">
          <span className="logo-wordmark" style={{ fontSize: 17 }}>
            Bujhchi
          </span>
        </div>
      </header>
      <div className="skeleton-wrap" aria-busy="true" aria-label="Loading">
        <div className="skeleton-line" style={{ width: "32%", height: 28 }} />
        <div className="skeleton-line" style={{ width: "55%" }} />
        <div className="skeleton-line" style={{ width: "70%", marginBottom: 28 }} />
        <div className="skeleton-line" style={{ width: "100%", height: 120 }} />
        <div className="skeleton-line" style={{ width: "100%", height: 120 }} />
      </div>
    </div>
  );
}
