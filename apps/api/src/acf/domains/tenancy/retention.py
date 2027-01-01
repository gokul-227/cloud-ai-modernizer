import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from acf.domains.tenancy.models import Organization


async def archive_days(session: AsyncSession, org_id: uuid.UUID) -> int:
    org = await session.get(Organization, org_id)
    if org is None:
        raise LookupError("Organization unavailable")
    return org.archive_days
