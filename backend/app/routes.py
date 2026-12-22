from datetime import datetime, timedelta, timezone
from secrets import choice
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .audit import record_audit
from .carbon_rules import SCOPE_CATEGORIES, Scope, calculate, methods_for
from .config import get_settings
from .database import get_db
from .dependencies import CurrentTenant, CurrentUser, PlatformAdmin, TenantAdmin
from .models import (
    ActivityData,
    Assessment,
    AuditLog,
    Calculation,
    EmailVerificationCode,
    EmissionFactor,
    IndustrialActivity,
    Membership,
    Tenant,
    User,
)
from .schemas import (
    ActivityCreate,
    ActivityDataCreate,
    ActivityDataResponse,
    ActivityResponse,
    AssessmentCreate,
    AssessmentResponse,
    AuditLogResponse,
    AuthResponse,
    CalculateRequest,
    CalculationResponse,
    FactorCreate,
    FactorResponse,
    LoginRequest,
    MeResponse,
    MessageResponse,
    RegisterRequest,
    RegistrationResponse,
    SendVerificationRequest,
    VerificationResponse,
    VerifyEmailRequest,
    TenantSummary,
    UserSummary,
)
from .security import create_access_token, hash_password, password_hasher, verify_password
from .mailer import send_verification_code

router = APIRouter()
Db = Annotated[Session, Depends(get_db)]


def _aware(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def _tenant_summary(db: Session, user_id: str) -> TenantSummary | None:
    membership = db.scalar(
        select(Membership).where(Membership.user_id == user_id).order_by(Membership.created_at).limit(1)
    )
    if membership is None:
        return None
    tenant = db.get(Tenant, membership.tenant_id)
    if tenant is None:
        return None
    return TenantSummary(id=tenant.id, name=tenant.name, country=tenant.country, role=membership.role)


def _latest_active_verification(db: Session, user_id: str) -> EmailVerificationCode | None:
    now = datetime.now(timezone.utc)
    return db.scalar(
        select(EmailVerificationCode)
        .where(
            EmailVerificationCode.user_id == user_id,
            EmailVerificationCode.consumed_at.is_(None),
            EmailVerificationCode.expires_at > now,
        )
        .order_by(EmailVerificationCode.sent_at.desc())
        .limit(1)
    )


def _issue_verification_code(db: Session, user: User) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    latest = _latest_active_verification(db, user.id)
    if latest and (now - _aware(latest.sent_at)).total_seconds() < settings.email_verification_resend_seconds:
        remaining = max(1, int(settings.email_verification_resend_seconds - (now - _aware(latest.sent_at)).total_seconds()))
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Please wait {remaining} seconds before requesting another code",
        )

    for record in db.scalars(select(EmailVerificationCode).where(
        EmailVerificationCode.user_id == user.id,
        EmailVerificationCode.consumed_at.is_(None),
    )):
        record.consumed_at = now

    code = "".join(choice("0123456789") for _ in range(6))
    record = EmailVerificationCode(
        user_id=user.id,
        code_hash=password_hasher.hash(code),
        sent_at=now,
        expires_at=now + timedelta(minutes=settings.email_verification_code_minutes),
        attempts=0,
    )
    db.add(record)
    db.flush()
    try:
        send_verification_code(user.email, code)
    except Exception as error:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Verification email could not be sent") from error
    return code


def _auth_response(db: Session, user: User) -> AuthResponse:
    return AuthResponse(
        access_token=create_access_token(user.id),
        expires_in=get_settings().access_token_minutes * 60,
        user=UserSummary.model_validate(user),
        tenant=_tenant_summary(db, user.id),
    )


@router.get("/health", response_model=MessageResponse, tags=["system"])
def health(db: Db) -> MessageResponse:
    db.execute(text("SELECT 1"))
    return MessageResponse(message="CarboSense API is healthy")


