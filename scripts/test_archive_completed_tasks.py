import unittest

from scripts.archive_completed_tasks import move_finished_items

MIXED_SECTION = """## Fixes

Intro that stays.

- [x] Finished task
  - Tests: a detail of the finished task
- [ ] Open task
  - Do: a detail of the open task

### Finished part

Facts of the finished part.

- [x] Second finished task

### Mixed part

- [ ] Second open task
- [x] Third finished task"""


class MoveFinishedItemsTest(unittest.TestCase):
    def test_keeps_only_open_work_and_its_text(self):
        kept, _ = move_finished_items(MIXED_SECTION)
        self.assertEqual(
            kept,
            "## Fixes\n\nIntro that stays.\n\n- [ ] Open task\n  - Do: a detail of the open task"
            "\n\n### Mixed part\n\n- [ ] Second open task",
        )

    def test_archives_finished_work_under_its_headings(self):
        _, archived = move_finished_items(MIXED_SECTION)
        self.assertEqual(
            archived,
            "## Fixes (finished items)\n\n- [x] Finished task\n  - Tests: a detail of the finished task"
            "\n\n### Finished part\n\nFacts of the finished part.\n\n- [x] Second finished task"
            "\n\n### Mixed part\n\n- [x] Third finished task",
        )

    def test_loses_no_line(self):
        kept, archived = move_finished_items(MIXED_SECTION)
        moved_lines = set(kept.splitlines()) | set((archived or "").splitlines())
        self.assertEqual(set(MIXED_SECTION.splitlines()) - moved_lines, set())

    def test_leaves_a_section_without_finished_work_alone(self):
        section = "## Later\n\n- [ ] Open task"
        self.assertEqual(move_finished_items(section), (section, None))


if __name__ == "__main__":
    unittest.main()
