import uuid

import pytest

from app.models import Service
from tests.factories import at, auth_headers, make_booking


def _email(label: str) -> str:
    # Unique per test run so tests never collide in the shared test database.
    return f"{label}-{uuid.uuid4().hex[:8]}@example.com"


async def _business(client, headers, name="Sajilo Salon") -> str:
    response = await client.post("/businesses", json={"name": name}, headers=headers)
    assert response.status_code == 201
    return response.json()["id"]


def _payload(**overrides) -> dict:
    return {
        "name": "Haircut",
        "description": "A classic cut",
        "duration": 30,
        "price": "12.50",
        **overrides,
    }


async def _create(client, headers, business_id, **overrides) -> dict:
    response = await client.post(
        f"/businesses/{business_id}/services",
        json=_payload(**overrides),
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


async def _setup(client, label="svc"):
    headers = await auth_headers(client, _email(label))
    return headers, await _business(client, headers)


# --- create ------------------------------------------------------------------


async def test_create_service(client):
    headers, business_id = await _setup(client)

    response = await client.post(
        f"/businesses/{business_id}/services", json=_payload(), headers=headers
    )

    assert response.status_code == 201
    body = response.json()
    assert body["business_id"] == business_id
    assert body["name"] == "Haircut"
    assert body["description"] == "A classic cut"
    assert body["duration"] == 30
    assert body["price"] == "12.50"  # money is sent as a string, never a float
    assert body["is_active"] is True
    assert uuid.UUID(body["id"])
    assert "created_at" in body and "updated_at" in body


async def test_create_service_without_description_and_with_a_free_price(client):
    headers, business_id = await _setup(client)

    body = await _create(client, headers, business_id, description=None, price=0)

    assert body["description"] is None
    assert body["price"] == "0.00"


@pytest.mark.parametrize(
    ("sent", "expected"),
    [
        (10, "10.00"),
        (10.5, "10.50"),
        ("10", "10.00"),
        ("10.50", "10.50"),
        ("0", "0.00"),
        (99999999.99, "99999999.99"),
    ],
)
async def test_prices_are_always_returned_with_two_decimals(client, sent, expected):
    headers, business_id = await _setup(client)

    response = await client.post(
        f"/businesses/{business_id}/services",
        json=_payload(price=sent),
        headers=headers,
    )

    assert response.status_code == 201, response.text
    assert response.json()["price"] == expected
    # The same string comes back on a later read.
    fetched = await client.get(
        f"/businesses/{business_id}/services/{response.json()['id']}", headers=headers
    )
    assert fetched.json()["price"] == expected


async def test_create_service_trims_text(client):
    headers, business_id = await _setup(client)

    body = await _create(
        client, headers, business_id, name="  Trim Me  ", description="  hi  "
    )

    assert body["name"] == "Trim Me"
    assert body["description"] == "hi"


@pytest.mark.parametrize(
    "overrides",
    [
        {"name": ""},
        {"name": "   "},
        {"name": "x" * 101},
        {"name": None},
        {"description": "x" * 501},
        {"duration": 0},
        {"duration": -30},
        {"duration": 24 * 60 + 1},
        {"duration": 30.5},
        {"duration": "30"},
        {"duration": True},
        {"duration": None},
        {"price": -1},
        {"price": "-0.01"},
        {"price": "abc"},
        {"price": 10.123},
        {"price": "NaN"},
        {"price": "Infinity"},
        {"price": 1_000_000_000},
        {"price": None},
        {"business_id": str(uuid.uuid4())},
        {"id": str(uuid.uuid4())},
        {"is_active": False},
    ],
    ids=lambda o: ",".join(f"{k}={v!r}"[:30] for k, v in o.items()),
)
async def test_create_service_rejects_invalid_input(client, overrides):
    headers, business_id = await _setup(client)

    response = await client.post(
        f"/businesses/{business_id}/services",
        json=_payload(**overrides),
        headers=headers,
    )

    assert response.status_code == 422, response.text


@pytest.mark.parametrize("missing", ["name", "duration", "price"])
async def test_create_service_requires_the_core_fields(client, missing):
    headers, business_id = await _setup(client)
    payload = _payload()
    del payload[missing]

    response = await client.post(
        f"/businesses/{business_id}/services", json=payload, headers=headers
    )

    assert response.status_code == 422


async def test_create_service_requires_authentication(client):
    _, business_id = await _setup(client)

    response = await client.post(f"/businesses/{business_id}/services", json=_payload())

    assert response.status_code == 401


async def test_cannot_create_a_service_in_someone_elses_business(client):
    _, business_id = await _setup(client, "svcowner")
    stranger = await auth_headers(client, _email("svcstranger"))

    response = await client.post(
        f"/businesses/{business_id}/services", json=_payload(), headers=stranger
    )

    assert response.status_code == 404
    owner_list = await client.get(
        f"/businesses/{business_id}/services",
        headers=await auth_headers(client, _email("peek")),
    )
    assert owner_list.status_code == 404  # still not visible to anyone else


async def test_cannot_create_a_service_in_a_deleted_business(client):
    headers, business_id = await _setup(client)
    await client.delete(f"/businesses/{business_id}", headers=headers)

    response = await client.post(
        f"/businesses/{business_id}/services", json=_payload(), headers=headers
    )

    assert response.status_code == 404


# --- list --------------------------------------------------------------------


async def test_list_shows_only_this_business_including_inactive(client):
    headers = await auth_headers(client, _email("lister"))
    business_a = await _business(client, headers, "Business A")
    business_b = await _business(client, headers, "Business B")
    first = await _create(client, headers, business_a, name="First")
    hidden = await _create(client, headers, business_a, name="Hidden")
    await _create(client, headers, business_b, name="Elsewhere")
    await client.patch(
        f"/businesses/{business_a}/services/{hidden['id']}",
        json={"is_active": False},
        headers=headers,
    )

    response = await client.get(f"/businesses/{business_a}/services", headers=headers)

    assert response.status_code == 200
    assert [s["id"] for s in response.json()] == [first["id"], hidden["id"]]


async def test_list_is_empty_for_a_new_business(client):
    headers, business_id = await _setup(client)

    response = await client.get(f"/businesses/{business_id}/services", headers=headers)

    assert response.status_code == 200
    assert response.json() == []


async def test_list_requires_authentication(client):
    _, business_id = await _setup(client)

    assert (await client.get(f"/businesses/{business_id}/services")).status_code == 401


# --- get ---------------------------------------------------------------------


async def test_get_service(client):
    headers, business_id = await _setup(client)
    created = await _create(client, headers, business_id)

    response = await client.get(
        f"/businesses/{business_id}/services/{created['id']}", headers=headers
    )

    assert response.status_code == 200
    assert response.json() == created


async def test_service_is_not_reachable_through_another_business(client):
    headers = await auth_headers(client, _email("crossbiz"))
    business_a = await _business(client, headers, "Business A")
    business_b = await _business(client, headers, "Business B")
    created = await _create(client, headers, business_a)
    path = f"/businesses/{business_b}/services/{created['id']}"

    assert (await client.get(path, headers=headers)).status_code == 404
    assert (
        await client.patch(path, json={"name": "X"}, headers=headers)
    ).status_code == 404
    assert (await client.delete(path, headers=headers)).status_code == 404
    # ...and it is untouched.
    still_there = await client.get(
        f"/businesses/{business_a}/services/{created['id']}", headers=headers
    )
    assert still_there.json() == created


async def test_cannot_touch_someone_elses_service(client):
    owner, business_id = await _setup(client, "ownsvc")
    stranger = await auth_headers(client, _email("strangersvc"))
    created = await _create(client, owner, business_id)
    path = f"/businesses/{business_id}/services/{created['id']}"

    assert (await client.get(path, headers=stranger)).status_code == 404
    assert (
        await client.patch(path, json={"name": "Stolen"}, headers=stranger)
    ).status_code == 404
    assert (await client.delete(path, headers=stranger)).status_code == 404
    assert (await client.get(path, headers=owner)).json() == created


async def test_get_unknown_and_malformed_service_ids(client):
    headers, business_id = await _setup(client)

    unknown = await client.get(
        f"/businesses/{business_id}/services/{uuid.uuid4()}", headers=headers
    )
    malformed = await client.get(
        f"/businesses/{business_id}/services/not-a-uuid", headers=headers
    )

    assert unknown.status_code == 404
    assert malformed.status_code == 422


# --- update ------------------------------------------------------------------


async def test_update_changes_only_the_fields_sent(client):
    headers, business_id = await _setup(client)
    created = await _create(client, headers, business_id)

    response = await client.patch(
        f"/businesses/{business_id}/services/{created['id']}",
        json={"price": "15.00", "duration": 45},
        headers=headers,
    )

    assert response.status_code == 200
    body = response.json()
    assert body["price"] == "15.00"
    assert body["duration"] == 45
    assert body["name"] == created["name"]
    assert body["description"] == created["description"]
    assert body["updated_at"] >= created["updated_at"]


async def test_update_can_clear_the_description(client):
    headers, business_id = await _setup(client)
    created = await _create(client, headers, business_id)

    response = await client.patch(
        f"/businesses/{business_id}/services/{created['id']}",
        json={"description": None},
        headers=headers,
    )

    assert response.status_code == 200
    assert response.json()["description"] is None


async def test_deactivate_and_reactivate(client):
    headers, business_id = await _setup(client)
    created = await _create(client, headers, business_id)
    path = f"/businesses/{business_id}/services/{created['id']}"

    off = await client.patch(path, json={"is_active": False}, headers=headers)
    on = await client.patch(path, json={"is_active": True}, headers=headers)

    assert off.json()["is_active"] is False
    assert on.json()["is_active"] is True


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"name": None},
        {"duration": None},
        {"price": None},
        {"is_active": None},
        {"name": ""},
        {"duration": 0},
        {"price": -5},
        {"business_id": str(uuid.uuid4())},
        {"id": str(uuid.uuid4())},
    ],
    ids=lambda p: ",".join(f"{k}={v!r}"[:30] for k, v in p.items()) or "empty-body",
)
async def test_update_rejects_invalid_input(client, payload):
    headers, business_id = await _setup(client)
    created = await _create(client, headers, business_id)
    path = f"/businesses/{business_id}/services/{created['id']}"

    response = await client.patch(path, json=payload, headers=headers)

    assert response.status_code == 422
    assert (await client.get(path, headers=headers)).json() == created


