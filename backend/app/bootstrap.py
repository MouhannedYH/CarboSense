from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import get_settings
from .models import User
from .security import hash_password


def create_bootstrap_admin(db: Session) -> None:
    settings = get_settings()
    if not settings.bootstrap_admin_email:
        return
    email = str(settings.bootstrap_admin_email).strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if user is not None:
        if not user.is_platform_admin:
            raise RuntimeError("Configured bootstrap admin email already belongs to a non-admin user")
        return
    db.add(User(
        email=email,
        full_name=settings.bootstrap_admin_name,
        password_hash=hash_password(settings.bootstrap_admin_password or ""),
        is_platform_admin=True,
        email_verified=True,
        email_verified_at=datetime.now(timezone.utc),
    ))
    db.commit()
