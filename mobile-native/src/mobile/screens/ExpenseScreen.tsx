import { Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useMemo, useState } from "react";
import { todayIso } from "../../lib/format";
import { colors, radius, spacing } from "../../theme";
import {
  AppTextInput,
  Field,
  OptionField,
  Pill,
  PrimaryButton,
  ScreenHeader,
  SectionCard,
  SecondaryButton,
  type PickerOption,
} from "../components";
import type { ExpenseFormState, MaterialCatalogItem, Project } from "../types";

const FALLBACK_CATEGORIES = ["materijal", "gorivo", "alat", "ostalo"];
const REBAR_KG_PER_M = {
  6: 0.222,
  8: 0.405,
  10: 0.634,
  12: 0.911,
  14: 1.242,
  16: 1.621,
  18: 2.052,
  20: 2.536,
  22: 3.066,
  25: 3.958,
  28: 4.957,
  32: 6.488,
  36: 8.207,
  40: 10.134,
} as const;
const Q_MESH_KG_PER_PIECE = {
  Q69: 14.2,
  Q84: 18.5,
  Q92: 19.4,
  Q131: 27.4,
  Q139: 28.8,
  Q166: 34.3,
  Q188: 39.5,
  Q196: 40.6,
  Q221: 46.2,
  Q257: 53.7,
  Q283: 58.5,
  Q335: 70.2,
  Q385: 79.6,
  Q424: 88.9,
  Q503: 104.2,
  Q524: 110.8,
  Q636: 131.8,
  Q785: 162.7,
} as const;

type RebarDiameter = keyof typeof REBAR_KG_PER_M;
type QMeshType = keyof typeof Q_MESH_KG_PER_PIECE;
type ArmatureLine =
  | { id: string; kind: "rebar"; diameter: RebarDiameter; pieces: string; lengthM: string }
  | { id: string; kind: "mesh"; meshType: QMeshType; pieces: string };

function makeId() {
  return Math.random().toString(36).slice(2, 10);
}

