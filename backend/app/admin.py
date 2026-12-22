from datetime import datetime, timezone
from getpass import getpass

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import select

from .database import SessionLocal
from .models import User
from .security import hash_password


def main() -> None:
    email_input = input("Platform admin email: ").strip().lower()
    try:
        email = str(TypeAdapter(EmailStr).validate_python(email_input))
    except ValidationError as error:
        raise SystemExit("Enter a valid email address.") from error
    full_name = input("Admin full name: ").strip()
    password = getpass("Admin password (12+ characters): ")
    confirmation = getpass("Confirm password: ")
    if len(password) < 12:
        raise SystemExit("Password must contain at least 12 characters.")
    if password != confirmation:
        raise SystemExit("Passwords do not match.")

    with SessionLocal() as db:
        existing = db.scalar(select(User).where(User.email == email))
        if existing is not None:
            raise SystemExit("This email already belongs to an account; no role changes were made.")
        admin = User(
            email=email,
            full_name=full_name or "CarboSense Administrator",
            password_hash=hash_password(password),
            is_platform_admin=True,
            email_verified=True,
            email_verified_at=datetime.now(timezone.utc),
        )
        db.add(admin)
        db.commit()
    print("Platform administrator created.")


if __name__ == "__main__":
    main()
