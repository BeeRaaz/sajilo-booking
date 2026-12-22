"""Working out which times a client can book. Pure logic: no database, no clock.

Everything it needs is passed in, so it can be tested exhaustively.
"""

import datetime
from collections.abc import Sequence
from zoneinfo import ZoneInfo

UTC = datetime.UTC

# Slots start every 15 minutes, counted from the start of each opening window.
SLOT_STEP_MINUTES = 15


def generate_slots(
    *,
    windows: Sequence[tuple[datetime.time, datetime.time]],
    duration: int,
    busy: Sequence[tuple[datetime.datetime, datetime.datetime]],
    day: datetime.date,
    tz: ZoneInfo,
    now: datetime.datetime,
    step: int = SLOT_STEP_MINUTES,
    min_notice: int = 0,
) -> list[datetime.datetime]:
    """The start times (in UTC) at which a booking of `duration` minutes fits.

    windows     the business's opening windows for that weekday, as local
                (start, end) times of day. They are the business's own wall clock.
    duration    length of the service, in minutes.
    busy        (start, end) UTC moments already taken by active bookings. Cancelled
                bookings must not be passed in: they free their slot.
    day         the calendar date, in the business's time zone.
    tz          the business's time zone.
    now         the current moment (timezone-aware). Slots that start before
                `now + min_notice` are not offered.
    step        minutes between possible start times, counted from each window's start.

    A slot is offered when it starts on the step grid, ends no later than its
    window closes, starts no earlier than `now + min_notice`, and does not
    overlap a busy period. Intervals are half-open, so a booking that ends at
    10:00 does not block a slot that starts at 10:00.

    Daylight saving: the start and end of each window are converted to real
    instants first and the grid runs in real elapsed time between them. On a
    "spring forward" day the missing local hour simply has no slots; on a
    "fall back" day the repeated hour has slots twice. An opening time that falls
    in the skipped or repeated hour resolves to its first occurrence.
    """
    if duration <= 0:
        raise ValueError("duration must be positive")
    if step <= 0:
        raise ValueError("step must be positive")
    if now.tzinfo is None:
        raise ValueError("now must be timezone-aware")
    for busy_start, busy_end in busy:
        if busy_start.tzinfo is None or busy_end.tzinfo is None:
            raise ValueError("busy periods must be timezone-aware")

    earliest_start = now + datetime.timedelta(minutes=min_notice)
    length = datetime.timedelta(minutes=duration)
    interval = datetime.timedelta(minutes=step)

    slots: set[datetime.datetime] = set()

    for open_time, close_time in windows:
        window_start = _local_to_utc(day, open_time, tz)
        window_end = _local_to_utc(day, close_time, tz)

        slot_start = window_start
        while slot_start + length <= window_end:
            slot_end = slot_start + length

            if slot_start >= earliest_start and not any(
                busy_start < slot_end and slot_start < busy_end
                for busy_start, busy_end in busy
            ):
                slots.add(slot_start)

            slot_start += interval

    return sorted(slots)


def _local_to_utc(
    day: datetime.date, local_time: datetime.time, tz: ZoneInfo
) -> datetime.datetime:
    return datetime.datetime.combine(day, local_time, tzinfo=tz).astimezone(UTC)
