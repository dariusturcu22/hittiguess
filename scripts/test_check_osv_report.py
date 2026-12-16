import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

from scripts.check_osv_report import main

MINIMUM_PACKAGES = 2
PASSED = 0
FAILED = 1


def package(name: str, score: str | None = None, label: str | None = None, has_finding: bool = False) -> dict:
    entry = {"package": {"name": name, "version": "1.0.0", "ecosystem": "Maven"}}
    if not (has_finding or score or label):
        return entry
    vulnerability = {"id": "GHSA-test"}
    if label:
        vulnerability["database_specific"] = {"severity": label}
    group = {"ids": ["GHSA-test"]}
    if score:
        group["max_severity"] = score
    return entry | {"vulnerabilities": [vulnerability], "groups": [group]}


class CheckOsvReportTest(unittest.TestCase):

    def run_check(self, *packages: dict) -> int:
        with tempfile.TemporaryDirectory() as directory:
            report = Path(directory) / "report.json"
            report.write_text(json.dumps({"results": [{"packages": list(packages)}]}), encoding="utf-8")
            with contextlib.redirect_stdout(io.StringIO()):
                return main([str(report), "--minimum-packages", str(MINIMUM_PACKAGES)])

    def test_a_report_without_findings_passes(self) -> None:
        self.assertEqual(self.run_check(package("first"), package("second")), PASSED)

    def test_low_and_moderate_findings_pass(self) -> None:
        self.assertEqual(
            self.run_check(package("first", "3.1", "LOW"), package("second", "6.9", "MODERATE")),
            PASSED,
        )

    def test_a_high_or_critical_label_fails(self) -> None:
        for label in ("HIGH", "CRITICAL"):
            with self.subTest(label=label):
                self.assertEqual(self.run_check(package("first", label=label), package("second")), FAILED)

    def test_a_score_from_the_high_range_fails_even_with_a_lower_label(self) -> None:
        self.assertEqual(self.run_check(package("first", "7.0", "MODERATE"), package("second")), FAILED)

    def test_a_finding_without_any_severity_fails(self) -> None:
        self.assertEqual(self.run_check(package("first", has_finding=True), package("second")), FAILED)

    def test_a_report_with_too_few_packages_fails(self) -> None:
        self.assertEqual(self.run_check(package("first")), FAILED)

    def test_a_missing_report_fails(self) -> None:
        with self.assertRaises(FileNotFoundError):
            main(["missing-report.json", "--minimum-packages", str(MINIMUM_PACKAGES)])


if __name__ == "__main__":
    unittest.main()
