import sys

from alembic.config import Config
from alembic import command

from .bootstrap import create_bootstrap_admin
from .database import SessionLocal


def main() -> None:
    config = Config("alembic.ini")
    command.upgrade(config, "head")
    with SessionLocal() as db:
        create_bootstrap_admin(db)
    print("CarboSense database is up to date.")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"CarboSense database setup failed: {error}", file=sys.stderr)
        raise
