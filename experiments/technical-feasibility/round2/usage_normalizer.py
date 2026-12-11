"""Experimental token-usage normalizer.

Raw provider counters stay intact. Cached and reasoning tokens are never added
into input or output. Missing values stay null. This is not a billing model.
"""

from __future__ import annotations

from hashlib import sha256
import json
from typing import Any


USAGE_FIELDS = (
    "input_tokens",
    "cached_input_tokens",
    "cache_write_input_tokens",
    "output_tokens",
    "reasoning_output_tokens",
    "total_tokens",
)

# Official Codex JSONL samples place cached_input_tokens beside input_tokens and
# do not define whether one includes the other. Do not add them together.
CACHE_RELATIONSHIP = "unverified_do_not_sum"


def _number_or_none(value: Any) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    return value


def observation_from_event(
    event: dict[str, Any],
    *,
    provider: str,
    execution_id: str,
    session_label: str,
    turn_index: int,
    model: str | None,
    scope: str,
    source: str = "observed",
) -> dict[str, Any]:
    raw_usage = event.get("usage") if isinstance(event.get("usage"), dict) else {}
    raw = {field: _number_or_none(raw_usage.get(field)) for field in USAGE_FIELDS}
    cached = raw["cached_input_tokens"]
    incoming = raw["input_tokens"]
    relationship = CACHE_RELATIONSHIP
    if cached is not None and incoming is not None and cached > incoming:
        relationship = "cached_exceeds_input_do_not_sum"
    fingerprint = sha256(
        json.dumps(
            {
                "provider": provider,
                "execution_id": execution_id,
                "turn_index": turn_index,
                "raw": raw,
            },
            sort_keys=True,
        ).encode()
    ).hexdigest()[:16]
    return {
        "observation_id": fingerprint,
        "provider": provider,
        "model": model,
        "session_label": session_label,
        "execution_id": execution_id,
        "turn_index": turn_index,
        "source": source,
        "scope": scope,
        "raw": raw,
        "cache_relationship": relationship,
        "normalized": {
            "input_tokens": incoming,
            "output_tokens": raw["output_tokens"],
            "cached_input_tokens": cached,
            "cache_write_input_tokens": raw["cache_write_input_tokens"],
            "reasoning_output_tokens": raw["reasoning_output_tokens"],
            "total_tokens": raw["total_tokens"],
            "billable_input_tokens": None,
            "estimated_cost": None,
        },
        "aggregation": {
            "project_id": None,
            "delivery_id": None,
            "workflow_stage": None,
            "agent": None,
            "skill": None,
            "period": None,
        },
    }


def observation_from_cursor_usage(
    usage: dict[str, Any],
    *,
    execution_id: str,
    session_label: str,
    turn_index: int,
    model: str | None,
) -> dict[str, Any]:
    """Map Cursor camelCase counters without treating the mapping as proven inclusion semantics."""
    name_map = {
        "inputTokens": "input_tokens",
        "outputTokens": "output_tokens",
        "cacheReadTokens": "cached_input_tokens",
        "cacheWriteTokens": "cache_write_input_tokens",
        "reasoningTokens": "reasoning_output_tokens",
    }
    translated = {name_map[key]: value for key, value in usage.items() if key in name_map}
    observed = observation_from_event(
        {"usage": translated},
        provider="cursor",
        execution_id=execution_id,
        session_label=session_label,
        turn_index=turn_index,
        model=model,
        scope="per_turn_unverified_overlap",
    )
    observed["raw_provider_fields"] = {key: usage.get(key) if isinstance(usage.get(key), int) else None for key in name_map}
    observed["field_mapping"] = "cursor_camel_case_name_correspondence_unverified"
    observed["scope"] = "per_result_unverified_overlap"
    return observed
    seen: set[str] = set()
    unique: list[dict[str, Any]] = []
    for row in observations:
        if row["observation_id"] in seen:
            continue
        seen.add(row["observation_id"])
        unique.append(row)
    return unique


