import { useState, type ComponentProps, type ReactNode } from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type DimensionValue } from "react-native";
import { colors, radius, spacing } from "../theme";

export type PickerOption = {
  value: string;
  label: string;
  description?: string;
};

export function ScreenHeader({
  eyebrow,
  title,
  subtitle,
  rightAction,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  rightAction?: ReactNode;
}) {
  return (
    <View style={styles.headerRow}>
      <Image source={require("../../assets/android-icon-foreground.png")} style={styles.headerLogo} resizeMode="contain" accessibilityLabel="Gradion logo" />
      <View style={styles.headerCopy}>
        <Text style={styles.headerTitle}>{title}</Text>
      </View>
      {rightAction ? <View style={styles.headerAction}>{rightAction}</View> : null}
    </View>
  );
}

export function SectionCard({
  title,
  subtitle,
  children,
}: {
  title?: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.card}>
      {title ? <Text style={styles.cardTitle}>{title}</Text> : null}
      {subtitle ? <Text style={styles.cardSubtitle}>{subtitle}</Text> : null}
      {children}
    </View>
  );
}

export function StatCard({
  label,
  value,
  meta,
  tone = "default",
}: {
  label: string;
  value: string;
  meta?: string;
  tone?: "default" | "accent" | "ink";
}) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text
        style={[
          styles.statValue,
          tone === "accent" ? styles.statValueAccent : null,
          tone === "ink" ? styles.statValueInk : null,
        ]}
      >
        {value}
      </Text>
      {meta ? <Text style={styles.statMeta}>{meta}</Text> : null}
    </View>
  );
}

export function ProgressBar({
  value,
  tone = "success",
}: {
  value: number;
  tone?: "success" | "accent" | "ink";
}) {
  const width = `${Math.max(0, Math.min(100, value))}%` as DimensionValue;

  return (
    <View style={styles.progressTrack}>
      <View
        style={[
          styles.progressFill,
          { width },
          tone === "accent" ? styles.progressFillAccent : null,
          tone === "ink" ? styles.progressFillInk : null,
        ]}
      />
    </View>
  );
}

