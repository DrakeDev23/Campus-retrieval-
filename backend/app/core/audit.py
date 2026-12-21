"""Application audit log for administrative decisions (security-design.md §13.1, §13.3).

Claims keep their own append-only table (`claim_status_history`). Report decisions, item status
changes and item edits have no history table in the MVP schema, so each one writes a single
`app.audit` log line with who did what to which record. The line carries IDs and status values
only: no review notes, no item text, no personal data. Retention is the log collector's job.
"""

import logging

logger = logging.getLogger("app.audit")


def record(action: str, actor_id, resource: str, resource_id, **fields) -> None:
    extra = " ".join(f"{key}={value}" for key, value in fields.items() if value is not None)
    logger.info("audit action=%s actor=%s resource=%s id=%s %s", action, actor_id, resource, resource_id, extra)
