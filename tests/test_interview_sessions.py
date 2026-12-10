import json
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

    def test_landing_page_shows_real_platform_statistics_and_existing_tracks(self):
        connection = database.get_db()
        connection.execute(
            """INSERT INTO interview_sessions
               (user_id, role, difficulty, question_count, score, completed_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (1, "Python Developer", "Intermediate", 5, 84, "2026-12-01 10:00:00")
        )
        connection.commit()
        connection.close()

        response = self.client.get("/")

        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Your Next Interview.", response.data)
        self.assertIn(b"Your Best Performance.", response.data)
        self.assertIn(b"1</strong><span>candidate accounts", response.data)
        self.assertIn(b"1</strong><span>interviews completed", response.data)
        self.assertIn(b"84</strong><span>average score", response.data)
        self.assertIn(b"Python Developer", response.data)
        self.assertIn(b"Animated glowing orange InterviewMate AI sphere", response.data)
        self.assertIn(b'id="page-loader"', response.data)
        self.assertIn(b'class="three-hero-canvas"', response.data)

    def test_saved_theme_is_rendered_across_authenticated_pages(self):
        response = self.client.post(
            "/settings",
            data={
                "target_role": "Software Developer",
                "difficulty": "Intermediate",
                "theme": "light",
            }
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn(b'<body class="app-shell light-mode">', response.data)
        self.assertIn(b'<option value="light" selected>', response.data)

        dashboard = self.client.get("/dashboard")
        self.assertIn(b'<body class="app-shell light-mode">', dashboard.data)

        self.client.post(
            "/settings",
            data={
                "target_role": "Software Developer",
                "difficulty": "Intermediate",
                "theme": "dark",
            }
        )
        dashboard = self.client.get("/dashboard")
        self.assertIn(b'<body class="app-shell ">', dashboard.data)
        self.assertNotIn(b"app-shell light-mode", dashboard.data)

    def test_interview_studio_renders_context_and_interview_style_controls(self):
        response = self.client.get("/studio")

        self.assertEqual(response.status_code, 200)
        self.assertIn(b'name="interview_mode"', response.data)
        self.assertIn(b"Company-specific", response.data)
        self.assertIn(b'name="resume_context"', response.data)
        self.assertIn(b'name="job_context"', response.data)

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
        saved_evaluation = json.loads(answer_rows[0]["evaluation_json"])
        self.assertEqual(saved_evaluation["score"], answer_rows[0]["score"])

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

    def test_dashboard_shows_seven_day_score_analytics_and_weekly_comparison(self):
        today = datetime.now().date()
        connection = database.get_db()
        for days_ago, score in ((1, 80), (0, 90), (8, 60)):
            connection.execute(
                """INSERT INTO interview_sessions
                   (user_id, role, difficulty, question_count, score, completed_at)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (
                    1, "Python Developer", "Intermediate", 5, score,
                    (today - timedelta(days=days_ago)).isoformat()
                )
            )
        connection.commit()
        connection.close()

        response = self.client.get("/dashboard")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data.count(b'class="weekly-day"'), 7)
        self.assertIn(b"2 sessions this week", response.data)
        self.assertIn(b"85/100 average score", response.data)
        self.assertIn(b"Up 25 points vs last week", response.data)
        self.assertIn(b'id="score-trend-chart"', response.data)
        self.assertIn(b'id="rubric-radar-chart"', response.data)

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

    def test_interview_generation_receives_personalization_without_storing_documents(self):
        resume_text = "Python developer with API and testing experience."
        job_text = "Build Python services and maintain reliable APIs."
        generated_question = "How would your API testing experience help this team?"

        with patch.dict(interviewmate.os.environ, {"OPENAI_API_KEY": "test-key"}):
            with patch.object(
                interviewmate, "generate_interview_questions",
                return_value=[generated_question]
            ) as generate_questions:
                response = self.client.post(
                    "/interview",
                    data={
                        "role": "Python Developer",
                        "difficulty": "Intermediate",
                        "question_count": "3",
                        "answer_time": "120",
                        "interview_mode": "Company-specific",
                        "company": "Example Systems",
                        "resume_context": resume_text,
                        "job_context": job_text,
                    },
                    follow_redirects=True
                )

        self.assertEqual(response.status_code, 200)
        self.assertIn(generated_question.encode(), response.data)
        self.assertIn(b"Company-specific", response.data)
        generate_questions.assert_called_once_with(
            "Python Developer", "Intermediate", 3, "Company-specific",
            "Example Systems", resume_text, job_text
        )
        with self.client.session_transaction() as browser_session:
            self.assertNotIn("resume_context", browser_session)
            self.assertNotIn("job_context", browser_session)

    def test_personalized_interview_rejects_context_over_the_size_limit(self):
        response = self.client.post(
            "/interview",
            data={
                "role": "Python Developer",
                "difficulty": "Beginner",
                "resume_context": "x" * 6001,
            },
            follow_redirects=True
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn(b"resume and job details must each be under 6,000 characters", response.data)
        with self.client.session_transaction() as browser_session:
            self.assertNotIn("interview_questions", browser_session)

    def test_ai_follow_up_is_inserted_once_after_the_answer_it_references(self):
        with self.client.session_transaction() as browser_session:
            browser_session["role"] = "Python Developer"
            browser_session["difficulty"] = "Intermediate"
            browser_session["interview_mode"] = "Technical"
            browser_session["company"] = ""
            browser_session["question_source"] = "AI-generated questions"
            browser_session["question_index"] = 0
            browser_session["interview_questions"] = [
                "How would you make a Python API reliable?",
                "How would you investigate a slow database query?",
            ]
            browser_session["answers"] = []
            browser_session["follow_up_used"] = False

        follow_up = "How would you measure that reliability improvement?"
        with patch.dict(interviewmate.os.environ, {"OPENAI_API_KEY": "test-key"}):
            with patch.object(
                interviewmate, "generate_interview_follow_up",
                return_value=follow_up
            ) as generate_follow_up:
                first_response = self.client.post(
                    "/submit-answer",
                    data={"answer": "I would add focused tests and monitor API errors."},
                    follow_redirects=True
                )
                second_response = self.client.post(
                    "/submit-answer",
                    data={"answer": "I would compare the error rate before and after."},
                    follow_redirects=True
                )

        self.assertEqual(first_response.status_code, 200)
        self.assertIn(follow_up.encode(), first_response.data)
        self.assertIn(b"Question 2 of 3", first_response.data)
        self.assertEqual(second_response.status_code, 200)
        generate_follow_up.assert_called_once_with(
            "How would you make a Python API reliable?",
            "I would add focused tests and monitor API errors.",
            "Python Developer", "Intermediate", "Technical", ""
        )
        with self.client.session_transaction() as browser_session:
            self.assertEqual(browser_session["question_index"], 2)
            self.assertEqual(len(browser_session["interview_questions"]), 3)
            self.assertTrue(browser_session["follow_up_used"])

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

    def test_ai_answer_feedback_uses_weighted_scores_and_structured_guidance(self):
        ai_item = {
            "dimensions": {
                "technical_accuracy": 100,
                "topic_understanding": 80,
                "problem_solving": 70,
                "communication_clarity": 60,
                "relevance": 50,
                "completeness": 40,
            },
            "strengths": ["Clear separation of steps"],
            "improvement_areas": ["Explain time complexity"],
            "missing_concepts": ["Edge cases"],
            "correct_explanation": "A hash map stores previously seen values for lookup.",
            "stronger_answer": "I would use a hash map and explain its expected complexity.",
            "suggestions": ["Include memory use."],
        }
        response_body = json.dumps({
            "choices": [{
                "message": {
                    "content": json.dumps({"evaluations": [ai_item]})
                }
            }]
        }).encode()

        class FakeResponse:
            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def read(self):
                return response_body

        with patch.dict(interviewmate.os.environ, {"OPENAI_API_KEY": "test-key"}):
            with patch.object(
                interviewmate.urllib.request, "urlopen", return_value=FakeResponse()
            ):
                evaluations, source, note = interviewmate.evaluate_interview_answers(
                    ["How would you solve two sum?"], ["Use a map."],
                    "Technical Interview", "Intermediate"
                )

        self.assertEqual(source, "AI rubric")
        self.assertIn("technical accuracy 25%", note)
        self.assertEqual(evaluations[0]["score"], 71)
        self.assertEqual(evaluations[0]["dimensions"]["Technical accuracy"], 100)
        self.assertEqual(evaluations[0]["missing_concepts"], ["Edge cases"])
        self.assertTrue(evaluations[0]["stronger_answer"])

    def test_invalid_ai_evaluation_is_explicitly_labeled_as_fallback(self):
        response_body = json.dumps({
            "choices": [{
                "message": {"content": json.dumps({"evaluations": []})}
            }]
        }).encode()

        class FakeResponse:
            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def read(self):
                return response_body

        with patch.dict(interviewmate.os.environ, {"OPENAI_API_KEY": "test-key"}):
            with patch.object(
                interviewmate.urllib.request, "urlopen", return_value=FakeResponse()
            ):
                evaluations, source, note = interviewmate.evaluate_interview_answers(
                    ["Explain a test."], ["A test checks behavior."],
                    "Software Engineer", "Beginner"
                )

        self.assertEqual(source, "Text rubric fallback")
        self.assertIn("AI evaluator was unavailable", note)
        self.assertEqual(len(evaluations), 1)
        self.assertTrue(evaluations[0]["feedback"])


if __name__ == "__main__":
    unittest.main()
