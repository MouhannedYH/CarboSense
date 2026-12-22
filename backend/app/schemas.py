from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, HttpUrl, StringConstraints
from typing_extensions import Annotated

from .carbon_rules import Scope, FactorMethod


Password = Annotated[str, StringConstraints(min_length=12, max_length=128)]
Period = Annotated[str, StringConstraints(min_length=4, max_length=30)]


class RegisterRequest(BaseModel):
    email: EmailStr
    password: Password
    full_name: Annotated[str, StringConstraints(min_length=1, max_length=200)]
    company_name: Annotated[str, StringConstraints(min_length=1, max_length=200)]
    country: Annotated[str, StringConstraints(min_length=2, max_length=2)] = "TN"


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class UserSummary(BaseModel):
    id: str
    email: EmailStr
    full_name: str
    is_platform_admin: bool
    email_verified: bool

    model_config = ConfigDict(from_attributes=True)


class TenantSummary(BaseModel):
    id: str
    name: str
    country: str
    role: str | None = None


class RegistrationResponse(BaseModel):
    message: str
    email: EmailStr
    tenant_id: str
    verification_expires_minutes: int


class SendVerificationRequest(BaseModel):
    email: EmailStr


class VerifyEmailRequest(BaseModel):
    email: EmailStr
    code: Annotated[str, StringConstraints(min_length=6, max_length=6, pattern=r"^\d{6}$")]


class VerificationResponse(BaseModel):
    message: str


class AuthResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserSummary
    tenant: TenantSummary | None


class MeResponse(BaseModel):
    user: UserSummary
    tenant: TenantSummary | None


class ActivityCreate(BaseModel):
    name: Annotated[str, StringConstraints(min_length=1, max_length=200)]
    description: Annotated[str | None, StringConstraints(max_length=4000)] = None


class ActivityResponse(BaseModel):
    id: str
    name: str
    description: str | None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AssessmentCreate(BaseModel):
    reporting_period: Period
    boundary_description: Annotated[str | None, StringConstraints(max_length=10000)] = None


class AssessmentResponse(BaseModel):
    id: str
    reporting_period: str
    boundary_description: str | None
    status: str
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ActivityDataCreate(BaseModel):
    industrial_activity_id: str
    scope: Scope
    category: Annotated[str, StringConstraints(min_length=1, max_length=120)]
    quantity: Decimal = Field(gt=0, max_digits=38, decimal_places=18)
    unit: Annotated[str, StringConstraints(min_length=1, max_length=50)]
    source_document_id: str | None = None


class ActivityDataResponse(BaseModel):
    id: str
    assessment_id: str
    industrial_activity_id: str
    scope: str
    category: str
    quantity: Decimal
    unit: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class FactorCreate(BaseModel):
    name: Annotated[str, StringConstraints(min_length=1, max_length=200)]
    scope: Scope
    category: Annotated[str, StringConstraints(min_length=1, max_length=120)]
    method_id: FactorMethod = "activity-factor"
    value: Decimal = Field(ge=0, max_digits=38, decimal_places=18)
    unit: Annotated[str, StringConstraints(min_length=1, max_length=50)]
    source: Annotated[str, StringConstraints(min_length=1, max_length=200)]
    reference: Annotated[str, StringConstraints(min_length=1, max_length=500)]
    source_url: HttpUrl
    region: Annotated[str, StringConstraints(min_length=1, max_length=120)]
    reference_year: Annotated[str, StringConstraints(min_length=4, max_length=20)]
    version: Annotated[str, StringConstraints(min_length=1, max_length=60)]


class FactorResponse(BaseModel):
    id: str
    name: str
    scope: str
    category: str
    method_id: str
    value: Decimal
    unit: str
    source: str
    reference: str
    source_url: str
    region: str
    reference_year: str
    version: str
    status: str
    reviewed_at: datetime | None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class CalculateRequest(BaseModel):
    factor_id: str
    method_id: FactorMethod


class CalculationResponse(BaseModel):
    id: str
    assessment_id: str
    activity_data_id: str
    scope: str
    category: str
    method_id: str
    method_name: str
    formula: str
    standard: str
    guidance_url: str
    quantity: Decimal
    unit: str
    factor_id: str
    factor_name: str
    factor_value: Decimal
    factor_unit: str
    factor_source: str
    factor_reference: str
    factor_source_url: str
    factor_region: str
    factor_reference_year: str
    factor_version: str
    result_kg: Decimal
    is_current: bool
    calculated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AuditLogResponse(BaseModel):
    id: str
    user_id: str
    action: str
    entity_type: str
    entity_id: str
    previous_value: str | None
    new_value: str | None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class MessageResponse(BaseModel):
    message: str
