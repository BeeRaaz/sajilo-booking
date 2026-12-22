import asyncio
import uuid

import pytest

from tests.factories import auth_headers


def _email(label: str) -> str:
    # Unique per test run so tests never collide in the shared test database.
    return f"{label}-{uuid.uuid4().hex[:8]}@example.com"


async def _business(client, headers, name=None) -> str:
    response = await client.post(
        "/businesses",
        json={"name": name or f"Avail {uuid.uuid4().hex[:8]}"},
        headers=headers,
    )
    assert response.status_code == 201
    return response.json()["id"]


async def _setup(client, label="avail"):
    headers = await auth_headers(client, _email(label))
    return headers, await _business(client, headers)


def _window(day="monday", start="09:00", end="17:00", **extra) -> dict:
    return {"day_of_week": day, "start_time": start, "end_time": end, **extra}


async def _post(client, headers, in_business, **window):
    # Not named business_id: tests also send a "business_id" field in the body.
    return await client.post(
        f"/businesses/{in_business}/availability",
        json=_window(**window),
        headers=headers,
    )


async def _create(client, headers, in_business, **window) -> dict:
    response = await _post(client, headers, in_business, **window)
    assert response.status_code == 201, response.text
    return response.json()


# --- create ------------------------------------------------------------------


async def test_create_window(client):
    headers, business_id = await _setup(client)

    response = await _post(client, headers, business_id)

    assert response.status_code == 201
    body = response.json()
    assert body["business_id"] == business_id
    assert body["day_of_week"] == "monday"
    assert body["start_time"] == "09:00:00"
    assert body["end_time"] == "17:00:00"
    assert uuid.UUID(body["id"])


@pytest.mark.parametrize("start", ["09:00", "09:00:00"])
async def test_time_formats_with_and_without_seconds_are_accepted(client, start):
    headers, business_id = await _setup(client)

    response = await _post(client, headers, business_id, start=start, end="10:30:00")

    assert response.status_code == 201
    assert response.json()["start_time"] == "09:00:00"


async def test_a_day_can_have_split_shifts(client):
    headers, business_id = await _setup(client)

    morning = await _post(client, headers, business_id, start="09:00", end="12:00")
    afternoon = await _post(client, headers, business_id, start="14:00", end="18:00")

    assert morning.status_code == 201
    assert afternoon.status_code == 201


@pytest.mark.parametrize(
    "overrides",
    [
        {"end": "09:00"},  # zero length
        {"start": "17:00", "end": "09:00"},  # backwards
        {"day": "funday"},
        {"day": "Monday"},  # values are lowercase
        {"day": None},
        {"day": 1},
        {"start": "9am"},
        {"start": "25:00"},
        {"start": None},
        {"start": 900},
        {"end": "17:00:30"},  # seconds
        {"start": "09:00:00.5"},  # fractions of a second
        {"start": "09:00+05:00"},  # time zones belong to the business
        {"start": "09:00Z"},
        {"id": str(uuid.uuid4())},
        {"business_id": str(uuid.uuid4())},
    ],
    ids=lambda o: ",".join(f"{k}={v!r}" for k, v in o.items()),
)
async def test_create_rejects_invalid_input(client, overrides):
    headers, business_id = await _setup(client)

    response = await _post(client, headers, business_id, **overrides)

    assert response.status_code == 422, response.text


@pytest.mark.parametrize("missing", ["day_of_week", "start_time", "end_time"])
async def test_create_requires_all_fields(client, missing):
    headers, business_id = await _setup(client)
    payload = _window()
    del payload[missing]

    response = await client.post(
        f"/businesses/{business_id}/availability", json=payload, headers=headers
    )

    assert response.status_code == 422


async def test_create_requires_authentication(client):
    _, business_id = await _setup(client)

    response = await client.post(
        f"/businesses/{business_id}/availability", json=_window()
    )

    assert response.status_code == 401


async def test_cannot_create_a_window_in_someone_elses_business(client):
    _, business_id = await _setup(client, "winowner")
    stranger = await auth_headers(client, _email("winstranger"))

    response = await _post(client, stranger, business_id)

    assert response.status_code == 404


async def test_cannot_create_a_window_in_a_deleted_business(client):
    headers, business_id = await _setup(client)
    await client.delete(f"/businesses/{business_id}", headers=headers)

    assert (await _post(client, headers, business_id)).status_code == 404


# --- overlaps ----------------------------------------------------------------


@pytest.mark.parametrize(
    ("start", "end"),
    [
        ("09:00", "12:00"),  # same window
        ("10:00", "13:00"),  # starts inside, ends after
        ("08:00", "10:00"),  # starts before, ends inside
        ("10:00", "11:00"),  # fully inside
        ("08:00", "13:00"),  # fully around it
    ],
    ids=["same", "overlap-end", "overlap-start", "inside", "around"],
)
async def test_overlapping_window_on_the_same_day_is_409(client, start, end):
    headers, business_id = await _setup(client)
    await _create(client, headers, business_id, start="09:00", end="12:00")

    response = await _post(client, headers, business_id, start=start, end=end)

    assert response.status_code == 409
    assert "overlaps" in response.json()["detail"]
    listing = await client.get(
        f"/businesses/{business_id}/availability", headers=headers
    )
    assert len(listing.json()) == 1


