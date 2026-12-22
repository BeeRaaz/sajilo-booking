class InvalidCredentialsError(Exception):
    pass


class InvalidTokenError(Exception):
    pass


class BusinessNotFoundError(Exception):
    """The business does not exist, was deleted, or belongs to someone else.

    These cases are deliberately indistinguishable, so IDs cannot be probed.
    """
