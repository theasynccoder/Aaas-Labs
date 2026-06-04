import { BACKEND_URL } from "@/lib/constant";
import { Workflow } from "@/types/workflow";

const API_URL = `${BACKEND_URL}/api/workflows`;

export const workflowApi = {
  getAllWorkflows: async (): Promise<Workflow[]> => {
    try {
      const response = await fetch(API_URL, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch workflows");
      return await response.json();
    } catch (error) {
      console.error("Error fetching workflows:", error);
      throw error;
    }
  },

  getWorkflowById: async (id: string): Promise<Workflow> => {
    try {
      const response = await fetch(`${API_URL}/${id}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch workflow");
      return await response.json();
    } catch (error) {
      console.error(`Error fetching workflow ${id}:`, error);
      throw error;
    }
  },

  createWorkflow: async (workflow: Workflow): Promise<Workflow> => {
    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify(workflow),
      });
      if (!response.ok) throw new Error("Failed to create workflow");
      const data = await response.json();
      return data.workflow;
    } catch (error) {
      console.error("Error creating workflow:", error);
      throw error;
    }
  },

  updateWorkflow: async (
    workflow: Workflow,
    username: string
  ): Promise<Workflow> => {
    try {
      const response = await fetch(`${API_URL}/${username}/${workflow.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify(workflow),
      });
      if (!response.ok) throw new Error("Failed to update workflow");
      return await response.json();
    } catch (error) {
      console.error(`Error updating workflow ${workflow.id}:`, error);
      throw error;
    }
  },

  deleteWorkflow: async (id: string): Promise<void> => {
    try {
      const response = await fetch(`${API_URL}/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to delete workflow");
    } catch (error) {
      console.error(`Error deleting workflow ${id}:`, error);
      throw error;
    }
  },

  runWorkflowNow: async (id: string): Promise<any> => {
    try {
      const response = await fetch(`${API_URL}/${id}/run`, {
        method: "POST",
        credentials: "include",
      });

      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error || "Failed to run workflow");
      }

      return body;
    } catch (error) {
      console.error(`Error running workflow ${id}:`, error);
      throw error;
    }
  },

  downloadLatestReportPdf: async (
    id: string
  ): Promise<{ blob: Blob; fileName: string; reportId: string | null }> => {
    try {
      const response = await fetch(`${API_URL}/${id}/report/pdf`, {
        method: "GET",
        credentials: "include",
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "Failed to download workflow report");
      }

      const blob = await response.blob();
      const reportId = response.headers.get("X-Report-Id");
      const reportPath = response.headers.get("X-Report-Path");
      const disposition = response.headers.get("Content-Disposition") || "";
      const fileNameMatch = disposition.match(/filename="?([^";\n]+)"?/i);
      const fileName =
        fileNameMatch?.[1] ||
        (reportPath ? reportPath.split(/[/\\]/).pop() : null) ||
        `workflow-${id}-report.pdf`;

      console.log("[Report] Dashboard download — server PDF path:", reportPath);
      console.log("[Report] Dashboard download — report ID:", reportId);

      return { blob, fileName, reportId };
    } catch (error) {
      console.error(`Error downloading report for workflow ${id}:`, error);
      throw error;
    }
  },

  /** Opens the stored workflow PDF inline (preview) — same file as download/email. */
  getReportPreviewUrl: (id: string): string => `${API_URL}/${id}/report/pdf/preview`,
};
