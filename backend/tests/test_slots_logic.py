"""Unit tests for generate_slots. No database, no HTTP, no real clock."""

import datetime
from zoneinfo import ZoneInfo

import pytest

from app.services.slots import generate_slots

UTC = datetime.UTC
UTC_TZ = ZoneInfo("UTC")
DAY = datetime.date(2030, 1, 7)  # a Monday
LONG_AGO = datetime.datetime(2000, 1, 1, tzinfo=UTC)  # so "now" never filters anything


def t(hour: int, minute: int = 0) -> datetime.time:
    return datetime.time(hour, minute)


def utc(hour: int, minute: int = 0, day: datetime.date = DAY) -> datetime.datetime:
    return datetime.datetime(day.year, day.month, day.day, hour, minute, tzinfo=UTC)


def slots(**overrides) -> list[datetime.datetime]:
    arguments = {
        "windows": [(t(9), t(12))],
        "duration": 30,
        "busy": [],
        "day": DAY,
        "tz": UTC_TZ,
        "now": LONG_AGO,
    }
    arguments.update(overrides)
    return generate_slots(**arguments)


def hhmm(values) -> list[str]:
    return [v.strftime("%H:%M") for v in values]


# --- the basics --------------------------------------------------------------


def test_an_open_day_is_filled_every_fifteen_minutes():
    result = slots()

    assert hhmm(result)[:3] == ["09:00", "09:15", "09:30"]
    assert hhmm(result)[-1] == "11:30"  # a 30-minute slot at 11:30 ends at 12:00
    assert len(result) == 11


def test_no_windows_means_no_slots():
    assert slots(windows=[]) == []


def test_a_service_exactly_as_long_as_the_window_fits_once():
    assert hhmm(slots(duration=180)) == ["09:00"]


def test_a_service_longer_than_the_window_never_fits():
    assert slots(duration=181) == []


def test_split_shifts_are_both_used_and_the_gap_is_not():
    result = slots(windows=[(t(14), t(16)), (t(9), t(10))], duration=60)

    assert hhmm(result) == ["09:00", "14:00", "14:15", "14:30", "14:45", "15:00"]


def test_slots_follow_the_window_start_not_the_clock():
    # A window opening at 09:10 gets 09:10, 09:25, ... rather than 09:15.
    result = slots(windows=[(t(9, 10), t(10, 10))], duration=30)

    assert hhmm(result) == ["09:10", "09:25", "09:40"]


def test_a_custom_step_is_respected():
    assert hhmm(slots(duration=60, step=60)) == ["09:00", "10:00", "11:00"]


def test_results_are_sorted_and_unique_utc_datetimes():
    result = slots(windows=[(t(14), t(16)), (t(9), t(12))])

    assert result == sorted(set(result))
    assert all(
        r.tzinfo is not None and r.utcoffset() == datetime.timedelta(0) for r in result
    )


# --- existing bookings -------------------------------------------------------


def test_a_booking_blocks_every_slot_it_overlaps_but_not_its_neighbours():
    busy = [(utc(10), utc(10, 30))]

    result = hhmm(slots(busy=busy))

    # 09:30-10:00 touches the booking and is fine; 09:45-10:15 overlaps it.
    assert "09:30" in result
    assert not {"09:45", "10:00", "10:15"} & set(result)
    assert "10:30" in result  # starts exactly when the booking ends


def test_back_to_back_bookings_leave_the_rest_of_the_day_open():
    busy = [(utc(9), utc(10)), (utc(10), utc(11))]

    assert hhmm(slots(busy=busy, duration=60)) == ["11:00"]


def test_a_fully_booked_day_has_no_slots():
    assert slots(busy=[(utc(9), utc(12))]) == []


def test_a_booking_that_started_before_the_window_still_blocks_its_start():
    busy = [(utc(8), utc(9, 30))]

    assert hhmm(slots(busy=busy))[0] == "09:30"


def test_a_booking_that_runs_past_the_window_still_blocks_its_end():
    busy = [(utc(11, 30), utc(13))]

    assert hhmm(slots(busy=busy))[-1] == "11:00"


def test_bookings_on_other_days_do_not_matter():
    busy = [
        (utc(9, day=datetime.date(2030, 1, 6)), utc(12, day=datetime.date(2030, 1, 6))),
        (utc(9, day=datetime.date(2030, 1, 8)), utc(12, day=datetime.date(2030, 1, 8))),
    ]

    assert len(slots(busy=busy)) == 11


