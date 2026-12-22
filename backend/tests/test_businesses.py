import asyncio
import uuid

import pytest

from tests.factories import auth_headers


def _email(label: str) -> str:
    # Unique per test run so tests never collide in the shared test database.
    return f"{label}-{uuid.uuid4().hex[:8]}@example.com"


async def _create(client, headers, name="Sajilo Salon", **extra) -> dict:
    response = await client.post(
        "/businesses", json={"name": name, **extra}, headers=headers
    )
    assert response.status_code == 201, response.text
    return response.json()


# --- create ------------------------------------------------------------------


async def test_create_business(client):
    headers = await auth_headers(client, _email("create"))

    response = await client.post(
        "/businesses", json={"name": "Himalayan Barbers"}, headers=headers
    )

    assert response.status_code == 201
    body = response.json()
    assert body["name"] == "Himalayan Barbers"
    assert body["slug"].startswith("himalayan-barbers")
    assert body["timezone"] == "UTC"
    assert uuid.UUID(body["id"])
    assert "created_at" in body and "updated_at" in body
    # The owner is implied by the login and is not exposed.
    assert "owner_id" not in body
    assert "deleted_at" not in body


async def test_create_business_with_timezone(client):
    headers = await auth_headers(client, _email("tz"))

    body = await _create(client, headers, timezone="Asia/Kathmandu")

    assert body["timezone"] == "Asia/Kathmandu"


async def test_create_business_requires_authentication(client):
    response = await client.post("/businesses", json={"name": "No Login"})

    assert response.status_code == 401


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"name": ""},
        {"name": "   "},
        {"name": "x" * 101},
        {"name": None},
        {"name": 123},
        {"name": "Ok", "timezone": "Mars/Olympus_Mons"},
        {"name": "Ok", "timezone": ""},
        {"name": "Ok", "timezone": "../../etc/passwd"},
        {"name": "Ok", "timezone": None},
    ],
    ids=[
        "no-name",
        "empty-name",
        "blank-name",
        "name-too-long",
        "null-name",
        "numeric-name",
        "unknown-timezone",
        "empty-timezone",
        "path-timezone",
        "null-timezone",
    ],
)
async def test_create_business_rejects_invalid_input(client, payload):
    headers = await auth_headers(client, _email("invalid"))

    response = await client.post("/businesses", json=payload, headers=headers)

    assert response.status_code == 422


@pytest.mark.parametrize("field", ["slug", "owner_id", "id", "deleted_at"])
async def test_create_business_rejects_fields_the_client_may_not_set(client, field):
    headers = await auth_headers(client, _email("mass"))

    response = await client.post(
        "/businesses", json={"name": "Sneaky", field: "x"}, headers=headers
    )

    assert response.status_code == 422


async def test_name_is_trimmed(client):
    headers = await auth_headers(client, _email("trim"))

    assert (await _create(client, headers, name="  Padded Name  "))[
        "name"
    ] == "Padded Name"


async def test_same_name_gets_numbered_slugs(client):
    headers = await auth_headers(client, _email("dupes"))
    name = f"Duplicate {uuid.uuid4().hex[:8]}"

    first = await _create(client, headers, name=name)
    second = await _create(client, headers, name=name)
    third = await _create(client, headers, name=name)

    assert second["slug"] == f"{first['slug']}-2"
    assert third["slug"] == f"{first['slug']}-3"


async def test_a_very_popular_name_never_runs_out_of_slugs(client):
    headers = await auth_headers(client, _email("popular"))
    name = f"Popular {uuid.uuid4().hex[:8]}"

    slugs = [(await _create(client, headers, name=name))["slug"] for _ in range(14)]

    assert len(set(slugs)) == 14
    assert slugs[0].startswith("popular-")
    assert slugs[1].endswith("-2") and slugs[9].endswith("-10")
    # Past ten, numbering gives way to random suffixes.
    assert not any(slug.endswith(("-11", "-12", "-13", "-14")) for slug in slugs[10:])


