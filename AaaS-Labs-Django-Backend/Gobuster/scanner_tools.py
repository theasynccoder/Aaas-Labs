"""
Scanner utilities — timeouts, wildcard detection, output parsing, resilient execution.
"""

import json
import logging
import os
import re
import subprocess
import tempfile
import time
import uuid
import xml.etree.ElementTree as ET
from datetime import datetime
from urllib.parse import urljoin, urlparse

logger = logging.getLogger(__name__)

TOOL_TIMEOUTS = {
    "gobuster": 60,
    "nikto": 120,
    "nmap": 120,
    "sqlmap": 180,
    "wpscan": 120,
}

WORDLIST = "/usr/share/wordlists/dirb/common.txt"


def tool_status_result(tool, status, duration, message=None, data=None):
    result = {
        "tool": tool,
        "status": status,
        "duration_seconds": round(duration, 2),
        "completed_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }
    if message:
        result["message"] = message
    if data is not None:
        result["data"] = data
    return result


def run_logged_subprocess(tool_name, cmd, timeout):
    """Run a subprocess with per-tool timeout and start/complete logging."""
    logger.info("Starting %s...", tool_name)
    start = time.monotonic()
    try:
        process = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=timeout,
        )
        duration = time.monotonic() - start
        logger.info("Completed %s in %.1fs", tool_name, duration)
        return process, duration, None
    except subprocess.TimeoutExpired as exc:
        duration = time.monotonic() - start
        logger.warning("%s timed out after %ss (ran %.1fs)", tool_name, timeout, duration)
        return exc, duration, "timeout"
    except Exception as exc:
        duration = time.monotonic() - start
        logger.error("%s failed after %.1fs: %s", tool_name, duration, exc)
        return exc, duration, "failed"


def curl_fetch(url, timeout=15):
    """Fetch URL; return (status_code, body_length, body_text)."""
    body_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False) as body_file:
            body_path = body_file.name

        cmd = [
            "curl",
            "-s",
            "-L",
            "-k",
            "-o",
            body_path,
            "-w",
            "%{http_code}",
            "--max-time",
            str(timeout),
            url,
        ]
        result = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=timeout + 5,
        )
        status = int((result.stdout or "0").strip() or "0")
        size = os.path.getsize(body_path) if os.path.exists(body_path) else 0
        with open(body_path, "r", encoding="utf-8", errors="ignore") as handle:
            body = handle.read(500_000)
        return status, size, body
    except Exception as exc:
        logger.warning("curl_fetch failed for %s: %s", url, exc)
        return 0, 0, ""
    finally:
        if body_path and os.path.exists(body_path):
            os.unlink(body_path)


def detect_wildcard_response(base_url):
    """
    Probe random paths to detect wildcard/CDN behavior (e.g. Vercel returning 403).
    """
    probes = []
    for _ in range(2):
        path = f"/aaas-probe-{uuid.uuid4().hex[:16]}"
        probe_url = urljoin(base_url.rstrip("/") + "/", path.lstrip("/"))
        status, size, _ = curl_fetch(probe_url, timeout=15)
        probes.append({"status": status, "size": size, "url": probe_url})

    statuses = [p["status"] for p in probes if p["status"]]
    sizes = [p["size"] for p in probes]

    if len(statuses) >= 2 and statuses[0] == statuses[1] and statuses[0] not in (404, 410):
        same_size = len(sizes) >= 2 and sizes[0] == sizes[1]
        return {
            "detected": True,
            "status_code": statuses[0],
            "content_length": sizes[0] if same_size else None,
            "probes": probes,
            "message": (
                f"Server returns HTTP {statuses[0]} for non-existing paths "
                f"(wildcard/CDN behavior — e.g. Vercel)"
            ),
        }

    if len(sizes) >= 2 and sizes[0] == sizes[1] and sizes[0] > 0 and len(set(statuses)) == 1:
        return {
            "detected": True,
            "status_code": statuses[0],
            "content_length": sizes[0],
            "probes": probes,
            "message": "Server returns identical response length for non-existing paths",
        }

    return {"detected": False, "probes": probes}


def parse_gobuster_results(results):
    directories = []
    files = []
    pattern = re.compile(r"^/([\w\-\./]+)(?:/\s*)?.*\(Status:\s*(\d+)\)", re.MULTILINE)

    for match in pattern.finditer(results or ""):
        path = match.group(1)
        status = int(match.group(2))
        entry = {"path": f"/{path.lstrip('/')}", "status": status}
        if "." in path.split("/")[-1]:
            files.append(entry)
        else:
            directories.append(entry)

    return {"directories": directories, "files": files}


