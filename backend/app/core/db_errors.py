from sqlalchemy.exc import DBAPIError

DEADLOCK_SQLSTATE = "40P01"


def lost_constraint_race(error: DBAPIError, constraint: str) -> bool:
    """True when an insert lost a race against another request.

    Two simultaneous inserts that conflict on an exclusion constraint do not
    always end the same way: Postgres usually reports the constraint violation
    to the loser, but sometimes it reports a deadlock instead, because each
    insert waits for the other. Either way another request got there first, so
    callers treat both the same.
    """
    if constraint in str(error.orig):
        return True

    cause = getattr(error.orig, "__cause__", None)
    sqlstate = getattr(cause, "sqlstate", None) or getattr(error.orig, "sqlstate", None)
    return sqlstate == DEADLOCK_SQLSTATE or "deadlock detected" in str(error.orig)
