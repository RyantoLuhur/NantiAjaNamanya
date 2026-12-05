import os
import tempfile
from pathlib import Path

_TMP_DIR = Path(tempfile.mkdtemp(prefix="careerradar-test-"))
os.environ["CAREERRADAR_DATABASE_URL"] = f"sqlite:///{(_TMP_DIR / 'test.db').as_posix()}"
os.environ["CAREERRADAR_RUNTIME_DATA_DIR"] = str(_TMP_DIR / "runtime")
os.environ["CAREERRADAR_PIPELINE_STAGE_DELAY"] = "0"
os.environ["CAREERRADAR_ALLOW_DEMO_FIXTURE"] = "true"
os.environ["CAREERRADAR_SERPAPI_API_KEY"] = ""

os.environ["CAREERRADAR_AUTH_ENABLED"] = "false"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client() -> TestClient:
    with TestClient(app) as test_client:
        yield test_client
