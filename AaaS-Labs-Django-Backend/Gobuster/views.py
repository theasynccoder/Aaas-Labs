import json
import logging
from datetime import datetime

from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from .scanner_tools import (
    has_sqli_surface,
    is_wordpress_site,
    run_gobuster,
    run_nikto,
    run_nmap,
    run_sqlmap,
    run_wpscan,
    tool_status_result,
)

logger = logging.getLogger(__name__)


@require_http_methods(["GET", "HEAD"])
def health_check(request):
    """Lightweight health probe for Node workflow startup checks."""
    return JsonResponse(
        {
            "status": "ok",
            "service": "aaas-django-scanner",
            "endpoints": {
                "scan": "/api/gobuster/scan/",
                "nmap": "/api/nmap/scan/",
            },
        }
    )


def _extend_findings(target, source):
    findings = source.get("findings") if isinstance(source, dict) else None
    if findings:
        target.extend(findings)


@csrf_exempt
@require_http_methods(["POST"])
def scan_vulnerability(request):
    """
    Domain vulnerability scan — never crashes the workflow.
    Individual tool failures are captured in tool_results; partial findings are returned.
    """
    try:
        data = json.loads(request.body)
    except json.JSONDecodeError as exc:
        return JsonResponse({"error": f"Invalid JSON body: {exc}"}, status=400)

    target_url = data.get("url")
    if not target_url:
        return JsonResponse({"error": "URL is required"}, status=400)

    if not target_url.startswith(("http://", "https://")):
        target_url = "http://" + target_url

    from urllib.parse import urlparse

    parsed_url = urlparse(target_url)
    domain = parsed_url.netloc

    logger.info("Starting vulnerability scan for %s", target_url)

    structured_findings = []
    tool_results = {}
    scan_errors = []

    # --- Gobuster (always attempted) ---
    try:
        gobuster_results = run_gobuster(target_url)
        tool_results["gobuster"] = tool_status_result(
            "gobuster",
            gobuster_results.get("status", "completed"),
            gobuster_results.get("duration_seconds", 0),
            gobuster_results.get("message"),
        )
        _extend_findings(structured_findings, gobuster_results)
    except Exception as exc:
        logger.exception("Gobuster unexpected error")
        scan_errors.append(f"Gobuster: {exc}")
        gobuster_results = {
            "status": "failed",
            "message": str(exc),
            "directories": [],
            "files": [],
        }
        tool_results["gobuster"] = tool_status_result("gobuster", "failed", 0, str(exc))

    structured_data = {
        "target_url": target_url,
        "scan_date": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "directories_found": gobuster_results.get("directories", []),
        "files_found": gobuster_results.get("files", []),
        "total_findings": len(gobuster_results.get("directories", []))
        + len(gobuster_results.get("files", [])),
        "gobuster_status": gobuster_results.get("status"),
        "gobuster_message": gobuster_results.get("message"),
    }

    # --- Nikto ---
    if data.get("run_nikto", False):
        try:
            nikto_results = run_nikto(target_url)
            structured_data["nikto_scan"] = nikto_results
            tool_results["nikto"] = tool_status_result(
                "nikto",
                nikto_results.get("status", "completed"),
                nikto_results.get("duration_seconds", 0),
                nikto_results.get("message"),
            )
            _extend_findings(structured_findings, nikto_results)
        except Exception as exc:
            logger.exception("Nikto unexpected error")
            scan_errors.append(f"Nikto: {exc}")
            structured_data["nikto_scan"] = {"status": "failed", "error": str(exc), "findings": []}
            tool_results["nikto"] = tool_status_result("nikto", "failed", 0, str(exc))

    # --- Nmap ---
    if data.get("run_nmap", False):
        try:
            nmap_results = run_nmap(domain)
            structured_data["nmap_scan"] = nmap_results
            tool_results["nmap"] = tool_status_result(
                "nmap",
                nmap_results.get("status", "completed"),
                nmap_results.get("duration_seconds", 0),
                nmap_results.get("message"),
            )
            _extend_findings(structured_findings, nmap_results)
        except Exception as exc:
            logger.exception("Nmap unexpected error")
            scan_errors.append(f"Nmap: {exc}")
            structured_data["nmap_scan"] = {"status": "failed", "error": str(exc), "findings": []}
            tool_results["nmap"] = tool_status_result("nmap", "failed", 0, str(exc))

    # --- SQLMap (skip when no injection surface) ---
    if data.get("run_sqlmap", False):
        test_url = data.get("test_url") or target_url
        try:
            has_surface, surface_url = has_sqli_surface(test_url)
            if not has_surface:
                msg = "Skipped SQLMap: no forms or query parameters detected on target"
                logger.info(msg)
                structured_data["sqlmap_scan"] = {"status": "skipped", "message": msg, "findings": []}
                tool_results["sqlmap"] = tool_status_result("sqlmap", "skipped", 0, msg)
            else:
                sqlmap_results = run_sqlmap(surface_url)
                structured_data["sqlmap_scan"] = sqlmap_results
                tool_results["sqlmap"] = tool_status_result(
                    "sqlmap",
                    sqlmap_results.get("status", "completed"),
                    sqlmap_results.get("duration_seconds", 0),
                    sqlmap_results.get("message"),
                )
                _extend_findings(structured_findings, sqlmap_results)
        except Exception as exc:
            logger.exception("SQLMap unexpected error")
            scan_errors.append(f"SQLMap: {exc}")
            structured_data["sqlmap_scan"] = {"status": "failed", "error": str(exc), "findings": []}
            tool_results["sqlmap"] = tool_status_result("sqlmap", "failed", 0, str(exc))

    # --- WPScan (skip when not WordPress) ---
    if data.get("run_wpscan", False):
        try:
            if not is_wordpress_site(target_url):
                msg = "Skipped WPScan: target does not appear to be a WordPress site"
                logger.info(msg)
                structured_data["wpscan_results"] = {"status": "skipped", "message": msg, "findings": []}
                tool_results["wpscan"] = tool_status_result("wpscan", "skipped", 0, msg)
            else:
                wpscan_results = run_wpscan(target_url)
                structured_data["wpscan_results"] = wpscan_results
                tool_results["wpscan"] = tool_status_result(
                    "wpscan",
                    wpscan_results.get("status", "completed"),
                    wpscan_results.get("duration_seconds", 0),
                    wpscan_results.get("message"),
                )
                _extend_findings(structured_findings, wpscan_results)
        except Exception as exc:
            logger.exception("WPScan unexpected error")
            scan_errors.append(f"WPScan: {exc}")
            structured_data["wpscan_results"] = {"status": "failed", "error": str(exc), "findings": []}
            tool_results["wpscan"] = tool_status_result("wpscan", "failed", 0, str(exc))

    structured_data["findings"] = structured_findings
    structured_data["tool_results"] = tool_results
    if scan_errors:
        structured_data["scan_errors"] = scan_errors

    logger.info(
        "Vulnerability scan completed for %s (%s structured findings, tools: %s)",
        target_url,
        len(structured_findings),
        ", ".join(f"{k}={v['status']}" for k, v in tool_results.items()),
    )

    return JsonResponse(structured_data)