@router.post("/auth/register", response_model=RegistrationResponse, status_code=status.HTTP_201_CREATED, tags=["authentication"])
def register(payload: RegisterRequest, db: Db) -> RegistrationResponse:
    email = str(payload.email).strip().lower()
    existing = db.scalar(select(User.id).where(User.email == email))
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists")

    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        email_verified=False,
    )
    tenant = Tenant(name=payload.company_name.strip(), country=payload.country.upper())
    db.add_all([user, tenant])
    try:
        db.flush()
        membership = Membership(tenant_id=tenant.id, user_id=user.id, role="company_admin")
        db.add(membership)
        record_audit(
            db, tenant.id, user.id, "tenant.registered", "tenant", tenant.id,
            new_value={"name": tenant.name, "country": tenant.country},
        )
        db.commit()
        db.refresh(user)
        _issue_verification_code(db, user)
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Unable to create account") from error
    db.refresh(user)
    settings = get_settings()
    record_audit(
        db, tenant.id, user.id, "email_verification.sent", "user", user.id,
        new_value={"email": user.email},
    )
    db.commit()
    return RegistrationResponse(
        message="Account created. Enter the verification code sent to your email.",
        email=user.email,
        tenant_id=tenant.id,
        verification_expires_minutes=settings.email_verification_code_minutes,
    )


@router.post("/auth/login", response_model=AuthResponse, tags=["authentication"])
def login(payload: LoginRequest, db: Db) -> AuthResponse:
    email = str(payload.email).strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not user.is_active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Email or password is incorrect")
    if not user.email_verified:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Verify your email before signing in")
    return _auth_response(db, user)


@router.post("/auth/email/verification/send", response_model=VerificationResponse, tags=["authentication"])
def send_email_verification(payload: SendVerificationRequest, db: Db) -> VerificationResponse:
    email = str(payload.email).strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found")
    if user.email_verified:
        return VerificationResponse(message="Email is already verified")
    try:
        _issue_verification_code(db, user)
        record_audit(
            db, None, user.id, "email_verification.resend", "user", user.id,
            new_value={"email": user.email},
        )
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Unable to create verification code") from error
    return VerificationResponse(message="A new verification code was sent")


@router.post("/auth/email/verification/verify", response_model=VerificationResponse, tags=["authentication"])
def verify_email(payload: VerifyEmailRequest, db: Db) -> VerificationResponse:
    email = str(payload.email).strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found")
    if user.email_verified:
        return VerificationResponse(message="Email is already verified")

    now = datetime.now(timezone.utc)
    record = db.scalar(
        select(EmailVerificationCode)
        .where(
            EmailVerificationCode.user_id == user.id,
            EmailVerificationCode.consumed_at.is_(None),
        )
        .order_by(EmailVerificationCode.sent_at.desc())
        .limit(1)
    )
    if record is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Request a new verification code")
    if _aware(record.expires_at) <= now:
        record.consumed_at = now
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Verification code has expired")

    settings = get_settings()
    if record.attempts >= settings.email_verification_max_attempts:
        record.consumed_at = now
        db.commit()
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Too many attempts; request a new code")

    record.attempts += 1
    if not verify_password(payload.code, record.code_hash):
        db.commit()
        remaining = settings.email_verification_max_attempts - record.attempts
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Incorrect code; {remaining} attempts remaining")

    record.consumed_at = now
    user.email_verified = True
    user.email_verified_at = now
    record_audit(
        db, None, user.id, "email_verification.completed", "user", user.id,
        new_value={"email_verified": True},
    )
    db.commit()
    return VerificationResponse(message="Email verified successfully")


@router.get("/auth/me", response_model=MeResponse, tags=["authentication"])
def me(user: CurrentUser, db: Db) -> MeResponse:
    return MeResponse(user=UserSummary.model_validate(user), tenant=_tenant_summary(db, user.id))


