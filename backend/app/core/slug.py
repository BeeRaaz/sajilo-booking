import re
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


def with_suffix(slug: str, number: int) -> str:
    """The slug for the Nth attempt: the plain slug first, then slug-2, slug-3..."""
    if number <= 1:
        return slug

    suffix = f"-{number}"
    # Keep the whole thing within the maximum length.
    return slug[: SLUG_MAX_LENGTH - len(suffix)].rstrip("-") + suffix
