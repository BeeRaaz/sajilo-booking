import pytest

from app.core.slug import (
    FALLBACK_SLUG,
    SLUG_MAX_LENGTH,
    random_suffix,
    slugify,
    with_suffix,
)


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("Sajilo Salon", "sajilo-salon"),
        ("  Padded   Name  ", "padded-name"),
        ("UPPER lower MiXeD", "upper-lower-mixed"),
        ("Café Résumé", "cafe-resume"),
        ("Tom & Jerry's Barbers!", "tom-jerry-s-barbers"),
        ("---weird---name---", "weird-name"),
        ("Studio 54", "studio-54"),
        ("a/b\\c.d_e", "a-b-c-d-e"),
    ],
)
def test_slugify(name, expected):
    assert slugify(name) == expected


@pytest.mark.parametrize("name", ["सजिलो", "!!!", "   ", "日本語", "---"])
def test_slugify_falls_back_when_nothing_usable_remains(name):
    assert slugify(name) == FALLBACK_SLUG


def test_slugify_truncates_without_leaving_a_trailing_hyphen():
    slug = slugify("word " * 40)

    assert len(slug) <= SLUG_MAX_LENGTH
    assert not slug.endswith("-")
    assert not slug.startswith("-")


def test_with_suffix():
    assert with_suffix("salon", 1) == "salon"
    assert with_suffix("salon", 2) == "salon-2"
    assert with_suffix("salon", 13) == "salon-13"


def test_with_suffix_stays_within_the_maximum_length():
    long_slug = "a" * SLUG_MAX_LENGTH

    assert len(with_suffix(long_slug, 2)) <= SLUG_MAX_LENGTH
    assert with_suffix(long_slug, 2).endswith("-2")
    assert len(with_suffix(long_slug, 123)) <= SLUG_MAX_LENGTH


def test_with_suffix_accepts_a_text_suffix():
    assert with_suffix("salon", "a3f9c1") == "salon-a3f9c1"
    long_slug = "a" * SLUG_MAX_LENGTH
    assert len(with_suffix(long_slug, "a3f9c1")) <= SLUG_MAX_LENGTH


def test_random_suffix_is_short_and_varies():
    suffixes = {random_suffix() for _ in range(50)}

    assert len(suffixes) > 40
    assert all(len(s) == 6 and s.isalnum() for s in suffixes)