async def test_update_requires_authentication(client):
    headers, business_id = await _setup(client)
    created = await _create(client, headers, business_id)

    response = await client.patch(
        f"/businesses/{business_id}/services/{created['id']}", json={"name": "X"}
    )

    assert response.status_code == 401


# --- delete ------------------------------------------------------------------


async def test_delete_a_service_without_bookings(client):
    headers, business_id = await _setup(client)
    created = await _create(client, headers, business_id)
    path = f"/businesses/{business_id}/services/{created['id']}"

    response = await client.delete(path, headers=headers)

    assert response.status_code == 204
    assert (await client.get(path, headers=headers)).status_code == 404
    assert (await client.delete(path, headers=headers)).status_code == 404


async def test_cannot_delete_a_service_that_has_bookings(client, db_session):
    headers, business_id = await _setup(client)
    created = await _create(client, headers, business_id)
    path = f"/businesses/{business_id}/services/{created['id']}"
    service = await db_session.get(Service, uuid.UUID(created["id"]))
    db_session.add(make_booking(service, at(7, 10), at(7, 11)))
    await db_session.commit()

    response = await client.delete(path, headers=headers)

    assert response.status_code == 409
    assert "is_active" in response.json()["detail"]
    # Still there, and the owner can hide it instead.
    assert (await client.get(path, headers=headers)).status_code == 200
    hidden = await client.patch(path, json={"is_active": False}, headers=headers)
    assert hidden.status_code == 200
    assert hidden.json()["is_active"] is False


async def test_delete_requires_authentication(client):
    headers, business_id = await _setup(client)
    created = await _create(client, headers, business_id)

    response = await client.delete(
        f"/businesses/{business_id}/services/{created['id']}"
    )

    assert response.status_code == 401
