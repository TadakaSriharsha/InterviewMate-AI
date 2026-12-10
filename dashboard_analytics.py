"""Pandas-backed analytics for the signed-in user's interview dashboard."""

import json
from datetime import date, timedelta
from functools import lru_cache

import pandas as pd


RUBRIC_DIMENSIONS = (
    "Technical accuracy",
    "Topic understanding",
    "Problem-solving",
    "Communication clarity",
    "Relevance",
    "Completeness",
)


RECOMMENDATION_LINKS = {
    "Technical accuracy": "/questions",
    "Topic understanding": "/questions",
    "Problem-solving": "/coding",
    "Communication clarity": "/answer-studio",
    "Relevance": "/answer-studio",
    "Completeness": "/answer-studio",
}


@lru_cache(maxsize=128)
def _cached_rubric_averages(values_by_dimension):
    return tuple(
        (
            dimension,
            round(sum(values) / len(values), 1) if values else None,
        )
        for dimension, values in values_by_dimension
    )


def build_dashboard_analytics(session_rows, answer_rows, today=None):
    """Return serializable, per-user score, rubric, and practice activity data."""
    today = today or date.today()
    session_frame = pd.DataFrame([dict(row) for row in session_rows])
    start_day = today - timedelta(days=29)
    trend_rows = []
    activity_rows = []
    summary = {"interview_count": 0, "average_score": 0.0, "best_score": 0}
    active_days = set()

    if not session_frame.empty:
        session_frame["completed_day"] = pd.to_datetime(
            session_frame["completed_at"], format="mixed", errors="coerce"
        ).dt.date
        all_interviews = session_frame[session_frame["role"] != "Daily Challenge"]
        if not all_interviews.empty:
            scores = pd.to_numeric(all_interviews["score"], errors="coerce").dropna()
            summary = {
                "interview_count": int(len(all_interviews)),
                "average_score": round(float(scores.mean()), 1) if not scores.empty else 0.0,
                "best_score": int(scores.max()) if not scores.empty else 0,
            }
        valid_sessions = session_frame.dropna(subset=["completed_day"]).copy()
        active_days = set(valid_sessions["completed_day"])
        recent_sessions = valid_sessions[
            (valid_sessions["completed_day"] >= start_day)
            & (valid_sessions["completed_day"] <= today)
            & (valid_sessions["role"] != "Daily Challenge")
        ]
        if not recent_sessions.empty:
            grouped = recent_sessions.groupby("completed_day").agg(
                score=("score", "mean"),
                interviews=("score", "size"),
            )
            trend_rows = [
                {
                    "date": day.isoformat(),
                    "score": round(float(values["score"]), 1),
                    "interviews": int(values["interviews"]),
                }
                for day, values in grouped.iterrows()
            ]

        recent_activity = valid_sessions[
            (valid_sessions["completed_day"] >= today - timedelta(days=83))
            & (valid_sessions["completed_day"] <= today)
        ]
        if not recent_activity.empty:
            counts = recent_activity.groupby("completed_day").size()
            activity_rows = [
                {"date": day.isoformat(), "count": int(count)}
                for day, count in counts.items()
            ]

    rubric_values = {dimension: [] for dimension in RUBRIC_DIMENSIONS}
    for row in answer_rows:
        try:
            evaluation = json.loads(row["evaluation_json"] or "")
        except (TypeError, ValueError):
            continue
        dimensions = evaluation.get("dimensions") if isinstance(evaluation, dict) else None
        if not isinstance(dimensions, dict):
            continue
        for dimension in RUBRIC_DIMENSIONS:
            value = dimensions.get(dimension)
            if isinstance(value, int) and not isinstance(value, bool) and 0 <= value <= 100:
                rubric_values[dimension].append(value)

    cached_values = tuple(
        (dimension, tuple(values))
        for dimension, values in rubric_values.items()
    )
    rubric_averages = dict(_cached_rubric_averages(cached_values))
    scored_dimensions = {
        dimension: score
        for dimension, score in rubric_averages.items()
        if score is not None
    }
    weakest_area = min(scored_dimensions, key=scored_dimensions.get) if scored_dimensions else None
    streak = 0
    streak_day = today
    while streak_day in active_days:
        streak += 1
        streak_day -= timedelta(days=1)

    return {
        "stats": summary,
        "streak": streak,
        "score_trend": trend_rows,
        "rubric": rubric_averages,
        "activity": activity_rows,
        "weakest_area": weakest_area,
        "weakest_score": rubric_averages.get(weakest_area) if weakest_area else None,
        "recommendation_url": RECOMMENDATION_LINKS.get(weakest_area, "/studio"),
    }