async def test_slug_is_unique_across_different_owners(client):
    name = f"Shared Name {uuid.uuid4().hex[:8]}"
    alice = await auth_headers(client, _email("alice"))
    bob = await auth_headers(client, _email("bob"))

    first = await _create(client, alice, name=name)
    second = await _create(client, bob, name=name)

    assert second["slug"] == f"{first['slug']}-2"


async def test_name_without_latin_letters_still_gets_a_slug(client):
    headers = await auth_headers(client, _email("devanagari"))

    body = await _create(client, headers, name="सजिलो बुकिङ")

    assert body["slug"].startswith("business")


async def test_simultaneous_creates_with_the_same_name_all_succeed(client):
    headers = await auth_headers(client, _email("race"))
    name = f"Race {uuid.uuid4().hex[:8]}"

    responses = await asyncio.gather(
        *(
            client.post("/businesses", json={"name": name}, headers=headers)
            for _ in range(6)
        )
    )

    assert [r.status_code for r in responses] == [201] * 6
    slugs = [r.json()["slug"] for r in responses]
    assert len(set(slugs)) == 6


# --- list --------------------------------------------------------------------


async def test_list_returns_only_my_businesses_oldest_first(client):
    mine = await auth_headers(client, _email("lister"))
    theirs = await auth_headers(client, _email("other"))
    first = await _create(client, mine, name="First")
    second = await _create(client, mine, name="Second")
    await _create(client, theirs, name="Not Mine")

    response = await client.get("/businesses", headers=mine)

    assert response.status_code == 200
    assert [b["id"] for b in response.json()] == [first["id"], second["id"]]


async def test_list_is_empty_for_a_new_user(client):
    headers = await auth_headers(client, _email("empty"))

    response = await client.get("/businesses", headers=headers)

    assert response.status_code == 200
    assert response.json() == []


async def test_list_requires_authentication(client):
    assert (await client.get("/businesses")).status_code == 401


# --- get ---------------------------------------------------------------------


async def test_get_my_business(client):
    headers = await auth_headers(client, _email("getter"))
    created = await _create(client, headers)

    response = await client.get(f"/businesses/{created['id']}", headers=headers)

    assert response.status_code == 200
    assert response.json() == created


async def test_get_requires_authentication(client):
    headers = await auth_headers(client, _email("getauth"))
    created = await _create(client, headers)

    assert (await client.get(f"/businesses/{created['id']}")).status_code == 401


async def test_get_someone_elses_business_is_404_not_403(client):
    owner = await auth_headers(client, _email("owner"))
    stranger = await auth_headers(client, _email("stranger"))
    created = await _create(client, owner)

    stranger_response = await client.get(
        f"/businesses/{created['id']}", headers=stranger
    )
    missing_response = await client.get(f"/businesses/{uuid.uuid4()}", headers=stranger)

    assert stranger_response.status_code == 404
    # Indistinguishable from a business that does not exist.
    assert stranger_response.json() == missing_response.json()
    assert missing_response.status_code == 404


async def test_get_with_a_malformed_id_is_422(client):
    headers = await auth_headers(client, _email("badid"))

    assert (
        await client.get("/businesses/not-a-uuid", headers=headers)
    ).status_code == 422


# --- update ------------------------------------------------------------------


async def test_update_name_keeps_the_slug(client):
    headers = await auth_headers(client, _email("rename"))
    created = await _create(client, headers, name="Old Name")

    response = await client.patch(
        f"/businesses/{created['id']}", json={"name": "New Name"}, headers=headers
    )

    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "New Name"
    assert body["slug"] == created["slug"]  # public links must not break
    assert body["timezone"] == created["timezone"]
    assert body["updated_at"] >= created["updated_at"]


