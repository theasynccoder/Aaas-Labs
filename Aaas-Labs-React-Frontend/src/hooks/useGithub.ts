import { useState, useCallback } from "react";
import { BACKEND_URL } from "@/lib/constant";
import { Repository } from "@/types";
import useAuth from "./useAuth";

const getOwnerFromStorage = (repo: string): string | null => {
  try {
    const rawOwnerMap = localStorage.getItem("repoOwnerMap");
    if (!rawOwnerMap) return null;
    const ownerMap = JSON.parse(rawOwnerMap) as Record<string, string>;
    return ownerMap[repo] || null;
  } catch {
    return null;
  }
};

const useGitHub = () => {
  const [repos, setRepos] = useState<Repository[]>([]);
  const [repoFiles, setRepoFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const { user } = useAuth();

  const fetchRepositories = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${BACKEND_URL}/api/github/repos`, {
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error("Failed to fetch repositories");
      }

      const repo = await response.json();
      setRepos(repo);
      const repoNameList = repo.map((repo: any) => repo.name);
      localStorage.setItem("repos", JSON.stringify(repoNameList));

      const repoOwnerMap = repo.reduce((acc: Record<string, string>, item: any) => {
        acc[item.name] = item?.owner?.login || "";
        return acc;
      }, {});
      localStorage.setItem("repoOwnerMap", JSON.stringify(repoOwnerMap));
    } catch (err: any) {
      setError(err.message || "Failed to fetch repositories");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchRepositoryContents = useCallback(async (repo: string) => {
    const owner = getOwnerFromStorage(repo) || user?.username;

    if (!owner) {
      setError("Repository owner not found. Refresh repositories and try again.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `${BACKEND_URL}/api/github/repo/${encodeURIComponent(
          owner
        )}/${encodeURIComponent(repo)}`,
        {
          credentials: "include",
        }
      );

      if (!response.ok) {
        const errorBody = await response.json().catch(() => ({}));
        throw new Error(
          errorBody.message || "Failed to fetch repository contents"
        );
      }

      const repoFiles = await response.json();
      setRepoFiles(repoFiles);
    } catch (err: any) {
      setError(err.message || "Failed to fetch repository contents");
    } finally {
      setLoading(false);
    }
  }, [user]);

  return {
    repos,
    repoFiles,
    loading,
    error,
    fetchRepositories,
    fetchRepositoryContents,
  };
};

export default useGitHub;
