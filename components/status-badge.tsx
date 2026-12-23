type StatusTone = {
  className: string;
  label: string;
};

const statusMap: Record<string, StatusTone> = {
  draft: {
    className: "badge-outline",
    label: "Draft",
  },
  final: {
    className: "badge-default",
    label: "Closed",
  },
  issued: {
    className: "badge-secondary",
    label: "Sent",
  },
  paid: {
    className: "badge-default",
    label: "Paid",
  },
  cancelled: {
    className: "badge-outline",
    label: "Cancelled",
  },
  overdue: {
    className: "badge-destructive",
    label: "Overdue",
  },
  proposed: {
    className: "badge-warning",
    label: "Suggested",
  },
  approved: {
    className: "badge-default",
    label: "Approved",
  },
  rejected: {
    className: "badge-destructive",
    label: "Rejected",
  },
  aktivan: {
    className: "badge-default",
    label: "Active",
  },
  zavrsen: {
    className: "badge-outline",
    label: "Finished",
  },
  arhiviran: {
    className: "badge-outline",
    label: "Archived",
  },
  active: {
    className: "badge-secondary",
    label: "In use",
  },
  inactive: {
    className: "badge-default",
    label: "Available",
  },
  damaged: {
    className: "badge-outline",
    label: "In maintenance",
  },
  sold: {
    className: "badge-destructive",
    label: "Written off",
  },
};

export function StatusBadge({
  status,
  className = "",
  uppercase = false,
}: {
  status: string | null | undefined;
  className?: string;
  uppercase?: boolean;
}) {
  const key = String(status ?? "")
    .trim()
    .toLowerCase();

  const tone = statusMap[key] ?? {
    className: "badge-outline",
    label: String(status ?? "-"),
  };

  return (
    <span
      className={`status-badge ${tone.className} ${className}`.trim()}
    >
      {uppercase ? tone.label.toUpperCase() : tone.label}
    </span>
  );
}