async def test_update_timezone_only(client):
    headers = await auth_headers(client, _email("retz"))
    created = await _create(client, headers, name="Keep My Name")

    response = await client.patch(
        f"/businesses/{created['id']}",
        json={"timezone": "Europe/London"},
        headers=headers,
    )

    assert response.status_code == 200
    assert response.json()["timezone"] == "Europe/London"
    assert response.json()["name"] == "Keep My Name"


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"name": None},
        {"timezone": None},
        {"name": ""},
        {"timezone": "Nowhere/Land"},
        {"slug": "hijack"},
        {"owner_id": str(uuid.uuid4())},
    ],
    ids=[
        "empty-body",
        "null-name",
        "null-timezone",
        "empty-name",
        "bad-timezone",
        "slug",
        "owner-id",
    ],
)
async def test_update_rejects_invalid_input(client, payload):
    headers = await auth_headers(client, _email("badpatch"))
    created = await _create(client, headers)

    response = await client.patch(
        f"/businesses/{created['id']}", json=payload, headers=headers
    )

    assert response.status_code == 422
    unchanged = await client.get(f"/businesses/{created['id']}", headers=headers)
    assert unchanged.json() == created


async def test_cannot_update_someone_elses_business(client):
    owner = await auth_headers(client, _email("patchowner"))
    stranger = await auth_headers(client, _email("patchstranger"))
    created = await _create(client, owner, name="Mine")

    response = await client.patch(
        f"/businesses/{created['id']}", json={"name": "Stolen"}, headers=stranger
    )

    assert response.status_code == 404
    still_mine = await client.get(f"/businesses/{created['id']}", headers=owner)
    assert still_mine.json()["name"] == "Mine"


async def test_update_requires_authentication(client):
    headers = await auth_headers(client, _email("patchauth"))
    created = await _create(client, headers)

    response = await client.patch(
        f"/businesses/{created['id']}", json={"name": "Anonymous"}
    )

    assert response.status_code == 401


# --- delete ------------------------------------------------------------------


async def test_delete_hides_the_business_everywhere(client):
    headers = await auth_headers(client, _email("deleter"))
    keep = await _create(client, headers, name="Keep")
    doomed = await _create(client, headers, name="Doomed")

    response = await client.delete(f"/businesses/{doomed['id']}", headers=headers)

    assert response.status_code == 204
    assert (
        await client.get(f"/businesses/{doomed['id']}", headers=headers)
    ).status_code == 404
    assert [
        b["id"] for b in (await client.get("/businesses", headers=headers)).json()
    ] == [keep["id"]]
    assert (
        await client.patch(
            f"/businesses/{doomed['id']}", json={"name": "Zombie"}, headers=headers
        )
    ).status_code == 404


async def test_deleting_twice_the_second_time_is_404(client):
    headers = await auth_headers(client, _email("twice"))
    created = await _create(client, headers)

    assert (
        await client.delete(f"/businesses/{created['id']}", headers=headers)
    ).status_code == 204
    assert (
        await client.delete(f"/businesses/{created['id']}", headers=headers)
    ).status_code == 404


async def test_deleted_business_keeps_its_slug_reserved(client):
    headers = await auth_headers(client, _email("reserved"))
    name = f"Reserved {uuid.uuid4().hex[:8]}"
    original = await _create(client, headers, name=name)
    await client.delete(f"/businesses/{original['id']}", headers=headers)

    replacement = await _create(client, headers, name=name)

    assert replacement["slug"] == f"{original['slug']}-2"


async def test_cannot_delete_someone_elses_business(client):
    owner = await auth_headers(client, _email("delowner"))
    stranger = await auth_headers(client, _email("delstranger"))
    created = await _create(client, owner)

    response = await client.delete(f"/businesses/{created['id']}", headers=stranger)

    assert response.status_code == 404
    assert (
        await client.get(f"/businesses/{created['id']}", headers=owner)
    ).status_code == 200


async def test_delete_requires_authentication(client):
    headers = await auth_headers(client, _email("delauth"))
    created = await _create(client, headers)

    assert (await client.delete(f"/businesses/{created['id']}")).status_code == 401