def dedupe(observations: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen: set[str] = set()
    unique: list[dict[str, Any]] = []
    for row in observations:
        if row["observation_id"] in seen:
            continue
        seen.add(row["observation_id"])
        unique.append(row)
    return unique


def aggregate_observed(observations: list[dict[str, Any]], field: str) -> int | None:
    """Sum output tokens only when every row is an observed per-turn counter.

    Input, cache, and reasoning counters are not summed across turns. Resumed
    context can overlap, and cache inclusion is not confirmed.
    """
    if field != "output_tokens":
        return None
    total = 0
    for row in dedupe(observations):
        if row["source"] != "observed" or row["scope"] != "per_turn":
            return None
        value = row["normalized"][field]
        if value is None:
            return None
        total += value
    return total


def run_checks() -> list[str]:
    from common import check

    single = observation_from_event(
        {
            "type": "turn.completed",
            "usage": {
                "input_tokens": 16994,
                "cached_input_tokens": 8192,
                "cache_write_input_tokens": 0,
                "output_tokens": 7,
                "reasoning_output_tokens": 0,
            },
        },
        provider="codex",
        execution_id="exec-1",
        session_label="session-a",
        turn_index=1,
        model=None,
        scope="per_turn",
    )
    check(single["normalized"]["input_tokens"] == 16994, "input must stay as reported")
    check(single["normalized"]["cached_input_tokens"] == 8192, "cache must stay separate")
    check(
        single["normalized"]["input_tokens"] != 16994 + 8192,
        "cached tokens were added to input",
    )
    check(single["normalized"]["billable_input_tokens"] is None, "billable input must stay unknown")
    check(single["normalized"]["estimated_cost"] is None, "cost must stay unknown")

    repeated = dedupe([single, json.loads(json.dumps(single))])
    check(len(repeated) == 1, "duplicate observation was counted twice")

    missing = observation_from_event(
        {"type": "turn.completed", "usage": {"output_tokens": 3}},
        provider="cursor",
        execution_id="exec-2",
        session_label="session-b",
        turn_index=1,
        model=None,
        scope="unverified",
        source="observed",
    )
    check(missing["normalized"]["input_tokens"] is None, "missing input must be null")
    check(aggregate_observed([single, missing], "output_tokens") is None, "unverified scope must not be summed")

    second = observation_from_event(
        {"type": "turn.completed", "usage": {"input_tokens": 100, "output_tokens": 5, "cached_input_tokens": 40}},
        provider="codex",
        execution_id="exec-3",
        session_label="session-a",
        turn_index=2,
        model="synthetic-model",
        scope="per_turn",
    )
    check(aggregate_observed([single, second], "output_tokens") == 12, "per-turn output should sum")
    check(aggregate_observed([single, second], "input_tokens") is None, "overlapping input turns must not be summed")
    check(aggregate_observed([single, second], "cached_input_tokens") is None, "cached tokens must not be summed into a total")
    estimated = json.loads(json.dumps(second))
    estimated["source"] = "estimated"
    estimated["observation_id"] = "estimated-row"
    check(aggregate_observed([second, estimated], "output_tokens") is None, "estimated rows must not be summed")

    cumulative = observation_from_event(
        {"type": "turn.completed", "usage": {"input_tokens": 200, "output_tokens": 9}},
        provider="codex",
        execution_id="exec-4",
        session_label="session-c",
        turn_index=2,
        model=None,
        scope="cumulative",
    )
    check(aggregate_observed([cumulative], "input_tokens") is None, "cumulative counters must not be summed as deltas")
    check(second["model"] == "synthetic-model", "model attribution missing")
    cursor = observation_from_cursor_usage(
        {
            "inputTokens": 5538,
            "outputTokens": 50,
            "cacheReadTokens": 4736,
            "cacheWriteTokens": 0,
            "reasoningTokens": 49,
        },
        execution_id="cursor-short",
        session_label="cursor-short",
        turn_index=1,
        model="Auto",
    )
    check(cursor["normalized"]["input_tokens"] == 5538, "cursor input mapping drifted")
    check(cursor["normalized"]["cached_input_tokens"] == 4736, "cursor cache mapping drifted")
    check(cursor["normalized"]["reasoning_output_tokens"] == 49, "cursor reasoning mapping drifted")
    check(cursor["normalized"]["input_tokens"] != 5538 + 4736, "cursor cache was added to input")
    check(cursor["normalized"]["output_tokens"] != 50 + 49, "cursor reasoning was added to output")
    return ["usage normalizer preserved raw counters, nulls, dedupe, and per-turn-only sums"]
