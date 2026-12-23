import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radius, spacing } from "../../theme";
import { AppTextInput, EmptyState, Field, OptionField, PrimaryButton, ScreenHeader, SectionCard } from "../components";
import type { HoursFormState, Project, Worker } from "../types";
import { WorkTimePicker } from "../WorkTimePicker";

export function HoursScreen({
  form,
  projects,
  workers,
  submitting,
  enabled,
  onChange,
  onToggleWorker,
  onSubmit,
}: {
  form: HoursFormState;
  projects: Project[];
  workers: Worker[];
  submitting: boolean;
  enabled: boolean;
  onChange: (patch: Partial<HoursFormState>) => void;
  onToggleWorker: (workerId: string) => void;
  onSubmit: () => void;
}) {
  if (!enabled) {
    return (
      <View style={styles.container}>
        <ScreenHeader
          eyebrow="Ograničen modul"
          title="Radni sati"
          subtitle="Ovaj ekran ostaje dostupan samo adminu i voditelju jer backend write policy to traži."
        />
        <EmptyState
          title="Nema pristupa"
          subtitle="Ako treba terenski unos sati za radnike, to ćemo riješiti posebnim sigurnim flowom u bazi."
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScreenHeader
        eyebrow="Voditeljski alat"
        title="Sati"
        subtitle="Brzi mobilni unos satnice po radniku i projektu."
      />

      <SectionCard title="Novi unos">
        <OptionField
          label="Projekt"
          value={form.projectId}
          placeholder="Odaberi projekt"
          options={projects.map((project) => ({
            value: project.id,
            label: project.name,
            description: project.client || undefined,
          }))}
          onChange={(projectId) => onChange({ projectId })}
        />

        <Field label="Radnici (odaberi više)">
          <View style={styles.workerPicker}>
            {workers.filter((worker) => worker.is_active).map((worker) => {
              const selected = form.workerIds.includes(worker.id);
              return (
                <Pressable
                  key={worker.id}
                  style={[styles.workerOption, selected ? styles.workerOptionSelected : null]}
                  onPress={() => onToggleWorker(worker.id)}
                >
                  <Text style={[styles.workerOptionText, selected ? styles.workerOptionTextSelected : null]}>
                    {selected ? "✓ " : ""}{worker.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.selectionHint}>
            Odabrano: {form.workerIds.length}. Radno vrijeme vrijedi za sve odabrane.
          </Text>
        </Field>

        <WorkTimePicker start={form.startTime} end={form.endTime} disabled={submitting} onChange={({ start, end }) => onChange({ startTime: start, endTime: end })} />

        <Field label="Datum">
          <AppTextInput
            placeholder="2026-03-18"
            value={form.date}
            onChangeText={(date) => onChange({ date })}
          />
        </Field>

        <Field label="Napomena">
          <AppTextInput
            multiline
            placeholder="Kratka napomena za dan ili radove"
            value={form.note}
            onChangeText={(note) => onChange({ note })}
          />
        </Field>
      </SectionCard>

      <PrimaryButton label={submitting ? "Spremam..." : "Spremi sate"} onPress={onSubmit} disabled={submitting} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  workerPicker: {
    gap: spacing.sm,
  },
  workerOption: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  workerOptionSelected: {
    borderColor: colors.ink,
    backgroundColor: colors.hero,
  },
  workerOptionText: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.textStrong,
  },
  workerOptionTextSelected: {
    color: colors.ink,
  },
  selectionHint: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
  },
});
