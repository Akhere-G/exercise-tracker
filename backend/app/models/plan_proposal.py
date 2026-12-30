from typing import Any

from sqlalchemy import JSON, ForeignKey, Index, Integer, String, Text, text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base

from .audit_mixin import AuditMixin

PENDING = "pending"
APPLIED = "applied"
DISCARDED = "discarded"
SUPERSEDED = "superseded"

# The version of the stored `changes` records, so old drafts can still be read
# if their shape changes later.
CURRENT_SCHEMA_VERSION = 1


class PlanProposal(Base, AuditMixin):
    """Changes the coach drafted for a plan, waiting for the user to apply them."""

    __tablename__ = "plan_proposals"
    __table_args__ = (
        # At most one pending proposal per plan.
        Index(
            "uq_plan_proposals_one_pending_per_plan",
            "plan_id",
            unique=True,
            postgresql_where=text("status = 'pending'"),
            sqlite_where=text("status = 'pending'"),
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    plan_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("plans.id", ondelete="CASCADE"), index=True
    )
    request_text: Mapped[str] = mapped_column(Text)
    rationale: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20))
    schema_version: Mapped[int] = mapped_column(
        Integer, default=CURRENT_SCHEMA_VERSION, server_default="1"
    )
    changes: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    skipped: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    applied_change_ids: Mapped[list[str]] = mapped_column(JSON, default=list)
    # The plan made from this proposal, when it was applied as a new plan.
    created_plan_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey(
            "plans.id", ondelete="SET NULL", name="fk_plan_proposals_created_plan_id"
        ),
        nullable=True,
    )
