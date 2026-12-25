from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    false,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base

from .audit_mixin import AuditMixin

UPCOMING = "upcoming"
ACTIVE = "active"
FINISHED = "finished"


class Plan(Base, AuditMixin):
    """A dated block of training that groups a user's routines."""

    __tablename__ = "plans"
    __table_args__ = (
        Index("ix_plans_user_id_status", "user_id", "status"),
        # At most one active plan per user.
        Index(
            "uq_plans_one_active_per_user",
            "user_id",
            unique=True,
            postgresql_where=text("status = 'active'"),
            sqlite_where=text("status = 'active'"),
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # Indexed by ix_plans_user_id_status, which starts with user_id.
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE")
    )
    name: Mapped[str] = mapped_column(String(255))
    focus: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20))
    source: Mapped[str] = mapped_column(String(20))
    program_slug: Mapped[str | None] = mapped_column(String(100), nullable=True)
    start_date: Mapped[date] = mapped_column(Date)
    # Only the plan made by the migration has no end date.
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    checkin_frequency: Mapped[str] = mapped_column(String(20))
    checkin_weekday: Mapped[int] = mapped_column(Integer)
    ended_early: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false()
    )
    ended_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    previous_plan_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("plans.id", ondelete="SET NULL"), nullable=True
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