# --- the clock ---------------------------------------------------------------


def test_slots_in_the_past_are_not_offered():
    # It is 10:07: the next slot on the grid is 10:15.
    result = hhmm(slots(now=utc(10, 7)))

    assert result[0] == "10:15"
    assert "10:00" not in result


def test_a_slot_starting_exactly_now_is_offered():
    assert hhmm(slots(now=utc(10, 15)))[0] == "10:15"


def test_a_day_that_is_already_over_has_no_slots():
    assert slots(now=utc(18)) == []


def test_minimum_notice_pushes_the_first_slot_back():
    result = hhmm(slots(now=utc(9), min_notice=60))

    assert result[0] == "10:00"


# --- time zones --------------------------------------------------------------


def test_the_window_is_the_businesses_wall_clock_not_utc():
    # Kathmandu is UTC+05:45, so 09:00 local is 03:15 UTC.
    result = slots(tz=ZoneInfo("Asia/Kathmandu"), windows=[(t(9), t(10))])

    assert result == [
        utc(3, 15),
        utc(3, 30),
        utc(3, 45),
    ]


def test_a_zone_behind_utc_can_land_on_the_next_utc_day():
    # 20:00 New York in January is 01:00 UTC the next day.
    result = slots(tz=ZoneInfo("America/New_York"), windows=[(t(20), t(21))])

    assert result[0] == datetime.datetime(2030, 1, 8, 1, 0, tzinfo=UTC)


def test_busy_periods_are_compared_as_real_instants():
    kathmandu = ZoneInfo("Asia/Kathmandu")
    # 09:00-09:30 local is 03:15-03:45 UTC.
    busy = [(utc(3, 15), utc(3, 45))]

    result = slots(tz=kathmandu, windows=[(t(9), t(10))], busy=busy)

    assert result == [utc(3, 45)]


# --- daylight saving ---------------------------------------------------------

NEW_YORK = ZoneInfo("America/New_York")


def test_spring_forward_day_has_no_slots_in_the_missing_hour():
    day = datetime.date(2030, 3, 10)  # 02:00 jumps to 03:00

    result = slots(tz=NEW_YORK, day=day, windows=[(t(0), t(8))], duration=30)

    local_hours = {s.astimezone(NEW_YORK).hour for s in result}
    assert 2 not in local_hours
    # Only 7 real hours pass between 00:00 and 08:00 that day.
    assert len(result) == (7 * 60 - 30) // 15 + 1
    assert result[0].astimezone(NEW_YORK).strftime("%H:%M") == "00:00"


def test_fall_back_day_offers_the_repeated_hour_twice():
    day = datetime.date(2030, 11, 3)  # 02:00 falls back to 01:00

    result = slots(tz=NEW_YORK, day=day, windows=[(t(0), t(8))], duration=30)

    # 9 real hours pass between 00:00 and 08:00 that day.
    assert len(result) == (9 * 60 - 30) // 15 + 1
    local_0100 = [
        s for s in result if s.astimezone(NEW_YORK).strftime("%H:%M") == "01:00"
    ]
    assert len(local_0100) == 2  # 01:00 happens twice


def test_an_ordinary_day_is_unaffected_by_a_zone_that_has_daylight_saving():
    result = slots(tz=NEW_YORK, day=datetime.date(2030, 6, 10), windows=[(t(9), t(12))])

    assert len(result) == 11
    assert result[0].astimezone(NEW_YORK).strftime("%H:%M") == "09:00"


# --- bad input ---------------------------------------------------------------


@pytest.mark.parametrize("duration", [0, -30])
def test_a_non_positive_duration_is_an_error(duration):
    with pytest.raises(ValueError, match="duration"):
        slots(duration=duration)


@pytest.mark.parametrize("step", [0, -15])
def test_a_non_positive_step_is_an_error(step):
    with pytest.raises(ValueError, match="step"):
        slots(step=step)


def test_a_naive_now_is_an_error():
    with pytest.raises(ValueError, match="now"):
        slots(now=datetime.datetime(2030, 1, 7, 8, 0))


def test_a_naive_busy_period_is_an_error():
    naive = datetime.datetime(2030, 1, 7, 10, 0)

    with pytest.raises(ValueError, match="busy"):
        slots(busy=[(naive, naive + datetime.timedelta(hours=1))])
