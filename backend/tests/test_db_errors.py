import asyncpg
import pytest
from sqlalchemy.exc import DBAPIError

from app.core.db_errors import lost_constraint_race


def _wrap(orig: Exception) -> DBAPIError:
    return DBAPIError("INSERT ...", {}, orig)


def test_the_named_constraint_counts_as_a_lost_race():
    error = _wrap(Exception('violates exclusion constraint "ex_bookings_no_overlap"'))

    assert lost_constraint_race(error, "ex_bookings_no_overlap") is True


def test_a_deadlock_counts_as_a_lost_race():
    error = _wrap(asyncpg.exceptions.DeadlockDetectedError("deadlock detected"))

    assert lost_constraint_race(error, "ex_bookings_no_overlap") is True


def test_a_deadlock_wrapped_by_the_sqlalchemy_adapter_counts_too():
    # The adapter's own error class hides the asyncpg error in __cause__.
    adapter_error = Exception("<class 'asyncpg.exceptions.DeadlockDetectedError'>")
    adapter_error.__cause__ = asyncpg.exceptions.DeadlockDetectedError("x")

    assert lost_constraint_race(_wrap(adapter_error), "ex_bookings_no_overlap")


@pytest.mark.parametrize(
    "orig",
    [
        Exception('violates unique constraint "uq_users_email"'),
        asyncpg.exceptions.ForeignKeyViolationError("fk violated"),
        Exception("connection reset"),
    ],
)
def test_any_other_database_error_is_not_a_lost_race(orig):
    assert lost_constraint_race(_wrap(orig), "ex_bookings_no_overlap") is False
