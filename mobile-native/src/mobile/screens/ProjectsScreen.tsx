import { Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useState } from "react";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { formatCurrency, formatDateLong } from "../../lib/format";
import { supabase, supabaseUrl, webAppUrl } from "../../lib/supabase";
import { colors, radius, spacing } from "../../theme";
import { AppTextInput, EmptyState, Pill, ProgressBar, ScreenHeader, SectionCard, StatCard } from "../components";
import type { ExpenseRow, MobileFinancials, Project, ProjectDocument, UnfinishedItem, WorkLogRow } from "../types";

function pct(value: number) {
  return `${Math.round(Math.max(0, Math.min(100, value)))}%`;
}

export function ProjectsScreen({
  query,
  onQueryChange,
  projects,
  financials,
  selectedProject,
  projectExpenses,
  projectLogs,
  projectDocuments,
  unfinishedItems,
  onDismissUnfinishedItem,
  onOpenProject,
  onCloseProject,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  projects: Project[];
  financials: MobileFinancials;
  selectedProject: Project | null;
  projectExpenses: ExpenseRow[];
  projectLogs: WorkLogRow[];
  projectDocuments: ProjectDocument[];
  unfinishedItems: UnfinishedItem[];
  onDismissUnfinishedItem: (itemId: string) => void;
  onOpenProject: (project: Project) => void;
  onCloseProject: () => void;
}) {
  const [unfinishedOpen, setUnfinishedOpen] = useState(false);
  const selectedFinancials = selectedProject
    ? financials.projects.find((row) => row.projectId === selectedProject.id)
    : null;
  const unfinishedDocument = projectDocuments.find((document) => document.kind === "unfinished");
  const regularDocuments = projectDocuments.filter((document) => document.kind !== "unfinished");

  async function openDocument(document: ProjectDocument) {
    try {
      const isProtectedApiDocument = Boolean(webAppUrl) && document.url.startsWith(`${webAppUrl}/api/`);

      if (isProtectedApiDocument) {
        const { data } = await supabase.auth.getSession();
        const accessToken = data.session?.access_token;
        if (!accessToken) {
          Alert.alert("Sesija je istekla", "Prijavi se ponovno pa pokušaj otvoriti dokument.");
          return;
        }

        const extension = document.format.toLowerCase() === "xlsx" ? "xlsx" : "pdf";
        const safeName = document.title
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-zA-Z0-9_-]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 80) || "dokument";
        const target = new File(Paths.cache, `${safeName}.${extension}`);
        const downloaded = await File.downloadFileAsync(document.url, target, {
          headers: { Authorization: `Bearer ${accessToken}` },
          idempotent: true,
        });

        if (!(await Sharing.isAvailableAsync())) {
          Alert.alert("Dokument je preuzet", `Datoteka je spremljena u privremenu memoriju: ${downloaded.name}`);
          return;
        }

        await Sharing.shareAsync(downloaded.uri, {
          mimeType: extension === "xlsx"
            ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            : "application/pdf",
          dialogTitle: `Otvori ${document.title}`,
        });
        return;
      }

      let url = document.url;
      const storagePrefix = `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/receipts/`;
      if (url.startsWith(storagePrefix)) {
        const path = decodeURIComponent(url.slice(storagePrefix.length));
        const { data, error } = await supabase.storage.from("receipts").createSignedUrl(path, 60);
        if (error) throw error;
        url = data.signedUrl;
      }

      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        Alert.alert("Ne mogu otvoriti dokument", "Mobitel nema aplikaciju za otvaranje ovog linka.");
        return;
      }
      await Linking.openURL(url);
    } catch (error) {
      const message = error instanceof Error && error.message.includes("403")
        ? "Nemaš dozvolu za ovaj dokument ili je sesija istekla. Prijavi se ponovno."
        : "Pokušaj ponovno ili otvori dokument iz web aplikacije.";
      Alert.alert("Ne mogu otvoriti dokument", message);
    }
  }

  return (
    <View style={styles.container}>
      <ScreenHeader
        eyebrow="Terenski pregled"
        title="Projekti"
        subtitle="Pretrazi aktivne projekte i otvori sazetak bez desktop tablica."
      />

      <AppTextInput
        placeholder="Pretrazi po nazivu ili klijentu"
        value={query}
        onChangeText={onQueryChange}
      />

      <View style={styles.projectList}>
        {projects.length === 0 ? (
          <EmptyState title="Nema rezultata" subtitle="Probaj drugi pojam ili provjeri imas li aktivne projekte." />
        ) : (
          projects.map((project) => (
            <Pressable key={project.id} style={styles.projectCard} onPress={() => onOpenProject(project)}>
              {(() => {
                const projectFinancials = financials.projects.find((row) => row.projectId === project.id);
                return (
                  <>
              <View style={styles.projectHeader}>
                <Text style={styles.projectTitle}>{project.name}</Text>
                <Pill label={project.status} active={project.status === "aktivan"} />
              </View>
              <Text style={styles.projectSubtitle}>{project.client || "Bez klijenta"}</Text>
                    <View style={styles.progressBlock}>
                      <View style={styles.progressLabels}>
                        <Text style={styles.progressLabel}>Izvedeno {pct(projectFinancials?.executionPct ?? 0)}</Text>
                        <Text style={styles.progressValue}>
                          {formatCurrency(projectFinancials?.executedNet ?? 0)}
                        </Text>
                      </View>
                      <ProgressBar value={projectFinancials?.executionPct ?? 0} />
                    </View>
              <Text style={styles.projectMeta}>
                      Preostalo: {formatCurrency(projectFinancials?.remainingToBill ?? project.contract_value ?? 0)}
                    </Text>
                    <Text style={styles.projectMeta}>
                Start: {formatDateLong(project.start_date)} · Ugovor: {formatCurrency(project.contract_value || 0)}
              </Text>
                  </>
                );
              })()}
            </Pressable>
          ))
        )}
      </View>

      <Modal visible={Boolean(selectedProject)} animationType="slide" onRequestClose={onCloseProject}>
        <ScrollView style={styles.modalScreen} contentContainerStyle={styles.modalContent}>
          <ScreenHeader
            eyebrow="Detalj projekta"
            title={selectedProject?.name ?? ""}
            subtitle={selectedProject?.client || "Bez klijenta"}
            rightAction={<Pill label="Zatvori" onPress={onCloseProject} />}
          />

          <SectionCard title="Osnovno">
            <View style={styles.detailStats}>
              <StatCard label="Ugovor" value={formatCurrency(selectedProject?.contract_value || 0)} />
              <StatCard
                label="Izvedeno"
                value={formatCurrency(selectedFinancials?.executedNet ?? 0)}
                meta={pct(selectedFinancials?.executionPct ?? 0)}
                tone="ink"
              />
              <StatCard
                label="Preostalo"
                value={formatCurrency(selectedFinancials?.remainingToBill ?? selectedProject?.contract_value ?? 0)}
                tone="accent"
              />
            </View>
            <ProgressBar value={selectedFinancials?.executionPct ?? 0} />
            <Text style={styles.detailRow}>Status: {selectedProject?.status ?? "-"}</Text>
            <Text style={styles.detailRow}>Start: {formatDateLong(selectedProject?.start_date)}</Text>
          </SectionCard>

          <SectionCard>
            <Pressable style={styles.collapsibleHeader} onPress={() => setUnfinishedOpen((open) => !open)} accessibilityRole="button" accessibilityState={{ expanded: unfinishedOpen }}>
              <Text style={styles.collapsibleTitle}>Nedovrsene stavke</Text>
              <Text style={styles.collapsibleToggle}>{unfinishedOpen ? "Sakrij" : "Otvori"}</Text>
            </Pressable>
            {unfinishedOpen ? <>
            {unfinishedItems.length === 0 ? (
              <EmptyState
                title="Nema nedovršenih stavki"
                subtitle="Sve su stavke izvedene ili skrivene."
              />
            ) : (
              <View style={styles.todoList}>
                {unfinishedItems.map((item) => (
                  <View key={item.id} style={styles.todoItem}>
                    <View style={styles.todoMarker} />
                    <View style={styles.todoCopy}>
                      <Text style={styles.todoTitle}>{item.description}</Text>
                      <Text style={styles.todoSubtitle}>{item.sheet_name}</Text>
                      <Text style={styles.todoMeta}>
                        {item.display_code} · preostalo {item.remaining_quantity.toLocaleString("hr-HR")} {item.unit}
                        {item.remaining_amount > 0 ? ` · ${formatCurrency(item.remaining_amount)}` : ""}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Sakrij nedovršenu stavku ${item.description}`}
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
            {unfinishedDocument ? (
              <Pressable style={styles.pdfButton} onPress={() => openDocument(unfinishedDocument)}>
                <Text style={styles.pdfButtonText}>Izvezi PDF</Text>
              </Pressable>
            ) : null}
            </> : null}
          </SectionCard>

          <SectionCard title="Dokumenti">
            {regularDocuments.length === 0 ? (
              <EmptyState title="Nema dokumenata" subtitle="Za ovaj projekt jos nema dostupnih PDF/export dokumenata." />
            ) : (
              <View style={styles.documentList}>
                {regularDocuments.map((document) => (
                  <View key={document.id} style={styles.documentItem}>
                    <View style={styles.documentCopy}>
                      <View style={styles.documentTitleRow}>
                        <Text style={styles.documentTitle}>{document.title}</Text>
                        <Text style={styles.documentBadge}>{document.format}</Text>
                      </View>
                      <Text style={styles.documentSubtitle}>{document.subtitle}</Text>
                    </View>
                    <Pressable style={styles.documentButton} onPress={() => openDocument(document)}>
                      <Text style={styles.documentButtonText}>Otvori / preuzmi</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
          </SectionCard>

          <SectionCard title="Zadnji troskovi">
            {projectExpenses.length === 0 ? (
              <EmptyState title="Nema troskova" subtitle="Ovaj projekt jos nema mobilno vidljive troskove." />
            ) : (
              <View style={styles.detailList}>
                {projectExpenses.slice(0, 6).map((expense) => (
                  <View key={expense.id} style={styles.detailItem}>
                    <Text style={styles.detailTitle}>{expense.category}</Text>
                    <Text style={styles.detailText}>{formatDateLong(expense.date)}</Text>
                    <Text style={styles.detailStrong}>{formatCurrency(expense.amount)}</Text>
                  </View>
                ))}
              </View>
            )}
          </SectionCard>

          <SectionCard title="Zadnji sati">
            {projectLogs.length === 0 ? (
              <EmptyState title="Nema satnica" subtitle="Za ovaj projekt joÅ¡ nema zadnjih unosa sati." />
            ) : (
              <View style={styles.detailList}>
                {projectLogs.slice(0, 6).map((log) => (
                  <View key={log.id} style={styles.detailItem}>
                    <Text style={styles.detailTitle}>{log.workers?.name ?? "Radnik"}</Text>
                    <Text style={styles.detailText}>{formatDateLong(log.date)}</Text>
                    <Text style={styles.detailStrong}>{Number(log.hours).toFixed(1)} h</Text>
                  </View>
                ))}
              </View>
            )}
          </SectionCard>
        </ScrollView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  projectList: {
    gap: spacing.md,
  },
  collapsibleHeader: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  collapsibleTitle: { fontSize: 20, fontWeight: "700", color: colors.textStrong },
  collapsibleToggle: { fontSize: 14, fontWeight: "800", color: colors.ink },
  projectCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  projectHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  projectTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: "700",
    color: colors.textStrong,
  },
  projectSubtitle: {
    fontSize: 15,
    color: colors.textMuted,
  },
  projectMeta: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
  },
  progressBlock: {
    gap: spacing.sm,
    marginTop: 2,
  },
  progressLabels: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  progressLabel: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.textStrong,
  },
  progressValue: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.success,
  },
  modalScreen: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  modalContent: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  detailRow: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.textStrong,
  },
  detailStats: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
  },
  detailList: {
    gap: 10,
  },
  detailItem: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 2,
  },
  detailTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.textStrong,
  },
  detailText: {
    fontSize: 13,
    color: colors.textMuted,
  },
  detailStrong: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.textStrong,
  },
  documentList: {
    gap: 10,
  },
  documentItem: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
    backgroundColor: colors.surface,
  },
  documentCopy: {
    gap: 4,
  },
  documentTitleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  documentTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: "800",
    lineHeight: 20,
    color: colors.textStrong,
  },
  documentSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  documentBadge: {
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: colors.hero,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 11,
    fontWeight: "800",
    color: colors.ink,
  },
  documentButton: {
    minHeight: 42,
    borderRadius: radius.md,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  documentButtonText: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.surface,
  },
  todoList: {
    gap: 10,
  },
  todoItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
  },
  todoMarker: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 5,
    backgroundColor: colors.warning,
  },
  todoCopy: {
    flex: 1,
    gap: 3,
  },
  todoTitle: {
    fontSize: 15,
    fontWeight: "800",
    lineHeight: 20,
    color: colors.textStrong,
  },
  todoSubtitle: {
    fontSize: 13,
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
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.hero,
  },
  todoDismissPressed: {
    opacity: 0.65,
  },
  todoDismissText: {
    fontSize: 24,
    lineHeight: 26,
    fontWeight: "700",
    color: colors.textStrong,
  },
  pdfButton: {
    minHeight: 42,
    borderWidth: 1,
    borderColor: colors.ink,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  pdfButtonText: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.ink,
  },
});
