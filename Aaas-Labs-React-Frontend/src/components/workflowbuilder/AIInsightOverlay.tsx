import { Sparkles, TrendingUp, ShieldAlert, Route, Lightbulb, X } from "lucide-react";

interface AIInsightOverlayProps {
  visible: boolean;
  onClose: () => void;
}

export default function AIInsightOverlay({ visible, onClose }: AIInsightOverlayProps) {
  if (!visible) return null;

  return (
    <div className="ai-overlay">
      {/* Header */}
      <div className="ai-overlay-header">
        <Sparkles className="w-4 h-4 text-cyber-purple" />
        <span className="text-sm font-semibold" style={{ color: "var(--cyber-text)" }}>
          AI Remediation Engine
        </span>
        <span className="font-mono text-[9px] px-2 py-0.5 rounded-full ml-auto"
          style={{ background: "rgba(124, 58, 237, 0.2)", color: "var(--cyber-purple)" }}>
          BETA
        </span>
        <button onClick={onClose} className="p-1 rounded hover:bg-[var(--cyber-card-hover)] transition-colors"
          style={{ color: "var(--cyber-text-muted)" }}>
          <X className="w-3 h-3" />
        </button>
      </div>

      {/* Risk Score */}
      <div className="ai-overlay-body">
        <div className="flex items-center justify-between p-3 rounded-lg"
          style={{ background: "rgba(124, 58, 237, 0.06)", border: "1px solid rgba(124, 58, 237, 0.15)" }}>
          <div>
            <div className="font-mono text-[10px] uppercase tracking-wider" style={{ color: "var(--cyber-text-dim)" }}>
              Overall Risk Score
            </div>
            <div className="text-2xl font-bold mt-1" style={{ color: "var(--cyber-red)" }}>7.8</div>
            <div className="font-mono text-[9px]" style={{ color: "var(--cyber-text-muted)" }}>CVSS v3.1 — High</div>
          </div>
          <div className="relative w-14 h-14">
            <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
              <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                fill="none" stroke="var(--cyber-border)" strokeWidth="3" />
              <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                fill="none" stroke="var(--cyber-red)" strokeWidth="3"
                strokeDasharray="78, 100" strokeLinecap="round" />
            </svg>
          </div>
        </div>

        {/* Recommendations */}
        <div className="font-mono text-[10px] uppercase tracking-wider mt-1"
          style={{ color: "var(--cyber-text-dim)" }}>
          AI Recommendations
        </div>

        <div className="ai-recommendation">
          <ShieldAlert className="w-4 h-4 text-cyber-red flex-shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-[11px]" style={{ color: "var(--cyber-text)" }}>
              Patch SQL Injection Vulnerability
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: "var(--cyber-text-muted)" }}>
              Parameterize queries on /api/users endpoint. CVSS 9.8
            </div>
          </div>
        </div>

        <div className="ai-recommendation">
          <Route className="w-4 h-4 text-cyber-amber flex-shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-[11px]" style={{ color: "var(--cyber-text)" }}>
              Attack Path: XSS → Session Hijack
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: "var(--cyber-text-muted)" }}>
              Reflected XSS in search param enables cookie theft chain
            </div>
          </div>
        </div>

        <div className="ai-recommendation">
          <Lightbulb className="w-4 h-4 text-cyber-green flex-shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-[11px]" style={{ color: "var(--cyber-text)" }}>
              Update WordPress to 6.4.2+
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: "var(--cyber-text-muted)" }}>
              3 known CVEs patched in latest release. Auto-update recommended.
            </div>
          </div>
        </div>

        <div className="ai-recommendation">
          <TrendingUp className="w-4 h-4 text-cyber-cyan flex-shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-[11px]" style={{ color: "var(--cyber-text)" }}>
              Anomaly: Unusual Port Activity
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: "var(--cyber-text-muted)" }}>
              Port 8443 responding with non-standard TLS handshake
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
