import sqlite3
import os

DATABASE = os.environ.get("DATABASE_PATH", "interviewmate.db")


def get_db():
    connection = sqlite3.connect(DATABASE)
    connection.row_factory = sqlite3.Row
    return connection


def init_db():
    connection = get_db()

    connection.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL
        )
    """)

    connection.execute("""
        CREATE TABLE IF NOT EXISTS interviews (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            role TEXT NOT NULL,
            difficulty TEXT NOT NULL DEFAULT 'Beginner',
            question TEXT NOT NULL,
            answer TEXT NOT NULL,
            score INTEGER NOT NULL,
            feedback TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """)

    connection.execute("""
        CREATE TABLE IF NOT EXISTS interview_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            role TEXT NOT NULL,
            difficulty TEXT NOT NULL,
            question_count INTEGER NOT NULL,
            score INTEGER NOT NULL,
            started_at TEXT,
            completed_at TEXT NOT NULL,
            duration_seconds INTEGER,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """)

    interview_columns = {
        row["name"] for row in connection.execute(
            "PRAGMA table_info(interviews)"
        ).fetchall()
    }
    if "difficulty" not in interview_columns:
        connection.execute(
            "ALTER TABLE interviews ADD COLUMN difficulty TEXT NOT NULL DEFAULT 'Beginner'"
        )
    if "session_id" not in interview_columns:
        connection.execute(
            "ALTER TABLE interviews ADD COLUMN session_id INTEGER"
        )
    if "evaluation_json" not in interview_columns:
        connection.execute(
            "ALTER TABLE interviews ADD COLUMN evaluation_json TEXT"
        )

    legacy_sessions = connection.execute("""
        SELECT user_id, role, difficulty, created_at,
               COUNT(*) AS question_count, ROUND(AVG(score)) AS score
        FROM interviews
        WHERE session_id IS NULL AND created_at IS NOT NULL
        GROUP BY user_id, role, difficulty, created_at
        HAVING COUNT(*) BETWEEN 1 AND 5
    """).fetchall()
    for legacy in legacy_sessions:
        cursor = connection.execute(
            """INSERT INTO interview_sessions
               (user_id, role, difficulty, question_count, score, completed_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (
                legacy["user_id"], legacy["role"], legacy["difficulty"],
                legacy["question_count"], legacy["score"], legacy["created_at"]
            )
        )
        connection.execute(
            """UPDATE interviews SET session_id = ?
               WHERE user_id = ? AND role = ? AND difficulty = ?
                 AND created_at = ? AND session_id IS NULL""",
            (
                cursor.lastrowid, legacy["user_id"], legacy["role"],
                legacy["difficulty"], legacy["created_at"]
            )
        )

    connection.execute("""
        CREATE TABLE IF NOT EXISTS password_reset_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            otp TEXT NOT NULL,
            expires_at DATETIME NOT NULL,
            used INTEGER NOT NULL DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """)

    connection.execute("""
        CREATE TABLE IF NOT EXISTS user_preferences (
            user_id INTEGER PRIMARY KEY,
            target_role TEXT,
            difficulty TEXT DEFAULT 'Intermediate',
            theme TEXT DEFAULT 'dark',
            preferred_categories TEXT DEFAULT '',
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """)

    connection.execute("""
        CREATE TABLE IF NOT EXISTS saved_questions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            question TEXT NOT NULL,
            category TEXT NOT NULL,
            difficulty TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """)

    connection.execute("""
        CREATE TABLE IF NOT EXISTS daily_challenges (
            user_id INTEGER NOT NULL,
            challenge_date TEXT NOT NULL,
            interview_id INTEGER NOT NULL UNIQUE,
            PRIMARY KEY (user_id, challenge_date),
            FOREIGN KEY (user_id) REFERENCES users(id),
            FOREIGN KEY (interview_id) REFERENCES interviews(id)
        )
    """)

    connection.execute("""
        INSERT OR IGNORE INTO daily_challenges (user_id, challenge_date, interview_id)
        SELECT user_id, date(created_at), MAX(id)
        FROM interviews
        WHERE role = 'Daily Challenge' AND date(created_at) IS NOT NULL
        GROUP BY user_id, date(created_at)
    """)

    connection.execute("""
    CREATE INDEX IF NOT EXISTS idx_interview_sessions_user_completed
    ON interview_sessions (user_id, completed_at DESC)
    """)
    connection.execute("""
    CREATE INDEX IF NOT EXISTS idx_interviews_user_session
    ON interviews (user_id, session_id)
    """)

    connection.commit()
    connection.close()