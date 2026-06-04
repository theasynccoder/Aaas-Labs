import { useEffect, useState, useRef, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ReactFlow, Background, Controls, useNodesState, useEdgesState, addEdge,
  Panel, Connection, Edge, useReactFlow, MarkerType, NodeTypes,
  ReactFlowProvider, NodeMouseHandler, Node,
} from "reactflow";
import "reactflow/dist/style.css";
import { toast } from "sonner";
import {
  ArrowLeft, Save, Plus, Trash, X, FileDown, Play, Sparkles, Radio,
  Shield, Activity, ChevronDown, FileText,
} from "lucide-react";
import { useTheme } from "@/components/shared/ThemeProvider";
import { Button } from "@/components/ui/button";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup,
  DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import TriggerNode from "@/components/workflowbuilder/TriggerNode";
import WorkflowNode from "@/components/workflowbuilder/WorkflowNode";
import EmptyState from "@/components/dashboard/workflow/EmptyState";
import NodeConfigDialog from "@/components/workflowbuilder/NodeConfigDialog";
import DashboardPanel from "@/components/workflowbuilder/DashboardPanel";
import AIInsightOverlay from "@/components/workflowbuilder/AIInsightOverlay";
import { useWorkflowStore } from "@/lib/store";
import { workflowApi } from "@/hooks/useWorkflow";
import {
  DataSource, Workflow, NodeType, WorkflowNode as WorkflowNodeType,
} from "@/types/workflow";
import { v4 as uuidv4 } from "uuid";
import "reactflow/dist/style.css";
import useAuth from "@/hooks/useAuth";

const nodeTypes: NodeTypes = {
  trigger: TriggerNode,
  gobuster: WorkflowNode,
  nikto: WorkflowNode,
  nkito: WorkflowNode,
  nmap: WorkflowNode,
  sqlmap: WorkflowNode,
  wpscan: WorkflowNode,
  "owasp-vulnerabilities": WorkflowNode,
  "flow-chart": WorkflowNode,
  email: WorkflowNode,
  "github-issue": WorkflowNode,
  slack: WorkflowNode,
};

const TERMINAL_NODE_TYPES = ["email", "github-issue", "slack"];

// Enterprise node labels for the Add Node dropdown
const NODE_LABELS: Record<string, { enterprise: string; tool: string }> = {
  gobuster: { enterprise: "Recon Engine", tool: "Gobuster" },
  nikto: { enterprise: "Web Vulnerability Scanner", tool: "Nikto" },
  nkito: { enterprise: "Web Vulnerability Scanner", tool: "Nikto" },
  nmap: { enterprise: "Network Intelligence", tool: "Nmap" },
  sqlmap: { enterprise: "Injection Analyzer", tool: "SQLMap" },
  wpscan: { enterprise: "CMS Threat Scanner", tool: "WPScan" },
  "owasp-vulnerabilities": { enterprise: "Vulnerability Correlator", tool: "OWASP" },
  "flow-chart": { enterprise: "Data Flow Mapper", tool: "Flow Analyzer" },
  email: { enterprise: "Alert Dispatcher", tool: "Email" },
  "github-issue": { enterprise: "Remediation Tracker", tool: "GitHub" },
  slack: { enterprise: "Team Alerting", tool: "Slack" },
};

