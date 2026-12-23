"use client";

type ReviewSaveDialogProps = {
  open: boolean;
  title: string;
  subtitle: string;
  confirmLabel: string;
  items: Array<{ label: string; value: string; tone?: "neutral" | "warn" | "good" }>;
  onCancel: () => void;
  onConfirm: () => void;
  busy?: boolean;
};

export function ReviewSaveDialog({
  open,
  title,
  subtitle,
  confirmLabel,
  items,
  onCancel,
  onConfirm,
  busy = false
}: ReviewSaveDialogProps) {
  if (!open) return null;

  return (
    <div className="app-modal" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="app-modal-backdrop" aria-label="Zatvori review dialog" onClick={onCancel} />
      <div className="app-modal-dialog review-dialog">
        <div className="app-modal-header review-dialog-header">
          <div>
            <p className="page-header-eyebrow">Review prije spremanja</p>
            <h3 className="review-dialog-title">{title}</h3>
            <p className="review-dialog-subtitle">{subtitle}</p>
          </div>
          <button type="button" className="app-modal-close" onClick={onCancel} disabled={busy}>
            ×
          </button>
        </div>

        <div className="app-modal-body">
          <div className="review-dialog-list">
            {items.map((item) => (
              <div key={`${item.label}-${item.value}`} className="review-dialog-item">
                <span className="review-dialog-label">{item.label}</span>
                <span className={`review-dialog-value ${item.tone ? `is-${item.tone}` : ""}`}>{item.value}</span>
              </div>
            ))}
          </div>

          <div className="review-dialog-actions">
            <button type="button" className="secondary" onClick={onCancel} disabled={busy}>
              Natrag
            </button>
            <button type="button" onClick={onConfirm} disabled={busy}>
              {busy ? "Spremam..." : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
