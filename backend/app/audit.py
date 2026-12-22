import json
from typing import Any, TYPE_CHECKING

from sqlalchemy.orm import Session

from .models import AuditLog

if TYPE_CHECKING:
    from .dependencies import TenantContext


def record_audit(
    db: Session,
    tenant_id: str | None,
    user_id: str,
    action: str,
    entity_type: str,
    entity_id: str,
    previous_value: Any = None,
    new_value: Any = None,
) -> AuditLog:
    entry = AuditLog(
        tenant_id=tenant_id,
        user_id=user_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        previous_value=json.dumps(previous_value, sort_keys=True, default=str) if previous_value is not None else None,
        new_value=json.dumps(new_value, sort_keys=True, default=str) if new_value is not None else None,
    )
    db.add(entry)
    return entry