def run_gobuster(url):
    wildcard = detect_wildcard_response(url)
    if wildcard.get("detected"):
        logger.info(
            "Wildcard detected for %s: status=%s length=%s",
            url,
            wildcard.get("status_code"),
            wildcard.get("content_length"),
        )

    with tempfile.NamedTemporaryFile(delete=False) as temp_file:
        temp_file_path = temp_file.name

    cmd = [
        "gobuster",
        "dir",
        "--url",
        url,
        "--wordlist",
        WORDLIST,
        "--quiet",
        "-k",
        "-t",
        "50",
        "-r",
        "--output",
        temp_file_path,
    ]

    if wildcard.get("detected"):
        if wildcard.get("status_code"):
            blacklist = {str(wildcard["status_code"]), "404"}
            cmd.extend(["-b", ",".join(sorted(blacklist))])
        if wildcard.get("content_length") is not None:
            cmd.extend(["--exclude-length", str(wildcard["content_length"])])

    process, duration, failure = run_logged_subprocess("Gobuster", cmd, TOOL_TIMEOUTS["gobuster"])

    base = {
        "duration_seconds": round(duration, 2),
        "wildcard": wildcard,
        "findings": [],
    }

    if failure == "timeout":
        if os.path.exists(temp_file_path):
            os.unlink(temp_file_path)
        return {
            **base,
            "status": "timeout",
            "message": f"Gobuster timed out after {TOOL_TIMEOUTS['gobuster']}s",
            "directories": [],
            "files": [],
        }

    stderr = ""
    stdout = ""
    returncode = 1
    if isinstance(process, subprocess.CompletedProcess):
        stderr = process.stderr or ""
        stdout = process.stdout or ""
        returncode = process.returncode

    results_text = ""
    if os.path.exists(temp_file_path):
        with open(temp_file_path, "r", encoding="utf-8", errors="ignore") as handle:
            results_text = handle.read()
        os.unlink(temp_file_path)

    wildcard_error = "wildcard" in stderr.lower() or "status code that matches" in stderr.lower()

    if returncode != 0 or wildcard_error:
        if wildcard.get("detected") or wildcard_error:
            msg = "Directory enumeration not reliable due to wildcard responses"
            logger.warning("Gobuster unreliable for %s: %s", url, msg)
            return {
                **base,
                "status": "unreliable",
                "message": msg,
                "directories": [],
                "files": [],
                "stderr": stderr[:2000] if stderr else None,
            }

        logger.warning("Gobuster failed for %s: %s", url, stderr[:500])
        return {
            **base,
            "status": "failed",
            "message": stderr.strip()[:500] or "Gobuster scan failed",
            "directories": [],
            "files": [],
        }

    parsed = parse_gobuster_results(results_text or stdout)
    findings = []
    for item in parsed["directories"] + parsed["files"]:
        findings.append(
            {
                "tool": "Gobuster",
                "severity": "INFO",
                "finding": f"Discovered path {item['path']} (HTTP {item['status']})",
                "evidence": f"{item['path']} -> {item['status']}",
            }
        )

    return {
        **base,
        **parsed,
        "status": "completed",
        "findings": findings,
    }


def classify_nikto_severity(text):
    lower = text.lower()
    if any(k in lower for k in ("vulnerable", "sql injection", "remote code", "rce", "critical")):
        return "HIGH"
    if any(k in lower for k in ("cve-", "osvdb", "xss", "misconfiguration")):
        return "MEDIUM"
    return "LOW"


def nikto_findings_from_items(items):
    findings = []
    for item in items:
        if isinstance(item, str):
            text = item
        elif isinstance(item, dict):
            text = item.get("msg") or item.get("message") or item.get("description") or json.dumps(item)
        else:
            text = str(item)
        text = text.strip()
        if not text:
            continue
        findings.append(
            {
                "tool": "Nikto",
                "severity": classify_nikto_severity(text),
                "finding": text[:500],
                "evidence": text[:2000],
            }
        )
    return findings


def parse_nikto_plain_text(text):
    items = []
    for line in (text or "").splitlines():
        line = line.strip()
        if not line:
            continue
        if line.startswith("+") or "OSVDB" in line or "CVE-" in line or "nikto" in line.lower():
            items.append(line.lstrip("+ ").strip())
    return nikto_findings_from_items(items)


def parse_nikto_json(content):
    data = json.loads(content)
    items = []
    if isinstance(data, list):
        for host in data:
            if isinstance(host, dict):
                items.extend(host.get("vulnerabilities") or host.get("items") or [])
                if host.get("message"):
                    items.append(host["message"])
    elif isinstance(data, dict):
        items.extend(data.get("vulnerabilities") or data.get("items") or [])
        for key in ("host", "ip", "port"):
            if data.get(key):
                items.append(f"{key}: {data[key]}")
    return nikto_findings_from_items(items)