@router.get("/workspace", response_model=TenantSummary, tags=["workspace"])
def get_workspace(context: CurrentTenant) -> TenantSummary:
    return TenantSummary(
        id=context.tenant.id,
        name=context.tenant.name,
        country=context.tenant.country,
        role=context.membership.role,
    )


@router.get("/activities", response_model=list[ActivityResponse], tags=["company"])
def list_activities(context: CurrentTenant, db: Db) -> list[IndustrialActivity]:
    return list(
        db.scalars(
            select(IndustrialActivity)
            .where(IndustrialActivity.tenant_id == context.tenant.id)
            .order_by(IndustrialActivity.created_at)
        )
    )


@router.post("/activities", response_model=ActivityResponse, status_code=status.HTTP_201_CREATED, tags=["company"])
def create_activity(payload: ActivityCreate, context: TenantAdmin, db: Db) -> IndustrialActivity:
    activity = IndustrialActivity(
        tenant_id=context.tenant.id,
        name=payload.name.strip(),
        description=payload.description.strip() if payload.description else None,
    )
    db.add(activity)
    db.flush()
    record_audit(
        db, context.tenant.id, context.user.id, "activity.created", "industrial_activity", activity.id,
        new_value={"name": activity.name, "description": activity.description},
    )
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An activity with this name already exists") from error
    db.refresh(activity)
    return activity


@router.get("/assessments", response_model=list[AssessmentResponse], tags=["assessments"])
def list_assessments(context: CurrentTenant, db: Db) -> list[Assessment]:
    return list(
        db.scalars(
            select(Assessment)
            .where(Assessment.tenant_id == context.tenant.id)
            .order_by(Assessment.created_at.desc())
        )
    )


@router.post("/assessments", response_model=AssessmentResponse, status_code=status.HTTP_201_CREATED, tags=["assessments"])
def create_assessment(payload: AssessmentCreate, context: TenantAdmin, db: Db) -> Assessment:
    assessment = Assessment(
        tenant_id=context.tenant.id,
        reporting_period=payload.reporting_period.strip(),
        boundary_description=payload.boundary_description.strip() if payload.boundary_description else None,
        created_by=context.user.id,
    )
    db.add(assessment)
    db.flush()
    record_audit(
        db, context.tenant.id, context.user.id, "assessment.created", "assessment", assessment.id,
        new_value={"reporting_period": assessment.reporting_period},
    )
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An assessment already exists for this reporting period") from error
    db.refresh(assessment)
    return assessment


def _get_assessment(db: Session, tenant_id: str, assessment_id: str) -> Assessment:
    assessment = db.scalar(
        select(Assessment).where(Assessment.id == assessment_id, Assessment.tenant_id == tenant_id)
    )
    if assessment is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not found")
    return assessment


@router.get(
    "/assessments/{assessment_id}/activity-data",
    response_model=list[ActivityDataResponse],
    tags=["assessments"],
)
def list_activity_data(assessment_id: str, context: CurrentTenant, db: Db) -> list[ActivityData]:
    _get_assessment(db, context.tenant.id, assessment_id)
    return list(
        db.scalars(
            select(ActivityData)
            .where(
                ActivityData.tenant_id == context.tenant.id,
                ActivityData.assessment_id == assessment_id,
            )
            .order_by(ActivityData.created_at)
        )
    )


