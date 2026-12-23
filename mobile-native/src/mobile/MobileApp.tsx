import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { StatusBar } from "expo-status-bar";
import * as WebBrowser from "expo-web-browser";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { webAppUrl } from "../lib/supabase";
import { todayIso } from "../lib/format";
import { getWorkDuration } from "../lib/work-time";
import { colors, radius, spacing } from "../theme";
import { BottomNav, EmptyState, Pill } from "./components";
import { ExpenseScreen } from "./screens/ExpenseScreen";
import { HomeScreen } from "./screens/HomeScreen";
import { HoursScreen } from "./screens/HoursScreen";
import { LoginScreen } from "./screens/LoginScreen";
import { ProjectsScreen } from "./screens/ProjectsScreen";
import { TeamScreen } from "./screens/TeamScreen";
import type {
  ExpenseFormState,
  ExpenseCategory,
  ExpenseRow,
  HoursFormState,
  MaterialCatalogItem,
  MobileFinancials,
  PickedReceipt,
  Profile,
  Project,
  ProjectDocument,
  TabKey,
  UnfinishedItem,
  WorkLogRow,
  Worker,
} from "./types";

import {
  buildMobileUnfinishedItems,
  clearDismissedUnfinishedItemIds,
  readDismissedUnfinishedItemIds,
  writeDismissedUnfinishedItemIds,
} from '../lib/unfinished-items';

const EMPTY_EXPENSE_FORM = (): ExpenseFormState => ({
  scope: "project",
  projectId: "",
  amount: "",
  category: "",
  materialCatalogId: "",
  materialQuantity: "",
  description: "",
  date: todayIso(),
  receipt: null,
});

const EMPTY_HOURS_FORM = (): HoursFormState => ({
  projectId: "",
  workerIds: [],
  startTime: "07:00",
  endTime: "15:00",
  date: todayIso(),
  note: "",
});

const EMPTY_FINANCIALS: MobileFinancials = {
  plan: 0,
  executedNet: 0,
  invoiced: 0,
  remainingToBill: 0,
  executionPct: 0,
  billedPct: 0,
  projects: [],
};

function isManager(profile: Profile | null) {
  return profile?.role === "admin" || profile?.role === "voditelj";
}

function relationName(value: unknown) {
  if (Array.isArray(value)) {
    const first = value[0];
    if (first && typeof first === "object" && typeof (first as { name?: unknown }).name === "string") {
      return { name: (first as { name: string }).name };
    }
    return null;
  }
  if (value && typeof value === "object" && typeof (value as { name?: unknown }).name === "string") {
    return { name: (value as { name: string }).name };
  }
  return null;
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (error && typeof error === "object") {
    const maybeMessage = (error as { message?: unknown }).message;
    const maybeDetails = (error as { details?: unknown }).details;
    if (typeof maybeMessage === "string" && maybeMessage.trim()) {
      return maybeDetails && typeof maybeDetails === "string" && maybeDetails.trim()
        ? `${maybeMessage} (${maybeDetails})`
        : maybeMessage;
    }
  }
  return fallback;
}

function normalizeExpenses(rows: unknown[]): ExpenseRow[] {
  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      id: String(item.id ?? ""),
      project_id: typeof item.project_id === "string" ? item.project_id : null,
      scope: item.scope === "overhead" ? "overhead" : "project",
      amount: Number(item.amount ?? 0),
      category: String(item.category ?? ""),
      description: typeof item.description === "string" ? item.description : null,
      image_url: typeof item.image_url === "string" ? item.image_url : null,
      date: String(item.date ?? ""),
      created_at: String(item.created_at ?? ""),
      projects: relationName(item.projects),
    };
  });
}

function normalizeWorkLogs(rows: unknown[]): WorkLogRow[] {
  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      id: String(item.id ?? ""),
      worker_id: String(item.worker_id ?? ""),
      project_id: String(item.project_id ?? ""),
      hours: Number(item.hours ?? 0),
      start_time: typeof item.start_time === 'string' ? item.start_time : null,
      end_time: typeof item.end_time === 'string' ? item.end_time : null,
      date: String(item.date ?? ""),
      note: typeof item.note === "string" ? item.note : null,
      projects: relationName(item.projects),
      workers: relationName(item.workers),
    };
  });
}

