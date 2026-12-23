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
            ? "Confirm the setting of the ADMIN role. The user gets full access to all modules."
            : "Confirm the placement of the WORKER role. The user will have limited access.";
        if (!window.confirm(message)) {
          event.preventDefault();
        }
      }}
    >
      {label}
    </button>
  );
}
