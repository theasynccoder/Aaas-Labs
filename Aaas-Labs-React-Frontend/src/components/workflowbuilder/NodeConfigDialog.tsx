import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { NodeType } from "@/types/workflow";

interface NodeConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nodeType: NodeType;
  initialData?: any;
  onSave: (data: any) => void;
}

const NodeConfigDialog = ({
  open,
  onOpenChange,
  nodeType,
  initialData,
  onSave,
}: NodeConfigDialogProps) => {
  const [targetUrl, setTargetUrl] = useState(initialData?.targetUrl || "");
  const [wordlistPath, setWordlistPath] = useState(initialData?.wordlistPath || "");
  const [scanDepth, setScanDepth] = useState(initialData?.scanDepth || "3");
  const [sslEnabled, setSslEnabled] = useState(initialData?.sslEnabled || false);
  const [scanTuning, setScanTuning] = useState(initialData?.scanTuning || "Default");
  const [targetHost, setTargetHost] = useState(initialData?.targetHost || "");
  const [portRange, setPortRange] = useState(initialData?.portRange || "1-1024");
  const [scanType, setScanType] = useState(initialData?.scanType || "SYN");
  const [parameter, setParameter] = useState(initialData?.parameter || "id");
  const [riskLevel, setRiskLevel] = useState(initialData?.riskLevel || "Medium");
  const [wordpressUrl, setWordpressUrl] = useState(initialData?.wordpressUrl || "");
  const [enumeratePlugins, setEnumeratePlugins] = useState(initialData?.enumeratePlugins || false);
  const [enumerateUsers, setEnumerateUsers] = useState(initialData?.enumerateUsers || false);
  const [recipientEmail, setRecipientEmail] = useState(initialData?.recipientEmail || "");
  const [subject, setSubject] = useState(initialData?.subject || "Scan Report");
  const [reportAttachment, setReportAttachment] = useState(initialData?.reportAttachment !== false); // Default to true
  const [repositoryName, setRepositoryName] = useState(initialData?.repositoryName || "");
  const [issueTitlePrefix, setIssueTitlePrefix] = useState(initialData?.issueTitlePrefix || "[Security]");
  const [severityFilter, setSeverityFilter] = useState(initialData?.severityFilter || "Medium");
  const [webhookUrl, setWebhookUrl] = useState(initialData?.webhookUrl || "");
  const [channelName, setChannelName] = useState(initialData?.channelName || "");

  const githubRepos: string[] = JSON.parse(
    localStorage.getItem("repos") || "[]"
  );

  useEffect(() => {
    setTargetUrl(initialData?.targetUrl || "");
    setWordlistPath(initialData?.wordlistPath || "");
    setScanDepth(initialData?.scanDepth || "3");
    setSslEnabled(initialData?.sslEnabled || false);
    setScanTuning(initialData?.scanTuning || "Default");
    setTargetHost(initialData?.targetHost || "");
    setPortRange(initialData?.portRange || "1-1024");
    setScanType(initialData?.scanType || "SYN");
    setParameter(initialData?.parameter || "id");
    setRiskLevel(initialData?.riskLevel || "Medium");
    setWordpressUrl(initialData?.wordpressUrl || "");
    setEnumeratePlugins(initialData?.enumeratePlugins || false);
    setEnumerateUsers(initialData?.enumerateUsers || false);
    setRecipientEmail(initialData?.recipientEmail || "");
    setSubject(initialData?.subject || "Scan Report");
    setReportAttachment(initialData?.reportAttachment !== false); // Default to true
    setRepositoryName(initialData?.repositoryName || "");
    setIssueTitlePrefix(initialData?.issueTitlePrefix || "[Security]");
    setSeverityFilter(initialData?.severityFilter || "Medium");
    setWebhookUrl(initialData?.webhookUrl || "");
    setChannelName(initialData?.channelName || "");
  }, [initialData, open]);

  const handleSave = () => {
    let configData = {};

    switch (nodeType) {
      case "gobuster":
        configData = { targetUrl, wordlistPath, scanDepth };
        break;
      case "nikto":
      case "nkito":
        configData = { targetUrl, sslEnabled, scanTuning };
        break;
      case "nmap":
        configData = { targetHost, portRange, scanType };
        break;
      case "sqlmap":
        configData = { targetUrl, parameter, riskLevel };
        break;
      case "wpscan":
        configData = { wordpressUrl, enumeratePlugins, enumerateUsers };
        break;
      case "email":
        configData = { recipientEmail, subject, reportAttachment };
        break;
      case "github-issue":
        configData = { repositoryName, issueTitlePrefix, severityFilter };
        break;
      case "slack":
        configData = { webhookUrl, channelName, severityFilter };
        break;
      default:
        configData = {};
    }

    onSave(configData);
    onOpenChange(false);
  };

  const renderField = () => {
    switch (nodeType) {
      case "gobuster":
        return (
          <>
            <div className="space-y-2">
              <Label htmlFor="targetUrl">Target URL</Label>
              <Input
                id="targetUrl"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://example.com"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="wordlistPath">Wordlist Path</Label>
              <Input
                id="wordlistPath"
                value={wordlistPath}
                onChange={(e) => setWordlistPath(e.target.value)}
                placeholder="/wordlists/common.txt"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="scanDepth">Scan Depth</Label>
              <Input
                id="scanDepth"
                value={scanDepth}
                onChange={(e) => setScanDepth(e.target.value)}
                placeholder="3"
              />
            </div>
          </>
        );
      case "nikto":
      case "nkito":
        return (
          <>
            <div className="space-y-2">
              <Label htmlFor="targetUrl">Target URL</Label>
              <Input
                id="targetUrl"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://example.com"
              />
            </div>
            <div className="space-y-2">
              <Label className="flex items-center justify-between" htmlFor="sslEnabled">
                <span>SSL Enabled</span>
                <input
                  id="sslEnabled"
                  type="checkbox"
                  checked={sslEnabled}
                  onChange={(e) => setSslEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border border-[var(--cyber-border)] bg-[var(--cyber-surface)]"
                />
              </Label>
            </div>
            <div className="space-y-2">
              <Label htmlFor="scanTuning">Scan Tuning</Label>
              <Select value={scanTuning} onValueChange={setScanTuning}>
                <SelectTrigger>
                  <SelectValue placeholder="Select tuning" />
                </SelectTrigger>
                <SelectContent>
                  {['Default', 'Safe', 'Intense', 'Custom'].map((option) => (
                    <SelectItem key={option} value={option}>{option}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </>
        );
      case "nmap":
        return (
          <>
            <div className="space-y-2">
              <Label htmlFor="targetHost">Target Host</Label>
              <Input
                id="targetHost"
                value={targetHost}
                onChange={(e) => setTargetHost(e.target.value)}
                placeholder="192.168.1.1"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="portRange">Port Range</Label>
              <Input
                id="portRange"
                value={portRange}
                onChange={(e) => setPortRange(e.target.value)}
                placeholder="1-65535"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="scanType">Scan Type</Label>
              <Select value={scanType} onValueChange={setScanType}>
                <SelectTrigger>
                  <SelectValue placeholder="Select scan type" />
                </SelectTrigger>
                <SelectContent>
                  {['SYN', 'Connect', 'UDP', 'Service'].map((option) => (
                    <SelectItem key={option} value={option}>{option}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </>
        );
      case "sqlmap":
        return (
          <>
            <div className="space-y-2">
              <Label htmlFor="targetUrl">Target URL</Label>
              <Input
                id="targetUrl"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://example.com/page?id=1"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="parameter">Parameter</Label>
              <Input
                id="parameter"
                value={parameter}
                onChange={(e) => setParameter(e.target.value)}
                placeholder="id"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="riskLevel">Risk Level</Label>
              <Select value={riskLevel} onValueChange={setRiskLevel}>
                <SelectTrigger>
                  <SelectValue placeholder="Select risk level" />
                </SelectTrigger>
                <SelectContent>
                  {['Low', 'Medium', 'High', 'Critical'].map((option) => (
                    <SelectItem key={option} value={option}>{option}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </>
        );
      case "wpscan":
        return (
          <>
            <div className="space-y-2">
              <Label htmlFor="wordpressUrl">WordPress URL</Label>
              <Input
                id="wordpressUrl"
                value={wordpressUrl}
                onChange={(e) => setWordpressUrl(e.target.value)}
                placeholder="https://example.com"
              />
            </div>
            <div className="space-y-2">
              <Label className="flex items-center justify-between" htmlFor="enumeratePlugins">
                <span>Enumerate Plugins</span>
                <input
                  id="enumeratePlugins"
                  type="checkbox"
                  checked={enumeratePlugins}
                  onChange={(e) => setEnumeratePlugins(e.target.checked)}
                  className="h-4 w-4 rounded border border-[var(--cyber-border)] bg-[var(--cyber-surface)]"
                />
              </Label>
            </div>
            <div className="space-y-2">
              <Label className="flex items-center justify-between" htmlFor="enumerateUsers">
                <span>Enumerate Users</span>
                <input
                  id="enumerateUsers"
                  type="checkbox"
                  checked={enumerateUsers}
                  onChange={(e) => setEnumerateUsers(e.target.checked)}
                  className="h-4 w-4 rounded border border-[var(--cyber-border)] bg-[var(--cyber-surface)]"
                />
              </Label>
            </div>
          </>
        );
      case "email":
        return (
          <>
            <div className="space-y-2">
              <Label htmlFor="recipientEmail">Recipient Email</Label>
              <Input
                id="recipientEmail"
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="user@example.com"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="subject">Subject</Label>
              <Input
                id="subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Security scan report"
              />
            </div>
            <div className="flex items-center space-x-3">
              <input
                id="reportAttachment"
                type="checkbox"
                checked={reportAttachment}
                onChange={(e) => setReportAttachment(e.target.checked)}
                className="h-4 w-4 rounded border border-[var(--cyber-border)] bg-[var(--cyber-surface)] cursor-pointer"
              />
              <Label htmlFor="reportAttachment" className="cursor-pointer font-medium">
                Attach PDF Report to Email
              </Label>
            </div>
          </>
        );
      case "github-issue":
        return (
          <>
            <div className="space-y-2">
              <Label htmlFor="repositoryName">Repository Name</Label>
              <Select value={repositoryName} onValueChange={setRepositoryName}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a repository" />
                </SelectTrigger>
                <SelectContent>
                  {githubRepos.map((repoName) => (
                    <SelectItem key={repoName} value={repoName}>{repoName}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="issueTitlePrefix">Issue Title Prefix</Label>
              <Input
                id="issueTitlePrefix"
                value={issueTitlePrefix}
                onChange={(e) => setIssueTitlePrefix(e.target.value)}
                placeholder="[Security]"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="severityFilter">Severity Filter</Label>
              <Select value={severityFilter} onValueChange={setSeverityFilter}>
                <SelectTrigger>
                  <SelectValue placeholder="Select severity" />
                </SelectTrigger>
                <SelectContent>
                  {['Low', 'Medium', 'High', 'Critical'].map((option) => (
                    <SelectItem key={option} value={option}>{option}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </>
        );
      case "slack":
        return (
          <>
            <div className="space-y-2">
              <Label htmlFor="webhookUrl">Webhook URL</Label>
              <Input
                id="webhookUrl"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://hooks.slack.com/services/..."
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="channelName">Channel Name</Label>
              <Input
                id="channelName"
                value={channelName}
                onChange={(e) => setChannelName(e.target.value)}
                placeholder="#security-alerts"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="severityFilter">Severity Filter</Label>
              <Select value={severityFilter} onValueChange={setSeverityFilter}>
                <SelectTrigger>
                  <SelectValue placeholder="Select severity" />
                </SelectTrigger>
                <SelectContent>
                  {['Low', 'Medium', 'High', 'Critical'].map((option) => (
                    <SelectItem key={option} value={option}>{option}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </>
        );
      default:
        return (
          <div className="text-sm text-[var(--cyber-text-muted)]">
            No configurable settings available for this node.
          </div>
        );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Configure {nodeType.replace("-", " ")} Node</DialogTitle>
          <DialogDescription>
            {nodeType === "email" && "Set delivery settings for the email notifier."}
            {nodeType === "github-issue" && "Define how issues are created from findings."}
            {nodeType === "slack" && "Configure Slack alerts and alert filtering."}
            {nodeType === "gobuster" && "Configure web enumeration targets and wordlists."}
            {(nodeType === "nikto" || nodeType === "nkito") && "Configure web server scan targets and tuning."}
            {nodeType === "nmap" && "Configure host, ports, and scan mode."}
            {nodeType === "sqlmap" && "Configure SQL injection targets and risk settings."}
            {nodeType === "wpscan" && "Configure WordPress scan targets and enumeration options."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {renderField()}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default NodeConfigDialog;
