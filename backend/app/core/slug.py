import re
import secrets
import unicodedata

SLUG_MAX_LENGTH = 60
FALLBACK_SLUG = "business"


def slugify(text: str) -> str:
    """Turn a name into a URL-friendly slug.

    "  Café Résumé & Co.  " -> "cafe-resume-co"

    Accents are reduced to their plain letters. Anything that is not a-z or 0-9
    becomes a single hyphen. A name with no usable characters at all (for
    example one written only in Devanagari) gives FALLBACK_SLUG.
    """
    ascii_text = (
        unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    )
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_text.lower()).strip("-")
    slug = slug[:SLUG_MAX_LENGTH].strip("-")

    return slug or FALLBACK_SLUG


def with_suffix(slug: str, suffix: int | str) -> str:
    """Make a slug unique: "salon" -> "salon-2", or "salon-a3f9c1" for a string.

    The number 1 means "no suffix", so attempt 1 is the plain slug.
    """
    if suffix == 1:
        return slug

    tail = f"-{suffix}"
    # Keep the whole thing within the maximum length.
    return slug[: SLUG_MAX_LENGTH - len(tail)].rstrip("-") + tail


def random_suffix() -> str:
    """A short random token, for names so popular that numbering gets long."""
    return secrets.token_hex(3)
