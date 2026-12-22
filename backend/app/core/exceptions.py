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
