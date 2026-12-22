from functools import lru_cache

from pydantic import EmailStr
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEVELOPMENT_JWT_SECRET = "local-development-secret-change-me-32-bytes-minimum"


class Settings(BaseSettings):
    database_url: str = "sqlite:///./carbosense.db"
    environment: str = "development"
    jwt_secret: str = DEVELOPMENT_JWT_SECRET
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 30
    cors_origins: str = "http://127.0.0.1:5173,http://localhost:5173"
    bootstrap_admin_email: EmailStr | None = None
    bootstrap_admin_password: str | None = None
    bootstrap_admin_name: str = "CarboSense Administrator"
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from_email: str = "no-reply@carbosense.tn"
    smtp_from_name: str = "CarboSense"
    smtp_use_tls: bool = True
    email_verification_code_minutes: int = 10
    email_verification_resend_seconds: int = 60
    email_verification_max_attempts: int = 5

    model_config = SettingsConfigDict(env_file=".env", env_prefix="CARBOSENSE_", extra="ignore")

    @model_validator(mode="after")
    def validate_production_secret(self):
        if self.environment.lower() == "production" and (
            len(self.jwt_secret) < 32 or self.jwt_secret == DEVELOPMENT_JWT_SECRET
        ):
            raise ValueError("Set a unique CARBOSENSE_JWT_SECRET of at least 32 characters in production")
        if self.bootstrap_admin_email and (not self.bootstrap_admin_password or len(self.bootstrap_admin_password) < 12):
            raise ValueError("Bootstrap admin password must contain at least 12 characters")
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