@router.post(
    "/assessments/{assessment_id}/activity-data",
    response_model=ActivityDataResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["assessments"],
)
def create_activity_data(
    assessment_id: str,
    payload: ActivityDataCreate,
    context: TenantAdmin,
    db: Db,
) -> ActivityData:
    assessment = _get_assessment(db, context.tenant.id, assessment_id)
    if assessment.status not in {"draft", "corrections"}:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Assessment is not accepting activity data")
    if payload.category not in SCOPE_CATEGORIES[payload.scope]:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Category is not valid for this scope")
    activity = db.scalar(
        select(IndustrialActivity).where(
            IndustrialActivity.id == payload.industrial_activity_id,
            IndustrialActivity.tenant_id == context.tenant.id,
        )
    )
    if activity is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Industrial activity not found")
    data = ActivityData(
        tenant_id=context.tenant.id,
        assessment_id=assessment.id,
        industrial_activity_id=activity.id,
        scope=payload.scope,
        category=payload.category,
        quantity=payload.quantity,
        unit=payload.unit.strip(),
        source_document_id=payload.source_document_id,
        created_by=context.user.id,
    )
    db.add(data)
    db.flush()
    record_audit(
        db, context.tenant.id, context.user.id, "activity_data.created", "activity_data", data.id,
        new_value={"scope": data.scope, "category": data.category, "quantity": data.quantity, "unit": data.unit},
    )
    db.commit()
    db.refresh(data)
    return data


@router.get("/factors", response_model=list[FactorResponse], tags=["emission factors"])
def list_factors(
    context: CurrentTenant,
    db: Db,
    scope: Scope | None = Query(default=None),
    category: str | None = Query(default=None, max_length=120),
    method_id: str | None = Query(default=None, max_length=50),
) -> list[EmissionFactor]:
    clauses = [
        or_(EmissionFactor.tenant_id == context.tenant.id, EmissionFactor.tenant_id.is_(None)),
        or_(EmissionFactor.tenant_id == context.tenant.id, EmissionFactor.status == "approved"),
    ]
    if scope:
        clauses.append(EmissionFactor.scope == scope)
    if category:
        clauses.append(EmissionFactor.category == category)
    if method_id:
        clauses.append(EmissionFactor.method_id == method_id)
    return list(
        db.scalars(
            select(EmissionFactor)
            .where(*clauses)
            .order_by(EmissionFactor.created_at.desc())
        )
    )


def _validate_factor_payload(payload: FactorCreate) -> None:
    if payload.category not in SCOPE_CATEGORIES[payload.scope]:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Category is not valid for this scope")
    method = next((method for method in methods_for(payload.scope, payload.category) if method.id == payload.method_id), None)
    if method is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Calculation method is not valid for this scope and category")
    if payload.source_url.scheme != "https":
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Emission factor source URL must use HTTPS")


def _create_factor(payload: FactorCreate, creator_id: str, tenant_id: str | None) -> EmissionFactor:
    return EmissionFactor(
        tenant_id=tenant_id,
        name=payload.name.strip(),
        scope=payload.scope,
        category=payload.category,
        method_id=payload.method_id,
        value=payload.value,
        unit=payload.unit.strip(),
        source=payload.source.strip(),
        reference=payload.reference.strip(),
        source_url=str(payload.source_url),
        region=payload.region.strip(),
        reference_year=payload.reference_year.strip(),
        version=payload.version.strip(),
        status="draft",
        created_by=creator_id,
    )


@router.post("/factors", response_model=FactorResponse, status_code=status.HTTP_201_CREATED, tags=["emission factors"])
def create_tenant_factor(payload: FactorCreate, context: TenantAdmin, db: Db) -> EmissionFactor:
    _validate_factor_payload(payload)
    factor = _create_factor(payload, context.user.id, context.tenant.id)
    db.add(factor)
    db.flush()
    record_audit(
        db, context.tenant.id, context.user.id, "emission_factor.created", "emission_factor", factor.id,
        new_value={"name": factor.name, "scope": factor.scope, "category": factor.category, "status": factor.status},
    )
    db.commit()
    db.refresh(factor)
    return factor


@router.post("/platform/factors", response_model=FactorResponse, status_code=status.HTTP_201_CREATED, tags=["emission factors"])
def create_global_factor(payload: FactorCreate, admin: PlatformAdmin, db: Db) -> EmissionFactor:
    _validate_factor_payload(payload)
    factor = _create_factor(payload, admin.id, None)
    db.add(factor)
    db.flush()
    record_audit(
        db, None, admin.id, "emission_factor.created", "emission_factor", factor.id,
        new_value={"name": factor.name, "scope": factor.scope, "category": factor.category, "status": factor.status},
    )
    db.commit()
    db.refresh(factor)
    return factor