export function ActionTile({
  label,
  detail,
  marker,
  onPress,
}: {
  label: string;
  detail: string;
  marker: string;
  onPress?: () => void;
}) {
  return (
    <Pressable style={styles.actionTile} onPress={onPress}>
      <View style={styles.actionMarker}>
        <Text style={styles.actionMarkerText}>{marker}</Text>
      </View>
      <View style={styles.actionCopy}>
        <Text style={styles.actionLabel}>{label}</Text>
        <Text style={styles.actionDetail}>{detail}</Text>
      </View>
    </Pressable>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
      {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

export function AppTextInput({
  multiline,
  ...props
}: ComponentProps<typeof TextInput>) {
  return (
    <TextInput
      placeholderTextColor={colors.textMuted}
      style={[styles.input, multiline ? styles.inputMultiline : null]}
      multiline={multiline}
      {...props}
    />
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      style={[styles.primaryButton, disabled ? styles.buttonDisabled : null]}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      onPress={onPress}
      disabled={disabled}
    >
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

export function SecondaryButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      style={[styles.secondaryButton, disabled ? styles.buttonDisabled : null]}
      onPress={onPress}
      disabled={disabled}
    >
      <Text style={styles.secondaryButtonText}>{label}</Text>
    </Pressable>
  );
}

export function Pill({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: Boolean(active) }} style={[styles.pill, active ? styles.pillActive : null]} onPress={onPress}>
      <Text style={[styles.pillText, active ? styles.pillTextActive : null]}>{label}</Text>
    </Pressable>
  );
}

export function OptionField({
  label,
  value,
  placeholder,
  options,
  hint,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  options: PickerOption[];
  hint?: string;
  onChange: (nextValue: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((item) => item.value === value);

  return (
    <Field label={label} hint={hint}>
      <Pressable style={styles.selectTrigger} onPress={() => setOpen(true)}>
        <Text style={selected ? styles.selectValue : styles.selectPlaceholder}>
          {selected?.label ?? placeholder}
        </Text>
        <Text style={styles.selectChevron}>v</Text>
      </Pressable>
      <Modal animationType="slide" transparent visible={open} onRequestClose={() => setOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{label}</Text>
              <Pressable onPress={() => setOpen(false)}>
                <Text style={styles.modalClose}>Zatvori</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.modalOptions}>
              {options.map((option) => (
                <Pressable
                  key={option.value}
                  style={[
                    styles.optionRow,
                    option.value === value ? styles.optionRowActive : null,
                  ]}
                  onPress={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                >
                  <Text style={styles.optionLabel}>{option.label}</Text>
                  {option.description ? (
                    <Text style={styles.optionDescription}>{option.description}</Text>
                  ) : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Field>
  );
}

export function EmptyState({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <View style={styles.emptyState}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {subtitle ? <Text style={styles.emptySubtitle}>{subtitle}</Text> : null}
    </View>
  );
}

export function BottomNav({
  active,
  items,
}: {
  active: string;
  items: Array<{ key: string; label: string; icon: string; onPress: () => void }>;
}) {
  return (
    <View style={styles.bottomNav}>
      {items.map((item) => (
        <Pressable
          key={item.key}
          style={[styles.bottomNavItem, active === item.key ? styles.bottomNavItemActive : null]}
          onPress={item.onPress}
          accessibilityRole="button"
          accessibilityLabel={item.label}
        >
          <Text
            style={[
              styles.bottomNavIcon,
              active === item.key ? styles.bottomNavLabelActive : null,
            ]}
          >
            {item.icon}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.md,
    alignItems: "center",
  },
  headerLogo: {
    width: 38,
    height: 38,
  },
  headerCopy: {
    flex: 1,
    gap: 4,
  },
  eyebrow: {
    fontSize: 12,
    letterSpacing: 0,
    textTransform: "uppercase",
    color: colors.textMuted,
    fontWeight: "700",
  },
  headerTitle: {
    fontSize: 26,
    lineHeight: 31,
    fontWeight: "700",
    color: colors.textStrong,
  },
  headerSubtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
  },
  headerAction: {
    alignSelf: "center",
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: colors.textStrong,
  },
  cardSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
  statCard: {
    flex: 1,
    minWidth: 150,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 5,
  },
  statLabel: {
    fontSize: 12,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: colors.textMuted,
    fontWeight: "700",
  },
  statValue: {
    fontSize: 22,
    fontWeight: "700",
    color: colors.textStrong,
  },
  statValueAccent: {
    color: colors.warning,
  },
  statValueInk: {
    color: colors.ink,
  },
  statMeta: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
  progressTrack: {
    height: 9,
    borderRadius: 999,
    backgroundColor: colors.input,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: colors.success,
  },
  progressFillAccent: {
    backgroundColor: colors.accentSoft,
  },
  progressFillInk: {
    backgroundColor: colors.ink,
  },
  actionTile: {
    flex: 1,
    minWidth: 145,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    gap: spacing.sm,
  },
  actionMarker: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.successTint,
  },
  actionMarkerText: {
    fontSize: 23,
    fontWeight: "800",
    color: colors.success,
  },
  actionCopy: {
    gap: 3,
  },
  actionLabel: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.textStrong,
  },
  actionDetail: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
  field: {
    gap: 8,
  },
  fieldLabel: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.textStrong,
  },
  fieldHint: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  input: {
    minHeight: 48,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: 16,
    color: colors.textStrong,
  },
  inputMultiline: {
    minHeight: 110,
    paddingTop: spacing.md,
    textAlignVertical: "top",
  },
  primaryButton: {
    minHeight: 50,
    borderRadius: radius.md,
    backgroundColor: colors.ink,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    color: colors.surface,
    fontSize: 16,
    fontWeight: "700",
  },
  secondaryButton: {
    minHeight: 50,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryButtonText: {
    color: colors.textStrong,
    fontSize: 16,
    fontWeight: "700",
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  pill: {
    minHeight: 36,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  pillActive: {
    borderColor: colors.ink,
    backgroundColor: colors.ink,
  },
  pillText: {
    fontSize: 13,
    color: colors.textMuted,
    fontWeight: "700",
  },
  pillTextActive: {
    color: colors.surface,
  },
  selectTrigger: {
    minHeight: 48,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  selectValue: {
    flex: 1,
    fontSize: 16,
    color: colors.textStrong,
  },
  selectPlaceholder: {
    flex: 1,
    fontSize: 16,
    color: colors.textMuted,
  },
  selectChevron: {
    color: colors.textMuted,
    fontWeight: "700",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(20,27,45,0.45)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    maxHeight: "78%",
    backgroundColor: colors.surface,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: colors.textStrong,
  },
  modalClose: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.textMuted,
  },
  modalOptions: {
    gap: 10,
    paddingBottom: spacing.lg,
  },
  optionRow: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 6,
  },
  optionRowActive: {
    borderColor: colors.ink,
    backgroundColor: colors.hero,
  },
  optionLabel: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textStrong,
  },
  optionDescription: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  emptyState: {
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: "dashed",
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textStrong,
  },
  emptySubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
  bottomNav: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    padding: 6,
    gap: 6,
  },
  bottomNavItem: {
    flex: 1,
    minHeight: 48,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
    gap: 2,
  },
  bottomNavItemActive: {
    backgroundColor: colors.ink,
  },
  bottomNavLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.textMuted,
  },
  bottomNavLabelActive: {
    color: colors.surface,
  },
  bottomNavIcon: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.textMuted,
  },
});