const WorkflowBuilderContent = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    workflows, fetchWorkflowById, updateWorkflow, setActiveWorkflow,
    activeDataSource, setActiveDataSource, isLoading, error,
  } = useWorkflowStore();

  const { theme } = useTheme();
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [configNodeId, setConfigNodeId] = useState<string | null>(null);
  const [configNodeType, setConfigNodeType] = useState<NodeType | null>(null);
  const [configNodeData, setConfigNodeData] = useState<any>(null);
  const [showConfigDialog, setShowConfigDialog] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [isDownloadingReport, setIsDownloadingReport] = useState(false);
  const [showAI, setShowAI] = useState(false);

  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const reactFlowInstance = useReactFlow();

  useEffect(() => {
    const loadWorkflow = async () => {
      if (id) {
        const found = workflows.find((w) => w.id === id);
        if (found) {
          setWorkflow(found);
          setActiveWorkflow(id);
          if (found.nodes.length > 0) {
            const normalizedNodes = found.nodes.map((node) => {
              if (node.type === "nkito") {
                return { ...node, type: "nikto" };
              }
              return node;
            });
            setNodes(normalizedNodes);
            setEdges(found.edges as Edge[]);
            const triggerNode = normalizedNodes.find((node) => node.type === "trigger");
            const triggerDataSource = triggerNode?.data?.dataSource || "Domain";
            setActiveDataSource(triggerDataSource);
            if (triggerNode && !triggerNode.data?.dataSource) {
              setNodes((nodes) =>
                nodes.map((node) =>
                  node.id === triggerNode.id
                    ? { ...node, data: { ...node.data, dataSource: "Domain" } }
                    : node
                )
              );
            }
          } else {
            addTriggerNode();
          }
        } else {
          const fetchedWorkflow = await fetchWorkflowById(id);
          if (fetchedWorkflow) {
            setWorkflow(fetchedWorkflow);
            setActiveWorkflow(id);
            if (fetchedWorkflow.nodes.length > 0) {
              const normalizedNodes = fetchedWorkflow.nodes.map((node) => {
                if (node.type === "nkito") {
                  return { ...node, type: "nikto" };
                }
                return node;
              });
              setNodes(normalizedNodes);
              setEdges(fetchedWorkflow.edges as Edge[]);
              const triggerNode = normalizedNodes.find((node) => node.type === "trigger");
              const triggerDataSource = triggerNode?.data?.dataSource || "Domain";
              setActiveDataSource(triggerDataSource);
              if (triggerNode && !triggerNode.data?.dataSource) {
                setNodes((nodes) =>
                  nodes.map((node) =>
                    node.id === triggerNode.id
                      ? { ...node, data: { ...node.data, dataSource: "Domain" } }
                      : node
                  )
                );
              }
            } else {
              addTriggerNode();
            }
          } else {
            toast.error("Workflow not found");
            navigate("/");
          }
        }
        const triggerNode = found?.nodes.find((node) => node.type === "trigger");
        console.log(triggerNode);
      }
    };
    loadWorkflow();
  }, []);

  const addTriggerNode = useCallback(() => {
    const newNode: WorkflowNodeType = {
      id: `trigger-${uuidv4()}`,
      type: "trigger" as NodeType,
      position: { x: 100, y: 250 },
      data: { dataSource: "Domain", frequency: "2hr", sourceUrl: "" },
    };
    setNodes([newNode]);
    setActiveDataSource("Domain");
    return newNode;
  }, [setNodes, setActiveDataSource]);

  const onConnect = useCallback(
    (connection: Connection) => {
      const sourceNode = nodes.find((node) => node.id === connection.source);
      const targetNode = nodes.find((node) => node.id === connection.target);
      if (!sourceNode || !targetNode) return;
      if (targetNode?.type === "trigger") {
        toast.error("Cannot connect to trigger node input");
        return;
      }
      if (TERMINAL_NODE_TYPES.includes(sourceNode.type as NodeType)) {
        toast.error("Terminal nodes cannot have outgoing connections");
        return;
      }
      const sourceHasConnection = edges.some(
        (edge) => edge.source === connection.source &&
          !TERMINAL_NODE_TYPES.includes(targetNode.type as NodeType)
      );
      if (sourceHasConnection) {
        toast.error("A node can only have one outgoing connection");
        return;
      }
      const targetHasConnection = edges.some((edge) => edge.target === connection.target);
      if (targetHasConnection) {
        toast.error("A node can only have one incoming connection");
        return;
      }
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            type: "smoothstep",
            animated: true,
            style: { stroke: "#00d4ff", strokeWidth: 2 },
            markerEnd: { type: MarkerType.ArrowClosed, color: "#00d4ff" },
          },
          eds
        )
      );
      setTimeout(() => { reactFlowInstance.fitView({ padding: 0.2 }); }, 100);
    },
    [setEdges, nodes, edges, reactFlowInstance]
  );

  const addNode = (type: NodeType) => {
    if (nodes.some((node) => node.type === type)) {
      toast.error(`A ${type} node already exists in this workflow`);
      return;
    }
    const triggerExists = nodes.some((node) => node.type === "trigger");
    if (!triggerExists) {
      addTriggerNode();
      toast.info("A trigger node has been added automatically");
      return;
    }
    const isNodeCompatible = checkNodeCompatibility(type, activeDataSource);
    if (!isNodeCompatible) {
      toast.error(`${type} is not compatible with ${activeDataSource} data source`);
      return;
    }
    const lastNodeX = nodes.reduce((max, node) => Math.max(max, node.position.x), 0);
    const newNode: WorkflowNodeType = {
      id: `${type}-${uuidv4()}`,
      type,
      position: { x: lastNodeX + 350, y: 250 },
      data: {},
    };
    setNodes((nodes) => [...nodes, newNode]);
    if (TERMINAL_NODE_TYPES.includes(type)) {
      setConfigNodeId(newNode.id);
      setConfigNodeType(type);
      setConfigNodeData({});
      setShowConfigDialog(true);
    }
    setTimeout(() => { reactFlowInstance.fitView({ padding: 0.2 }); }, 100);
  };

  const checkNodeCompatibility = (nodeType: NodeType, dataSource: DataSource | null) => {
    if (!dataSource) return false;
    if (dataSource === "Domain") {
      return ["gobuster", "nikto", "nkito", "nmap", "sqlmap", "wpscan", "email", "github-issue", "slack"].includes(nodeType);
    } else if (dataSource === "GitHub") {
      return ["flow-chart", "owasp-vulnerabilities", "email", "github-issue", "slack"].includes(nodeType);
    }
    return false;
  };

  const validateWorkflow = (): { valid: boolean; message: string } => {
    if (nodes.length === 0) return { valid: false, message: "Workflow must have at least one node" };
    const triggerNode = nodes.find((node) => node.type === "trigger");
    if (!triggerNode) return { valid: false, message: "Workflow must have a trigger node" };
    const connectedNodeIds = new Set<string>();
    connectedNodeIds.add(triggerNode.id);
    let prevSize = 0;
    while (prevSize !== connectedNodeIds.size) {
      prevSize = connectedNodeIds.size;
      edges.forEach((edge) => {
        if (connectedNodeIds.has(edge.source)) connectedNodeIds.add(edge.target);
      });
    }
    if (connectedNodeIds.size !== nodes.length) {
      return { valid: false, message: "All nodes must be connected to the workflow" };
    }
    const hasReportNode = nodes.some((node) => TERMINAL_NODE_TYPES.includes(node.type as NodeType));
    if (!hasReportNode) {
      return { valid: false, message: "Workflow must include at least one report node (Email, GitHub Issue, or Slack)" };
    }
    const nodesWithOutgoingConnections = new Set(edges.map((edge) => edge.source));
    const leafNodes = nodes.filter(
      (node) => !nodesWithOutgoingConnections.has(node.id) && node.type !== "trigger"
    );
    const nonTerminalLeafNodes = leafNodes.filter(
      (node) => !TERMINAL_NODE_TYPES.includes(node.type as NodeType)
    );
    if (nonTerminalLeafNodes.length > 0) {
      return {
        valid: false,
        message: `Non-terminal nodes ${nonTerminalLeafNodes.map((n) => n.type).join(", ")} must have outgoing connections`,
      };
    }
    const terminalNodes = nodes.filter((node) => TERMINAL_NODE_TYPES.includes(node.type as NodeType));
    for (const node of terminalNodes) {
      if (node.type === "email" && !node.data?.config?.recipientEmail)
        return { valid: false, message: "Email node must be configured with an email address" };
      if (node.type === "github-issue" && !node.data?.config?.repositoryName)
        return { valid: false, message: "GitHub Issue node must be configured with a repository" };
      if (node.type === "slack" && !node.data?.config?.channelName)
        return { valid: false, message: "Slack node must be configured with a channel" };
    }
    return { valid: true, message: "" };
  };

  const getTriggerSourceUrl = (triggerNode: WorkflowNodeType | undefined) => {
    return triggerNode?.data?.sourceUrl || triggerNode?.data?.config?.sourceUrl || "";
  };

  const saveWorkflow = async () => {
    if (!workflow) return;
    const validation = validateWorkflow();
    if (!validation.valid) {
      toast.error("Cannot save workflow", { description: validation.message });
      return;
    }
    setIsSaving(true);
    try {
      const updatedWorkflow: Workflow = {
        ...workflow, updatedAt: new Date().toISOString(),
        nodes: nodes as WorkflowNodeType[], edges: edges as Edge[],
      };
      const triggerNode = updatedWorkflow.nodes.find((node) => node.type === "trigger");
      const triggerUrl = getTriggerSourceUrl(triggerNode);
      if (!triggerNode || !triggerUrl || !triggerUrl.startsWith("https://")) {
        toast.error("Trigger node must have a valid HTTPS URL in its configuration.");
        return;
      }
      console.log(updatedWorkflow);
      await updateWorkflow(updatedWorkflow, user?.username);
      setWorkflow(updatedWorkflow);
      toast.success("Workflow saved", { description: "Your workflow has been saved successfully." });
    } catch (error: any) {
      console.error("Error saving workflow:", error);
      toast.error("Failed to save workflow", { description: error?.message || "Please try again." });
    } finally {
      setIsSaving(false);
    }
  };

  const goBack = () => navigate("/dashboard/workflow");

  const runWorkflowNow = async () => {
    if (!workflow?.id) { toast.error("Workflow not loaded"); return; }
    setIsRunning(true);
    try {
      const result = await workflowApi.runWorkflowNow(workflow.id);
      toast.success("Workflow execution started", { description: result?.message || "Workflow run completed." });
      const issueDispatch = result?.result?.reportDispatch?.find(
        (entry: any) => entry.nodeType === "github-issue" && entry.issueUrl
      );
      if (issueDispatch?.issueUrl) {
        toast.success("GitHub issue created", { description: issueDispatch.issueUrl });
      }
      console.log("Workflow run result:", result);
    } catch (error: any) {
      toast.error("Failed to run workflow", { description: error?.message || "Please check backend logs." });
    } finally {
      setIsRunning(false);
    }
  };

  const downloadLatestReport = async () => {
    if (!workflow) {
      toast.error("Workflow not loaded");
      return;
    }

    const toastId = toast.loading("Downloading workflow report...", {
      description: "Fetching the same PDF generated during the last workflow run.",
    });

    try {
      const { blob, fileName, reportId } = await workflowApi.downloadLatestReportPdf(workflow.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      toast.success("PDF report downloaded", {
        id: toastId,
        description: reportId
          ? `Same server PDF as email attachment (Report ID: ${reportId}).`
          : "Same server PDF as email attachment.",
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Download failed";
      toast.error("Failed to download report", {
        id: toastId,
        description: message,
      });
    }
  };

  const deleteSelectedNodes = () => {
    const selectedNodes = nodes.filter((node) => node.selected);
    const triggerSelected = selectedNodes.some((node) => node.type === "trigger");
    if (triggerSelected) { toast.error("Cannot delete the trigger node"); return; }
    const nodeIdsToRemove = selectedNodes.map((node) => node.id);
    setNodes((nodes) => nodes.filter((node) => !nodeIdsToRemove.includes(node.id)));
    setEdges((edges) => edges.filter(
      (edge) => !nodeIdsToRemove.includes(edge.source) && !nodeIdsToRemove.includes(edge.target)
    ));
    setTimeout(() => { reactFlowInstance.fitView({ padding: 0.2 }); }, 100);
  };

  const clearAllNodesExceptTrigger = () => {
    const triggerNode = nodes.find((node) => node.type === "trigger");
    if (!triggerNode) { toast.error("No trigger node found"); return; }
    setNodes([triggerNode]);
    setEdges([]);
    toast.success("Workflow cleared", { description: "All nodes except the trigger have been removed." });
    setTimeout(() => { reactFlowInstance.fitView({ padding: 0.2 }); }, 100);
  };

  const getAvailableNodes = (): { type: NodeType; label: string }[] => {
    const dataSource = activeDataSource ||
      nodes.find((node) => node.type === "trigger")?.data?.dataSource ||
      null;
    if (!dataSource) return [];
    if (dataSource === "Domain") {
      return [
        { type: "gobuster", label: "Gobuster" },
        { type: "nikto", label: "Nikto" },
        { type: "nmap", label: "Nmap" },
        { type: "sqlmap", label: "SQLMap" },
        { type: "wpscan", label: "WPScan" },
        { type: "email", label: "Email" },
        { type: "github-issue", label: "GitHub Issue" },
        { type: "slack", label: "Slack" },
      ];
    } else {
      return [
        { type: "owasp-vulnerabilities", label: "Owasp vulnerabilities" },
        { type: "flow-chart", label: "Flow Chart" },
        { type: "email", label: "Email" },
        { type: "github-issue", label: "GitHub Issue" },
        { type: "slack", label: "Slack" },
      ];
    }
  };

  const openNodeConfig = (nodeId: string) => {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return;
    if (node.type === "trigger") {
      toast.info("Trigger node configuration is managed separately.");
      return;
    }
    setConfigNodeId(nodeId);
    setConfigNodeType(node.type as NodeType);
    setConfigNodeData(node.data?.config || {});
    setShowConfigDialog(true);
  };

  const handleNodeDoubleClick: NodeMouseHandler = useCallback(
    (event: React.MouseEvent, node: Node) => {
      event.preventDefault();
      const workflowNode = node as Node<WorkflowNodeType>;
      if (TERMINAL_NODE_TYPES.includes(workflowNode.type as NodeType)) {
        openNodeConfig(workflowNode.id);
      }
    },
    [openNodeConfig]
  );

  const saveNodeConfig = (configData: any) => {
    if (!configNodeId || !configNodeType) return;
    setNodes((nds) =>
      nds.map((node) => {
        if (node.id === configNodeId) {
          if (configNodeType === "trigger") {
            return { ...node, data: configData };
          }
          return { ...node, data: { config: configData } };
        }
        return node;
      })
    );
  };

  return (
    <>
      <div ref={reactFlowWrapper} className="h-full w-full relative">
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center z-50"
            style={{ background: "rgba(10, 10, 15, 0.8)", backdropFilter: "blur(8px)" }}>
            <div className="flex flex-col items-center gap-3">
              <Activity className="w-8 h-8 text-cyber-cyan animate-spin" />
              <p className="text-sm font-medium" style={{ color: "var(--cyber-text)" }}>
                Loading workflow...
              </p>
            </div>
          </div>
        )}

        {error && !isLoading && (
          <div className="absolute inset-0 flex items-center justify-center z-50"
            style={{ background: "rgba(10, 10, 15, 0.8)" }}>
            <div className="text-center">
              <p className="text-cyber-red mb-4">{error}</p>
              <Button variant="outline" onClick={() => navigate("/dashboard/workflow")}>
                Return to Dashboard
              </Button>
            </div>
          </div>
        )}

        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          nodeTypes={nodeTypes}
          onNodeDoubleClick={handleNodeDoubleClick}
          fitView
          minZoom={0.3}
          maxZoom={1.5}
          proOptions={{ hideAttribution: true }}
          className="workflow-canvas-bg"
          defaultEdgeOptions={{
            type: "smoothstep",
            animated: true,
            style: { stroke: "#00d4ff", strokeWidth: 2 },
            markerEnd: { type: MarkerType.ArrowClosed, color: "#00d4ff" },
          }}
        >
          <Background color="transparent" gap={40} />
          <Controls />

          {/* ===== TOP-LEFT: Brand + Back ===== */}
          <Panel position="top-left" className="ml-3 mt-3">
            <div className="command-toolbar">
              <button onClick={goBack} className="cmd-btn cmd-btn-ghost">
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="command-toolbar-divider" />
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-cyber-cyan" />
                <span className="text-sm font-semibold" style={{ color: "var(--cyber-text)" }}>
                  {workflow?.name || "Workflow Builder"}
                </span>
                <div className="flex items-center gap-1 ml-2">
                  <div className="w-2 h-2 rounded-full bg-cyber-green" style={{ animation: "status-pulse 2s ease-in-out infinite" }} />
                  <span className="font-mono text-[9px] uppercase" style={{ color: "var(--cyber-text-dim)" }}>
                    Healthy
                  </span>
                </div>
              </div>
            </div>
          </Panel>

          {/* ===== TOP-RIGHT: Command Center ===== */}
          <Panel position="top-right" className="mr-3 mt-3">
            <div className="command-toolbar">
              {/* Edit group */}
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button className="cmd-btn cmd-btn-danger" onClick={deleteSelectedNodes}>
                      <Trash className="w-3.5 h-3.5" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent><p>Delete selected (Del)</p></TooltipContent>
                </Tooltip>
              </TooltipProvider>
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button className="cmd-btn cmd-btn-danger" onClick={clearAllNodesExceptTrigger}>
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent><p>Clear all nodes</p></TooltipContent>
                </Tooltip>
              </TooltipProvider>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="cmd-btn cmd-btn-ghost">
                    <Plus className="w-3.5 h-3.5" />
                    Add Module
                    <ChevronDown className="w-3 h-3 ml-1 opacity-50" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-64 bg-[var(--cyber-surface)] border-[var(--cyber-border)] text-[var(--cyber-text)]">
                  <DropdownMenuLabel className="text-[var(--cyber-text-muted)] font-mono text-[10px] uppercase tracking-wider">
                    Orchestration Modules
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator className="bg-[var(--cyber-border)]" />
                  <DropdownMenuGroup>
                    {getAvailableNodes().map((node) => {
                      const meta = NODE_LABELS[node.type] || { enterprise: node.label, tool: node.label };
                      return (
                        <DropdownMenuItem
                          key={node.type}
                          onClick={() => addNode(node.type)}
                          className="cursor-pointer hover:bg-[var(--cyber-card-hover)] focus:bg-[var(--cyber-card-hover)] text-[var(--cyber-text)]"
                        >
                          <div className="flex flex-col">
                            <span className="text-[12px] font-medium">{meta.enterprise}</span>
                            <span className="text-[10px] font-mono" style={{ color: "var(--cyber-text-dim)" }}>
                              Powered by {meta.tool}
                            </span>
                          </div>
                        </DropdownMenuItem>
                      );
                    })}
                    {getAvailableNodes().length === 0 && (
                      <div className="px-2 py-1.5 text-sm" style={{ color: "var(--cyber-text-muted)" }}>
                        Configure a trigger first
                      </div>
                    )}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>

              <div className="command-toolbar-divider" />

              {/* Execute group */}
              <button
                onClick={saveWorkflow}
                className="cmd-btn cmd-btn-primary"
                disabled={isSaving || isLoading || isRunning}
              >
                <Save className="w-3.5 h-3.5" />
                {isSaving ? "Saving..." : "Save"}
              </button>

              <button
                onClick={runWorkflowNow}
                className="cmd-btn cmd-btn-run"
                disabled={isRunning || isSaving || isLoading || isDownloadingReport}
              >
                <Play className="w-3.5 h-3.5" />
                {isRunning ? "Running..." : "Execute"}
              </button>

              <div className="command-toolbar-divider" />

              <button
                onClick={downloadLatestReport}
                className="cmd-btn cmd-btn-ghost"
                style={{ color: "var(--cyber-cyan)" }}
              >
                <FileDown className="w-3.5 h-3.5" />
                Download PDF
              </button>

              <button
                onClick={() => setShowAI(!showAI)}
                className={`cmd-btn ${showAI ? "cmd-btn-ghost" : "cmd-btn-ghost"}`}
                style={showAI ? { background: "rgba(124, 58, 237, 0.15)", color: "var(--cyber-purple)", borderColor: "rgba(124, 58, 237, 0.3)" } : {}}
              >
                <Sparkles className="w-3.5 h-3.5" />
                AI
              </button>
            </div>
          </Panel>

          {nodes.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <EmptyState
                title="Start building your workflow"
                description="Add a trigger node to get started"
                buttonText="Add Trigger"
                onClick={() => { addTriggerNode(); }}
              />
            </div>
          )}
        </ReactFlow>

        {/* Intelligence Panel */}
        <DashboardPanel nodeCount={nodes.length} isRunning={isRunning} />

        {/* AI Overlay */}
        <AIInsightOverlay visible={showAI} onClose={() => setShowAI(false)} />
      </div>

      <NodeConfigDialog
        open={showConfigDialog}
        onOpenChange={setShowConfigDialog}
        nodeType={configNodeType || "email"}
        initialData={configNodeData}
        onSave={saveNodeConfig}
      />
    </>
  );
};

const WorkflowBuilder = () => {
  return (
    <>
      <div className="h-screen pb-0" style={{ background: "var(--cyber-bg)" }}>
        <div className="h-full w-full">
          <ReactFlowProvider>
            <WorkflowBuilderContent />
          </ReactFlowProvider>
        </div>
      </div>
    </>
  );
};

export default WorkflowBuilder;
