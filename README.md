# CarboSense

CarboSense is a sustainability product preview with a local frontend and an initial API/database foundation for carbon accounting workflows.

## Run the API locally

The backend is a FastAPI service with SQLAlchemy and Alembic. It runs locally on SQLite and accepts a PostgreSQL connection URL for deployment.

```sh
python -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt
python -m backend.app.setup
python -m uvicorn backend.app.main:app --reload --host 127.0.0.1 --port 8000
```

Open the interactive API docs at `http://127.0.0.1:8000/docs`.

The default database is `./carbosense.db`. For PostgreSQL, set `CARBOSENSE_DATABASE_URL` to your PostgreSQL SQLAlchemy URL before running setup and the API.

Set `CARBOSENSE_JWT_SECRET` to a long random secret before exposing the service. In production, set `CARBOSENSE_ENVIRONMENT=production`; startup validation then requires a secret of at least 32 characters. Configure `CARBOSENSE_SMTP_HOST` and the SMTP variables in `.env` for real email delivery. With no SMTP host in development, verification codes are printed safely to the API console for testing.

Email verification uses a 6-digit code that expires after 10 minutes by default. Codes are Argon2-hashed in the database, limited to five attempts, and resend is protected by a 60-second cooldown. Login is blocked until the email is verified. To provision a platform admin, run `python -m backend.app.admin` after database setup and follow the prompts. This command hashes the password and never echoes it.

Apply later database changes with:

```sh
alembic upgrade head
```

## Run the frontend locally

```sh
npm install
npm run dev
```

The production bundle and TypeScript checks run with `npm run build`.

The Vite development server proxies `/api` requests to `http://127.0.0.1:8000`.

## API foundation

- `POST /api/v1/auth/register` creates a company workspace, owner account, and membership.
- `POST /api/v1/auth/login` issues a short-lived bearer token only after email verification.
- `POST /api/v1/auth/email/verification/send` resends a rate-limited code; `POST /api/v1/auth/email/verification/verify` verifies it.
- `GET /api/v1/workspace` and `GET/POST /api/v1/activities` are tenant-scoped.
- Assessments, activity data, factors, calculations, and audit records are tenant-scoped.
- Calculations run on the server using fixed-point decimal values and retain an immutable snapshot of the method and emission-factor provenance.
- Repeated identical submissions are rejected; recalculation with a new factor supersedes the current result while retaining its history.
- Global factor approval and platform audit endpoints require a bootstrapped platform admin.

This first backend version uses a **shared relational database with explicit `tenant_id` ownership and membership checks**, rather than database-per-tenant provisioning. Every tenant data query is scoped by membership. Database-per-tenant can be added later if operational isolation or regulatory requirements justify its extra provisioning, migration, and connection-management complexity.

Run the API test suite with `python -m unittest backend.tests.test_api -v`.

## Included in this preview

- Public product pages and responsive company, expert, and admin workspace views.
- Company profile and industrial activity editing.
- Scope 1, Scope 2, and all 15 Scope 3 category selectors.
- A deterministic calculator with GHG Protocol scope/category rules, distinct Scope 2 location-/market-based methods, and an explicit Scope 3 boundary confirmation.
- Calculation snapshots retain the method, formula, standard guidance, factor value/unit/source URL, region, reference year, version, activity data, and reporting period.
- Factors require source evidence and manual admin review; no emission factors are seeded.
- Calculation history, reporting-period labels, and a report-export gate that requires expert validation.
- A CSV export of calculation records after validation.
- Document filename metadata, service inquiries, and introductory course catalogue views.
- Local browser persistence through `localStorage`.

## Important limitations

The API now provides real registration/login, password hashing, tenant-scoped relational records, factor review controls, deterministic server-side calculations, and audit rows. Production hardening is still required: use PostgreSQL, TLS, a strong secret, email verification/recovery, rate limiting, backup/restore, monitoring, expert assignment workflows, private file storage, OCR/AI providers, payment gateway, and deployment secrets management. The browser role selector remains a UI preview, not an authorization boundary. Uploaded file contents are not stored by the backend yet.

The API implements only a transparent, deterministic activity-data × emission-factor method. Factors must already be expressed in kgCO₂e per matching activity unit; units must match exactly. It does not convert units or implement gas-by-gas aggregation, GWP selection, refrigerant leakage estimation, industrial process-specific equations, Scope 3 spend/average-data/hybrid methods, contractual-instrument eligibility checks, or source authentication. A secure source URL and an admin review are recorded, but neither proves that the factor is scientifically correct or applicable.

The UI links to GHG Protocol standards/guidance, its Scope 2 Guidance, and the ISO 14064-1:2018 standard page. These are framework references, not a claim that the preview or its reports are ISO-conformant or independently verified. Refer to the standards and qualified practitioners for the applicable organizational boundary, factor selection, materiality, data quality, recalculation, and reporting requirements. Market-based Scope 2 electricity is shown separately from location-based totals to avoid adding alternative accounting views together.

French and Arabic translations are limited to selected navigation and hero text; Arabic layout direction is supported, but full localization is not complete.
