import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatCurrency, formatDateLong } from "../../lib/format";
import { colors, radius, spacing } from "../../theme";
import {
  EmptyState,
  Pill,
  ProgressBar,
  ScreenHeader,
  SectionCard,
  StatCard,
} from "../components";
import type { ExpenseRow, MobileFinancials, Profile, Project, UnfinishedItem, WorkLogRow, Worker } from "../types";

const COLLAPSED_TODO_COUNT = 6;

function pct(value: number) {
  return `${Math.round(Math.max(0, Math.min(100, value)))}%`;
}

export function HomeScreen({
  profile,
  expenses,
  workLogs,
  workers,
  financials,
  unfinishedItems,
  hiddenUnfinishedCount,
  onDismissUnfinishedItem,
  onRestoreUnfinishedItems,
  onSignOut,
}: {
  profile: Profile;
  expenses: ExpenseRow[];
  workLogs: WorkLogRow[];
  workers: Worker[];
  financials: MobileFinancials;
  unfinishedItems: UnfinishedItem[];
  hiddenUnfinishedCount: number;
  onDismissUnfinishedItem: (itemId: string) => void;
  onRestoreUnfinishedItems: () => void;
  onSignOut: () => void;
}) {
  const [todosOpen, setTodosOpen] = useState(false);
  const recentExpenses = expenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const loggedHours = workLogs.reduce((sum, item) => sum + Number(item.hours || 0), 0);
  const monthlyLaborNet = workers.reduce((sum, worker) => sum + Number(worker.hourly_rate || 0) * 160, 0);

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Gradion"
        rightAction={<Pill label="Sign out" onPress={onSignOut} />}
      />

      <SectionCard>
        <View style={styles.wipHeader}>
          <View style={styles.wipRing}>
            <Text style={styles.wipPercent}>{pct(financials.executionPct)}</Text>
            <Text style={styles.wipRingLabel}>performed</Text>
          </View>
          <View style={styles.wipCopy}>
            <Text style={styles.wipTitle}>Completed work and remaining contract value</Text>
            <Text style={styles.wipAmount}>{formatCurrency(financials.executedNet)}</Text>
            <Text style={styles.wipMeta}>Remaining {formatCurrency(financials.remainingToBill)} · fakturirano {pct(financials.billedPct)}
            </Text>
          </View>
        </View>
        <ProgressBar value={financials.executionPct} />
        <View style={styles.splitMetrics}>
          <StatCard label="Plan in total" value={formatCurrency(financials.plan)} meta="contracts and change orders" />
          <StatCard label="Invoiced" value={formatCurrency(financials.invoiced)} meta={pct(financials.billedPct)} />
        </View>
      </SectionCard>

      <View style={styles.stats}>
        <StatCard label="Last expenses" value={formatCurrency(recentExpenses)} tone="accent" />
        <StatCard label="Hours" value={`${loggedHours.toFixed(1)} h`} meta="Recent entries" />
        <StatCard label="Workers m.a." value={formatCurrency(monthlyLaborNet)} meta="net 160 h" />
      </View>

      <SectionCard>
        <Pressable style={styles.collapsibleHeader} onPress={() => setTodosOpen((open) => !open)} accessibilityRole="button" accessibilityState={{ expanded: todosOpen }}>
          <Text style={styles.collapsibleTitle}>Unfinished items</Text>
          <Text style={styles.collapsibleToggle}>{todosOpen ? "Hide" : "Open it"}</Text>
        </Pressable>
        {todosOpen ? <>
        <View style={styles.todoSummary}>
          <Text style={styles.todoCount}>
            {unfinishedItems.length} {unfinishedItems.length === 1 ? "item" : "items"}
          </Text>
          {hiddenUnfinishedCount > 0 ? (
            <Pill
              label={`Return hidden ( ${hiddenUnfinishedCount} )`}
              onPress={onRestoreUnfinishedItems}
            />
          ) : null}
        </View>

        {unfinishedItems.length === 0 ? (
          <EmptyState
            title="There are no unfinished items"
            subtitle={
              hiddenUnfinishedCount > 0
                ? "All remaining items are hidden. You can return them with the button above."
                : "When there is an unexecuted quantity in the bill of quantities, it will appear here."
            }
          />
        ) : (
          <View style={styles.todoList}>
            {unfinishedItems.map((item) => (
              <View key={item.id} style={styles.todoRow}>
                <View style={styles.todoMarker} />
                <View style={styles.todoCopy}>
                  <Text style={styles.todoTitle}>{item.description}</Text>
                  <Text style={styles.todoContext}>
                    {item.project_name} · {item.sheet_name}
                  </Text>
                  <Text style={styles.todoMeta}>
                    {item.display_code}· remaining {item.remaining_quantity.toLocaleString('en-GB')} {item.unit}
                    {item.remaining_amount > 0 ? ` · ${formatCurrency(item.remaining_amount)}` : ''}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole='button'
                  accessibilityLabel={`Hide unfinished item ${item.description}`}
                  hitSlop={10}
                  style={({ pressed }) => [styles.todoDismiss, pressed ? styles.todoDismissPressed : null]}
                  onPress={() => onDismissUnfinishedItem(item.id)}
                >
                  <Text style={styles.todoDismissText}>×</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}

        </> : null}
      </SectionCard>

      <SectionCard title="Last expenses">
        {expenses.length === 0 ? (
          <EmptyState title="No costs yet" subtitle="The first mobile entry will appear here." />
        ) : (
          <View style={styles.list}>
            {expenses.slice(0, 5).map((expense) => (
              <View key={expense.id} style={styles.listRow}>
                <View style={styles.listMeta}>
                  <Text style={styles.listTitle}>{expense.projects?.name ?? "Overhead cost"}</Text>
                  <Text style={styles.listSubtitle}>
                    {expense.category} · {formatDateLong(expense.date)}
                  </Text>
                </View>
                <Text style={styles.listAmount}>{formatCurrency(expense.amount)}</Text>
              </View>
            ))}
          </View>
        )}
      </SectionCard>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  wipHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  wipRing: {
    width: 104,
    height: 104,
    borderRadius: 52,
    borderWidth: 12,
    borderColor: colors.success,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.successTint,
  },
  wipPercent: {
    fontSize: 24,
    fontWeight: "800",
    color: colors.textStrong,
  },
  wipRingLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textMuted,
  },
  wipCopy: {
    flex: 1,
    gap: 4,
  },
  wipTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.textStrong,
  },
  wipAmount: {
    fontSize: 24,
    fontWeight: "800",
    color: colors.textStrong,
  },
  wipMeta: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  splitMetrics: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  stats: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
  },
  collapsibleHeader: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  collapsibleTitle: { fontSize: 20, fontWeight: "700", color: colors.textStrong },
  collapsibleToggle: { fontSize: 14, fontWeight: "800", color: colors.ink },
  todoSummary: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  todoCount: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.success,
  },
  todoList: {
    gap: spacing.sm,
  },
  todoRow: {
    minHeight: 74,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.hero,
    padding: spacing.md,
  },
  todoMarker: {
    width: 18,
    height: 18,
    marginTop: 2,
    borderWidth: 2,
    borderColor: colors.success,
    borderRadius: 5,
    backgroundColor: colors.surface,
  },
  todoCopy: {
    flex: 1,
    gap: 3,
  },
  todoTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '800',
    color: colors.textStrong,
  },
  todoContext: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '700',
    color: colors.textMuted,
  },
  todoMeta: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
  todoDismiss: {
    width: 34,
    height: 34,
    marginTop: -5,
    marginRight: -5,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todoDismissPressed: {
    backgroundColor: colors.surface,
  },
  todoDismissText: {
    fontSize: 26,
    lineHeight: 29,
    fontWeight: '500',
    color: colors.textMuted,
  },
  list: {
    gap: 12,
  },
  listRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  listMeta: {
    flex: 1,
    gap: 4,
  },
  listTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textStrong,
  },
  listSubtitle: {
    fontSize: 14,
    color: colors.textMuted,
  },
  listAmount: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.textStrong,
  },
});
