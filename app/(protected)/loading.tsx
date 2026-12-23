export default function WorkspaceLoading() {
  return (
    <section className="workspace-loading" role="status" aria-live="polite">
      <div className="workspace-loading-header">
        <span className="workspace-loading-line is-short" />
        <span className="workspace-loading-line is-title" />
        <span className="workspace-loading-line" />
      </div>
      <div className="workspace-loading-grid">
        {Array.from({ length: 3 }).map((_, index) => (
          <span key={index} className="workspace-loading-card" />
        ))}
      </div>
      <span className="sr-only">Učitavanje sadržaja…</span>
    </section>
  );
}
