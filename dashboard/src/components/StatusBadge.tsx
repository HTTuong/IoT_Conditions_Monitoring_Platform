import type { HealthStatus } from "../health";

const LABEL: Record<HealthStatus, string> = {
  healthy: "Healthy",
  degraded: "Degraded",
  critical: "Critical",
  silent: "Silent",
};

// Shape + label carry the meaning; color is a third cue, never the only one.
const ICON: Record<HealthStatus, string> = {
  healthy: "✓",
  degraded: "!",
  critical: "✕",
  silent: "–",
};

export function StatusBadge({ status }: { status: HealthStatus }) {
  return (
    <span className={`status status-${status}`}>
      <span className="status-icon" aria-hidden="true">
        {ICON[status]}
      </span>
      {LABEL[status]}
    </span>
  );
}
