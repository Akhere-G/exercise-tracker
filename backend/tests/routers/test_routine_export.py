from sqlalchemy import select

from app.models import RoutineItem
from tests.helpers import (
    DURATION_DISTANCE_EXERCISE_ID,
    DURATION_EXERCISE_ID,
    REPS_EXERCISE_ID,
    REPS_WEIGHT_EXERCISE_ID,
    item_payload,
    routine_payload,
)

HEADER = (
    "Routine Name,Day,Start Time (UTC),Order,Exercise Name,Metrics,Target,"
    "Sets,Reps,Weight (kg),Duration (s),Distance (m),Rest (s),Superset Group"
)


def _create_routine(client, headers, **overrides):
    response = client.post(
        "/api/routines", json=routine_payload(**overrides), headers=headers
    )
    assert response.status_code == 201, response.text
    return response.json()


def _export(client, headers, query=""):
    response = client.get(f"/api/export/routines.csv{query}", headers=headers)
    assert response.status_code == 200, response.text
    return response


def _rows(response):
    lines = response.text.strip().split("\n")
    assert lines[0] == HEADER
    return [line.split(",") for line in lines[1:]]


def test_each_metrics_type_exports_only_its_own_targets(client, auth_headers):
    _create_routine(
        client,
        auth_headers,
        name="Mixed",
        day=0,
        startTime="06:30:00Z",
        routineItems=[
            item_payload(
                exerciseId=REPS_WEIGHT_EXERCISE_ID,
                targetSets=3,
                targetReps=10,
                targetWeight=60,
                restSecs=90,
                supersetGroup=1,
                order=0,
            ),
            item_payload(
                exerciseId=REPS_EXERCISE_ID, targetSets=2, targetReps=15, order=1
            ),
            item_payload(
                exerciseId=DURATION_EXERCISE_ID,
                targetSets=3,
                targetReps=None,
                targetDurationSecs=45,
                order=2,
            ),
            item_payload(
                exerciseId=DURATION_DISTANCE_EXERCISE_ID,
                targetSets=1,
                targetReps=None,
                targetDurationSecs=720,
                targetDistanceMeters=2000,
                order=3,
            ),
        ],
    )

    rows = _rows(_export(client, auth_headers))

    assert [row[:4] for row in rows] == [
        ["Mixed", "Monday", "06:30", str(n)] for n in range(4)
    ]
    weighted, bodyweight, timed, distance = rows
    assert weighted[5:] == [
        "reps+weight",
        "3 x 10 @ 60 kg",
        "3",
        "10",
        "60.0",
        "",
        "",
        "90",
        "1",
    ]
    assert bodyweight[5:] == ["reps", "2 x 15", "2", "15", "", "", "", "", ""]
    assert timed[5:] == ["duration", "3 x 00:45", "3", "", "", "45", "", "", ""]
    assert distance[5:] == [
        "duration+distance",
        "2 km in 12:00",
        "1",
        "",
        "",
        "720",
        "2000.0",
        "",
        "",
    ]


def test_targets_that_do_not_fit_the_exercise_are_left_blank(client, auth_headers, db):
    routine = _create_routine(client, auth_headers)
    item = db.execute(
        select(RoutineItem).where(RoutineItem.routine_id == routine["id"])
    ).scalar_one()
    item.target_duration_secs = 30  # stale value on a reps+weight exercise
    db.commit()

    (row,) = _rows(_export(client, auth_headers))

    assert row[6] == "3 x 5"
    assert row[10] == ""


def test_a_routine_with_no_exercises_still_gets_a_row(client, auth_headers):
    _create_routine(client, auth_headers, name="Rest day", day=6, routineItems=[])

    (row,) = _rows(_export(client, auth_headers))

    assert row[:3] == ["Rest day", "Sunday", ""]
    assert set(row[3:]) == {""}


def test_routines_are_ordered_by_day_then_name_then_exercise_order(
    client, auth_headers
):
    _create_routine(client, auth_headers, name="Pull", day=2)
    _create_routine(client, auth_headers, name="Push", day=0)
    _create_routine(client, auth_headers, name="Legs", day=0)

    rows = _rows(_export(client, auth_headers))

    assert [row[0] for row in rows] == ["Legs", "Push", "Pull"]


def test_one_routine_can_be_exported_on_its_own(client, auth_headers):
    wanted = _create_routine(client, auth_headers, name="Día de pierna!")
    _create_routine(client, auth_headers, name="Other")

    response = _export(client, auth_headers, f"?routineId={wanted['id']}")

    assert [row[0] for row in _rows(response)] == ["Día de pierna!"]
    assert "gains-dia-de-pierna.csv" in response.headers["content-disposition"]


def test_exporting_someone_elses_or_a_missing_routine_is_a_404(
    client, auth_headers, other_headers
):
    routine = _create_routine(client, auth_headers)

    for headers, routine_id in ((other_headers, routine["id"]), (auth_headers, 999999)):
        response = client.get(
            f"/api/export/routines.csv?routineId={routine_id}", headers=headers
        )
        assert response.status_code == 404


def test_routine_export_only_includes_the_users_own_routines(
    client, auth_headers, other_headers
):
    _create_routine(client, auth_headers)

    assert _rows(_export(client, other_headers)) == []


def test_routine_names_can_not_become_spreadsheet_formulas(client, auth_headers):
    _create_routine(client, auth_headers, name='=HYPERLINK("http://evil")')

    assert "'=HYPERLINK" in _export(client, auth_headers).text


def test_routine_export_requires_authentication(client):
    assert client.get("/api/export/routines.csv").status_code == 401


def test_a_routine_name_with_no_letters_or_digits_still_gets_a_filename(
    client, auth_headers
):
    routine = _create_routine(client, auth_headers, name="💪")

    response = _export(client, auth_headers, f"?routineId={routine['id']}")

    assert 'filename="gains-routine.csv"' in response.headers["content-disposition"]
