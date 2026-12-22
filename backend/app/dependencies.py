from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import get_db
from .models import Membership, Tenant, User
from .security import decode_access_token

bearer_scheme = HTTPBearer(auto_error=False)
DbSession = Annotated[Session, Depends(get_db)]


@dataclass(frozen=True)
class TenantContext:
    tenant: Tenant
    membership: Membership
    user: User


def get_current_user(
    db: DbSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    user_id = decode_access_token(credentials.credentials)
    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account is unavailable")
    if not user.email_verified:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Verify your email before accessing the workspace")
    return user


def get_tenant_context(
    db: DbSession,
    user: Annotated[User, Depends(get_current_user)],
    tenant_id: Annotated[str | None, Header(alias="X-Tenant-ID")] = None,
) -> TenantContext:
    query = select(Membership).where(Membership.user_id == user.id)
    if tenant_id:
        query = query.where(Membership.tenant_id == tenant_id)
    else:
        query = query.order_by(Membership.created_at).limit(1)
    membership = db.scalar(query)
    if membership is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No membership for requested workspace")
    tenant = db.get(Tenant, membership.tenant_id)
    if tenant is None or tenant.status != "active":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Workspace is unavailable")
    return TenantContext(tenant=tenant, membership=membership, user=user)


CurrentUser = Annotated[User, Depends(get_current_user)]
CurrentTenant = Annotated[TenantContext, Depends(get_tenant_context)]


def require_tenant_admin(context: CurrentTenant) -> TenantContext:
    if context.membership.role != "company_admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Company administrator role required")
    return context


TenantAdmin = Annotated[TenantContext, Depends(require_tenant_admin)]


def require_platform_admin(user: CurrentUser) -> User:
    if not user.is_platform_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Platform administrator role required")
    return user


PlatformAdmin = Annotated[User, Depends(require_platform_admin)]
