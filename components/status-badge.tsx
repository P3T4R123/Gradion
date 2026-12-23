type StatusTone = {
  className: string;
  label: string;
};

const statusMap: Record<string, StatusTone> = {
  draft: {
    className: "badge-outline",
    label: "Nacrt",
  },
  final: {
    className: "badge-default",
    label: "Zaključeno",
  },
  issued: {
    className: "badge-secondary",
    label: "Poslano",
  },
  paid: {
    className: "badge-default",
    label: "Plaćeno",
  },
  cancelled: {
    className: "badge-outline",
    label: "Otkaženo",
  },
  overdue: {
    className: "badge-destructive",
    label: "Zakašnjelo",
  },
  proposed: {
    className: "badge-warning",
    label: "Predloženo",
  },
  approved: {
    className: "badge-default",
    label: "Odobreno",
  },
  rejected: {
    className: "badge-destructive",
    label: "Odbijeno",
  },
  aktivan: {
    className: "badge-default",
    label: "Aktivan",
  },
  zavrsen: {
    className: "badge-outline",
    label: "Završen",
  },
  arhiviran: {
    className: "badge-outline",
    label: "Arhiviran",
  },
  active: {
    className: "badge-secondary",
    label: "U upotrebi",
  },
  inactive: {
    className: "badge-default",
    label: "Dostupno",
  },
  damaged: {
    className: "badge-outline",
    label: "Na servisu",
  },
  sold: {
    className: "badge-destructive",
    label: "Otpisano",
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
