import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from backend.app.database import Base, get_db
from backend.app.main import app
from backend.app.models import EmailVerificationCode, User
from backend.app.security import hash_password


class ApiWorkflowTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        db_path = Path(self.temp_dir.name) / "test.sqlite"
        self.engine = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})

        @event.listens_for(self.engine, "connect")
        def enable_foreign_keys(connection, _record) -> None:
            cursor = connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine, autoflush=False, expire_on_commit=False)

        def override_db():
            with self.session_factory() as session:
                yield session

        app.dependency_overrides[get_db] = override_db
        with self.session_factory() as session:
            session.add(User(
                email="platform@example.com",
                full_name="Platform admin",
                password_hash=hash_password("PlatformAdminPass123!"),
                is_platform_admin=True,
                email_verified=True,
            ))
            session.commit()
        self.client_context = TestClient(app)
        self.client = self.client_context.__enter__()

    def tearDown(self) -> None:
        self.client_context.__exit__(None, None, None)
        app.dependency_overrides.clear()
        self.engine.dispose()
        self.temp_dir.cleanup()

    def register_company(self, email: str, company_name: str) -> dict:
        response = self.client.post("/api/v1/auth/register", json={
            "email": email,
            "password": "CompanyPassword123!",
            "full_name": "Company Owner",
            "company_name": company_name,
            "country": "TN",
        })
        self.assertEqual(response.status_code, 201, response.text)
        registration = response.json()

        with self.session_factory() as session:
            user = session.query(User).filter(User.email == email).one()
            session.add(EmailVerificationCode(
                user_id=user.id,
                code_hash=hash_password("123456"),
                sent_at=datetime.now(timezone.utc),
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
                attempts=0,
            ))
            session.commit()

        verified = self.client.post("/api/v1/auth/email/verification/verify", json={
            "email": email,
            "code": "123456",
        })
        self.assertEqual(verified.status_code, 200, verified.text)

        login = self.client.post("/api/v1/auth/login", json={
            "email": email,
            "password": "CompanyPassword123!",
        })
        self.assertEqual(login.status_code, 200, login.text)
        result = login.json()
        result["tenant"]["name"] = company_name
        return result

    def tenant_headers(self, token: str, tenant_id: str) -> dict[str, str]:
        return {"Authorization": f"Bearer {token}", "X-Tenant-ID": tenant_id}

    def test_registration_creates_tenant_and_password_is_never_returned(self) -> None:
        result = self.register_company("owner@example.com", "Test Factory")
        self.assertEqual(result["tenant"]["name"], "Test Factory")
        self.assertEqual(result["tenant"]["role"], "company_admin")
        self.assertNotIn("password", result["user"])
        self.assertNotIn("password_hash", result["user"])

    def test_unverified_login_is_blocked_until_verification(self) -> None:
        response = self.client.post("/api/v1/auth/register", json={
            "email": "unverified@example.com",
            "password": "CompanyPassword123!",
            "full_name": "Unverified Owner",
            "company_name": "Unverified Factory",
            "country": "TN",
        })
        self.assertEqual(response.status_code, 201, response.text)

        login = self.client.post("/api/v1/auth/login", json={
            "email": "unverified@example.com",
            "password": "CompanyPassword123!",
        })
        self.assertEqual(login.status_code, 403)
        self.assertIn("Verify your email", login.json()["detail"])

    def test_tenant_header_cannot_access_another_company(self) -> None:
        first = self.register_company("one@example.com", "Factory One")
        second = self.register_company("two@example.com", "Factory Two")
        response = self.client.get(
            "/api/v1/activities",
            headers=self.tenant_headers(first["access_token"], second["tenant"]["id"]),
        )
        self.assertEqual(response.status_code, 403)

    def test_factor_review_and_scope2_calculation_are_traceable(self) -> None:
        company = self.register_company("calc@example.com", "Calculation Factory")
        headers = self.tenant_headers(company["access_token"], company["tenant"]["id"])

        activity_response = self.client.post(
            "/api/v1/activities",
            headers=headers,
            json={"name": "Assembly line", "description": "Test activity"},
        )
        self.assertEqual(activity_response.status_code, 201, activity_response.text)
        activity_id = activity_response.json()["id"]

        assessment_response = self.client.post(
            "/api/v1/assessments",
            headers=headers,
            json={"reporting_period": "2026", "boundary_description": "Factory operations and purchased electricity"},
        )
        self.assertEqual(assessment_response.status_code, 201, assessment_response.text)
        assessment_id = assessment_response.json()["id"]

        data_response = self.client.post(
            f"/api/v1/assessments/{assessment_id}/activity-data",
            headers=headers,
            json={
                "industrial_activity_id": activity_id,
                "scope": "Scope 2",
                "category": "Purchased electricity",
                "quantity": 100,
                "unit": "kWh",
            },
        )
        self.assertEqual(data_response.status_code, 201, data_response.text)
        data_id = data_response.json()["id"]

        factor_payload = {
            "name": "Test location electricity factor",
            "scope": "Scope 2",
            "category": "Purchased electricity",
            "method_id": "scope2-location-based",
            "value": 0.4,
            "unit": "kWh",
            "source": "QA-only fixture; not a scientific factor",
            "reference": "Test dataset row",
            "source_url": "https://example.com/factors",
            "region": "Test region",
            "reference_year": "2026",
            "version": "test-1",
        }
        factor_response = self.client.post("/api/v1/factors", headers=headers, json=factor_payload)
        self.assertEqual(factor_response.status_code, 201, factor_response.text)
        factor_id = factor_response.json()["id"]

        denied_calculation = self.client.post(
            f"/api/v1/assessments/{assessment_id}/calculations/{data_id}",
            headers=headers,
            json={"factor_id": factor_id, "method_id": "scope2-location-based"},
        )
        self.assertEqual(denied_calculation.status_code, 404)

        admin_login = self.client.post(
            "/api/v1/auth/login",
            json={"email": "platform@example.com", "password": "PlatformAdminPass123!"},
        )
        self.assertEqual(admin_login.status_code, 200, admin_login.text)
        admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
        review = self.client.post(
            f"/api/v1/platform/factors/{factor_id}/review?decision=approve",
            headers=admin_headers,
        )
        self.assertEqual(review.status_code, 200, review.text)

        calculation = self.client.post(
            f"/api/v1/assessments/{assessment_id}/calculations/{data_id}",
            headers=headers,
            json={"factor_id": factor_id, "method_id": "scope2-location-based"},
        )
        self.assertEqual(calculation.status_code, 201, calculation.text)
        result = calculation.json()
        self.assertEqual(Decimal(result["result_kg"]), Decimal("40"))
        self.assertEqual(result["standard"], "GHG Protocol Scope 2 Guidance")
        self.assertEqual(result["factor_reference_year"], "2026")
        self.assertEqual(result["factor_version"], "test-1")

        duplicate = self.client.post(
            f"/api/v1/assessments/{assessment_id}/calculations/{data_id}",
            headers=headers,
            json={"factor_id": factor_id, "method_id": "scope2-location-based"},
        )
        self.assertEqual(duplicate.status_code, 409)

        updated_factor_payload = {**factor_payload, "name": "Revised location factor", "value": "0.5", "version": "test-2"}
        revised_factor = self.client.post("/api/v1/factors", headers=headers, json=updated_factor_payload)
        self.assertEqual(revised_factor.status_code, 201, revised_factor.text)
        self.client.post(
            f"/api/v1/platform/factors/{revised_factor.json()['id']}/review?decision=approve",
            headers=admin_headers,
        )
        revised_calculation = self.client.post(
            f"/api/v1/assessments/{assessment_id}/calculations/{data_id}",
            headers=headers,
            json={"factor_id": revised_factor.json()["id"], "method_id": "scope2-location-based"},
        )
        self.assertEqual(revised_calculation.status_code, 201, revised_calculation.text)
        history = self.client.get(
            f"/api/v1/assessments/{assessment_id}/calculations",
            headers=headers,
        )
        self.assertEqual(history.status_code, 200, history.text)
        self.assertEqual([item["is_current"] for item in history.json()], [False, True])
        self.assertEqual(Decimal(history.json()[0]["result_kg"]), Decimal("40"))
        self.assertEqual(Decimal(history.json()[1]["result_kg"]), Decimal("50"))

        logs = self.client.get("/api/v1/audit-logs", headers=headers)
        self.assertEqual(logs.status_code, 200, logs.text)
        self.assertTrue(any(item["action"] == "calculation.created" for item in logs.json()))
        self.assertTrue(any(item["action"] == "calculation.superseded" for item in logs.json()))

    def test_mismatched_unit_is_rejected_server_side(self) -> None:
        company = self.register_company("unit@example.com", "Unit Factory")
        headers = self.tenant_headers(company["access_token"], company["tenant"]["id"])
        activity = self.client.post("/api/v1/activities", headers=headers, json={"name": "Power"}).json()
        assessment = self.client.post(
            "/api/v1/assessments",
            headers=headers,
            json={"reporting_period": "2026", "boundary_description": "Boundary"},
        ).json()
        data = self.client.post(
            f"/api/v1/assessments/{assessment['id']}/activity-data",
            headers=headers,
            json={
                "industrial_activity_id": activity["id"],
                "scope": "Scope 2",
                "category": "Purchased electricity",
                "quantity": 1,
                "unit": "MWh",
            },
        ).json()
        factor = self.client.post(
            "/api/v1/factors",
            headers=headers,
            json={
                "name": "Test factor",
                "scope": "Scope 2",
                "category": "Purchased electricity",
                "method_id": "scope2-location-based",
                "value": 1,
                "unit": "kWh",
                "source": "QA fixture only",
                "reference": "Test row",
                "source_url": "https://example.com/factors",
                "region": "Test region",
                "reference_year": "2026",
                "version": "test-1",
            },
        ).json()
        admin = self.client.post(
            "/api/v1/auth/login",
            json={"email": "platform@example.com", "password": "PlatformAdminPass123!"},
        ).json()
        self.client.post(
            f"/api/v1/platform/factors/{factor['id']}/review?decision=approve",
            headers={"Authorization": f"Bearer {admin['access_token']}"},
        )
        response = self.client.post(
            f"/api/v1/assessments/{assessment['id']}/calculations/{data['id']}",
            headers=headers,
            json={"factor_id": factor["id"], "method_id": "scope2-location-based"},
        )
        self.assertEqual(response.status_code, 422)
        self.assertIn("units must match exactly", response.json()["detail"])


if __name__ == "__main__":
    unittest.main()
