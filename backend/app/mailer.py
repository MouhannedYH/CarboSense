import smtplib
from email.message import EmailMessage

from .config import get_settings


def send_verification_code(email: str, code: str) -> None:
    settings = get_settings()
    subject = "Your CarboSense verification code"
    text = (
        "Welcome to CarboSense.\n\n"
        f"Your email verification code is: {code}\n\n"
        f"It expires in {settings.email_verification_code_minutes} minutes.\n"
        "If you did not request this, you can ignore this email."
    )

    if not settings.smtp_host:
        if settings.environment.lower() == "production":
            raise RuntimeError("SMTP_HOST is not configured for production email delivery")
        print(f"[CarboSense development email] To: {email}\nSubject: {subject}\n{text}")
        return

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = f"{settings.smtp_from_name} <{settings.smtp_from_email}>"
    message["To"] = email
    message.set_content(text)

    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as server:
        if settings.smtp_use_tls:
            server.starttls()
        if settings.smtp_username:
            server.login(settings.smtp_username, settings.smtp_password or "")
        server.send_message(message)
