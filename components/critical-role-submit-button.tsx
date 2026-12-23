"use client";

type Props = {
  className?: string;
  label: string;
  mode?: "save" | "template";
};

export function CriticalRoleSubmitButton({ className, label, mode = "save" }: Props) {
  return (
    <button
      type="submit"
      name="mode"
      value={mode}
      className={className}
      onClick={(event) => {
        if (mode !== "save") return;
        const form = (event.currentTarget as HTMLButtonElement).form;
        const roleField = form?.querySelector<HTMLSelectElement>('select[name="role"]');
        const role = roleField?.value ?? "";
        if (role !== "admin" && role !== "radnik") return;

        const message =
          role === "admin"
            ? "Potvrdi postavljanje role ADMIN. Korisnik dobiva puni pristup svim modulima."
            : "Potvrdi postavljanje role RADNIK. Korisniku će biti ograničen pristup.";
        if (!window.confirm(message)) {
          event.preventDefault();
        }
      }}
    >
      {label}
    </button>
  );
}
