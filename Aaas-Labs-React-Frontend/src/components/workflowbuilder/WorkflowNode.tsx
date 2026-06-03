import { memo, useState } from "react";
import { Handle, Position, NodeProps } from "reactflow";
import {
  Search,
  Network,
  Database,
  FileCode,
  Mail,
  Github,
  MessageCircle,
  Workflow,
  ShieldQuestion,
  Activity,
  Zap,
  Shield,
  Bug,
  Terminal,
  Radio,
} from "lucide-react";
import { NodeType } from "@/types/workflow";

interface NodeConfig {
  title: string;
  subtitle: string;
  poweredBy: string;
  icon: JSX.Element;
  iconBg: string;
  severityColor: string;
  metrics: { label: string; value: string; color?: string }[];
  progress?: number;
  status: string;
  statusColor: string;
  execTime: string;
}

const WorkflowNode = memo(({ type, data, isConnectable }: NodeProps) => {
  const nodeType = type as NodeType;
  const [isHovered, setIsHovered] = useState(false);
  const isTerminalNode = ["email", "github-issue", "slack"].includes(nodeType);

  const formatLabel = (key: string) =>
    key
      .replace(/([A-Z])/g, " $1")
      .replace(/[-_]/g, " ")
      .replace(/\b\w/g, (char) => char.toUpperCase());

  const getNodeConfig = (): NodeConfig => {
    switch (nodeType) {
      case "gobuster":
        return {
          title: "Gobuster",
          subtitle: "Directory and endpoint enumeration scanner.",
          poweredBy: "Gobuster",
          icon: <Search className="w-4 h-4" />,
          iconBg: "bg-gradient-to-br from-pink-500 to-rose-600",
          severityColor: "bg-cyber-amber",
          metrics: [
            { label: "Target", value: data?.config?.targetUrl || "Not set" },
            { label: "Wordlist", value: data?.config?.wordlistPath || "common.txt" },
            { label: "Depth", value: data?.config?.scanDepth || "3" },
          ],
          progress: data?.config?.targetUrl ? 78 : 36,
          status: data?.config?.targetUrl ? "active" : "pending",
          statusColor: data?.config?.targetUrl ? "bg-cyber-amber" : "bg-cyber-purple",
          execTime: data?.config?.targetUrl ? "4m 12s" : "—",
        };
      case "nikto":
      case "nkito":
        return {
          title: "Nikto",
          subtitle: "Web server vulnerability scanner.",
          poweredBy: "Nikto",
          icon: <ShieldQuestion className="w-4 h-4" />,
          iconBg: "bg-gradient-to-br from-indigo-500 to-violet-600",
          severityColor: "bg-cyber-purple",
          metrics: [
            { label: "Target", value: data?.config?.targetUrl || "Not set" },
            { label: "SSL", value: data?.config?.sslEnabled ? "Enabled" : "Disabled" },
            { label: "Tuning", value: data?.config?.scanTuning || "Default" },
          ],
          progress: data?.config?.targetUrl ? 84 : 40,
          status: data?.config?.targetUrl ? "ready" : "pending",
          statusColor: data?.config?.targetUrl ? "bg-cyber-green" : "bg-cyber-purple",
          execTime: data?.config?.targetUrl ? "3m 05s" : "—",
        };
      case "nmap":
        return {
          title: "Nmap",
          subtitle: "Network and port scanning module.",
          poweredBy: "Nmap",
          icon: <Network className="w-4 h-4" />,
          iconBg: "bg-gradient-to-br from-blue-500 to-indigo-600",
          severityColor: "bg-cyber-cyan",
          metrics: [
            { label: "Host", value: data?.config?.targetHost || "Not set" },
            { label: "Ports", value: data?.config?.portRange || "1-1024" },
            { label: "Scan", value: data?.config?.scanType || "SYN" },
          ],
          progress: data?.config?.targetHost ? 92 : 44,
          status: data?.config?.targetHost ? "complete" : "pending",
          statusColor: data?.config?.targetHost ? "bg-cyber-green" : "bg-cyber-purple",
          execTime: data?.config?.targetHost ? "2m 38s" : "—",
        };
      case "sqlmap":
        return {
          title: "SQLMap",
          subtitle: "SQL injection detection module.",
          poweredBy: "SQLMap",
          icon: <Database className="w-4 h-4" />,
          iconBg: "bg-gradient-to-br from-red-500 to-red-700",
          severityColor: "bg-cyber-red",
          metrics: [
            { label: "Target", value: data?.config?.targetUrl || "Not set" },
            { label: "Param", value: data?.config?.parameter || "id" },
            { label: "Risk", value: data?.config?.riskLevel || "Medium" },
          ],
          progress: data?.config?.targetUrl ? 65 : 32,
          status: data?.config?.targetUrl ? "scanning" : "pending",
          statusColor: data?.config?.targetUrl ? "bg-cyber-amber" : "bg-cyber-purple",
          execTime: data?.config?.targetUrl ? "6m 04s" : "—",
        };
      case "wpscan":
        return {
          title: "WPScan",
          subtitle: "WordPress vulnerability scanner.",
          poweredBy: "WPScan",
          icon: <FileCode className="w-4 h-4" />,
          iconBg: "bg-gradient-to-br from-emerald-500 to-green-700",
          severityColor: "bg-cyber-amber",
          metrics: [
            { label: "Target", value: data?.config?.wordpressUrl || "Not set" },
            { label: "Plugins", value: data?.config?.enumeratePlugins ? "Yes" : "No" },
            { label: "Users", value: data?.config?.enumerateUsers ? "Yes" : "No" },
          ],
          progress: data?.config?.wordpressUrl ? 88 : 36,
          status: data?.config?.wordpressUrl ? "ready" : "pending",
          statusColor: data?.config?.wordpressUrl ? "bg-cyber-green" : "bg-cyber-purple",
          execTime: data?.config?.wordpressUrl ? "3m 21s" : "—",
        };
      case "owasp-vulnerabilities":
        return {
          title: "Vulnerability Correlator",
          subtitle: "OWASP Top 10 Analysis",
          poweredBy: "OWASP Scanner",
          icon: <ShieldQuestion className="w-4 h-4" />,
          iconBg: "bg-gradient-to-br from-violet-500 to-purple-700",
          severityColor: "bg-cyber-purple",
          metrics: [
            { label: "Findings", value: "12", color: "text-cyber-amber" },
            { label: "Coverage", value: "OWASP Top 10" },
            { label: "Severity", value: "High" },
          ],
          progress: 100,
          status: "complete",
          statusColor: "bg-cyber-green",
          execTime: "5m 15s",
        };
      case "flow-chart":
        return {
          title: "Data Flow Mapper",
          subtitle: "Visual analysis engine.",
          poweredBy: "Flow Analyzer",
          icon: <Workflow className="w-4 h-4" />,
          iconBg: "bg-gradient-to-br from-cyan-500 to-teal-600",
          severityColor: "bg-cyber-cyan",
          metrics: [
            { label: "Endpoints", value: "6 mapped" },
            { label: "Data Flows", value: "14 traced" },
            { label: "Risks", value: "3 found" },
          ],
          progress: 100,
          status: "complete",
          statusColor: "bg-cyber-green",
          execTime: "1m 42s",
        };
      case "email":
        return {
          title: "Email",
          subtitle: "Send scan reports via email.",
          poweredBy: "SMTP Gateway",
          icon: <Mail className="w-4 h-4" />,
          iconBg: "bg-gradient-to-br from-blue-400 to-blue-600",
          severityColor: "bg-cyber-cyan",
          metrics: [
            { label: "Recipient", value: data?.config?.recipientEmail || "Not set", color: data?.config?.recipientEmail ? "text-cyber-green" : "text-cyber-amber" },
            { label: "Subject", value: data?.config?.subject || "Scan Report" },
            { label: "Attachment", value: data?.config?.reportAttachment ? "Enabled" : "Disabled" },
          ],
          status: data?.config?.recipientEmail ? "ready" : "pending",
          statusColor: data?.config?.recipientEmail ? "bg-cyber-green" : "bg-cyber-purple",
          execTime: "—",
        };
      case "github-issue":
        return {
          title: "GitHub Issue",
          subtitle: "Create GitHub issues automatically from findings.",
          poweredBy: "GitHub API",
          icon: <Github className="w-4 h-4" />,
          iconBg: "bg-gradient-to-br from-gray-600 to-gray-800",
          severityColor: "bg-cyber-purple",
          metrics: [
            { label: "Repository", value: data?.config?.repositoryName || "Not set", color: data?.config?.repositoryName ? "text-cyber-green" : "text-cyber-amber" },
            { label: "Issue Prefix", value: data?.config?.issueTitlePrefix || "AutoIssue" },
            { label: "Severity", value: data?.config?.severityFilter || "Medium" },
          ],
          status: data?.config?.repositoryName ? "ready" : "pending",
          statusColor: data?.config?.repositoryName ? "bg-cyber-green" : "bg-cyber-purple",
          execTime: "—",
        };
      case "slack":
        return {
          title: "Slack",
          subtitle: "Send alerts and scan notifications to Slack.",
          poweredBy: "Slack API",
          icon: <MessageCircle className="w-4 h-4" />,
          iconBg: "bg-gradient-to-br from-green-400 to-emerald-600",
          severityColor: "bg-cyber-green",
          metrics: [
            { label: "Channel", value: data?.config?.channelName || "Not set", color: data?.config?.channelName ? "text-cyber-green" : "text-cyber-amber" },
            { label: "Webhook", value: data?.config?.webhookUrl ? "Connected" : "Missing" },
            { label: "Severity", value: data?.config?.severityFilter || "Medium" },
          ],
          status: data?.config?.webhookUrl ? "ready" : "pending",
          statusColor: data?.config?.webhookUrl ? "bg-cyber-green" : "bg-cyber-purple",
          execTime: "—",
        };
      default:
        return {
          title: "Unknown Module",
          subtitle: "Unregistered",
          poweredBy: "—",
          icon: <Shield className="w-4 h-4" />,
          iconBg: "bg-gray-600",
          severityColor: "bg-gray-500",
          metrics: [],
          status: "idle",
          statusColor: "bg-gray-500",
          execTime: "—",
        };
    }
  };
  const config = getNodeConfig();

  return (
    <div
      className="cyber-node"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Severity indicator stripe */}
      <div className={`cyber-node-severity ${config.severityColor}`} />

      {/* Header */}
      <div className="cyber-node-header">
        <div className={`cyber-node-icon ${config.iconBg} text-white`}>
          {config.icon}
        </div>
        <div className="flex-1 min-w-0">
          <div className="cyber-node-title">{config.title}</div>
          <div className="cyber-node-subtitle">{config.subtitle}</div>
        </div>
        <Activity className="w-3 h-3 text-cyber-cyan telemetry-blink flex-shrink-0" />
      </div>

      {/* Body */}
      <div className="cyber-node-body">
        {config.metrics.map((m, i) => (
          <div key={i} className="cyber-node-metric">
            <span className="cyber-node-metric-label">{m.label}</span>
            <span className={`cyber-node-metric-value ${m.color || ""}`}>
              {m.value}
            </span>
          </div>
        ))}

        {data?.config && Object.keys(data.config).length > 0 && (
          <div className="cyber-node-config-summary mt-2 border-t border-[rgba(255,255,255,0.08)] pt-2">
            {Object.entries(data.config).map(([key, value]) => (
              <div key={key} className="cyber-node-metric">
                <span className="cyber-node-metric-label">{formatLabel(key)}</span>
                <span className="cyber-node-metric-value">{String(value)}</span>
              </div>
            ))}
          </div>
        )}

        {config.progress !== undefined && (
          <div className="cyber-progress-bar mt-1">
            <div
              className="cyber-progress-fill"
              style={{
                width: `${config.progress}%`,
                background: config.progress >= 90
                  ? "var(--cyber-green)"
                  : config.progress >= 50
                  ? "var(--cyber-cyan)"
                  : "var(--cyber-amber)",
              }}
            />
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="cyber-node-footer">
        <div className="cyber-node-status">
          <div className={`cyber-node-status-dot ${config.statusColor}`} />
          <span style={{ color: "var(--cyber-text-muted)" }}>{config.status}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[9px]" style={{ color: "var(--cyber-text-dim)" }}>
            Powered by {config.poweredBy}
          </span>
          {config.execTime !== "—" && (
            <span className="font-mono text-[10px]" style={{ color: "var(--cyber-text-muted)" }}>
              {config.execTime}
            </span>
          )}
        </div>
      </div>

      {/* Handles */}
      <Handle
        type="target"
        position={Position.Left}
        id="in"
        className="cyber-handle"
        isConnectable={isConnectable}
      />
      {!isTerminalNode && (
        <Handle
          type="source"
          position={Position.Right}
          id="out"
          className="cyber-handle"
          isConnectable={isConnectable}
        />
      )}
    </div>
  );
});

export default WorkflowNode;
