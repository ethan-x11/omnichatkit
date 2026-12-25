import json

import pytest

URL = "/api/sessions"


def create(api, key="key", **fields):
    return api.post(URL, headers={"Idempotency-Key": key}, json={
        "title": "First chat", "createdAtMs": 1000, "updatedAtMs": 1000, "pinned": False, "archived": False,
        "tags": [], "modelId": None, "modelParameters": {}, **fields})


def message(session, id, parent=None, role="user", text="Hi"):
    return {"id": id, "sessionId": session, "parentId": parent, "role": role, "createdAtMs": 1,
            "parts": [{"type": "text", "id": "text", "text": text, "isStreaming": False}]}


def append(api, id, *messages, **headers):
    return api.post(f"{URL}/{id}/messages", json={"messages": [*messages]}, headers=headers)


def test_saves_a_chat_until_it_is_deleted(api, saved):
    made = create(api, modelParameters={"temperature": 0.5, "stream": True}, tags=["work"])
    session = made.json()
    assert made.status_code == 201 and made.headers["etag"] == session["etag"]
    id = session["id"]
    first, reply = message(id, "a"), message(id, "b", "a", "assistant", "Olá 👋")
    assert append(api, id, first, reply, **{"If-Match": session["etag"]}).status_code == 200
    saved()
    found = api.get(f"{URL}/{id}")
    assert found.json()["messages"] == [first, reply] and found.json()["surfaces"] == []
    assert found.headers["etag"] == found.json()["session"]["etag"] != session["etag"]
    assert found.json()["session"]["modelParameters"] == {"temperature": 0.5, "stream": True}
    assert found.json()["session"]["updatedAtMs"] > 1000
    assert api.delete(f"{URL}/{id}").status_code == 204
    saved()
    assert api.get(f"{URL}/{id}").status_code == 404 and api.get(URL).json() == {"sessions": [], "nextCursor": None}


def test_repeated_requests_are_safe(api):
    id = create(api).json()["id"]
    assert create(api).json()["id"] == id and create(api, "other").json()["id"] != id
    append(api, id, message(id, "a"))
    append(api, id, message(id, "a", text="Again"), message(id, "b", "a"))
    assert [m["parts"][0]["text"] for m in api.get(f"{URL}/{id}").json()["messages"]] == ["Again", "Hi"]


def test_stale_changes_are_refused(api):
    session = create(api).json()
    id, old = session["id"], {"If-Match": session["etag"]}
    changed = api.patch(f"{URL}/{id}", json={"title": "Renamed", "pinned": True}, headers=old)
    assert (changed.json()["title"], changed.json()["pinned"], changed.json()["createdAtMs"]) == ("Renamed", True, 1000)
    for stale in (api.patch(f"{URL}/{id}", json={"title": "Lost"}, headers=old), append(api, id, message(id, "a"), **old),
                  api.delete(f"{URL}/{id}", headers=old)):
        assert stale.status_code == 412
    now = api.get(f"{URL}/{id}").json()
    assert now["session"]["title"] == "Renamed" and not now["messages"]
    assert api.delete(f"{URL}/{id}", headers={"If-Match": changed.headers["etag"]}).status_code == 204


def test_lists_pages_and_searches(api):
    for n in range(5):
        create(api, str(n), title=f"Chat {n}", updatedAtMs=1000 + n % 3, tags=["odd"] if n % 2 else [])
    create(api, "pin", title="ÄRGER 100%", pinned=True)
    create(api, "old", title="Chat old", archived=True)

    def titles(**query):
        return [s["title"] for s in api.get(URL, params=query).json()["sessions"]]
    everything = titles(limit=30)
    assert everything[:2] == ["ÄRGER 100%", "Chat 2"] and len(everything) == 6
    assert set(titles(tag="odd")) == {"Chat 1", "Chat 3"}
    pages, cursor = [], None
    while True:
        page = api.get(URL, params={"limit": 2, **({"cursor": cursor} if cursor else {})}).json()
        pages += [s["title"] for s in page["sessions"]]
        if not (cursor := page["nextCursor"]):
            break
        # The next page does not depend on this one.
        api.delete(f"{URL}/{page['sessions'][-1]['id']}")
    assert pages == everything
    assert titles(query="ärger 100%") == ["ÄRGER 100%"] and not titles(query="_") and not titles(query="' OR 1=1 --")
    assert titles(archived="true") == ["Chat old"]


def test_bad_requests(api):
    id = create(api).json()["id"]
    other = create(api, "other").json()["id"]
    assert api.post(URL, json={"title": "No key", "createdAtMs": 1, "updatedAtMs": 1}).status_code == 422
    for fields in ({"title": " "}, {"createdAtMs": -1}, {"tags": [1]}, {"modelParameters": {"a": {}}}):
        assert create(api, "bad", **fields).status_code == 422
    assert api.patch(f"{URL}/{id}", json={"title": None}).status_code == 422
    assert append(api, id, message(other, "a")).status_code == 422
    # Nothing is kept from a request that fails halfway.
    assert append(api, id, message(id, "a"), message(id, "b", "missing")).status_code == 422
    assert not api.get(f"{URL}/{id}").json()["messages"]
    for query in ({"limit": 0}, {"limit": 101}, {"cursor": "nonsense"}):
        assert api.get(URL, params=query).status_code == 422
    for status in (api.get(URL+"/none"), api.patch(URL+"/none", json={}), api.delete(URL+"/none"),
                   append(api, "none", message("none", "a"))):
        assert status.status_code == 404
    assert api.get(URL, headers={"Origin": "https://example.org"}).status_code == 403


def test_actions_change_saved_surfaces(api, saved):
    id = create(api).json()["id"]
    surface = {"surfaceId": "ui-1", "catalogId": "c", "sendDataModel": False, "dataModel": {},
               "componentsById": {"root": {"id": "root", "component": "Text", "text": "Before"}}}
    saved().save_surface(id, surface)
    saved().save_surface("temporary", {**surface, "surfaceId": "ui-2"})
    action = {"name": "buy", "context": {}, "surfaceId": "ui-1", "sourceComponentId": "x", "timestamp": "2025-01-01T12:00:00Z"}
    assert api.post("/api/a2ui/action", json={"envelope": {"version": "1.0", "action": action}}).status_code == 200
    stored, = api.get(f"{URL}/{id}").json()["surfaces"]
    assert "buy" in stored["componentsById"]["root"]["text"]
    assert saved().surface("ui-2") is None
    api.delete(f"{URL}/{id}")
    assert saved().surface("ui-1") is None


def test_locked_file_asks_for_a_retry(api, monkeypatch):
    import sqlite3
    from app.routes import sessions
    from app.services.session_service import SessionStore
    store = sessions.store()
    session = create(api).json()
    real = sqlite3.connect
    monkeypatch.setattr("app.services.session_service.sqlite3.connect", lambda path, **o: real(path, **{**o, "timeout": .05}))
    blocker = real(store.path, isolation_level=None)
    try:
        blocker.execute("BEGIN IMMEDIATE")
        assert api.patch(f"{URL}/{session['id']}", json={"title": "Busy"}).status_code == 503
    finally:
        blocker.close()
    assert api.patch(f"{URL}/{session['id']}", json={"title": "Free"}).status_code == 200