@router.post("/platform/factors/{factor_id}/review", response_model=FactorResponse, tags=["emission factors"])
def review_factor(
    factor_id: str,
    decision: Annotated[str, Query(pattern="^(approve|reject|deactivate)$")],
    admin: PlatformAdmin,
    db: Db,
) -> EmissionFactor:
    factor = db.get(EmissionFactor, factor_id)
    if factor is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Emission factor not found")
    previous = {"status": factor.status, "reviewed_by": factor.reviewed_by}
    factor.status = {"approve": "approved", "reject": "rejected", "deactivate": "inactive"}[decision]
    factor.reviewed_by = admin.id
    factor.reviewed_at = datetime.now(timezone.utc)
    action = {
        "approve": "emission_factor.approved",
        "reject": "emission_factor.rejected",
        "deactivate": "emission_factor.deactivated",
    }[decision]
    record_audit(
        db, factor.tenant_id, admin.id, action, "emission_factor", factor.id,
        previous_value=previous,
        new_value={"status": factor.status, "reviewed_by": admin.id},
    )
    db.commit()
    db.refresh(factor)
    return factor


@router.post(
    "/assessments/{assessment_id}/calculations/{activity_data_id}",
    response_model=CalculationResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["calculations"],
)
def calculate_activity(
    assessment_id: str,
    activity_data_id: str,
    payload: CalculateRequest,
    context: TenantAdmin,
    db: Db,
) -> Calculation:
    assessment = _get_assessment(db, context.tenant.id, assessment_id)
    if assessment.status not in {"draft", "corrections"}:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Assessment is not accepting calculations")
    activity_data = db.scalar(
        select(ActivityData).where(
            ActivityData.id == activity_data_id,
            ActivityData.tenant_id == context.tenant.id,
            ActivityData.assessment_id == assessment.id,
        )
    )
    if activity_data is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Activity data not found")
    factor = db.scalar(
        select(EmissionFactor).where(
            EmissionFactor.id == payload.factor_id,
            or_(EmissionFactor.tenant_id == context.tenant.id, EmissionFactor.tenant_id.is_(None)),
            EmissionFactor.status == "approved",
        )
    )
    if factor is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Approved emission factor not found")
    if (factor.scope, factor.category, factor.method_id) != (activity_data.scope, activity_data.category, payload.method_id):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Factor does not match activity scope, category, and method")
    if activity_data.scope == "Scope 3" and not assessment.boundary_description:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Document the organizational and value-chain boundary before calculating Scope 3")
    previous_calculation = db.scalar(
        select(Calculation).where(
            Calculation.tenant_id == context.tenant.id,
            Calculation.activity_data_id == activity_data.id,
            Calculation.method_id == payload.method_id,
            Calculation.is_current.is_(True),
        )
    )
    if previous_calculation and previous_calculation.factor_id == factor.id:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This activity has already been calculated with this factor and method")
    try:
        result_kg, method = calculate(
            scope=activity_data.scope,  # type: ignore[arg-type]
            category=activity_data.category,
            method_id=payload.method_id,
            quantity=activity_data.quantity,
            unit=activity_data.unit,
            factor_value=factor.value,
            factor_unit=factor.unit,
        )
    except ValueError as error:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(error)) from error

    calculation = Calculation(
        tenant_id=context.tenant.id,
        assessment_id=assessment.id,
        activity_data_id=activity_data.id,
        scope=activity_data.scope,
        category=activity_data.category,
        method_id=method.id,
        method_name=method.name,
        formula=f"{activity_data.quantity} {activity_data.unit} × {factor.value} kgCO₂e/{factor.unit}",
        standard=method.standard,
        guidance_url=method.guidance_url,
        quantity=activity_data.quantity,
        unit=activity_data.unit,
        factor_id=factor.id,
        factor_name=factor.name,
        factor_value=factor.value,
        factor_unit=factor.unit,
        factor_source=factor.source,
        factor_reference=factor.reference,
        factor_source_url=factor.source_url,
        factor_region=factor.region,
        factor_reference_year=factor.reference_year,
        factor_version=factor.version,
        result_kg=result_kg,
        created_by=context.user.id,
    )
    try:
        if previous_calculation:
            previous_calculation.is_current = False
            record_audit(
                db, context.tenant.id, context.user.id, "calculation.superseded", "calculation", previous_calculation.id,
                previous_value={"is_current": True, "factor_id": previous_calculation.factor_id},
                new_value={"is_current": False, "superseded_by_factor_id": factor.id},
            )
        db.add(calculation)
        db.flush()
        record_audit(
            db, context.tenant.id, context.user.id, "calculation.created", "calculation", calculation.id,
            new_value={
                "assessment_id": assessment.id,
                "activity_data_id": activity_data.id,
                "factor_id": factor.id,
                "method_id": method.id,
                "result_kg": result_kg,
                "is_current": True,
            },
        )
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A calculation already exists for this activity and method") from error
    db.refresh(calculation)
    return calculation


