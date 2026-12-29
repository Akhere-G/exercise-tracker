"""Routine schedules between UTC, as stored, and the user's own clock.

A routine with a start time stores its day and time in UTC, as the app's
routine form does. Without a start time its day is the user's own day and
is not shifted. The coach is told and replies in the user's local time.
"""

from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta, tzinfo
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

MINUTES_PER_DAY = 24 * 60
MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY


@dataclass(frozen=True)
class Schedule:
    day: int
    # "HH:MM:SSZ" when stored in UTC; "HH:MM" on the user's clock; None if unset.
    start_time: str | None


@dataclass(frozen=True)
class UserClock:
    zone: tzinfo
    # The zone's name, or None when the user has not set one and UTC is used.
    zone_name: str | None

    def offset_minutes(self, now: datetime | None = None) -> int:
        """The zone's offset now, as the app's browser code uses today's offset."""
        moment = now or datetime.now(UTC)
        offset = moment.astimezone(self.zone).utcoffset() or timedelta(0)
        return round(offset.total_seconds() / 60)


def user_clock(timezone_name: str | None) -> UserClock:
    if not timezone_name:
        return UserClock(UTC, None)
    try:
        return UserClock(ZoneInfo(timezone_name), timezone_name)
    except ZoneInfoNotFoundError:
        return UserClock(UTC, None)


def _shift(day: int, clock_time: time, offset_minutes: int) -> tuple[int, time]:
    minute_of_week = day * MINUTES_PER_DAY + clock_time.hour * 60 + clock_time.minute
    shifted = (minute_of_week + offset_minutes) % MINUTES_PER_WEEK
    minute_of_day = shifted % MINUTES_PER_DAY
    return shifted // MINUTES_PER_DAY, time(minute_of_day // 60, minute_of_day % 60)


def to_local(schedule: Schedule, clock: UserClock) -> Schedule:
    """A stored schedule on the user's clock, time as HH:MM."""
    if schedule.start_time is None:
        return schedule
    utc_time = time.fromisoformat(schedule.start_time)
    day, local_time = _shift(schedule.day, utc_time, clock.offset_minutes())
    return Schedule(day, local_time.strftime("%H:%M"))


def to_utc(schedule: Schedule, clock: UserClock) -> Schedule:
    """A schedule on the user's clock as stored, time as HH:MM:SSZ."""
    if schedule.start_time is None:
        return schedule
    local_time = time.fromisoformat(schedule.start_time)
    day, utc_time = _shift(schedule.day, local_time, -clock.offset_minutes())
    return Schedule(day, utc_time.strftime("%H:%M:%S") + "Z")
