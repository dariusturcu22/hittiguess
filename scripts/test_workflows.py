import json
import os
import re
import unittest
from pathlib import Path

import yaml

REPOSITORY_ROOT = Path(__file__).resolve().parent.parent
WORKFLOW_DIRECTORY = REPOSITORY_ROOT / ".github" / "workflows"
DEPLOY_WORKFLOW_NAME = "deploy-backend.yml"
CHECKS_WORKFLOW_NAME = "pr-checks.yml"
SECURITY_WORKFLOW_NAME = "security-checks.yml"
WEBSITE_WORKFLOW_NAME = "deploy-website.yml"
PUBLISH_WEBSITE_SCRIPT = "publish-website.sh"
DEPENDABOT_PATH = REPOSITORY_ROOT / ".github" / "dependabot.yml"
TESTS_JOB_NAME = "tests"
PINNED_ACTION_PATTERN = re.compile(r"^[\w.-]+/[\w./-]+@[0-9a-f]{40}$")
LOCAL_ACTION_PREFIX = "./"
REQUIRED_PERMISSION_LEVEL = "read"
WRITE_PERMISSION_LEVEL = "write"
# Every write permission a job may hold. Anything else fails the build.
ALLOWED_WRITE_PERMISSIONS = {
    (DEPLOY_WORKFLOW_NAME, "publish"): {"packages"},
    (DEPLOY_WORKFLOW_NAME, "deploy"): {"id-token"},
    (SECURITY_WORKFLOW_NAME, "codeql"): {"security-events"},
}
CODE_SCANNING_LANGUAGES = {"actions", "java-kotlin", "javascript-typescript", "python"}
DEPENDABOT_ECOSYSTEMS = {
    ("github-actions", "/"),
    ("docker", "/backend"),
    ("docker", "/ai"),
    ("npm", "/frontend"),
    ("maven", "/backend"),
    ("uv", "/ai"),
}
DOCKERFILE_NAME_MARKER = "Dockerfile"
UNSCANNED_DIRECTORY_NAMES = {".git", ".next", ".venv", "node_modules", "target"}
FROM_LINE_PATTERN = re.compile(
    r"^\s*FROM\s+(?:--\S+\s+)*(?P<image>\S+)(?:\s+AS\s+(?P<stage>\S+))?",
    re.IGNORECASE | re.MULTILINE,
)
PINNED_IMAGE_PATTERN = re.compile(r"^[^@]+:[\w.-]+@sha256:[0-9a-f]{64}$")
EMPTY_BASE_IMAGE = "scratch"


def load_workflow(workflow_name: str) -> dict:
    workflow_text = (WORKFLOW_DIRECTORY / workflow_name).read_text(encoding="utf-8")
    return yaml.safe_load(workflow_text)


def triggers_of(workflow: dict) -> dict:
    # PyYAML reads the bare key `on` as the boolean True.
    return workflow.get("on", workflow.get(True))


def needs_of(job: dict) -> set[str]:
    needs = job.get("needs", [])
    return {needs} if isinstance(needs, str) else set(needs)


def transitive_needs(jobs: dict, job_name: str) -> set[str]:
    collected: set[str] = set()
    pending = list(needs_of(jobs[job_name]))
    while pending:
        needed_job_name = pending.pop()
        if needed_job_name not in collected:
            collected.add(needed_job_name)
            pending.extend(needs_of(jobs[needed_job_name]))
    return collected


def step_commands(job: dict) -> str:
    return "\n".join(step.get("run", "") for step in job["steps"])


def action_references(workflow: dict) -> list[str]:
    references = []
    for job in workflow["jobs"].values():
        if "uses" in job:
            references.append(job["uses"])
        for step in job.get("steps", []):
            if "uses" in step:
                references.append(step["uses"])
    return references


def dockerfile_paths() -> list[Path]:
    paths = []
    for directory, subdirectory_names, file_names in os.walk(REPOSITORY_ROOT):
        subdirectory_names[:] = [name for name in subdirectory_names if name not in UNSCANNED_DIRECTORY_NAMES]
        paths.extend(Path(directory) / name for name in file_names if DOCKERFILE_NAME_MARKER in name)
    return paths


def external_images(dockerfile_text: str) -> list[str]:
    images = []
    stage_names: set[str] = set()
    for from_line in FROM_LINE_PATTERN.finditer(dockerfile_text):
        image = from_line.group("image")
        if image != EMPTY_BASE_IMAGE and image.lower() not in stage_names:
            images.append(image)
        if from_line.group("stage"):
            stage_names.add(from_line.group("stage").lower())
    return images


