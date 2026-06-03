import { useState } from "react";
import {
  Shield, AlertTriangle, Activity, Clock, ChevronRight, ChevronLeft,
  Server, Wifi, Bug, Terminal, TrendingUp, Eye,
} from "lucide-react";

const mockEvents = [
  { time: "16:04", msg: "Port scan initiated on target", severity: "info" },
  { time: "16:03", msg: "SQLi vulnerability detected — CRITICAL", severity: "critical" },
  { time: "16:02", msg: "Directory enumeration 78% complete", severity: "info" },
  { time: "16:01", msg: "WordPress plugin vuln: CVE-2024-1234", severity: "high" },
  { time: "16:00", msg: "Nmap OS fingerprint: Linux 5.15", severity: "info" },
  { time: "15:59", msg: "Gobuster found /admin endpoint", severity: "medium" },
  { time: "15:58", msg: "Workflow execution started", severity: "info" },
  { time: "15:57", msg: "Queue worker assigned — node-03", severity: "info" },
];

const severityColors: Record<string, string> = {
  critical: "var(--cyber-red)",
  high: "var(--cyber-orange)",
  medium: "var(--cyber-amber)",
  low: "var(--cyber-cyan)",
  info: "var(--cyber-text-dim)",
};

interface DashboardPanelProps {
  nodeCount: number;
  isRunning: boolean;
}

export default function DashboardPanel({ nodeCount, isRunning }: DashboardPanelProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <>
      {/* Toggle button */}
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="absolute right-0 top-1/2 -translate-y-1/2 z-20 p-2 rounded-l-lg"
        style={{
          right: collapsed ? 0 : 320,
          background: "var(--cyber-card)",
          border: "1px solid var(--cyber-border)",
          borderRight: "none",
          color: "var(--cyber-text-muted)",
          transition: "right 0.3s cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        {collapsed ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
      </button>

      {/* Panel */}
      <div className={`intel-panel ${collapsed ? "collapsed" : ""}`}>
        {/* Header */}
        <div className="intel-panel-header">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 text-cyber-cyan" />
            <span className="text-sm font-semibold" style={{ color: "var(--cyber-text)" }}>
              Intelligence Feed
            </span>
          </div>
          <div className="flex items-center gap-1">
            <div className={`w-2 h-2 rounded-full ${isRunning ? "bg-cyber-green" : "bg-cyber-amber"}`}
              style={{ animation: isRunning ? "status-pulse 1.5s ease-in-out infinite" : "none" }} />
            <span className="font-mono text-[10px]" style={{ color: "var(--cyber-text-muted)" }}>
              {isRunning ? "LIVE" : "IDLE"}
            </span>
          </div>
        </div>

        {/* Scan Summary */}
        <div className="intel-panel-section">
          <div className="intel-panel-title">Scan Overview</div>
          <div className="grid grid-cols-2 gap-3">
            {[
              { icon: <Server className="w-3 h-3" />, label: "Nodes", value: String(nodeCount), color: "var(--cyber-cyan)" },
              { icon: <Activity className="w-3 h-3" />, label: "Active", value: isRunning ? String(Math.max(1, nodeCount - 2)) : "0", color: "var(--cyber-green)" },
              { icon: <Bug className="w-3 h-3" />, label: "Vulns", value: "31", color: "var(--cyber-red)" },
              { icon: <Clock className="w-3 h-3" />, label: "Runtime", value: "16m 15s", color: "var(--cyber-amber)" },
            ].map((item, i) => (
              <div key={i} className="flex items-center gap-2 p-2 rounded-lg" style={{ background: "rgba(22, 27, 34, 0.6)" }}>
                <div style={{ color: item.color }}>{item.icon}</div>
                <div>
                  <div className="font-mono text-[10px]" style={{ color: "var(--cyber-text-dim)" }}>{item.label}</div>
                  <div className="font-mono text-sm font-semibold" style={{ color: item.color }}>{item.value}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Severity Distribution */}
        <div className="intel-panel-section">
          <div className="intel-panel-title">Severity Distribution</div>
          {[
            { label: "Critical", count: 3, pct: 15, color: "var(--cyber-red)" },
            { label: "High", count: 8, pct: 35, color: "var(--cyber-orange)" },
            { label: "Medium", count: 12, pct: 55, color: "var(--cyber-amber)" },
            { label: "Low", count: 6, pct: 25, color: "var(--cyber-cyan)" },
            { label: "Info", count: 2, pct: 10, color: "var(--cyber-text-dim)" },
          ].map((s, i) => (
            <div key={i} className="intel-severity-bar">
              <span className="font-mono w-14 text-[10px]" style={{ color: s.color }}>{s.label}</span>
              <div className="intel-severity-fill">
                <div className="intel-severity-fill-inner" style={{ width: `${s.pct}%`, background: s.color }} />
              </div>
              <span className="font-mono text-[10px] w-4 text-right" style={{ color: "var(--cyber-text-muted)" }}>{s.count}</span>
            </div>
          ))}
        </div>

        {/* Attack Surface */}
        <div className="intel-panel-section">
          <div className="intel-panel-title">Attack Surface</div>
          <div className="flex flex-col gap-2">
            {[
              { label: "Open Ports", value: "47", icon: <Wifi className="w-3 h-3" /> },
              { label: "Exposed Endpoints", value: "23", icon: <Terminal className="w-3 h-3" /> },
              { label: "Injection Points", value: "5", icon: <Bug className="w-3 h-3" /> },
              { label: "Risk Score", value: "7.8 / 10", icon: <TrendingUp className="w-3 h-3" /> },
            ].map((item, i) => (
              <div key={i} className="flex items-center justify-between px-2 py-1.5 rounded" style={{ background: "rgba(22, 27, 34, 0.4)" }}>
                <div className="flex items-center gap-2">
                  <span style={{ color: "var(--cyber-text-dim)" }}>{item.icon}</span>
                  <span className="font-mono text-[10px]" style={{ color: "var(--cyber-text-muted)" }}>{item.label}</span>
                </div>
                <span className="font-mono text-[11px] font-semibold" style={{ color: "var(--cyber-text)" }}>{item.value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Live Event Feed */}
        <div className="intel-panel-section" style={{ borderBottom: "none" }}>
          <div className="intel-panel-title">Live Event Feed</div>
          <div className="intel-event-feed">
            {mockEvents.map((evt, i) => (
              <div key={i} className="intel-event-item">
                <span className="intel-event-time">{evt.time}</span>
                <div className="w-1.5 h-1.5 rounded-full mt-1 flex-shrink-0"
                  style={{ background: severityColors[evt.severity] }} />
                <span className="text-[10px] leading-tight" style={{ color: "var(--cyber-text-muted)" }}>
                  {evt.msg}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
