const axios = require("axios");
const User = require("../models/User");

class GithubApiError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.name = "GithubApiError";
    this.status = status;
  }
}

/**
 * Fetch GitHub repositories of an authenticated user
 * @param {string} userId - MongoDB user ID
 * @returns {Promise<Array>} - List of repositories
 */
const getUserRepos = async (userId) => {
  const user = await User.findById(userId);

  if (!user || !user.accessToken) {
    throw new Error("User not authenticated or missing access token");
  }

  const response = await axios.get("https://api.github.com/user/repos", {
    headers: {
      Authorization: `Bearer ${user.accessToken}`,
      Accept: "application/vnd.github.v3+json",
    },
    params: {
      visibility: "all", // ✅ Fetch both public & private repositories
      per_page: 100,
    },
  });

  return response.data;
};

/**
 * Recursively fetch all files from a GitHub repository
 * @param {string} owner - Repository owner (GitHub username)
 * @param {string} repo - Repository name
 * @param {string} path - Path in the repo (default: root)
 * @param {string} accessToken - User's GitHub OAuth token
 * @returns {Promise<Array>} - List of files with content
 */
const fetchRepoContents = async (owner, repo, path = "", accessToken) => {
  try {
    const encodedOwner = encodeURIComponent(owner);
    const encodedRepo = encodeURIComponent(repo);
    const encodedPath = path
      ? path
          .split("/")
          .map((segment) => encodeURIComponent(segment))
          .join("/")
      : "";
    const url = encodedPath
      ? `https://api.github.com/repos/${encodedOwner}/${encodedRepo}/contents/${encodedPath}`
      : `https://api.github.com/repos/${encodedOwner}/${encodedRepo}/contents`;

    const response = await axios.get(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/vnd.github.v3+json",
      },
    });

    if (!Array.isArray(response.data)) {
      return [];
    }

    let files = [];

    for (const item of response.data) {
      if (item.type === "file") {
        const fileResponse = await axios.get(item.download_url, {
          responseType: "arraybuffer",
        });
        const fileBuffer = Buffer.from(fileResponse.data);

        // Detect if it's a binary file
        const isBinary = fileBuffer.includes(0);
        if (isBinary) {
          console.log(`Binary file detected: ${item.path}`);
        }

        // TODO: Modify backslash "\n" in response
        files.push({
          path: item.path,
          content: isBinary
            ? fileBuffer.toString("base64")
            : fileBuffer.toString("utf-8"),
          isBinary,
        });
      } else if (item.type === "dir") {
        const subFiles = await fetchRepoContents(
          owner,
          repo,
          item.path,
          accessToken
        );
        files = files.concat(subFiles);
      }
    }

    return files;
  } catch (error) {
    const status = error.response?.status || 500;
    const githubMessage = error.response?.data?.message;

    console.error(
      "Error fetching repository contents:",
      error.response?.data || error.message
    );

    if (status === 404) {
      throw new GithubApiError(
        githubMessage ||
          "Repository or path not found. Verify owner/repo name and access permissions.",
        404
      );
    }

    if (status === 403) {
      throw new GithubApiError(
        githubMessage ||
          "GitHub access forbidden. Check token scopes and organization access.",
        403
      );
    }

    throw new GithubApiError(
      githubMessage || "Failed to fetch repository contents",
      status
    );
  }
};

module.exports = { fetchRepoContents, getUserRepos, GithubApiError };
