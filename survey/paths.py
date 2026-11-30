"""Where the survey keeps its data, outside the repo.

Raw downloads, results, figures, the run's state (sqlite, gist id) and the venv
all live under one staging root, never in the checkout:

- ``SETI_STAGING`` if set (any OS);
- else ``E:\\seti_staging`` on Windows (where the survey first ran);
- else ``$XDG_DATA_HOME/seti-hunter`` (default ``~/.local/share/seti-hunter``).

Layout under the root: ``raw/``, ``results/`` (``figures/``, ``plots/``),
``state/`` (``survey.sqlite``, ``gist_id.txt``, ``regression.sqlite``),
``regression/``, ``venv/``.
"""
from __future__ import annotations

import os
from pathlib import Path


def staging_root() -> Path:
    env = os.environ.get("SETI_STAGING")
    if env:
        return Path(env).expanduser()
    if os.name == "nt":
        return Path(r"E:\seti_staging")
    xdg = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    return Path(xdg) / "seti-hunter"


STAGING = staging_root()
RAW_DIR = STAGING / "raw"
RESULTS_DIR = STAGING / "results"
STATE_DIR = STAGING / "state"
REGRESSION_DIR = STAGING / "regression"
