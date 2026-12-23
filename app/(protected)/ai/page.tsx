import { AIAssistantPanel } from "@/components/ai-assistant-panel";
import { requireAdmin } from "@/lib/auth";

export default async function AIPage() {
  await requireAdmin();

  return (
    <section className="space-y-4">
      <div>
        <h2 className="section-title">AI Analitika</h2>
        <p className="section-subtitle">
          OpenClaw asistent za poslovne uvide, analizu i preporuke.
        </p>
      </div>
      <AIAssistantPanel />
    </section>
  );
}
