import os
import tempfile
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

import app as interviewmate
import database


class InterviewSessionTests(unittest.TestCase):
    def setUp(self):
        database_path = tempfile.NamedTemporaryFile(delete=False)
        database_path.close()
        self.database_path = database_path.name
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
        connection.commit()
        connection.close()

    def tearDown(self):
        database.DATABASE = self.original_database
        interviewmate.app.config.update(TESTING=False)
        if os.path.exists(self.database_path):
            os.remove(self.database_path)

    def test_completed_interview_records_actual_session_and_duration(self):
        with patch.dict(interviewmate.os.environ, {"OPENAI_API_KEY": ""}):
            response = self.client.post(
                "/interview",
                data={
                    "role": "Python Developer",
                    "difficulty": "Beginner",
                    "answer_time": "120",
                },
                follow_redirects=True
            )
        self.assertEqual(response.status_code, 200)

        with self.client.session_transaction() as browser_session:
            self.assertEqual(len(browser_session["interview_questions"]), 5)
            browser_session["started_at"] = (
                datetime.now() - timedelta(seconds=150)
            ).isoformat()

        answer = (
            "I would first explain the problem and compare a clear approach with "
            "its trade-offs. For example, in my project I used focused tests to "
            "verify the result and communicate the outcome to the team."
        )
        response = None
        for _ in range(5):
            response = self.client.post(
                "/submit-answer", data={"answer": answer}, follow_redirects=True
            )

        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Your interview results", response.data)

        connection = database.get_db()
        saved_session = connection.execute(
            "SELECT * FROM interview_sessions WHERE user_id = ?", (1,)
        ).fetchone()
        answer_rows = connection.execute(
            "SELECT * FROM interviews WHERE user_id = ?", (1,)
        ).fetchall()
        connection.close()

        self.assertIsNotNone(saved_session)
        self.assertEqual(saved_session["question_count"], 5)
        self.assertGreaterEqual(saved_session["duration_seconds"], 140)
        self.assertEqual(len(answer_rows), 5)
        self.assertTrue(all(row["session_id"] == saved_session["id"] for row in answer_rows))

        dashboard = self.client.get("/dashboard")
        self.assertIn(b"1</strong><small>Completed mock sessions", dashboard.data)
        self.assertIn(b"2 min", dashboard.data)

        history = self.client.get("/history")
        self.assertIn(answer.encode(), history.data)
        self.assertIn(b"Review 5 answers", history.data)

    def test_legacy_question_rows_are_migrated_without_changing_answers(self):
        connection = database.get_db()
        created_at = "2024-01-02 03:04:05"
        for index in range(5):
            connection.execute(
                """INSERT INTO interviews
                   (user_id, role, difficulty, question, answer, score, feedback,
                    created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    1, "Python Developer", "Intermediate",
                    "Question {}".format(index + 1), "Existing private answer",
                    70 + index, "Existing feedback", created_at
                )
            )
        connection.commit()
        connection.close()

        database.init_db()

        connection = database.get_db()
        saved_session = connection.execute(
            "SELECT * FROM interview_sessions WHERE user_id = ?", (1,)
        ).fetchone()
        linked_rows = connection.execute(
            """SELECT COUNT(*) AS count, MIN(answer) AS answer
               FROM interviews WHERE user_id = ? AND session_id = ?""",
            (1, saved_session["id"])
        ).fetchone()
        connection.close()

        self.assertEqual(saved_session["question_count"], 5)
        self.assertEqual(saved_session["score"], 72)
        self.assertIsNone(saved_session["duration_seconds"])
        self.assertEqual(linked_rows["count"], 5)
        self.assertEqual(linked_rows["answer"], "Existing private answer")

    def test_dashboard_and_history_only_show_the_signed_in_users_records(self):
        connection = database.get_db()
        connection.execute(
            "INSERT INTO users (id, name, email, password) VALUES (?, ?, ?, ?)",
            (2, "Another User", "another@example.test", "not-a-login-test")
        )
        connection.execute(
            """INSERT INTO interview_sessions
               (user_id, role, difficulty, question_count, score, completed_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (2, "Java Developer", "Advanced", 5, 95, "2024-01-02 03:04:05")
        )
        connection.commit()
        connection.close()

        dashboard = self.client.get("/dashboard")
        history = self.client.get("/history")
        self.assertNotIn(b"Another User", dashboard.data)
        self.assertNotIn(b"Java Developer", history.data)

    def test_interview_tracks_offer_curated_questions_and_configurable_count(self):
        self.assertEqual(len(interviewmate.ROLES), 12)
        for role in interviewmate.ROLES:
            for difficulty in interviewmate.DIFFICULTIES:
                self.assertGreaterEqual(
                    len(interviewmate.QUESTIONS[role][difficulty]), 5
                )

        with patch.dict(interviewmate.os.environ, {"OPENAI_API_KEY": ""}):
            response = self.client.post(
                "/interview",
                data={
                    "role": "Full Stack Developer",
                    "difficulty": "Advanced",
                    "question_count": "3",
                    "answer_time": "120",
                },
                follow_redirects=True
            )

        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Question 1 of 3", response.data)
        with self.client.session_transaction() as browser_session:
            self.assertEqual(len(browser_session["interview_questions"]), 3)

    def test_voice_endpoint_accepts_an_ai_generated_active_question(self):
        with self.client.session_transaction() as browser_session:
            browser_session["role"] = "Python Developer"
            browser_session["difficulty"] = "Beginner"
            browser_session["question_index"] = 0
            browser_session["interview_questions"] = [
                "How would you design a unique AI-generated interview question?"
            ]

        with patch.dict(interviewmate.os.environ, {"OPENAI_API_KEY": "test-key"}):
            with patch.object(
                interviewmate, "synthesize_question_audio", return_value=b"audio"
            ):
                response = self.client.post(
                    "/api/question-audio",
                    headers={"X-Requested-With": "XMLHttpRequest"}
                )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, b"audio")


if __name__ == "__main__":
    unittest.main()