def parse_nikto_xml(content):
    root = ET.fromstring(content)
    items = []
    for elem in root.iter():
        if elem.text and elem.text.strip():
            tag = elem.tag.lower()
            if tag in ("item", "description", "message", "uri") or "osvdb" in tag:
                items.append(elem.text.strip())
    return nikto_findings_from_items(items)


def detect_and_parse_nikto_output(file_content, stdout, stderr):
    """Detect Nikto output format and parse without crashing."""
    combined = (file_content or "").strip()
    stdout = (stdout or "").strip()
    stderr = (stderr or "").strip()

    if not combined and stdout:
        combined = stdout

    if not combined:
        return {
            "format": "empty",
            "findings": [],
            "message": "Nikto produced no output",
            "raw_output": stdout or stderr,
        }

    # JSON
    if combined.startswith("{") or combined.startswith("["):
        try:
            findings = parse_nikto_json(combined)
            return {"format": "json", "findings": findings, "raw_output": combined[:8000]}
        except json.JSONDecodeError as exc:
            logger.warning("Nikto JSON parse failed: %s", exc)

    # XML
    if combined.startswith("<?xml") or combined.startswith("<niktoscan") or combined.startswith("<"):
        try:
            findings = parse_nikto_xml(combined)
            return {"format": "xml", "findings": findings, "raw_output": combined[:8000]}
        except ET.ParseError as exc:
            logger.warning("Nikto XML parse failed: %s", exc)

    # Plain text (default fallback)
    findings = parse_nikto_plain_text(combined)
    if not findings and stdout:
        findings = parse_nikto_plain_text(stdout)
    return {
        "format": "text",
        "findings": findings,
        "raw_output": (combined or stdout)[:8000],
    }


def run_nikto(url):
    with tempfile.NamedTemporaryFile(delete=False, suffix=".out") as temp_output:
        output_path = temp_output.name

    cmd = [
        "nikto",
        "-h",
        url,
        "-Format",
        "json",
        "-o",
        output_path,
        "-timeout",
        "60",
    ]

    process, duration, failure = run_logged_subprocess("Nikto", cmd, TOOL_TIMEOUTS["nikto"])

    base = {"duration_seconds": round(duration, 2)}

    if failure == "timeout":
        if os.path.exists(output_path):
            os.unlink(output_path)
        return {
            **base,
            "status": "timeout",
            "message": f"Nikto timed out after {TOOL_TIMEOUTS['nikto']}s",
            "findings": [],
        }

    file_content = ""
    stdout = ""
    stderr = ""
    if isinstance(process, subprocess.CompletedProcess):
        stdout = process.stdout or ""
        stderr = process.stderr or ""

    if os.path.exists(output_path):
        with open(output_path, "r", encoding="utf-8", errors="ignore") as handle:
            file_content = handle.read()
        os.unlink(output_path)

    parsed = detect_and_parse_nikto_output(file_content, stdout, stderr)
    findings = parsed.get("findings") or []

    if not findings and stderr:
        findings = parse_nikto_plain_text(stderr)

    return {
        **base,
        "status": "completed" if findings or parsed.get("format") != "empty" else "completed_no_findings",
        "format": parsed.get("format"),
        "findings": findings,
        "message": parsed.get("message"),
        "raw_output": parsed.get("raw_output"),
        "stderr": stderr[:2000] if stderr else None,
    }


def run_nmap(domain):
    cmd = ["nmap", "-sV", "-F", "--open", domain]
    process, duration, failure = run_logged_subprocess("Nmap", cmd, TOOL_TIMEOUTS["nmap"])

    base = {"duration_seconds": round(duration, 2), "findings": []}

    if failure == "timeout":
        return {
            **base,
            "status": "timeout",
            "message": f"Nmap timed out after {TOOL_TIMEOUTS['nmap']}s",
            "open_ports": [],
        }

    if not isinstance(process, subprocess.CompletedProcess):
        return {
            **base,
            "status": "failed",
            "message": str(process),
            "open_ports": [],
        }

    open_ports = []
    for line in process.stdout.splitlines():
        port_match = re.search(r"^(\d+)/(\w+)\s+(\w+)\s+(.*)$", line.strip())
        if port_match:
            port_number, protocol, state, service = port_match.groups()
            port_info = {
                "port": int(port_number),
                "protocol": protocol,
                "state": state,
                "service": service.strip(),
            }
            open_ports.append(port_info)
            base["findings"].append(
                {
                    "tool": "Nmap",
                    "severity": "INFO",
                    "finding": f"Open port {port_number}/{protocol} ({service.strip()})",
                    "evidence": line.strip(),
                }
            )

    return {
        **base,
        "status": "completed",
        "open_ports": open_ports,
        "raw_output": process.stdout[:8000],
    }


