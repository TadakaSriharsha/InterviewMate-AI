"""Focused coverage for dashboard analytics, exports, and async feedback."""

import json
import os
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from datetime import date

import app as interviewmate
import database
from dashboard_analytics import build_dashboard_analytics


class DashboardUpgradeTests(unittest.TestCase):
    def setUp(self):
        database_file = tempfile.NamedTemporaryFile(delete=False)
        database_file.close()
        self.database_path = database_file.name
        self.original_database = database.DATABASE
        database.DATABASE = self.database_path
        database.init_db()
        interviewmate.app.config.update(TESTING=True)
        self.client = interviewmate.app.test_client()
        with self.client.session_transaction() as browser_session:
            browser_session["user_id"] = 1
            browser_session["name"] = "Practice User"
        connection = database.get_db()
        connection.execute(
            "INSERT INTO users (id, name, email, password) VALUES (?, ?, ?, ?)",
            (1, "Practice User", "practice@example.test", "not-a-login-test")
        )
        connection.execute(
            "INSERT INTO users (id, name, email, password) VALUES (?, ?, ?, ?)",
            (2, "Another User", "another@example.test", "not-a-login-test")
        )
        connection.commit()
        connection.close()

    def tearDown(self):
        database.DATABASE = self.original_database
        interviewmate.app.config.update(TESTING=False)
        if os.path.exists(self.database_path):
            os.remove(self.database_path)

    def test_pandas_analytics_returns_trend_heatmap_and_weakest_rubric(self):
        today = date(2026, 12, 10)
        sessions = [
            {"id": 1, "role": "Python Developer", "score": 82, "completed_at": today.isoformat()},
            {"id": 2, "role": "Python Developer", "score": 90, "completed_at": "{} 12:00:00".format(today.isoformat())},
            {"id": 3, "role": "Daily Challenge", "score": 100, "completed_at": today.isoformat()},
        ]
        dimensions = {
            "Technical accuracy": 80,
            "Topic understanding": 70,
            "Problem-solving": 55,
            "Communication clarity": 85,
            "Relevance": 75,
            "Completeness": 65,
        }
        answers = [{"evaluation_json": json.dumps({"dimensions": dimensions})}]

        result = build_dashboard_analytics(sessions, answers, today=today)

        self.assertEqual(result["score_trend"], [
            {"date": today.isoformat(), "score": 86.0, "interviews": 2}
        ])
        self.assertEqual(result["activity"], [{"date": today.isoformat(), "count": 3}])
        self.assertEqual(result["weakest_area"], "Problem-solving")
        self.assertEqual(result["weakest_score"], 55.0)
        self.assertEqual(result["recommendation_url"], "/coding")
        self.assertEqual(result["stats"]["interview_count"], 2)

    def test_dashboard_analytics_endpoint_is_authenticated_and_user_scoped(self):
        connection = database.get_db()
        connection.execute(
            """INSERT INTO interview_sessions
               (user_id, role, difficulty, question_count, score, completed_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (1, "Python Developer", "Intermediate", 5, 82, "2026-12-10")
        )
        connection.execute(
            """INSERT INTO interview_sessions
               (user_id, role, difficulty, question_count, score, completed_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (2, "Private Other Role", "Advanced", 5, 100, "2026-12-10")
        )
        connection.commit()
        connection.close()

        response = self.client.get("/api/dashboard/analytics")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["score_trend"][0]["score"], 82.0)
        self.assertEqual(response.json["score_trend"][0]["interviews"], 1)
        self.assertEqual(response.json["stats"]["interview_count"], 1)
        self.assertEqual(response.json["streak"], 1)

        anonymous_client = interviewmate.app.test_client()
        self.assertEqual(anonymous_client.get("/api/dashboard/analytics").status_code, 302)

    def test_pdf_report_is_downloadable_and_excludes_other_users_sessions(self):
        connection = database.get_db()
        connection.execute(
            """INSERT INTO interview_sessions
               (user_id, role, difficulty, question_count, score, completed_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (1, "Python Developer", "Intermediate", 5, 82, "2026-12-10")
        )
        connection.execute(
            """INSERT INTO interview_sessions
               (user_id, role, difficulty, question_count, score, completed_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (2, "Other Account Private", "Advanced", 5, 100, "2026-12-10")
        )
        connection.commit()
        connection.close()

        response = self.client.get("/dashboard/report.pdf")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data.startswith(b"%PDF"))
        self.assertEqual(response.mimetype, "application/pdf")
        self.assertNotIn(b"Other Account Private", response.data)

    def test_async_feedback_reports_live_status_then_preserves_result_page(self):
        with self.client.session_transaction() as browser_session:
            browser_session.update({
                "role": "Python Developer",
                "difficulty": "Beginner",
                "interview_mode": "Technical",
                "company": "",
                "interview_questions": ["How would you make a Python API reliable?"],
                "answers": ["I would add tests and monitor the API."],
                "question_index": 1,
                "started_at": "2026-12-10T10:00:00",
            })

        evaluation = {
            "score": 70,
            "feedback": "Clear and concise.",
            "dimensions": {
                "Technical accuracy": 70,
                "Topic understanding": 70,
                "Problem-solving": 70,
                "Communication clarity": 70,
                "Relevance": 70,
                "Completeness": 70,
            },
            "strengths": [],
            "suggestions": [],
            "improvement_areas": [],
            "missing_concepts": [],
            "correct_explanation": "",
            "stronger_answer": "",
        }
        work_started = threading.Event()
        release_work = threading.Event()

        def delayed_evaluation(*_args):
            work_started.set()
            release_work.wait(timeout=2)
            return [evaluation], "AI rubric", "Scores use the six-dimension rubric."

        with patch.object(
            interviewmate, "evaluate_interview_answers", side_effect=delayed_evaluation
        ):
            loading = self.client.get("/result?background=1")
            self.assertEqual(loading.status_code, 200)
            self.assertIn(b"Preparing your feedback", loading.data)
            self.assertTrue(work_started.wait(timeout=1))
            with self.client.session_transaction() as browser_session:
                job_id = browser_session["feedback_job_id"]
            status_url = "/api/feedback/status/{}".format(job_id)
            pending = self.client.get(status_url)
            self.assertEqual(pending.json["status"], "pending")
            release_work.set()

            for _ in range(50):
                status = self.client.get(status_url)
                if status.json["status"] == "complete":
                    break
                time.sleep(0.02)
            self.assertEqual(status.json["status"], "complete")
            result = self.client.get(status.json["result_url"])

        self.assertEqual(result.status_code, 200)
        self.assertIn(b"Your interview results", result.data)


if __name__ == "__main__":
    unittest.main()
