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
          eyebrow="Limited module"
          title="Time logs"
          subtitle="This screen remains available only to the admin and manager because the backend write policy requires it."
        />
        <EmptyState
          title="No access"
          subtitle="If there is a need to enter field hours for workers, we will solve this with a special secure flow in the database."
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScreenHeader
        eyebrow="Management tools"
        title="Hours"
        subtitle="Fast mobile entry of hourly rates by worker and project."
      />

      <SectionCard title="New entry">
        <OptionField
          label="Project"
          value={form.projectId}
          placeholder="Select a project"
          options={projects.map((project) => ({
            value: project.id,
            label: project.name,
            description: project.client || undefined,
          }))}
          onChange={(projectId) => onChange({ projectId })}
        />

        <Field label="Workers (select more)">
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
            Selected: {form.workerIds.length}. The entered hours apply to all selected workers.
          </Text>
        </Field>

        <WorkTimePicker start={form.startTime} end={form.endTime} disabled={submitting} onChange={({ start, end }) => onChange({ startTime: start, endTime: end })} />

        <Field label="Date">
          <AppTextInput
            placeholder="2026-03-18"
            value={form.date}
            onChangeText={(date) => onChange({ date })}
          />
        </Field>

        <Field label="Remark">
          <AppTextInput
            multiline
            placeholder="A short note for the day or works"
            value={form.note}
            onChangeText={(note) => onChange({ note })}
          />
        </Field>
      </SectionCard>

      <PrimaryButton label={submitting ? "Saving..." : "Save hours"} onPress={onSubmit} disabled={submitting} />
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