function toNumber(value: string | number | null | undefined) {
  const parsed = Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

function roundWeight(value: number) {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function lineWeight(line: ArmatureLine) {
  const pieces = Math.max(0, toNumber(line.pieces));
  if (line.kind === "rebar") {
    return pieces * Math.max(0, toNumber(line.lengthM)) * REBAR_KG_PER_M[line.diameter];
  }
  return pieces * Q_MESH_KG_PER_PIECE[line.meshType];
}

function lineLabel(line: ArmatureLine) {
  const pieces = Math.max(0, toNumber(line.pieces));
  const kg = roundWeight(lineWeight(line));
  if (line.kind === "rebar") {
    return `${pieces} kom rebrasta šipka fi ${line.diameter}, ${toNumber(line.lengthM)} m (${kg} kg)`;
  }
  return `${pieces} kom mreža ${line.meshType} (${kg} kg)`;
}

export function ExpenseScreen({
  form,
  projects,
  materials,
  categories,
  canCreateCategory,
  submitting,
  onChange,
  onCreateCategory,
  onPickReceipt,
  onClearReceipt,
  onSubmit,
}: {
  form: ExpenseFormState;
  projects: Project[];
  materials: MaterialCatalogItem[];
  categories: string[];
  canCreateCategory: boolean;
  submitting: boolean;
  onChange: (patch: Partial<ExpenseFormState>) => void;
  onCreateCategory: (name: string) => Promise<void>;
  onPickReceipt: () => void;
  onClearReceipt: () => void;
  onSubmit: () => void;
}) {
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [savingCategory, setSavingCategory] = useState(false);
  const [armatureEnabled, setArmatureEnabled] = useState(false);
  const [armatureLines, setArmatureLines] = useState<ArmatureLine[]>([
    { id: makeId(), kind: "rebar", diameter: 8, pieces: "", lengthM: "6" },
  ]);
  const projectOptions: PickerOption[] = projects.map((project) => ({
    value: project.id,
    label: project.name,
    description: project.client || undefined,
  }));
  const materialOptions: PickerOption[] = [
    { value: "", label: "Bez odabira materijala" },
    ...materials.map((material) => ({
      value: material.id,
      label: material.name,
      description: `${Number(material.unit_price ?? 0).toFixed(2)} EUR/${material.unit ?? "kom"}`,
    })),
  ];
  const selectedMaterial = materials.find((material) => material.id === form.materialCatalogId);
  const categoryOptions: PickerOption[] = useMemo(() => {
    const unique = new Map<string, string>();
    for (const raw of categories.length > 0 ? categories : FALLBACK_CATEGORIES) {
      const value = raw.trim();
      if (!value || value === "Nova kategorija" || value === "__new__") continue;
      const key = value.toLocaleLowerCase("hr");
      if (!unique.has(key)) unique.set(key, value);
    }
    return Array.from(unique.values())
      .sort((a, b) => a.localeCompare(b, "hr"))
      .map((category) => ({ value: category, label: category }));
  }, [categories]);
  const selectedMaterialTotal =
    selectedMaterial && toNumber(form.materialQuantity) > 0
      ? toNumber(form.materialQuantity) * Number(selectedMaterial.unit_price ?? 0)
      : 0;
  const isSteel = selectedMaterial?.icon_key === "steel";
  const armatureKg = roundWeight(armatureLines.reduce((sum, line) => sum + lineWeight(line), 0));
  const armatureTotal = armatureKg * Number(selectedMaterial?.unit_price ?? 0);

  async function saveCategory() {
    const value = newCategory.trim();
    if (!value) return;
    setSavingCategory(true);
    try {
      await onCreateCategory(value);
      setNewCategory("");
      setCategoryModalOpen(false);
    } finally {
      setSavingCategory(false);
    }
  }

  function applyArmature() {
    const filled = armatureLines.filter((line) => toNumber(line.pieces) > 0);
    const description =
      filled.length > 0
        ? `Armatura: ${filled.map(lineLabel).join("; ")}. Ukupno ${armatureKg} kg.`
        : form.description;
    onChange({
      materialQuantity: armatureKg > 0 ? String(armatureKg) : form.materialQuantity,
      amount: armatureTotal > 0 ? armatureTotal.toFixed(2) : form.amount,
      category: "materijal",
      description,
    });
  }

  function updateArmatureLine(id: string, patch: Partial<ArmatureLine>) {
    setArmatureLines((current) =>
      current.map((line) => (line.id === id ? ({ ...line, ...patch } as ArmatureLine) : line)),
    );
  }

  function addArmatureLine(kind: "rebar" | "mesh") {
    setArmatureLines((current) => [
      ...current,
      kind === "rebar"
        ? { id: makeId(), kind, diameter: 8, pieces: "", lengthM: "6" }
        : { id: makeId(), kind, meshType: "Q257", pieces: "" },
    ]);
  }

  return (
    <View style={styles.container}>
      <ScreenHeader title="Trosak" />

      <SectionCard title="Osnovno">
        <View style={styles.scopeRow}>
          <Pill
            label="Projektni trošak"
            active={form.scope === "project"}
            onPress={() => onChange({ scope: "project" })}
          />
          <Pill
            label="Opći trošak"
            active={form.scope === "overhead"}
            onPress={() => onChange({ scope: "overhead", projectId: "" })}
          />
        </View>

        {form.scope === "project" ? (
          <OptionField
            label="Projekt"
            value={form.projectId}
            placeholder="Odaberi projekt"
            options={projectOptions}
            onChange={(projectId) => onChange({ projectId })}
          />
        ) : null}

        <Field label="Iznos (EUR)">
          <AppTextInput
            keyboardType="decimal-pad"
            placeholder={selectedMaterial ? "Automatski po količini" : "0.00"}
            value={form.amount}
            onChangeText={(amount) => onChange({ amount })}
          />
          {selectedMaterialTotal > 0 ? (
            <Text style={styles.inlineHint}>Procjena iz materijala: {selectedMaterialTotal.toFixed(2)} EUR.</Text>
          ) : null}
        </Field>

        <OptionField
          label="Materijal"
          value={form.materialCatalogId}
          placeholder="Odaberi materijal"
          options={materialOptions}
          onChange={(materialCatalogId) => {
            const material = materials.find((item) => item.id === materialCatalogId);
            onChange({
              materialCatalogId,
              category: materialCatalogId ? "materijal" : form.category,
              amount:
                material && Number(form.materialQuantity.replace(",", ".")) > 0
                  ? (Number(form.materialQuantity.replace(",", ".")) * Number(material.unit_price ?? 0)).toFixed(2)
                  : form.amount,
            });
          }}
        />

        <Field
          label={`Količina${selectedMaterial?.unit ? ` (${selectedMaterial.unit})` : ""}`}
          hint={
            selectedMaterial
              ? `Cijena: ${Number(selectedMaterial.unit_price ?? 0).toFixed(2)} EUR/${selectedMaterial.unit ?? "kom"}`
              : undefined
          }
        >
          <AppTextInput
            keyboardType="decimal-pad"
            placeholder="npr. 3"
            value={form.materialQuantity}
            onChangeText={(materialQuantity) => {
              const qty = Number(materialQuantity.replace(",", "."));
              onChange({
                materialQuantity,
                amount:
                  selectedMaterial && Number.isFinite(qty) && qty > 0
                    ? (qty * Number(selectedMaterial.unit_price ?? 0)).toFixed(2)
                    : form.amount,
              });
            }}
          />
        </Field>

        {isSteel ? (
          <View style={styles.armaturePanel}>
            <Text style={styles.panelTitle}>Kalkulator armature po kg</Text>
            <View style={styles.scopeRow}>
              <Pill label="Uključi" active={armatureEnabled} onPress={() => setArmatureEnabled(true)} />
              <Pill label="Isključi" active={!armatureEnabled} onPress={() => setArmatureEnabled(false)} />
            </View>
            {armatureEnabled ? (
              <View style={styles.armatureList}>
                {armatureLines.map((line) => (
                  <View key={line.id} style={styles.armatureLine}>
                    <View style={styles.scopeRow}>
                      <Pill
                        label="Šipka"
                        active={line.kind === "rebar"}
                        onPress={() => updateArmatureLine(line.id, { kind: "rebar", diameter: 8, pieces: line.pieces, lengthM: "6" })}
                      />
                      <Pill
                        label="Q mreža"
                        active={line.kind === "mesh"}
                        onPress={() => updateArmatureLine(line.id, { kind: "mesh", meshType: "Q257", pieces: line.pieces })}
                      />
                    </View>
                    {line.kind === "rebar" ? (
                      <>
                        <OptionField
                          label="Fi"
                          value={String(line.diameter)}
                          placeholder="Odaberi fi"
                          options={(Object.keys(REBAR_KG_PER_M) as Array<`${RebarDiameter}`>).map((diameter) => ({
                            value: diameter,
                            label: `fi ${diameter} (${REBAR_KG_PER_M[Number(diameter) as RebarDiameter]} kg/m)`,
                          }))}
                          onChange={(diameter) => updateArmatureLine(line.id, { diameter: Number(diameter) as RebarDiameter })}
                        />
                        <Field label="Komada">
                          <AppTextInput
                            keyboardType="decimal-pad"
                            value={line.pieces}
                            onChangeText={(pieces) => updateArmatureLine(line.id, { pieces })}
                          />
                        </Field>
                        <Field label="Dužina / kom (m)">
                          <AppTextInput
                            keyboardType="decimal-pad"
                            value={line.lengthM}
                            onChangeText={(lengthM) => updateArmatureLine(line.id, { lengthM })}
                          />
                        </Field>
                      </>
                    ) : (
                      <>
                        <OptionField
                          label="Q mreža"
                          value={line.meshType}
                          placeholder="Odaberi mrežu"
                          options={(Object.keys(Q_MESH_KG_PER_PIECE) as QMeshType[]).map((meshType) => ({
                            value: meshType,
                            label: `${meshType} (${Q_MESH_KG_PER_PIECE[meshType]} kg/kom)`,
                          }))}
                          onChange={(meshType) => updateArmatureLine(line.id, { meshType: meshType as QMeshType })}
                        />
                        <Field label="Komada">
                          <AppTextInput
                            keyboardType="decimal-pad"
                            value={line.pieces}
                            onChangeText={(pieces) => updateArmatureLine(line.id, { pieces })}
                          />
                        </Field>
                      </>
                    )}
                    <View style={styles.armatureSummaryRow}>
                      <Text style={styles.inlineHint}>{roundWeight(lineWeight(line))} kg</Text>
                      {armatureLines.length > 1 ? (
                        <Pressable
                          style={styles.miniButton}
                          onPress={() => setArmatureLines((current) => current.filter((item) => item.id !== line.id))}
                        >
                          <Text style={styles.miniButtonText}>Makni</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                ))}
                <View style={styles.scopeRow}>
                  <SecondaryButton label="Dodaj šipku" onPress={() => addArmatureLine("rebar")} />
                  <SecondaryButton label="Dodaj Q mrežu" onPress={() => addArmatureLine("mesh")} />
                </View>
                <View style={styles.totalBox}>
                  <Text style={styles.totalText}>
                    Ukupno: {armatureKg} kg
                    {selectedMaterial && Number(selectedMaterial.unit_price ?? 0) > 0
                      ? ` × ${Number(selectedMaterial.unit_price ?? 0).toFixed(2)} EUR/kg = ${armatureTotal.toFixed(2)} EUR`
                      : ""}
                  </Text>
                </View>
                <SecondaryButton label="Primijeni u trošak" onPress={applyArmature} />
              </View>
            ) : null}
          </View>
        ) : null}

        <OptionField
          label="Kategorija"
          value={form.category}
          placeholder="Odaberi kategoriju"
          options={categoryOptions}
          onChange={(category) => onChange({ category })}
        />
        {canCreateCategory ? (
          <SecondaryButton label="Dodaj kategoriju" onPress={() => setCategoryModalOpen(true)} />
        ) : null}

        <Field label="Datum">
          <AppTextInput
            placeholder={todayIso()}
            value={form.date}
            onChangeText={(date) => onChange({ date })}
          />
        </Field>

        <Field label="Opis">
          <AppTextInput
            multiline
            placeholder="Kratko opiši trošak"
            value={form.description}
            onChangeText={(description) => onChange({ description })}
          />
        </Field>
      </SectionCard>

      <SectionCard title="Racun / slip">
        {form.receipt ? (
          <View style={styles.receiptCard}>
            {form.receipt.mimeType.includes("pdf") ? (
              <View style={styles.filePreview}>
                <Text style={styles.filePreviewTitle}>PDF</Text>
                <Text style={styles.uploadCopy}>{form.receipt.fileName}</Text>
              </View>
            ) : (
              <Image source={{ uri: form.receipt.uri }} style={styles.receiptImage} />
            )}
            <Text style={styles.receiptName}>{form.receipt.fileName}</Text>
            <SecondaryButton label="Makni sliku" onPress={onClearReceipt} />
          </View>
        ) : (
          <Pressable style={styles.uploadCard} onPress={onPickReceipt}>
            <Text style={styles.uploadTitle}>Dodaj racun ili slip</Text>
          </Pressable>
        )}
      </SectionCard>

      <PrimaryButton label={submitting ? "Spremam..." : "Spremi trošak"} onPress={onSubmit} disabled={submitting} />

      <Modal animationType="slide" transparent visible={categoryModalOpen} onRequestClose={() => setCategoryModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Dodaj kategoriju</Text>
            <Text style={styles.inlineHint}>Unesi naziv i odmah je odaberi za ovaj trošak.</Text>
            <AppTextInput
              autoFocus
              placeholder="Npr. prijevoz, usluga, najam..."
              value={newCategory}
              onChangeText={setNewCategory}
            />
            <View style={styles.modalActions}>
              <SecondaryButton label="Odustani" onPress={() => setCategoryModalOpen(false)} />
              <PrimaryButton label={savingCategory ? "Dodajem..." : "Dodaj"} onPress={() => void saveCategory()} disabled={savingCategory} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  scopeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  inlineHint: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  armatureList: {
    gap: spacing.md,
  },
  armaturePanel: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.hero,
    padding: spacing.md,
    gap: spacing.md,
  },
  panelTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.textStrong,
  },
  armatureLine: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.sm,
  },
  armatureSummaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.md,
  },
  totalBox: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.hero,
  },
  totalText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    color: colors.textStrong,
  },
  miniButton: {
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
  },
  miniButtonText: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.textMuted,
  },
  uploadCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
    padding: spacing.lg,
    gap: 6,
    backgroundColor: colors.hero,
  },
  uploadTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textStrong,
  },
  uploadCopy: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
  receiptCard: {
    gap: spacing.md,
  },
  receiptImage: {
    width: "100%",
    height: 220,
    borderRadius: radius.lg,
    backgroundColor: colors.input,
  },
  filePreview: {
    height: 140,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.hero,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
    gap: 6,
  },
  filePreviewTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: colors.textStrong,
  },
  receiptName: {
    fontSize: 14,
    color: colors.textMuted,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(20,27,45,0.45)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: colors.textStrong,
  },
  modalActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
});
