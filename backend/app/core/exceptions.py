class InvalidCredentialsError(Exception):
    pass


class InvalidTokenError(Exception):
    pass


class BusinessNotFoundError(Exception):
    """The business does not exist, was deleted, or belongs to someone else.

    These cases are deliberately indistinguishable, so IDs cannot be probed.
    """


class ServiceNotFoundError(Exception):
    """The service does not exist in that business."""


class ServiceInUseError(Exception):
    """The service has bookings, so it cannot be deleted (only deactivated)."""


class AvailabilityNotFoundError(Exception):
    """The availability window does not exist in that business."""


class AvailabilityOverlapError(Exception):
    """The new window overlaps an existing one on the same weekday."""


class InvalidSlotDateError(Exception):
    """The requested date is in the past or too far ahead to book."""


class SlotNotOfferedError(Exception):
    """The requested start time is not one the business offers (closed, off-grid)."""


class SlotTakenError(Exception):
    """The requested time was offered, but someone else has booked it."""


class BookingNotFoundError(Exception):
    """The booking does not exist in that business."""


class InvalidStatusTransitionError(Exception):
    """The booking cannot move from its current status to the requested one."""

    def __init__(self, current: str, requested: str):
        self.current = current
        self.requested = requested
        super().__init__(f"Cannot change a {current} booking to {requested}")
