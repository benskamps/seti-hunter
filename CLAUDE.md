# SETI Hunter

Searches public Breakthrough Listen telescope data for odd radio signals, and holds the source of
the public page at brokenbranch.dev/listen/. Python, CPU only. **This repository is public.**

## Run and test

```bash
V=~/.local/share/seti-hunter/venv      # outside the repo; scripts/daily_export.sh expects it here
uv venv --python 3.12 $V && uv pip install --python $V -r requirements.txt
$V/bin/python -m pytest -q             # about a minute, no network
$V/bin/python scripts/serve_listen.py --site ../brokenbranchdevwebsite   # the page, at :8765/listen/
```

Without the private pilot file, the three tests in `tests/test_no_survivor_strings.py` fail on
purpose: a guard that can't see what it guards proves nothing. Set `LISTEN_PILOT` to that file if
you have it. Otherwise report the three failures; don't skip or weaken them.

There is no CI, so these runs are the only check.

## Where things are

- `run_survey.py` downloads, scores and purges. `weirdness_engine.py` scores one ON/OFF pair and
  `cadence_check.py` tests a candidate across every scan. `targets_catalog.py` lists the targets.
- `survey/` keeps data paths and builds the public snapshot and figures. `site/listen/` is the page.
- `docs/superpowers/specs/` and `plans/` hold the approved survey design. Read the spec before
  changing verdicts, thresholds or what is published.

## Be careful

- **Never reveal a survivor.** A signal still under review shows only as a count: no star,
  frequency, date or figure in code, commits, pull requests or logs. `data/private/` stays out of git.
- **`main` is close to live.** The website copies `site/listen/` from `main` every day.
- **`run_survey.py` and `stage2_fine_grinder.py` download large files**, some over 16 GB. Data goes
  to `SETI_STAGING`, outside the repo (`survey/paths.py`). Don't start a run unless asked.
- **Don't soften a verdict to get a result.** If a control fails or a scan wasn't measured, the
  answer is "not tested", not "passes". Signals are "eliminated", never "killed".
- `scripts/daily_export.sh` pushes to `main`. Use `--dry-run`. Its timer is off until Ben turns it on.
