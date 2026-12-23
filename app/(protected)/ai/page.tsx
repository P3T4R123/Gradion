import { AIAssistantPanel } from "@/components/ai-assistant-panel";
import { requireAdmin } from "@/lib/auth";

export default async function AIPage() {
  await requireAdmin();

  return (
    <section className="space-y-4">
      <div>
        <h2 className="section-title">AI analysis</h2>
        <p className="section-subtitle">OpenClaw assistant for business insights, analysis and recommendations.
        </p>
      </div>
      <AIAssistantPanel />
    </section>
  );
}