async def test_touching_windows_do_not_overlap(client):
    headers, business_id = await _setup(client)
    await _create(client, headers, business_id, start="09:00", end="12:00")

    after = await _post(client, headers, business_id, start="12:00", end="14:00")
    before = await _post(client, headers, business_id, start="07:00", end="09:00")

    assert after.status_code == 201
    assert before.status_code == 201


async def test_same_hours_on_a_different_day_is_fine(client):
    headers, business_id = await _setup(client)
    await _create(client, headers, business_id, day="monday")

    assert (await _post(client, headers, business_id, day="tuesday")).status_code == 201


async def test_another_business_can_use_the_same_hours(client):
    headers = await auth_headers(client, _email("twobiz"))
    first = await _business(client, headers)
    second = await _business(client, headers)
    await _create(client, headers, first)

    assert (await _post(client, headers, second)).status_code == 201


async def test_simultaneous_overlapping_requests_only_one_wins(client):
    headers, business_id = await _setup(client)

    responses = await asyncio.gather(
        *(_post(client, headers, business_id, day="friday") for _ in range(6))
    )

    statuses = sorted(r.status_code for r in responses)
    assert statuses == [201, 409, 409, 409, 409, 409]


# --- list --------------------------------------------------------------------


async def test_list_is_in_week_order_then_by_start_time(client):
    headers, business_id = await _setup(client)
    created = [
        await _create(
            client, headers, business_id, day="sunday", start="10:00", end="11:00"
        ),
        await _create(
            client, headers, business_id, day="monday", start="14:00", end="15:00"
        ),
        await _create(
            client, headers, business_id, day="wednesday", start="09:00", end="10:00"
        ),
        await _create(
            client, headers, business_id, day="monday", start="08:00", end="09:00"
        ),
    ]

    response = await client.get(
        f"/businesses/{business_id}/availability", headers=headers
    )

    assert response.status_code == 200
    expected = [created[3], created[1], created[2], created[0]]
    assert [w["id"] for w in response.json()] == [w["id"] for w in expected]


async def test_list_shows_only_this_business(client):
    headers = await auth_headers(client, _email("listbiz"))
    first = await _business(client, headers)
    second = await _business(client, headers)
    mine = await _create(client, headers, first)
    await _create(client, headers, second)

    response = await client.get(f"/businesses/{first}/availability", headers=headers)

    assert [w["id"] for w in response.json()] == [mine["id"]]


async def test_list_is_empty_for_a_new_business(client):
    headers, business_id = await _setup(client)

    response = await client.get(
        f"/businesses/{business_id}/availability", headers=headers
    )

    assert response.status_code == 200
    assert response.json() == []


async def test_list_requires_authentication_and_ownership(client):
    headers, business_id = await _setup(client)
    stranger = await auth_headers(client, _email("liststranger"))
    path = f"/businesses/{business_id}/availability"

    assert (await client.get(path)).status_code == 401
    assert (await client.get(path, headers=stranger)).status_code == 404


# --- delete ------------------------------------------------------------------


async def test_delete_a_window_frees_its_time(client):
    headers, business_id = await _setup(client)
    window = await _create(client, headers, business_id)
    path = f"/businesses/{business_id}/availability/{window['id']}"

    deleted = await client.delete(path, headers=headers)
    again = await client.delete(path, headers=headers)
    recreated = await _post(client, headers, business_id)

    assert deleted.status_code == 204
    assert again.status_code == 404
    assert recreated.status_code == 201


async def test_window_is_not_reachable_through_another_business(client):
    headers = await auth_headers(client, _email("crosswin"))
    first = await _business(client, headers)
    second = await _business(client, headers)
    window = await _create(client, headers, first)

    response = await client.delete(
        f"/businesses/{second}/availability/{window['id']}", headers=headers
    )

    assert response.status_code == 404
    listing = await client.get(f"/businesses/{first}/availability", headers=headers)
    assert [w["id"] for w in listing.json()] == [window["id"]]


async def test_cannot_delete_someone_elses_window(client):
    owner, business_id = await _setup(client, "delwinowner")
    stranger = await auth_headers(client, _email("delwinstranger"))
    window = await _create(client, owner, business_id)
    path = f"/businesses/{business_id}/availability/{window['id']}"

    assert (await client.delete(path, headers=stranger)).status_code == 404
    assert (await client.delete(path)).status_code == 401
    listing = await client.get(f"/businesses/{business_id}/availability", headers=owner)
    assert len(listing.json()) == 1


async def test_delete_unknown_and_malformed_ids(client):
    headers, business_id = await _setup(client)

    unknown = await client.delete(
        f"/businesses/{business_id}/availability/{uuid.uuid4()}", headers=headers
    )
    malformed = await client.delete(
        f"/businesses/{business_id}/availability/not-a-uuid", headers=headers
    )

    assert unknown.status_code == 404
    assert malformed.status_code == 422
