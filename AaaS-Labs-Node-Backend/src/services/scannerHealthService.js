const axios = require("axios");
const http = require("http");
const https = require("https");

const SCANNER_HEALTH_ATTEMPTS = 3;
const SCANNER_HEALTH_RETRY_MS = 5000;
const SCANNER_HEALTH_TIMEOUT_MS = 5000;

/** Prefer 127.0.0.1 over localhost to avoid Windows IPv6 (::1) ECONNREFUSED */
const DJANGO_SCANNER_URL =
  process.env.DJANGO_SCANNER_URL || "http://127.0.0.1:8000/api/gobuster/scan/";

const ipv4HttpAgent = new http.Agent({ family: 4 });
const ipv4HttpsAgent = new https.Agent({ family: 4 });

const axiosIpv4Config = {
  httpAgent: ipv4HttpAgent,
  httpsAgent: ipv4HttpsAgent,
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const resolveScannerBaseUrl = () => {
  if (process.env.DJANGO_SCANNER_BASE_URL) {
    return process.env.DJANGO_SCANNER_BASE_URL.replace(/\/$/, "");
  }

  try {
    const scanUrl = new URL(DJANGO_SCANNER_URL);
    const host = scanUrl.hostname === "localhost" ? "127.0.0.1" : scanUrl.hostname;
    const port = scanUrl.port || (scanUrl.protocol === "https:" ? "443" : "80");
    return `${scanUrl.protocol}//${host}:${port}`;
  } catch {
    return "http://127.0.0.1:8000";
  }
};

const probeScannerOnce = async (baseUrl) => {
  const response = await axios.get(baseUrl, {
    ...axiosIpv4Config,
    timeout: SCANNER_HEALTH_TIMEOUT_MS,
    validateStatus: (status) => status >= 200 && status < 500,
  });
  return response.status >= 200 && response.status < 500;
};

/**
 * Verify Django scanner is reachable before starting a domain workflow.
 * Retries 3 times, 5 seconds apart. Logs Scanner reachable: YES/NO.
 */
const ensureScannerReachable = async (logPrefix = "[Scanner]") => {
  const baseUrl = resolveScannerBaseUrl();
  let lastError = null;

  for (let attempt = 1; attempt <= SCANNER_HEALTH_ATTEMPTS; attempt += 1) {
    try {
      const ok = await probeScannerOnce(baseUrl);
      if (ok) {
        console.log(
          `${logPrefix} Scanner reachable: YES (${baseUrl}, attempt ${attempt}/${SCANNER_HEALTH_ATTEMPTS})`
        );
        return { reachable: true, baseUrl, scanUrl: DJANGO_SCANNER_URL };
      }
      lastError = new Error(`Unexpected health response from ${baseUrl}`);
    } catch (error) {
      lastError = error;
    }

    console.log(
      `${logPrefix} Scanner reachable: NO (${baseUrl}, attempt ${attempt}/${SCANNER_HEALTH_ATTEMPTS})${
        lastError ? ` — ${lastError.message}` : ""
      }`
    );

    if (attempt < SCANNER_HEALTH_ATTEMPTS) {
      await sleep(SCANNER_HEALTH_RETRY_MS);
    }
  }

  throw new Error(
    `Django vulnerability scanner is not reachable at ${baseUrl} after ${SCANNER_HEALTH_ATTEMPTS} attempts ` +
      `(5s apart). Scanner reachable: NO. Start the scanner with ` +
      `"cd AaaS-Labs-Django-Backend && python manage.py runserver 0.0.0.0:8000" ` +
      `(or docker compose up). Last error: ${lastError?.message || "ECONNREFUSED"}`
  );
};

module.exports = {
  DJANGO_SCANNER_URL,
  ensureScannerReachable,
  resolveScannerBaseUrl,
  axiosIpv4Config,
  SCANNER_HEALTH_ATTEMPTS,
  SCANNER_HEALTH_RETRY_MS,
};
