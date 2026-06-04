const express = require("express");
const workflowController = require("../controllers/workflowController");
const { isAuthenticated } = require("../middlewares/authMiddleware");

const router = express.Router();

router.get("/", isAuthenticated, workflowController.getAllWorkflows);
router.get("/scheduler/status", isAuthenticated, workflowController.getSchedulerStatus);
router.get("/:id", isAuthenticated, workflowController.getWorkflowById);
router.post("/", isAuthenticated, workflowController.createWorkflow);
router.put("/:username/:id", isAuthenticated, workflowController.updateWorkflow);
router.post("/:id/run", isAuthenticated, workflowController.runWorkflowNow);
router.get("/:id/report/pdf/preview", isAuthenticated, workflowController.previewWorkflowReport);
router.get("/:id/report/pdf", isAuthenticated, workflowController.downloadLatestWorkflowReport);
router.delete("/:id", isAuthenticated, workflowController.deleteWorkflow);

module.exports = router;
