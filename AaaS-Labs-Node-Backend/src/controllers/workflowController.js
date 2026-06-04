const Workflow = require("../models/Workflow");
const {
  executeWorkflow,
  rescheduleAllWorkflows,
  getSchedulerStatus,
} = require("../services/workflowExecutionService");
const {
  downloadLatestWorkflowReport,
  previewWorkflowReport,
} = require("./workflowReportController");

exports.getAllWorkflows = async (req, res) => {
  try {
    const workflows = await Workflow.find({ ownerId: req.user.id })
      .sort({ createdAt: -1 })
      .lean();
    return res.json(workflows);
  } catch (error) {
    console.error("Error fetching workflows:", error);
    return res.status(500).json({ error: "Failed to fetch workflows" });
  }
};

exports.getWorkflowById = async (req, res) => {
  try {
    const workflow = await Workflow.findOne({
      id: req.params.id,
      ownerId: req.user.id,
    }).lean();
    if (!workflow) {
      return res.status(404).json({ error: "Workflow not found" });
    }

    return res.json(workflow);
  } catch (error) {
    console.error(`Error fetching workflow ${req.params.id}:`, error);
    return res.status(500).json({ error: "Failed to fetch workflow" });
  }
};

exports.createWorkflow = async (req, res) => {
  try {
    const { id, name, createdAt, updatedAt, nodes, edges } = req.body;

    if (!id || !name) {
      return res.status(400).json({ error: "Workflow id and name are required" });
    }

    const existing = await Workflow.findOne({ id, ownerId: req.user.id }).lean();
    if (existing) {
      return res.status(409).json({ error: "Workflow already exists" });
    }

    const workflow = await Workflow.create({
      id,
      ownerId: req.user.id,
      ownerUsername: req.user.username,
      name,
      createdAt: createdAt ? new Date(createdAt) : new Date(),
      updatedAt: updatedAt ? new Date(updatedAt) : new Date(),
      nodes: Array.isArray(nodes) ? nodes : [],
      edges: Array.isArray(edges) ? edges : [],
    });

    await rescheduleAllWorkflows();

    return res.status(201).json({ workflow });
  } catch (error) {
    console.error("Error creating workflow:", error);
    return res.status(500).json({ error: "Failed to create workflow" });
  }
};

exports.updateWorkflow = async (req, res) => {
  try {
    const workflowId = req.params.id;
    const { name, nodes, edges, updatedAt } = req.body;

    const workflow = await Workflow.findOne({ id: workflowId, ownerId: req.user.id });
    if (!workflow) {
      return res.status(404).json({ error: "Workflow not found" });
    }

    if (typeof name === "string" && name.trim()) {
      workflow.name = name;
    }
    if (Array.isArray(nodes)) {
      workflow.nodes = nodes;
    }
    if (Array.isArray(edges)) {
      workflow.edges = edges;
    }

    workflow.updatedAt = updatedAt ? new Date(updatedAt) : new Date();

    await workflow.save();
    await rescheduleAllWorkflows();
    return res.json(workflow);
  } catch (error) {
    console.error(`Error updating workflow ${req.params.id}:`, error);
    return res.status(500).json({ error: "Failed to update workflow" });
  }
};

exports.deleteWorkflow = async (req, res) => {
  try {
    const deleted = await Workflow.findOneAndDelete({
      id: req.params.id,
      ownerId: req.user.id,
    });
    if (!deleted) {
      return res.status(404).json({ error: "Workflow not found" });
    }

    await rescheduleAllWorkflows();

    return res.status(204).send();
  } catch (error) {
    console.error(`Error deleting workflow ${req.params.id}:`, error);
    return res.status(500).json({ error: "Failed to delete workflow" });
  }
};

exports.runWorkflowNow = async (req, res) => {
  try {
    const workflow = await Workflow.findOne({
      id: req.params.id,
      ownerId: req.user.id,
    }).lean();

    if (!workflow) {
      return res.status(404).json({ error: "Workflow not found" });
    }

    const result = await executeWorkflow(req.params.id, "manual");
    return res.status(200).json({ message: "Workflow executed", result });
  } catch (error) {
    console.error(`Error executing workflow ${req.params.id}:`, error);
    return res
      .status(500)
      .json({ error: error.message || "Failed to execute workflow" });
  }
};

exports.downloadLatestWorkflowReport = downloadLatestWorkflowReport;
exports.previewWorkflowReport = previewWorkflowReport;

exports.getSchedulerStatus = async (req, res) => {
  try {
    const status = await getSchedulerStatus();
    return res.json({ scheduler: status });
  } catch (error) {
    console.error("Error fetching scheduler status:", error);
    return res.status(500).json({ error: "Failed to fetch scheduler status" });
  }
};