function buildWebUrl(path: string) {
  if (!webAppUrl) return "";
  return `${webAppUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

function normalizeProjectDocuments(rows: {
  costSheets: unknown[];
  certificates: unknown[];
  invoices: unknown[];
  legacyArchives: unknown[];
  projects: Project[];
}): ProjectDocument[] {
  const documents: ProjectDocument[] = [];
  const projectIds = new Set(rows.projects.map((project) => project.id));

  if (webAppUrl) {
    for (const project of rows.projects) {
      documents.push({
        id: `project-${project.id}`,
        project_id: project.id,
        kind: "project",
        title: "Project",
        subtitle: "Overview of the project, finances and archives",
        url: buildWebUrl(`/projects/${project.id}/overview`),
        format: "WEB",
      });
      documents.push({
        id: `unfinished-${project.id}`,
        project_id: project.id,
        kind: "unfinished",
        title: "Unfinished items",
        subtitle: "PDF of the remaining items according to the bills of quantities",
        url: buildWebUrl(`/api/cost-sheets/progress/pdf?projectId=${encodeURIComponent(project.id)}`),
        format: "PDF",
      });
    }
  }

  for (const row of rows.costSheets) {
    const item = row as Record<string, unknown>;
    const id = String(item.id ?? "");
    const projectId = String(item.project_id ?? "");
    if (!id || !projectIds.has(projectId) || !webAppUrl) continue;
    const name = String(item.name ?? "Bill of quantities");
    documents.push({
      id: `cost-sheet-${id}`,
      project_id: projectId,
      kind: "cost_sheet",
      title: `Bill of quantities: ${name}`,
      subtitle: "Export of bills of quantities",
      url: buildWebUrl(`/api/cost-sheets/${id}/export?format=xlsx`),
      format: "XLSX",
    });
    documents.push({
      id: `estimate-${id}`,
      project_id: projectId,
      kind: "estimate",
      title: `Estimated cost: ${name}`,
      subtitle: "Material, labor and expected cost",
      url: buildWebUrl(`/api/cost-sheets/estimates/export?costSheetId=${encodeURIComponent(id)}&format=xlsx`),
      format: "XLSX",
    });
  }

  for (const row of rows.certificates) {
    const item = row as Record<string, unknown>;
    const id = String(item.id ?? "");
    const projectId = String(item.project_id ?? "");
    if (!id || !projectIds.has(projectId) || !webAppUrl) continue;
    const name = String(item.name ?? "Progress certificate");
    documents.push({
      id: `situation-${id}`,
      project_id: projectId,
      kind: "situation",
      title: `Progress certificate: ${name}`,
      subtitle: "PDF progress certificates",
      url: buildWebUrl(`/api/situations/${id}/pdf`),
      format: "PDF",
    });
    documents.push({
      id: `recap-${id}`,
      project_id: projectId,
      kind: "recap",
      title: `Rekapitulacija: ${name}`,
      subtitle: "PDF item recaps",
      url: buildWebUrl(`/api/situations/${id}/recap-export`),
      format: "PDF",
    });
    documents.push({
      id: `situation-items-${id}`,
      project_id: projectId,
      kind: "situation_items",
      title: `List of items: ${name}`,
      subtitle: "PDF list of derived progress certificate items",
      url: buildWebUrl(`/api/situations/${id}/items-pdf`),
      format: "PDF",
    });
    documents.push({
      id: `construction-book-${id}`,
      project_id: projectId,
      kind: "construction_book",
      title: `Construction log: ${name}`,
      subtitle: "Export of construction books",
      url: buildWebUrl(`/api/situations/${id}/construction-book/export`),
      format: "XLSX",
    });
  }

  for (const row of rows.invoices) {
    const item = row as Record<string, unknown>;
    const id = String(item.id ?? "");
    const projectId = String(item.project_id ?? "");
    if (!id || !projectIds.has(projectId) || !webAppUrl) continue;
    documents.push({
      id: `invoice-${id}`,
      project_id: projectId,
      kind: "invoice",
      title: `Account: ${String(item.invoice_no ?? "without a number")}`,
      subtitle: String(item.status ?? "status nepoznat"),
      url: buildWebUrl(`/api/invoices/${id}/pdf`),
      format: "PDF",
    });
  }

  for (const row of rows.legacyArchives) {
    const item = row as Record<string, unknown>;
    const id = String(item.id ?? "");
    const projectId = String(item.project_id ?? "");
    const pdfUrl = String(item.pdf_url ?? "");
    if (!id || !projectIds.has(projectId) || !pdfUrl) continue;
    documents.push({
      id: `legacy-${id}`,
      project_id: projectId,
      kind: "legacy",
      title: String(item.title ?? "Old progress certificate"),
      subtitle: "Archived PDF",
      url: pdfUrl,
      format: "PDF",
    });
  }

  return documents;
}

function buildMobileFinancials(
  projects: Project[],
  certificates: Array<{ id: string; project_id: string; created_at: string }>,
  certificateItems: Array<{ certificate_id: string; line_total: number }>,
  invoices: Array<{ project_id: string; amount: number; status: string }>,
  changes: Array<{ project_id: string; amount: number }>,
): MobileFinancials {
  const latestCertificateByProject = new Map<string, { id: string; createdAt: string }>();
  for (const cert of certificates) {
    const existing = latestCertificateByProject.get(cert.project_id);
    if (!existing || cert.created_at > existing.createdAt) {
      latestCertificateByProject.set(cert.project_id, { id: cert.id, createdAt: cert.created_at });
    }
  }

  const totalByCertificate = new Map<string, number>();
  for (const item of certificateItems) {
    totalByCertificate.set(
      item.certificate_id,
      (totalByCertificate.get(item.certificate_id) ?? 0) + Number(item.line_total ?? 0),
    );
  }

  const invoicedByProject = new Map<string, number>();
  for (const invoice of invoices) {
    if (invoice.status === "cancelled" || invoice.status === "draft") continue;
    invoicedByProject.set(
      invoice.project_id,
      (invoicedByProject.get(invoice.project_id) ?? 0) + Number(invoice.amount ?? 0),
    );
  }

  const changesByProject = new Map<string, number>();
  for (const change of changes) {
    changesByProject.set(
      change.project_id,
      (changesByProject.get(change.project_id) ?? 0) + Number(change.amount ?? 0),
    );
  }

  const rows = projects.map((project) => {
    const plan = Number(project.contract_value ?? 0) + (changesByProject.get(project.id) ?? 0);
    const latestCertificateId = latestCertificateByProject.get(project.id)?.id ?? null;
    const executedNet = latestCertificateId ? totalByCertificate.get(latestCertificateId) ?? 0 : 0;
    // Contract values and situation totals are stored/displayed net of VAT.
    // Keep the progress calculation on the same basis; otherwise a 25% VAT
    // uplift makes an unfinished project appear complete.
    const invoiced = invoicedByProject.get(project.id) ?? 0;
    const remainingToBill = Math.max(0, plan - executedNet);
    return {
      projectId: project.id,
      plan,
      executedNet,
      invoiced,
      remainingToBill,
      executionPct: plan > 0 ? Math.min(100, (executedNet / plan) * 100) : 0,
      billedPct: executedNet > 0 ? Math.min(100, (invoiced / executedNet) * 100) : 0,
    };
  });

  const total = rows.reduce(
    (acc, row) => ({
      plan: acc.plan + row.plan,
      executedNet: acc.executedNet + row.executedNet,
      invoiced: acc.invoiced + row.invoiced,
      remainingToBill: acc.remainingToBill + row.remainingToBill,
    }),
    { plan: 0, executedNet: 0, invoiced: 0, remainingToBill: 0 },
  );

  return {
    ...total,
    executionPct: total.plan > 0 ? Math.min(100, (total.executedNet / total.plan) * 100) : 0,
    billedPct: total.executedNet > 0 ? Math.min(100, (total.invoiced / total.executedNet) * 100) : 0,
    projects: rows,
  };
}

async function uploadReceipt(userId: string, receipt: PickedReceipt) {
  const response = await fetch(receipt.uri);
  const blob = await response.blob();
  const safeName = (receipt.fileName || `receipt-${Date.now()}.jpg`).replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `${userId}/${Date.now()}-${safeName}`;

  const { error } = await supabase.storage.from("receipts").upload(path, blob, {
    contentType: receipt.mimeType || "image/jpeg",
    upsert: false,
  });

  if (error) {
    throw error;
  }

  return supabase.storage.from("receipts").getPublicUrl(path).data.publicUrl;
}

export default function MobileApp() {
  const [booting, setBooting] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [savingExpense, setSavingExpense] = useState(false);
  const [savingHours, setSavingHours] = useState(false);
  const [savingWorker, setSavingWorker] = useState(false);

  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [materials, setMaterials] = useState<MaterialCatalogItem[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategory[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [workLogs, setWorkLogs] = useState<WorkLogRow[]>([]);
  const [projectDocuments, setProjectDocuments] = useState<ProjectDocument[]>([]);
  const [financials, setFinancials] = useState<MobileFinancials>(EMPTY_FINANCIALS);
  const [unfinishedItems, setUnfinishedItems] = useState<UnfinishedItem[]>([]);
  const [dismissedUnfinishedItemIds, setDismissedUnfinishedItemIds] = useState<string[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>("home");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [projectQuery, setProjectQuery] = useState("");
  const [expenseForm, setExpenseForm] = useState<ExpenseFormState>(EMPTY_EXPENSE_FORM);
  const [hoursForm, setHoursForm] = useState<HoursFormState>(EMPTY_HOURS_FORM);

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setAuthError(error.message);
      }
      setSession(data.session ?? null);
      setBooting(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        setProfile(null);
        setProjects([]);
        setWorkers([]);
        setMaterials([]);
        setExpenseCategories([]);
        setExpenses([]);
        setWorkLogs([]);
        setProjectDocuments([]);
        setFinancials(EMPTY_FINANCIALS);
        setUnfinishedItems([]);
        setDismissedUnfinishedItemIds([]);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session) {
      setLoadingData(false);
      return;
    }

    setDismissedUnfinishedItemIds(readDismissedUnfinishedItemIds(session.user.id));
    loadWorkspace(session, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  async function loadWorkspace(currentSession: Session, silent: boolean) {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoadingData(true);
    }
    setWorkspaceError(null);

    try {
      const userId = currentSession.user.id;

      const profileQuery = supabase
        .from("profiles")
        .select("id, role, is_active")
        .eq("id", userId)
        .maybeSingle();

      const projectsQuery = supabase
        .from("projects")
        .select("id, name, client, status, start_date, contract_value")
        .neq("status", "arhiviran")
        .order("start_date", { ascending: false });

      const expensesQuery = supabase
        .from("expenses")
        .select("id, project_id, scope, amount, category, description, image_url, date, created_at, projects(name)")
        .is("deleted_at", null)
        .order("date", { ascending: false })
        .limit(18);

      const materialsQuery = supabase
        .from("material_price_catalog")
        .select("id, name, icon_key, unit, unit_price, is_active")
        .eq("is_active", true)
        .order("name");

      const categoriesQuery = supabase.from("expense_categories").select("id, name").order("name");

      const [profileResult, projectsResult, expensesResult] = await Promise.all([
        profileQuery,
        projectsQuery,
        expensesQuery,
      ]);

      if (profileResult.error) {
        throw profileResult.error;
      }
      if (projectsResult.error) {
        throw projectsResult.error;
      }
      if (expensesResult.error) {
        throw expensesResult.error;
      }

      const nextProfile: Profile = {
        id: String(profileResult.data?.id ?? userId),
        role:
          profileResult.data?.role === "admin" || profileResult.data?.role === "voditelj"
            ? profileResult.data.role
            : "radnik",
        is_active: profileResult.data?.is_active ?? true,
      };

      setProfile(nextProfile);
      const nextProjects = (projectsResult.data ?? []).map((project) => ({
          id: String(project.id),
          name: String(project.name),
          client: project.client ? String(project.client) : null,
          status: String(project.status),
          start_date: project.start_date ? String(project.start_date) : null,
          contract_value: Number(project.contract_value ?? 0),
        }));

      setProjects(nextProjects);
      setExpenses(normalizeExpenses((expensesResult.data ?? []) as unknown[]));

      const [materialsResult, categoriesResult] = await Promise.all([materialsQuery, categoriesQuery]);
      if (materialsResult.error) {
        setMaterials([]);
      } else {
        setMaterials(
          (materialsResult.data ?? []).map((material) => ({
            id: String(material.id),
            name: String(material.name),
            icon_key: material.icon_key ? String(material.icon_key) : null,
            unit: material.unit ? String(material.unit) : null,
            unit_price: Number(material.unit_price ?? 0),
            is_active: material.is_active !== false,
          })),
        );
      }
      if (categoriesResult.error) {
        setExpenseCategories([]);
      } else {
        setExpenseCategories(
          (categoriesResult.data ?? [])
            .map((category) => ({
              id: String(category.id),
              name: String(category.name ?? "").trim(),
            }))
            .filter((category) => category.name && category.name !== "__new__" && category.name !== "Nova kategorija"),
        );
      }

      const [
        certificatesResult,
        certificateItemsResult,
        invoicesResult,
        changesResult,
        costSheetItemsResult,
      ] = await Promise.all([
        supabase.from("progress_certificates").select("id, project_id, cost_sheet_id, created_at"),
        supabase
          .from("progress_certificate_items")
          .select("certificate_id, cost_sheet_item_id, executed_quantity, line_total"),
        supabase.from("invoices").select("project_id, amount, status"),
        supabase.from("project_change_orders").select("project_id, amount, status").eq("status", "approved"),
        supabase
          .from("cost_sheet_items")
          .select("id, cost_sheet_id, position, item_type, parent_item_id, code, sub_label, description, unit, quantity, unit_price")
          .is("deleted_at", null),
      ]);

      const [costSheetsDocsResult, certificateDocsResult, invoiceDocsResult, legacyDocsResult] = await Promise.all([
        supabase.from("cost_sheets").select("id, project_id, name, status, created_at").order("created_at", { ascending: false }),
        supabase
          .from("progress_certificates")
          .select("id, project_id, name, status, created_at")
          .order("created_at", { ascending: false }),
        supabase
          .from("invoices")
          .select("id, project_id, invoice_no, amount, status, issue_date")
          .order("issue_date", { ascending: false }),
        supabase
          .from("legacy_situation_archives")
          .select("id, project_id, title, pdf_url, created_at")
          .order("created_at", { ascending: false }),
      ]);

      setProjectDocuments(
        normalizeProjectDocuments({
          costSheets: costSheetsDocsResult.error ? [] : ((costSheetsDocsResult.data ?? []) as unknown[]),
          certificates: certificateDocsResult.error ? [] : ((certificateDocsResult.data ?? []) as unknown[]),
          invoices: invoiceDocsResult.error ? [] : ((invoiceDocsResult.data ?? []) as unknown[]),
          legacyArchives: legacyDocsResult.error ? [] : ((legacyDocsResult.data ?? []) as unknown[]),
          projects: nextProjects,
        }),
      );

      if (costSheetsDocsResult.error || costSheetItemsResult.error) {
        setUnfinishedItems([]);
      } else {
        setUnfinishedItems(
          buildMobileUnfinishedItems({
            projects: nextProjects,
            sheets: (costSheetsDocsResult.data ?? []).map((row) => ({
              id: String(row.id),
              project_id: String(row.project_id ?? ''),
              name: String(row.name ?? "Bill of quantities"),
            })),
            items: (costSheetItemsResult.data ?? []).map((row) => ({
              id: String(row.id),
              cost_sheet_id: String(row.cost_sheet_id ?? ''),
              position: row.position,
              item_type: row.item_type,
              parent_item_id: row.parent_item_id,
              code: row.code,
              sub_label: row.sub_label,
              description: row.description,
              unit: row.unit,
              quantity: row.quantity,
              unit_price: row.unit_price,
            })),
            certificates: certificatesResult.error
              ? []
              : (certificatesResult.data ?? []).map((row) => ({
                  id: String(row.id),
                  cost_sheet_id: String(row.cost_sheet_id ?? ''),
                })),
            certificateItems: certificateItemsResult.error
              ? []
              : (certificateItemsResult.data ?? []).map((row) => ({
                  certificate_id: String(row.certificate_id ?? ''),
                  cost_sheet_item_id: String(row.cost_sheet_item_id ?? ''),
                  executed_quantity: row.executed_quantity,
                })),
          }),
        );
      }

      if (
        certificatesResult.error ||
        certificateItemsResult.error ||
        invoicesResult.error ||
        changesResult.error
      ) {
        setFinancials(buildMobileFinancials(nextProjects, [], [], [], []));
      } else {
        setFinancials(
          buildMobileFinancials(
            nextProjects,
            (certificatesResult.data ?? []).map((row) => ({
              id: String(row.id),
              project_id: String(row.project_id ?? ""),
              created_at: String(row.created_at ?? ""),
            })),
            (certificateItemsResult.data ?? []).map((row) => ({
              certificate_id: String(row.certificate_id ?? ""),
              line_total: Number(row.line_total ?? 0),
            })),
            (invoicesResult.data ?? []).map((row) => ({
              project_id: String(row.project_id ?? ""),
              amount: Number(row.amount ?? 0),
              status: String(row.status ?? ""),
            })),
            (changesResult.data ?? []).map((row) => ({
              project_id: String(row.project_id ?? ""),
              amount: Number(row.amount ?? 0),
            })),
          ),
        );
      }

      if (isManager(nextProfile)) {
        const [workersResult, workLogsResult] = await Promise.all([
          supabase
            .from("workers")
            .select("id, name, hourly_rate, pay_basis, daily_rate, daily_mode, daily_hours, is_active")
            .order("name"),
          supabase
            .from("work_logs")
            .select("id, worker_id, project_id, hours, start_time, end_time, date, note, workers(name), projects(name)")
            .is("deleted_at", null)
            .order("date", { ascending: false })
            .limit(1000),
        ]);

        if (workersResult.error) {
          throw workersResult.error;
        }
        if (workLogsResult.error) {
          throw workLogsResult.error;
        }

        setWorkers(
          (workersResult.data ?? []).map((worker) => ({
            id: String(worker.id),
            name: String(worker.name),
            hourly_rate: Number(worker.hourly_rate ?? 0),
            pay_basis: worker.pay_basis === 'daily' ? 'daily' : 'hourly',
            daily_rate: Number(worker.daily_rate ?? 0),
            daily_mode: worker.daily_mode === 'proportional' ? 'proportional' : 'full',
            daily_hours: Number(worker.daily_hours ?? 8),
            is_active: Boolean(worker.is_active),
          })),
        );
        setWorkLogs(normalizeWorkLogs((workLogsResult.data ?? []) as unknown[]));
      } else {
        setWorkers([]);
        setWorkLogs([]);
      }
    } catch (error) {
      const message = getErrorMessage(error, "Error loading data.");
      console.error("loadWorkspace failed", error);
      setWorkspaceError(message);
    } finally {
      setLoadingData(false);
      setRefreshing(false);
    }
  }

  const filteredProjects = useMemo(() => {
    const needle = projectQuery.trim().toLowerCase();
    if (!needle) return projects;
    return projects.filter((project) => {
      const haystack = `${project.name} ${project.client ?? ""}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [projectQuery, projects]);

  const selectedProject = useMemo(
    () => projects.find((project) => project.id === selectedProjectId) ?? null,
    [projects, selectedProjectId],
  );

  const selectedProjectExpenses = useMemo(
    () => expenses.filter((expense) => expense.project_id === selectedProjectId),
    [expenses, selectedProjectId],
  );

  const selectedProjectLogs = useMemo(
    () => workLogs.filter((log) => log.project_id === selectedProjectId),
    [workLogs, selectedProjectId],
  );

  const selectedProjectDocuments = useMemo(
    () => projectDocuments.filter((document) => document.project_id === selectedProjectId),
    [projectDocuments, selectedProjectId],
  );

  const visibleUnfinishedItems = useMemo(() => {
    const dismissed = new Set(dismissedUnfinishedItemIds);
    return unfinishedItems.filter((item) => !dismissed.has(item.id));
  }, [dismissedUnfinishedItemIds, unfinishedItems]);

  const hiddenUnfinishedCount = unfinishedItems.length - visibleUnfinishedItems.length;

  const selectedProjectUnfinishedItems = useMemo(
    () => visibleUnfinishedItems.filter((item) => item.project_id === selectedProjectId),
    [selectedProjectId, visibleUnfinishedItems],
  );

  function handleDismissUnfinishedItem(itemId: string) {
    if (!session) return;
    setDismissedUnfinishedItemIds((current) => {
      if (current.includes(itemId)) return current;
      const next = [...current, itemId];
      writeDismissedUnfinishedItemIds(session.user.id, next);
      return next;
    });
  }

  function handleRestoreUnfinishedItems() {
    if (!session) return;
    clearDismissedUnfinishedItemIds(session.user.id);
    setDismissedUnfinishedItemIds([]);
  }

  async function handleLogin() {
    if (!email.trim() || !password) {
      setAuthError("Enter your email and password.");
      return;
    }
    setSigningIn(true);
    setAuthError(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        setAuthError(error.message);
      }
    } catch (error) {
      const message = getErrorMessage(error, "Login failed.");
      setAuthError(
        message === "Network request failed"
          ? "Login failed due to network error. Check the internet on your mobile phone and try again."
          : message,
      );
    } finally {
      setSigningIn(false);
    }
  }

  async function handleRegister() {
    if (!email.trim() || !password) {
      setAuthError("Enter email and password.");
      return;
    }
    if (password.length < 8) {
      setAuthError("Password must have at least 8 characters.");
      return;
    }
    if (!webAppUrl) {
      setAuthError("Registration is currently unavailable. Try again later.");
      return;
    }
    setSigningIn(true);
    setAuthError(null);
    try {
      const { error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: `${webAppUrl}/auth/confirm?next=/login?registered=1` },
      });
      if (error) throw error;
      setAuthError("Registration has been received. Confirm email; the Gradion administrator then activates the access.");
    } catch (error) {
      setAuthError(getErrorMessage(error, "Registration failed."));
    } finally {
      setSigningIn(false);
    }
  }

  async function handleGoogleLogin() {
    setSigningIn(true);
    setAuthError(null);
    try {
      const redirectTo = "gradionmobile://auth/callback";
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (error) throw error;
      if (!data.url) throw new Error("Google login is not available.");

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== "success" || !result.url) return;
      const code = new URL(result.url).searchParams.get("code");
      if (!code) throw new Error("Google did not return the login code.");
      const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
      if (exchangeError) throw exchangeError;
    } catch (error) {
      setAuthError(getErrorMessage(error, "Google login failed."));
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setEmail("");
    setPassword("");
    setActiveTab("home");
  }

  async function pickReceiptImage() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Dozvola je potrebna", "Allow access to the gallery so we can add an account.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: "images",
      allowsEditing: false,
      quality: 0.75,
    });

    if (result.canceled || result.assets.length === 0) return;
    const asset = result.assets[0];
    setExpenseForm((current) => ({
      ...current,
      receipt: {
        uri: asset.uri,
        fileName: asset.fileName ?? `account - ${Date.now()} .jpg`,
        mimeType: asset.mimeType ?? "image/jpeg",
      },
    }));
  }

  async function pickReceiptFile() {
    const result = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "image/*"],
      multiple: false,
      copyToCacheDirectory: true,
    });

    if (result.canceled || result.assets.length === 0) return;
    const asset = result.assets[0];
    setExpenseForm((current) => ({
      ...current,
      receipt: {
        uri: asset.uri,
        fileName: asset.name || `account - ${Date.now()}`,
        mimeType: asset.mimeType || "application/octet-stream",
      },
    }));
  }

  async function handlePickReceipt() {
    Alert.alert("Add an account", "Choose an image or PDF as on the web entry.", [
      { text: "Slika", onPress: () => void pickReceiptImage() },
      { text: "PDF / file", onPress: () => void pickReceiptFile() },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  async function handleCreateExpenseCategory(name: string) {
    if (!session || !profile || !isManager(profile)) return;
    const value = name.trim();
    if (!value || value === "__new__" || value === "Nova kategorija") return;

    const exists = expenseCategories.some((category) => category.name.toLocaleLowerCase("hr") === value.toLocaleLowerCase("hr"));
    if (exists) {
      setExpenseForm((current) => ({ ...current, category: value }));
      return;
    }

    const { data, error } = await supabase
      .from("expense_categories")
      .insert({ name: value, created_by: session.user.id })
      .select("id, name")
      .single();

    if (error) {
      Alert.alert("No category added", getErrorMessage(error, "Unknown error."));
      return;
    }

    const nextCategory = { id: String(data.id), name: String(data.name) };
    setExpenseCategories((current) =>
      [...current, nextCategory].sort((a, b) => a.name.localeCompare(b.name, "hr")),
    );
    setExpenseForm((current) => ({ ...current, category: nextCategory.name }));
  }

  async function handleCreateExpense() {
    if (!session) return;

    const amount = Number(expenseForm.amount.replace(",", "."));
    const material = materials.find((item) => item.id === expenseForm.materialCatalogId);
    const materialQuantity = Number(expenseForm.materialQuantity.replace(",", "."));
    const materialAmount =
      material && Number.isFinite(materialQuantity) && materialQuantity > 0
        ? materialQuantity * Number(material.unit_price ?? 0)
        : 0;
    const resolvedAmount = Number.isFinite(amount) && amount > 0 ? amount : materialAmount;
    if (!Number.isFinite(resolvedAmount) || resolvedAmount <= 0) {
      Alert.alert("Check the amount", "Enter the amount or select the material and quantity.");
      return;
    }
    if (expenseForm.scope === "project" && !expenseForm.projectId) {
      Alert.alert("Select a project", "The project is mandatory for the project cost.");
      return;
    }
    if (!expenseForm.category.trim()) {
      Alert.alert("Enter the category", "The cost category is required.");
      return;
    }
    if (!expenseForm.date.trim()) {
      Alert.alert("Enter the date", "The date is mandatory.");
      return;
    }

    setSavingExpense(true);
    try {
      let imageUrl: string | null = null;
      if (expenseForm.receipt) {
        imageUrl = await uploadReceipt(session.user.id, expenseForm.receipt);
      }

      const { error } = await supabase.from("expenses").insert({
        project_id: expenseForm.scope === "project" ? expenseForm.projectId : null,
        scope: expenseForm.scope,
        amount: resolvedAmount,
        category: expenseForm.category.trim() || (expenseForm.materialCatalogId ? "materijal" : "ostalo"),
        description: expenseForm.description.trim() || (material ? `${material.name}${materialQuantity > 0 ? ` (${materialQuantity} ${material.unit ?? "kom"})` : ""}` : null),
        material_catalog_id: expenseForm.materialCatalogId || null,
        material_quantity: Number.isFinite(materialQuantity) && materialQuantity > 0 ? materialQuantity : null,
        image_url: imageUrl,
        date: expenseForm.date.trim(),
        created_by: session.user.id,
      });

      if (error) {
        throw error;
      }

      Alert.alert("Saved", "The cost is saved in the same database as the web application.");
      setExpenseForm((current) => ({
        ...EMPTY_EXPENSE_FORM(),
        scope: current.scope,
        projectId: current.projectId,
        date: todayIso(),
      }));
      setActiveTab("home");
      await loadWorkspace(session, true);
    } catch (error) {
      Alert.alert("Save failed", getErrorMessage(error, "Unknown error."));
    } finally {
      setSavingExpense(false);
    }
  }

  async function handleCreateHours() {
    if (!session || !profile || !isManager(profile)) return;

    if (savingHours) return;
    const duration = getWorkDuration(hoursForm.startTime, hoursForm.endTime);
    if (!hoursForm.projectId || hoursForm.workerIds.length === 0 || !hoursForm.date.trim()) {
      Alert.alert("Missing data", "The project, at least one worker and the date are mandatory.");
      return;
    }
    if (!duration) {
      Alert.alert("Check the weather", "Choose a different start and end time.");
      return;
    }

    setSavingHours(true);
    try {
      const { error } = await supabase.from("work_logs").insert(
        hoursForm.workerIds.map((worker_id) => ({
          worker_id,
          project_id: hoursForm.projectId,
          hours: duration.hours,
          start_time: hoursForm.startTime,
          end_time: hoursForm.endTime,
          date: hoursForm.date.trim(),
          note: hoursForm.note.trim() || null,
        })),
      );

      if (error) {
        throw error;
      }

      Alert.alert("Saved", "Working hours have been saved.");
      setHoursForm(EMPTY_HOURS_FORM());
      setActiveTab("home");
      await loadWorkspace(session, true);
    } catch (error) {
      Alert.alert("Save failed", getErrorMessage(error, "Unknown error."));
    } finally {
      setSavingHours(false);
    }
  }

  async function handleCreateWorker(name: string, rate: number, basis: 'hourly'|'daily', dailyMode: 'full'|'proportional') {
    if (!session || !isManager(profile) || savingWorker) return false;
    setSavingWorker(true);
    try {
      const { error } = await supabase.from("workers").insert({ name, hourly_rate: basis==='hourly'?rate:0,
        pay_basis:basis,daily_rate:basis==='daily'?rate:0,daily_mode:dailyMode,daily_hours:8,is_active:true });
      if (error) throw error;
      Alert.alert("Saved", "The worker has been added.");
      await loadWorkspace(session, true);
      return true;
    } catch (error) {
      Alert.alert("Save failed", getErrorMessage(error, "Worker not added."));
      return false;
    } finally {
      setSavingWorker(false);
    }
  }

  function handleSetWorkerActive(worker: Worker, active: boolean) {
    if (!session || !isManager(profile)) return;
    const update = async () => {
      try {
        const { error } = await supabase.from("workers").update({ is_active: active }).eq("id", worker.id);
        if (error) throw error;
        Alert.alert("Saved", active ? "The worker was returned." : "The worker has been deactivated.");
        await loadWorkspace(session, true);
      } catch (error) {
        Alert.alert("The change failed", getErrorMessage(error, "Try again."));
      }
    };
    if (active) {
      void update();
      return;
    }
    Alert.alert("Deactivate the worker?", "The history of its hours remains preserved.", [
      { text: "Cancel", style: "cancel" },
      { text: "Deactivate", style: "destructive", onPress: () => void update() },
    ]);
  }

  function handleToggleWorker(workerId: string) {
    setHoursForm((current) => ({
      ...current,
      workerIds: current.workerIds.includes(workerId)
        ? current.workerIds.filter((id) => id !== workerId)
        : [...current.workerIds, workerId],
    }));
  }

  function renderTab() {
    if (!profile) return null;

    if (activeTab === "projects") {
      return (
        <ProjectsScreen
          query={projectQuery}
          onQueryChange={setProjectQuery}
          projects={filteredProjects}
          financials={financials}
          selectedProject={selectedProject}
          projectExpenses={selectedProjectExpenses}
          projectLogs={selectedProjectLogs}
          projectDocuments={selectedProjectDocuments}
          unfinishedItems={selectedProjectUnfinishedItems}
          onDismissUnfinishedItem={handleDismissUnfinishedItem}
          onOpenProject={(project) => setSelectedProjectId(project.id)}
          onCloseProject={() => setSelectedProjectId(null)}
        />
      );
    }

    if (activeTab === "expense") {
      return (
        <ExpenseScreen
          form={expenseForm}
          projects={projects}
          materials={materials}
          categories={expenseCategories.map((category) => category.name)}
          canCreateCategory={isManager(profile)}
          submitting={savingExpense}
          onChange={(patch) => setExpenseForm((current) => ({ ...current, ...patch }))}
          onCreateCategory={handleCreateExpenseCategory}
          onPickReceipt={handlePickReceipt}
          onClearReceipt={() => setExpenseForm((current) => ({ ...current, receipt: null }))}
          onSubmit={handleCreateExpense}
        />
      );
    }

    if (activeTab === "hours") {
      return (
        <HoursScreen
          form={hoursForm}
          projects={projects}
          workers={workers}
          submitting={savingHours}
          enabled={isManager(profile)}
          onChange={(patch) => setHoursForm((current) => ({ ...current, ...patch }))}
          onToggleWorker={handleToggleWorker}
          onSubmit={handleCreateHours}
        />
      );
    }

    if (activeTab === "team" && isManager(profile)) {
      return (
        <TeamScreen
          workers={workers}
          projects={projects}
          workLogs={workLogs}
          savingWorker={savingWorker}
          onSaveWorker={handleCreateWorker}
          onSetWorkerActive={handleSetWorkerActive}
          onWorkerUpdated={() => { if(session) void loadWorkspace(session,true); }}
        />
      );
    }

    return (
      <HomeScreen
        profile={profile}
        expenses={expenses}
        workLogs={workLogs}
        workers={workers}
        financials={financials}
        unfinishedItems={visibleUnfinishedItems}
        hiddenUnfinishedCount={hiddenUnfinishedCount}
        onDismissUnfinishedItem={handleDismissUnfinishedItem}
        onRestoreUnfinishedItems={handleRestoreUnfinishedItems}
        onSignOut={handleSignOut}
      />
    );
  }

  if (booting) {
    return (
      <SafeAreaView style={styles.bootScreen}>
        <StatusBar style="light" backgroundColor="#000000" translucent={false} />
        <ActivityIndicator color={colors.ink} size="large" />
        <Text style={styles.bootText}>I'm running a mobile app...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" backgroundColor="#000000" translucent={false} />
      {!session ? (
        <ScrollView contentContainerStyle={styles.authScroll}>
          <LoginScreen
            email={email}
            password={password}
            error={authError}
            loading={signingIn}
            onEmailChange={setEmail}
            onPasswordChange={setPassword}
            onSubmit={handleLogin}
            onRegister={handleRegister}
            onGoogleSignIn={handleGoogleLogin}
          />
        </ScrollView>
      ) : (
        <View style={styles.appShell}>
          {workspaceError ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerTitle}>Error loading</Text>
              <Text style={styles.errorBannerCopy}>{workspaceError}</Text>
            </View>
          ) : null}

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  if (session) {
                    loadWorkspace(session, true);
                  }
                }}
              />
            }
          >
            {loadingData || !profile ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator color={colors.ink} size="large" />
                <Text style={styles.loadingText}>
                  {workspaceError
                    ? "I am unable to retrieve data from the database. Try pulling the screen to refresh or log in again."
                    : "Loading data from the Supabase database..."}
                </Text>
              </View>
            ) : !profile.is_active ? (
              <View style={styles.lockedScreen}>
                <EmptyState
                  title="The account is not active"
                  subtitle="The login went through, but the profile is marked as inactive. Tell the admin to activate your access."
                />
                <Pill label="Sign out" onPress={handleSignOut} />
              </View>
            ) : (
              renderTab()
            )}
          </ScrollView>

          <BottomNav
            active={activeTab}
            items={[
              { key: "home", label: "Today", icon: "⌂", onPress: () => setActiveTab("home") },
              { key: "projects", label: "Projects", icon: "▤", onPress: () => setActiveTab("projects") },
              { key: "expense", label: "Expense", icon: "＋", onPress: () => setActiveTab("expense") },
              { key: "hours", label: "Hours", icon: "◷", onPress: () => setActiveTab("hours") },
              ...(isManager(profile)
                ? [{ key: "team", label: "Team", icon: "♙", onPress: () => setActiveTab("team") }]
                : []),
            ]}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  bootScreen: {
    flex: 1,
    backgroundColor: colors.canvas,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
  },
  bootText: {
    fontSize: 15,
    color: colors.textMuted,
  },
  authScroll: {
    flexGrow: 1,
    padding: spacing.lg,
    backgroundColor: colors.canvas,
  },
  lockedScreen: {
    flex: 1,
    justifyContent: "center",
    gap: spacing.lg,
    padding: spacing.lg,
  },
  appShell: {
    flex: 1,
    backgroundColor: colors.canvas,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    gap: spacing.md,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  errorBanner: {
    borderWidth: 1,
    borderColor: "#E7C1C1",
    backgroundColor: "#FFF1F1",
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 4,
  },
  errorBannerTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.danger,
  },
  errorBannerCopy: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.danger,
  },
  loadingBox: {
    paddingTop: spacing.xl,
    alignItems: "center",
    gap: spacing.md,
  },
  loadingText: {
    fontSize: 15,
    color: colors.textMuted,
  },
});
