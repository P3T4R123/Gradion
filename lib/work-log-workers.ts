export const WORK_LOG_WORKER_NAMES = ["Radnik1", "Radnik2", "Radnik3", "Radnik4", "Radnik5"] as const;

export function isWorkLogWorker(worker: { name: string; is_active: boolean }) {
  return worker.is_active;
}