class DeployWorkflowTest(unittest.TestCase):

    def setUp(self) -> None:
        self.deploy_workflow = load_workflow(DEPLOY_WORKFLOW_NAME)
        self.jobs = self.deploy_workflow["jobs"]

    def test_tests_job_reuses_the_pull_request_checks(self) -> None:
        self.assertEqual(
            self.jobs[TESTS_JOB_NAME]["uses"],
            f"./.github/workflows/{CHECKS_WORKFLOW_NAME}",
        )

    def test_pull_request_checks_can_be_called_by_another_workflow(self) -> None:
        self.assertIn("workflow_call", triggers_of(load_workflow(CHECKS_WORKFLOW_NAME)))

    def test_publish_and_deploy_wait_for_the_tests(self) -> None:
        for job_name in ("publish", "deploy"):
            with self.subTest(job=job_name):
                self.assertIn(TESTS_JOB_NAME, needs_of(self.jobs[job_name]))

    def test_deploy_waits_for_publish_and_smoke_tests(self) -> None:
        self.assertTrue({"publish", "smoke-test"} <= transitive_needs(self.jobs, "deploy"))

    def test_deploy_waits_for_running_games_before_it_changes_production(self) -> None:
        commands = [step.get("run", "") for step in self.jobs["deploy"]["steps"]]
        wait_index = next(index for index, command in enumerate(commands) if "wait-for-running-games.sh" in command)
        first_update_index = next(index for index, command in enumerate(commands) if "az containerapp update" in command)
        self.assertLess(wait_index, first_update_index)
        self.assertEqual(self.jobs["deploy"]["steps"][wait_index]["if"], "${{ !inputs.deploy_during_games }}")
        self.assertIs(triggers_of(self.deploy_workflow)["workflow_dispatch"]["inputs"]["deploy_during_games"]["default"], False)

    def test_the_website_is_published_after_the_server(self) -> None:
        commands = [step.get("run", "") for step in self.deploy_workflow["jobs"]["deploy"]["steps"]]
        server_steps = [index for index, command in enumerate(commands) if "az containerapp update" in command]
        website_steps = [index for index, command in enumerate(commands) if PUBLISH_WEBSITE_SCRIPT in command]

        self.assertEqual(len(website_steps), 1)
        self.assertGreater(min(website_steps), max(server_steps))

    def test_vercel_does_not_publish_main_by_itself(self) -> None:
        settings = json.loads((REPOSITORY_ROOT / "frontend" / "vercel.json").read_text(encoding="utf-8"))
        website_workflow = load_workflow(WEBSITE_WORKFLOW_NAME)

        self.assertIs(settings["git"]["deploymentEnabled"]["main"], False)
        self.assertIn("frontend/**", triggers_of(website_workflow)["push"]["paths"])
        self.assertIn(PUBLISH_WEBSITE_SCRIPT, step_commands(website_workflow["jobs"]["publish"]))

    def test_push_to_main_and_manual_dispatch_stay_enabled(self) -> None:
        triggers = triggers_of(self.deploy_workflow)
        self.assertEqual(triggers["push"]["branches"], ["main"])
        self.assertIn("workflow_dispatch", triggers)


class WorkflowHardeningTest(unittest.TestCase):

    def test_every_workflow_limits_the_default_token_to_read_access(self) -> None:
        for workflow_path in WORKFLOW_DIRECTORY.glob("*.yml"):
            with self.subTest(workflow=workflow_path.name):
                permissions = load_workflow(workflow_path.name).get("permissions")
                self.assertEqual(permissions, {"contents": REQUIRED_PERMISSION_LEVEL})

    def test_jobs_hold_only_the_listed_write_permissions(self) -> None:
        for workflow_path in WORKFLOW_DIRECTORY.glob("*.yml"):
            for job_name, job in load_workflow(workflow_path.name)["jobs"].items():
                with self.subTest(workflow=workflow_path.name, job=job_name):
                    permissions = job.get("permissions", {})
                    self.assertIsInstance(permissions, dict)
                    written = {scope for scope, level in permissions.items() if level == WRITE_PERMISSION_LEVEL}
                    self.assertEqual(written, ALLOWED_WRITE_PERMISSIONS.get((workflow_path.name, job_name), set()))

    def test_every_external_action_is_pinned_to_a_commit(self) -> None:
        for workflow_path in WORKFLOW_DIRECTORY.glob("*.yml"):
            for reference in action_references(load_workflow(workflow_path.name)):
                if reference.startswith(LOCAL_ACTION_PREFIX):
                    continue
                with self.subTest(workflow=workflow_path.name, action=reference):
                    self.assertRegex(reference, PINNED_ACTION_PATTERN)