def has_sqli_surface(url):
    """Return (True/False, url) — True when query params or HTML forms exist."""
    parsed = urlparse(url)
    if parsed.query:
        return True, url

    _, _, body = curl_fetch(url, timeout=20)
    if not body:
        return False, url

    if re.search(r"<form\b", body, re.I):
        return True, url
    if re.search(r"<input\b[^>]*\bname\s*=", body, re.I):
        return True, url
    if re.search(r'href\s*=\s*["\'][^"\']*\?[^"\']+=', body, re.I):
        return True, url
    if re.search(r"action\s*=\s*['\"][^'\"]*\?", body, re.I):
        return True, url

    return False, url


def run_sqlmap(url):
    cmd = [
        "sqlmap",
        "-u",
        url,
        "--batch",
        "--level=1",
        "--risk=1",
        "--output-dir=/tmp/sqlmap",
        "--forms",
    ]

    process, duration, failure = run_logged_subprocess("SQLMap", cmd, TOOL_TIMEOUTS["sqlmap"])

    base = {"duration_seconds": round(duration, 2), "findings": []}

    if failure == "timeout":
        return {
            **base,
            "status": "timeout",
            "message": f"SQLMap timed out after {TOOL_TIMEOUTS['sqlmap']}s",
            "vulnerabilities": [],
        }

    if not isinstance(process, subprocess.CompletedProcess):
        return {
            **base,
            "status": "failed",
            "message": str(process),
            "vulnerabilities": [],
        }

    vulnerabilities = []
    stdout = process.stdout or ""
    for line in stdout.splitlines():
        if "is vulnerable" in line.lower() or "sql injection" in line.lower():
            vulnerabilities.append(line.strip())
            base["findings"].append(
                {
                    "tool": "SQLMap",
                    "severity": "HIGH",
                    "finding": line.strip()[:500],
                    "evidence": line.strip()[:2000],
                }
            )

    return {
        **base,
        "status": "completed",
        "vulnerabilities": vulnerabilities,
        "raw_output": stdout[:8000],
    }


def is_wordpress_site(url):
    """Detect WordPress via multiple lightweight probes."""
    indicators = [
        f"{url.rstrip('/')}/wp-login.php",
        url.rstrip("/"),
    ]
    wp_signals = ("wordpress", "wp-content", "wp-includes", "/wp-json/")

    for probe_url in indicators:
        try:
            _, _, body = curl_fetch(probe_url, timeout=15)
            lower = body.lower()
            if any(signal in lower for signal in wp_signals):
                return True
        except Exception:
            continue

    return False


def run_wpscan(url):
    cmd = [
        "wpscan",
        "--url",
        url,
        "--format",
        "json",
        "--no-banner",
        "--random-user-agent",
        "--disable-tls-checks",
    ]

    process, duration, failure = run_logged_subprocess("WPScan", cmd, TOOL_TIMEOUTS["wpscan"])

    base = {"duration_seconds": round(duration, 2), "findings": []}

    if failure == "timeout":
        return {
            **base,
            "status": "timeout",
            "message": f"WPScan timed out after {TOOL_TIMEOUTS['wpscan']}s",
        }

    if not isinstance(process, subprocess.CompletedProcess):
        return {**base, "status": "failed", "message": str(process)}

    stdout = process.stdout or ""
    stderr = process.stderr or ""

    try:
        data = json.loads(stdout) if stdout.strip() else {}
        findings = []
        for vuln in (data.get("vulnerabilities") or {}).values():
            if isinstance(vuln, dict):
                title = vuln.get("title") or "WordPress vulnerability"
                findings.append(
                    {
                        "tool": "WPScan",
                        "severity": "HIGH",
                        "finding": title,
                        "evidence": json.dumps(vuln)[:2000],
                    }
                )
        base["findings"] = findings
        return {**base, "status": "completed", "data": data}
    except json.JSONDecodeError:
        text_findings = parse_nikto_plain_text(stdout)  # reuse line parser for generic + lines
        for item in text_findings:
            item["tool"] = "WPScan"
        return {
            **base,
            "status": "completed",
            "findings": text_findings,
            "raw_output": stdout[:8000],
            "error": stderr[:500] if stderr else None,
        }