@router.get(
    "/assessments/{assessment_id}/calculations",
    response_model=list[CalculationResponse],
    tags=["calculations"],
)
def list_calculations(assessment_id: str, context: CurrentTenant, db: Db) -> list[Calculation]:
    _get_assessment(db, context.tenant.id, assessment_id)
    return list(
        db.scalars(
            select(Calculation)
            .where(Calculation.tenant_id == context.tenant.id, Calculation.assessment_id == assessment_id)
            .order_by(Calculation.calculated_at)
        )
    )


@router.post("/assessments/{assessment_id}/submit", response_model=AssessmentResponse, tags=["assessments"])
def submit_assessment(assessment_id: str, context: TenantAdmin, db: Db) -> Assessment:
    assessment = _get_assessment(db, context.tenant.id, assessment_id)
    if assessment.status not in {"draft", "corrections"}:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Assessment cannot be submitted from its current status")
    calculation_count = db.scalar(
        select(Calculation.id).where(
            Calculation.tenant_id == context.tenant.id,
            Calculation.assessment_id == assessment.id,
        ).limit(1)
    )
    if calculation_count is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="At least one calculation is required before submission")
    previous_status = assessment.status
    assessment.status = "in_review"
    record_audit(
        db, context.tenant.id, context.user.id, "assessment.submitted", "assessment", assessment.id,
        previous_value={"status": previous_status},
        new_value={"status": assessment.status},
    )
    db.commit()
    db.refresh(assessment)
    return assessment


@router.get("/audit-logs", response_model=list[AuditLogResponse], tags=["audit"])
def list_audit_logs(
    context: CurrentTenant,
    db: Db,
    limit: int = Query(default=100, ge=1, le=500),
) -> list[AuditLog]:
    if context.membership.role != "company_admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Company administrator role required")
    return list(
        db.scalars(
            select(AuditLog)
            .where(AuditLog.tenant_id == context.tenant.id)
            .order_by(AuditLog.created_at.desc())
            .limit(limit)
        )
    )


@router.get("/platform/audit-logs", response_model=list[AuditLogResponse], tags=["audit"])
def list_platform_audit_logs(
    admin: PlatformAdmin,
    db: Db,
    limit: int = Query(default=100, ge=1, le=500),
) -> list[AuditLog]:
    return list(
        db.scalars(
            select(AuditLog)
            .where(AuditLog.tenant_id.is_(None))
            .order_by(AuditLog.created_at.desc())
            .limit(limit)
        )
    )