class SecurityWorkflowTest(unittest.TestCase):

    def setUp(self) -> None:
        self.security_workflow = load_workflow(SECURITY_WORKFLOW_NAME)
        self.jobs = self.security_workflow["jobs"]

    def test_pull_requests_main_and_a_schedule_trigger_the_checks(self) -> None:
        triggers = triggers_of(self.security_workflow)
        self.assertEqual(triggers["pull_request"]["branches"], ["main"])
        self.assertEqual(triggers["push"]["branches"], ["main"])
        self.assertIn("schedule", triggers)

    def test_every_ecosystem_has_an_audit_that_fails_the_job(self) -> None:
        self.assertIn("npm audit", step_commands(self.jobs["frontend-dependencies"]))
        self.assertIn("--audit-level=high", step_commands(self.jobs["frontend-dependencies"]))
        self.assertIn("pip-audit", step_commands(self.jobs["ai-dependencies"]))
        self.assertIn("scripts/check_osv_report.py", step_commands(self.jobs["core-dependencies"]))

    def test_only_the_report_writing_scan_step_may_fail_without_failing_the_job(self) -> None:
        for job_name, job in self.jobs.items():
            for step in job["steps"]:
                with self.subTest(job=job_name, step=step.get("uses", step.get("run"))):
                    if step.get("continue-on-error"):
                        self.assertEqual(job_name, "core-dependencies")
                        self.assertIn("osv-scanner-action", step["uses"])
                    self.assertNotIn("if", step)
            self.assertNotIn("continue-on-error", job)

    def test_code_scanning_covers_every_language(self) -> None:
        self.assertEqual(set(self.jobs["codeql"]["strategy"]["matrix"]["language"]), CODE_SCANNING_LANGUAGES)

    def test_dependency_updates_cover_every_ecosystem(self) -> None:
        updates = yaml.safe_load(DEPENDABOT_PATH.read_text(encoding="utf-8"))["updates"]
        self.assertEqual({(update["package-ecosystem"], update["directory"]) for update in updates}, DEPENDABOT_ECOSYSTEMS)


class MavenDownloadResilienceTest(unittest.TestCase):

    def test_pull_request_checks_retry_the_maven_download_before_the_tests(self) -> None:
        steps = load_workflow(CHECKS_WORKFLOW_NAME)["jobs"]["backend"]["steps"]
        commands = [step.get("run", "") for step in steps]
        download_index = next(index for index, command in enumerate(commands) if "mvnw -B --version" in command)
        test_index = next(index for index, command in enumerate(commands) if "mvnw -B test" in command)
        self.assertIn("for attempt in", commands[download_index])
        self.assertLess(download_index, test_index)

    def test_the_core_image_build_retries_the_maven_download(self) -> None:
        dockerfile_text = (REPOSITORY_ROOT / "backend" / "Dockerfile").read_text(encoding="utf-8")
        self.assertRegex(dockerfile_text, r"for attempt in [^;]+; do[\s\\]+\./mvnw -B dependency:go-offline")


class ReleaseNamingTest(unittest.TestCase):

    def test_published_images_are_built_with_the_commit_as_their_release(self) -> None:
        publish_steps = load_workflow(DEPLOY_WORKFLOW_NAME)["jobs"]["publish"]["steps"]
        build_arguments = "".join(step.get("with", {}).get("build-args", "") for step in publish_steps)
        self.assertIn("SOURCE_REVISION=${{ github.sha }}", build_arguments)
        for service in ("backend", "ai"):
            with self.subTest(service=service):
                dockerfile_text = (REPOSITORY_ROOT / service / "Dockerfile").read_text(encoding="utf-8")
                self.assertIn("ENV SENTRY_RELEASE=${SOURCE_REVISION}", dockerfile_text)


class DockerImagePinningTest(unittest.TestCase):

    def test_every_external_base_image_is_pinned_to_a_digest(self) -> None:
        dockerfiles = dockerfile_paths()
        self.assertTrue(dockerfiles)
        for dockerfile in dockerfiles:
            for image in external_images(dockerfile.read_text(encoding="utf-8")):
                with self.subTest(dockerfile=str(dockerfile.relative_to(REPOSITORY_ROOT)), image=image):
                    self.assertRegex(image, PINNED_IMAGE_PATTERN)


if __name__ == "__main__":
    unittest.main()
