import os
import re
import unittest
from pathlib import Path

import yaml

REPOSITORY_ROOT = Path(__file__).resolve().parent.parent
WORKFLOW_DIRECTORY = REPOSITORY_ROOT / ".github" / "workflows"
DEPLOY_WORKFLOW_NAME = "deploy-backend.yml"
CHECKS_WORKFLOW_NAME = "pr-checks.yml"
TESTS_JOB_NAME = "tests"
PINNED_ACTION_PATTERN = re.compile(r"^[\w.-]+/[\w./-]+@[0-9a-f]{40}$")
LOCAL_ACTION_PREFIX = "./"
REQUIRED_PERMISSION_LEVEL = "read"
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

    def test_every_external_action_is_pinned_to_a_commit(self) -> None:
        for workflow_path in WORKFLOW_DIRECTORY.glob("*.yml"):
            for reference in action_references(load_workflow(workflow_path.name)):
                if reference.startswith(LOCAL_ACTION_PREFIX):
                    continue
                with self.subTest(workflow=workflow_path.name, action=reference):
                    self.assertRegex(reference, PINNED_ACTION_PATTERN)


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
