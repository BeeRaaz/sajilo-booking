import datetime
import uuid

from sqlalchemy import select, text

from app.core.security import create_refresh_token, decode_token
from app.models import RefreshToken
from app.tasks.purge_refresh_tokens import purge_expired_refresh_tokens

PASSWORD = "hygiene-password@123"


async def _signup(client, email: str) -> dict:
    response = await client.post(
        "/auth/signup",
        json={
            "first_name": "Test",
            "last_name": "User",
            "email": email,
            "password": PASSWORD,
        },
    )
    assert response.status_code == 201
    return response.json()


async def _login(client, email: str) -> dict:
    response = await client.post(
        "/auth/login", json={"email": email, "password": PASSWORD}
    )
    assert response.status_code == 200
    return response.json()


async def _refresh(client, refresh_token: str):
    return await client.post("/auth/refresh", json={"refresh_token": refresh_token})


def _bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


async def _revoked_flags(db_session, user_id: str) -> list[bool]:
    result = await db_session.execute(
        select(RefreshToken.revoked)
        .where(RefreshToken.user_id == uuid.UUID(user_id))
        .execution_options(populate_existing=True)
    )
    return list(result.scalars())


# --- index -------------------------------------------------------------------


async def test_refresh_tokens_user_id_is_indexed(db_session):
    result = await db_session.execute(
        text("SELECT indexname FROM pg_indexes WHERE tablename = 'refresh_tokens'")
    )

    assert "ix_refresh_tokens_user_id" in set(result.scalars())


# --- reuse detection ---------------------------------------------------------


async def test_reusing_a_rotated_refresh_token_revokes_all_user_tokens(
    client, db_session
):
    user = await _signup(client, "reuse@example.com")
    first = await _login(client, "reuse@example.com")

    # Legitimate rotation: the first token is replaced by a newer one.
    rotated = await _refresh(client, first["refresh_token"])
    assert rotated.status_code == 200
    newest = rotated.json()["refresh_token"]

    # Someone replays the old (now revoked) token.
    replay = await _refresh(client, first["refresh_token"])
    assert replay.status_code == 401

    # Every token of the user is now dead, including the newest one.
    assert await _revoked_flags(db_session, user["id"]) == [True, True]
    assert (await _refresh(client, newest)).status_code == 401


async def test_reuse_detection_does_not_touch_other_users(client, db_session):
    attacker_victim = await _signup(client, "reusevictim@example.com")
    bystander = await _signup(client, "reusebystander@example.com")

    victim_tokens = await _login(client, "reusevictim@example.com")
    bystander_tokens = await _login(client, "reusebystander@example.com")

    await _refresh(client, victim_tokens["refresh_token"])  # rotate
    await _refresh(client, victim_tokens["refresh_token"])  # replay -> revoke all

    assert all(await _revoked_flags(db_session, attacker_victim["id"]))
    assert not any(await _revoked_flags(db_session, bystander["id"]))
    assert (
        await _refresh(client, bystander_tokens["refresh_token"])
    ).status_code == 200


async def test_unknown_refresh_token_does_not_revoke_the_users_sessions(client):
    user = await _signup(client, "unknownjti@example.com")
    real = await _login(client, "unknownjti@example.com")

    # Correctly signed and not expired, but never stored in the database.
    unknown = create_refresh_token(user_id=uuid.UUID(user["id"]))
    assert (await _refresh(client, unknown.token)).status_code == 401

    # Unknown is not the same as reused: the real session is untouched.
    assert (await _refresh(client, real["refresh_token"])).status_code == 200


async def test_logged_out_token_used_for_refresh_returns_401(client):
    await _signup(client, "logoutreplay@example.com")
    tokens = await _login(client, "logoutreplay@example.com")

    await client.post("/auth/logout", json={"refresh_token": tokens["refresh_token"]})

    assert (await _refresh(client, tokens["refresh_token"])).status_code == 401


# --- logout-all --------------------------------------------------------------


async def test_logout_all_revokes_every_session_of_the_user(client, db_session):
    user = await _signup(client, "logoutall@example.com")
    phone = await _login(client, "logoutall@example.com")
    laptop = await _login(client, "logoutall@example.com")

    response = await client.post(
        "/auth/logout-all", headers=_bearer(phone["access_token"])
    )

    assert response.status_code == 204
    assert all(await _revoked_flags(db_session, user["id"]))
    assert (await _refresh(client, phone["refresh_token"])).status_code == 401
    assert (await _refresh(client, laptop["refresh_token"])).status_code == 401


async def test_logout_all_does_not_affect_other_users(client):
    await _signup(client, "logoutallme@example.com")
    await _signup(client, "logoutallother@example.com")
    mine = await _login(client, "logoutallme@example.com")
    other = await _login(client, "logoutallother@example.com")

    response = await client.post(
        "/auth/logout-all", headers=_bearer(mine["access_token"])
    )

    assert response.status_code == 204
    assert (await _refresh(client, other["refresh_token"])).status_code == 200


async def test_logout_all_can_be_called_twice(client):
    await _signup(client, "logoutalltwice@example.com")
    tokens = await _login(client, "logoutalltwice@example.com")
    headers = _bearer(tokens["access_token"])

    assert (await client.post("/auth/logout-all", headers=headers)).status_code == 204
    # The access token is still valid (it is not revoked), so this works again.
    assert (await client.post("/auth/logout-all", headers=headers)).status_code == 204


async def test_logout_all_requires_authentication(client):
    assert (await client.post("/auth/logout-all")).status_code == 401


async def test_logout_all_rejects_a_refresh_token_as_credentials(client):
    await _signup(client, "logoutallwrongtype@example.com")
    tokens = await _login(client, "logoutallwrongtype@example.com")

    response = await client.post(
        "/auth/logout-all", headers=_bearer(tokens["refresh_token"])
    )

    assert response.status_code == 401


# --- purge expired tokens ----------------------------------------------------


async def test_purge_deletes_only_expired_refresh_tokens(client, db_session):
    user = await _signup(client, "purge@example.com")
    user_id = uuid.UUID(user["id"])
    now = datetime.datetime.now(datetime.UTC)

    def row(jti: str, expires_in: datetime.timedelta, revoked: bool) -> RefreshToken:
        return RefreshToken(
            user_id=user_id, jti=jti, expires_at=now + expires_in, revoked=revoked
        )

    db_session.add_all(
        [
            row("purge-expired", datetime.timedelta(days=-1), revoked=False),
            row("purge-expired-revoked", datetime.timedelta(days=-2), revoked=True),
            row("purge-active", datetime.timedelta(days=1), revoked=False),
            # Revoked but not yet expired: must survive, it powers reuse detection.
            row("purge-revoked-active", datetime.timedelta(days=1), revoked=True),
        ]
    )
    await db_session.commit()

    deleted = await purge_expired_refresh_tokens()

    assert deleted >= 2
    result = await db_session.execute(
        select(RefreshToken.jti)
        .where(RefreshToken.user_id == user_id)
        .execution_options(populate_existing=True)
    )
    assert set(result.scalars()) == {"purge-active", "purge-revoked-active"}


async def test_purge_leaves_freshly_issued_tokens_alone(client, db_session):
    user = await _signup(client, "purgefresh@example.com")
    tokens = await _login(client, "purgefresh@example.com")
    jti = decode_token(tokens["refresh_token"])["jti"]

    await purge_expired_refresh_tokens()

    result = await db_session.execute(
        select(RefreshToken.jti)
        .where(RefreshToken.user_id == uuid.UUID(user["id"]))
        .execution_options(populate_existing=True)
    )
    assert jti in set(result.scalars())
