import { useState, useCallback, memo } from "react";
import { Handle, Position, NodeProps } from "reactflow";
import { CalendarClock, Globe, Github, AlertTriangle, Radio, Zap, Settings2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataSource, Frequency } from "@/types/workflow";
import { useWorkflowStore } from "@/lib/store";
import { useReactFlow } from "reactflow";
import { Input } from "@/components/ui/input";

const TriggerNode = memo(({ id, data, isConnectable }: NodeProps) => {
  const [open, setOpen] = useState(false);
  const [dataSource, setDataSource] = useState<DataSource>(data?.dataSource || "Domain");
  const [sourceUrl, setSourceUrl] = useState(data?.sourceUrl || "");
  const [frequency, setFrequency] = useState<Frequency>(data?.frequency || "2hr");
  const [showWarning, setShowWarning] = useState(false);
  const { setActiveDataSource } = useWorkflowStore();
  const { getNodes, getEdges, setNodes } = useReactFlow();

  const hasConnectedNodes = useCallback(() => {
    const nodes = getNodes();
    const edges = getEdges();
    return nodes.length > 1 || edges.length > 0;
  }, [getNodes, getEdges]);

  const updateNodeData = useCallback(() => {
    if (dataSource !== data?.dataSource && hasConnectedNodes()) {
      setShowWarning(true);
      return;
    }
    setNodes((nodes) =>
      nodes.map((node) => {
        if (node.id === id) {
          return { ...node, data: { dataSource, frequency, sourceUrl } };
        }
        return node;
      })
    );
    setActiveDataSource(dataSource);
    toast.success("Trigger updated", {
      description: `Data source set to ${dataSource} with ${frequency} frequency`,
    });
    setOpen(false);
    setShowWarning(false);
  }, [dataSource, frequency, sourceUrl, id, setNodes, setActiveDataSource, hasConnectedNodes]);

  const truncateUrl = (url: string, max: number = 30) =>
    url.length > max ? url.substring(0, max) + "..." : url;

  return (
    <>
      <div className="cyber-trigger-node">
        {/* Pulse ring */}
        <div className="cyber-trigger-pulse" />

        {/* Header */}
        <div className="cyber-node-header" style={{ borderBottom: "1px solid rgba(0, 212, 255, 0.15)" }}>
          <div className="cyber-node-icon bg-gradient-to-br from-cyan-500 to-blue-600 text-white" style={{ borderRadius: "50%" }}>
            <Radio className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="cyber-node-title" style={{ color: "var(--cyber-cyan)" }}>
              Workflow Trigger
            </div>
            <div className="cyber-node-subtitle">Orchestration Entry Point</div>
          </div>
          <Zap className="w-3 h-3 text-cyber-cyan telemetry-blink flex-shrink-0" />
        </div>

        {/* Body */}
        <div className="cyber-node-body">
          <div className="cyber-node-metric">
            <span className="cyber-node-metric-label">Source</span>
            <span className="cyber-node-metric-value flex items-center gap-1">
              {dataSource === "Domain" ? (
                <Globe className="w-3 h-3 text-cyber-cyan" />
              ) : (
                <Github className="w-3 h-3 text-cyber-purple" />
              )}
              {dataSource}
            </span>
          </div>
          <div className="cyber-node-metric">
            <span className="cyber-node-metric-label">Interval</span>
            <span className="cyber-node-metric-value">{frequency}</span>
          </div>
          {sourceUrl && (
            <div className="cyber-node-metric">
              <span className="cyber-node-metric-label">Target</span>
              <span className="cyber-node-metric-value text-cyber-cyan text-[9px]">
                {truncateUrl(sourceUrl)}
              </span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="cyber-node-footer" style={{ borderTop: "1px solid rgba(0, 212, 255, 0.1)" }}>
          <div className="cyber-node-status">
            <div className="cyber-node-status-dot bg-cyber-green" />
            <span style={{ color: "var(--cyber-text-muted)" }}>active</span>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <button className="cmd-btn cmd-btn-ghost" style={{ padding: "3px 8px", fontSize: "10px" }}>
                <Settings2 className="w-3 h-3" />
                Configure
              </button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[425px] bg-[var(--cyber-surface)] border-[var(--cyber-border)] text-[var(--cyber-text)]">
              <DialogHeader>
                <DialogTitle className="text-[var(--cyber-text)]">Configure Trigger</DialogTitle>
                <DialogDescription className="text-[var(--cyber-text-muted)]">
                  Set the data source and execution frequency for your workflow.
                </DialogDescription>
              </DialogHeader>
              {showWarning && (
                <Alert variant="destructive" className="mb-4">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Warning</AlertTitle>
                  <AlertDescription>
                    You can't change the Data source first clear all the nodes
                  </AlertDescription>
                  <div className="flex mt-4 gap-2">
                    <Button variant="outline" onClick={() => setShowWarning(false)}>Back</Button>
                  </div>
                </Alert>
              )}
              {!showWarning && (
                <>
                  <div className="space-y-4 py-4">
                    <div className="space-y-2 w-full">
                      <label className="text-sm font-medium text-[var(--cyber-text)]">Data Source</label>
                      <Select value={dataSource} onValueChange={(v) => setDataSource(v as DataSource)}>
                        <SelectTrigger className="w-full bg-[var(--cyber-card)] border-[var(--cyber-border)] text-[var(--cyber-text)]">
                          <SelectValue placeholder="Select data source" />
                        </SelectTrigger>
                        <SelectContent className="bg-[var(--cyber-card)] border-[var(--cyber-border)]">
                          <SelectItem value="Domain">
                            <div className="flex items-center gap-2"><Globe className="w-4 h-4" /><span>Domain</span></div>
                          </SelectItem>
                          <SelectItem value="GitHub">
                            <div className="flex items-center gap-2"><Github className="w-4 h-4" /><span>GitHub</span></div>
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-[var(--cyber-text)]">Source URL</label>
                      <Input
                        value={sourceUrl}
                        onChange={(e) => setSourceUrl(e.target.value)}
                        placeholder="Enter source url"
                        className="w-full bg-[var(--cyber-card)] border-[var(--cyber-border)] text-[var(--cyber-text)]"
                        name="sourceUrl" id="sourceUrl" type="url"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-[var(--cyber-text)]">Frequency</label>
                      <Select value={frequency} onValueChange={(v) => setFrequency(v as Frequency)}>
                        <SelectTrigger className="w-full bg-[var(--cyber-card)] border-[var(--cyber-border)] text-[var(--cyber-text)]">
                          <SelectValue placeholder="Select frequency" />
                        </SelectTrigger>
                        <SelectContent className="bg-[var(--cyber-card)] border-[var(--cyber-border)]">
                          <SelectItem value="2hr">Every 2 hours</SelectItem>
                          <SelectItem value="4hr">Every 4 hours</SelectItem>
                          <SelectItem value="6hr">Every 6 hours</SelectItem>
                          <SelectItem value="12hr">Every 12 hours</SelectItem>
                          <SelectItem value="1 day">Once a day</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <DialogFooter>
                    <Button onClick={updateNodeData} className="bg-[var(--cyber-cyan)] text-[var(--cyber-bg)] hover:opacity-90">
                      Save Changes
                    </Button>
                  </DialogFooter>
                </>
              )}
            </DialogContent>
          </Dialog>
        </div>

        <Handle type="source" position={Position.Right} id="out" className="cyber-handle" isConnectable={isConnectable} />
      </div>
    </>
  );
});

export default TriggerNode;
