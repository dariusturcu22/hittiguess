"""Fails when an OSV-Scanner JSON report holds a high or critical finding.

OSV-Scanner has no severity threshold of its own, so it writes a report and this script
decides. A finding without any severity counts as blocking.
"""

import argparse
import json
import sys
from dataclasses import dataclass
from pathlib import Path

BLOCKING_SEVERITY_LABELS = frozenset({"HIGH", "CRITICAL"})
LOWEST_BLOCKING_SCORE = 7.0
UNKNOWN_SEVERITY_LABEL = "UNKNOWN"


@dataclass(frozen=True)
class Finding:
    package: str
    version: str
    advisory_ids: tuple[str, ...]
    score: float | None
    labels: frozenset[str]

    def is_blocking(self) -> bool:
        if self.score is None and not self.labels:
            return True
        if self.labels & BLOCKING_SEVERITY_LABELS:
            return True
        return self.score is not None and self.score >= LOWEST_BLOCKING_SCORE

    def describe(self) -> str:
        severity = "/".join(sorted(self.labels)) or UNKNOWN_SEVERITY_LABEL
        score = "" if self.score is None else f" {self.score}"
        return f"{self.package} {self.version} {', '.join(self.advisory_ids)} {severity}{score}"


def scanned_packages(report: dict) -> list[dict]:
    return [entry for result in report["results"] for entry in result["packages"]]


def severity_label(vulnerability: dict) -> str | None:
    label = vulnerability.get("database_specific", {}).get("severity")
    return label.upper() if label else None


def findings_of(entry: dict) -> list[Finding]:
    labels_by_id = {
        vulnerability["id"]: severity_label(vulnerability) for vulnerability in entry.get("vulnerabilities", [])
    }
    findings = []
    for group in entry.get("groups", []):
        score_text = group.get("max_severity")
        findings.append(
            Finding(
                package=entry["package"]["name"],
                version=entry["package"]["version"],
                advisory_ids=tuple(group["ids"]),
                score=float(score_text) if score_text else None,
                labels=frozenset(
                    labels_by_id[advisory_id] for advisory_id in group["ids"] if labels_by_id.get(advisory_id)
                ),
            )
        )
    return findings


def main(arguments: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path)
    # Fewer packages than expected means that transitive dependencies were not resolved.
    parser.add_argument("--minimum-packages", type=int, required=True)
    options = parser.parse_args(arguments)

    packages = scanned_packages(json.loads(options.report.read_text(encoding="utf-8")))
    if len(packages) < options.minimum_packages:
        print(f"Only {len(packages)} packages were scanned, at least {options.minimum_packages} are expected.")
        return 1

    findings = [finding for entry in packages for finding in findings_of(entry)]
    for finding in findings:
        print(f"{'BLOCKING' if finding.is_blocking() else 'allowed'}: {finding.describe()}")
    blocking_count = sum(finding.is_blocking() for finding in findings)
    print(f"Scanned {len(packages)} packages, {len(findings)} findings, {blocking_count} blocking.")
    return 1 if blocking_count else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
