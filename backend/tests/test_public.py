import uuid

from tests.factories import auth_headers


def _email(label: str) -> str:
    return f"{label}-{uuid.uuid4().hex[:8]}@example.com"


async def _business(client, headers, name=None, **extra) -> dict:
    name = name or f"Public {uuid.uuid4().hex[:8]}"
    response = await client.post(
        "/businesses", json={"name": name, **extra}, headers=headers
    )
    assert response.status_code == 201
    return response.json()


async def _service(client, headers, business_id, name="Haircut", **extra) -> dict:
    response = await client.post(
        f"/businesses/{business_id}/services",
        json={"name": name, "duration": 30, "price": "10.00", **extra},
        headers=headers,
    )
    assert response.status_code == 201
    return response.json()


async def test_public_page_needs_no_login_and_lists_active_services(client):
    headers = await auth_headers(client, _email("pub"))
    business = await _business(client, headers, timezone="Asia/Kathmandu")
    haircut = await _service(client, headers, business["id"], "Haircut")
    shave = await _service(
        client, headers, business["id"], "Shave", description="Hot towel"
    )

    response = await client.get(f"/public/businesses/{business['slug']}")

    assert response.status_code == 200
    body = response.json()
    assert body["name"] == business["name"]
    assert body["slug"] == business["slug"]
    assert body["timezone"] == "Asia/Kathmandu"
    assert [s["id"] for s in body["services"]] == [haircut["id"], shave["id"]]
    assert body["services"][1] == {
        "id": shave["id"],
        "name": "Shave",
        "description": "Hot towel",
        "duration": 30,
        "price": "10.00",
    }


async def test_public_page_exposes_nothing_private(client):
    headers = await auth_headers(client, _email("private"))
    business = await _business(client, headers)
    await _service(client, headers, business["id"])

    body = (await client.get(f"/public/businesses/{business['slug']}")).json()

    assert set(body) == {"name", "slug", "timezone", "services"}
    assert set(body["services"][0]) == {
        "id",
        "name",
        "description",
        "duration",
        "price",
    }


async def test_public_page_hides_inactive_services(client):
    headers = await auth_headers(client, _email("inactive"))
    business = await _business(client, headers)
    visible = await _service(client, headers, business["id"], "Visible")
    hidden = await _service(client, headers, business["id"], "Hidden")
    await client.patch(
        f"/businesses/{business['id']}/services/{hidden['id']}",
        json={"is_active": False},
        headers=headers,
    )

    body = (await client.get(f"/public/businesses/{business['slug']}")).json()

    assert [s["id"] for s in body["services"]] == [visible["id"]]


async def test_public_page_of_a_business_without_services(client):
    headers = await auth_headers(client, _email("noservices"))
    business = await _business(client, headers)

    response = await client.get(f"/public/businesses/{business['slug']}")

    assert response.status_code == 200
    assert response.json()["services"] == []


async def test_public_page_does_not_mix_services_of_other_businesses(client):
    headers = await auth_headers(client, _email("mix"))
    first = await _business(client, headers)
    second = await _business(client, headers)
    mine = await _service(client, headers, first["id"], "Mine")
    await _service(client, headers, second["id"], "Theirs")

    body = (await client.get(f"/public/businesses/{first['slug']}")).json()

    assert [s["id"] for s in body["services"]] == [mine["id"]]


async def test_public_page_unknown_slug_is_404(client):
    response = await client.get("/public/businesses/this-does-not-exist")

    assert response.status_code == 404


async def test_public_page_of_a_deleted_business_is_404(client):
    headers = await auth_headers(client, _email("gone"))
    business = await _business(client, headers)
    await _service(client, headers, business["id"])
    await client.delete(f"/businesses/{business['id']}", headers=headers)

    response = await client.get(f"/public/businesses/{business['slug']}")

    assert response.status_code == 404
