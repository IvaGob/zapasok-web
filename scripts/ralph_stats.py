"""Feature-local execution statistics. All durations use the monotonic clock."""
import sqlite3
import time
from contextlib import closing
from datetime import datetime, timezone

from ralph_config import safe_path
from ralph_outcomes import events
from ralph_state import Stop

SCHEMA_VERSION = 1
TOKEN_FIELDS = ('input_tokens', 'cached_input_tokens', 'output_tokens', 'reasoning_output_tokens', 'total_tokens')
ROLE_FIELDS = {'implement': 'developer', 'review': 'reviewer'}
PHASE_FIELDS = {'implement': 'developer', 'verify': 'verification', 'review': 'reviewer'}
DDL = (
    """CREATE TABLE IF NOT EXISTS attempts (
        feature TEXT NOT NULL, run_id TEXT NOT NULL, task TEXT NOT NULL, attempt INTEGER NOT NULL,
        started_utc TEXT NOT NULL, phase TEXT NOT NULL, phase_utc TEXT NOT NULL, ended_utc TEXT,
        developer_utc TEXT, verification_utc TEXT, reviewer_utc TEXT,
        developer REAL, verification REAL, reviewer REAL, active REAL, retry_delay REAL NOT NULL DEFAULT 0,
        retry INTEGER NOT NULL CHECK (retry IN (0, 1)), outcome TEXT NOT NULL DEFAULT 'IN_PROGRESS', git_commit TEXT,
        PRIMARY KEY (feature, run_id, task, attempt)
    )""",
    """CREATE TABLE IF NOT EXISTS tokens (
        feature TEXT NOT NULL, run_id TEXT NOT NULL, task TEXT NOT NULL, attempt INTEGER NOT NULL,
        role TEXT NOT NULL, field TEXT NOT NULL, value INTEGER NOT NULL,
        PRIMARY KEY (feature, run_id, task, attempt, role, field)
    )""",
    """CREATE TABLE IF NOT EXISTS human_stops (
        feature TEXT NOT NULL, run_id TEXT NOT NULL, task TEXT NOT NULL, checkpoint TEXT NOT NULL,
        attempt INTEGER, stopped_utc TEXT NOT NULL,
        PRIMARY KEY (feature, run_id, task, checkpoint)
    )""",
)


RECOVERY_DDL = """CREATE TABLE IF NOT EXISTS recoveries (
    feature TEXT NOT NULL, run_id TEXT NOT NULL, task TEXT NOT NULL, attempt INTEGER NOT NULL,
    kind TEXT NOT NULL, reason TEXT NOT NULL, fingerprint TEXT NOT NULL, outcome TEXT NOT NULL,
    elapsed REAL NOT NULL, recorded_utc TEXT NOT NULL,
    PRIMARY KEY (feature, run_id, task, attempt, kind, reason)
)"""


def utc():
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds')


def reported_usage(path):
    if not path or not path.is_file() or path.is_symlink():
        return {}
    usage = {}
    for event in events(path):
        fields = event.get('usage')
        if event.get('type') != 'turn.completed' or not isinstance(fields, dict):
            continue
        usage = {field: fields[field] for field in TOKEN_FIELDS
                 if type(fields.get(field)) is int and 0 <= fields[field] <= 2**63 - 1}
    return usage


class Statistics:
    def __init__(self, root, feature):
        self.root = root
        self.feature = feature

    @property
    def path(self):
        return safe_path(self.root, f'.sdd/logs/{self.feature}/statistics.sqlite3')

    def write(self, *statements):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute('BEGIN IMMEDIATE')
            version = db.execute('PRAGMA user_version').fetchone()[0]
            if version == 0:
                for statement in DDL:
                    db.execute(statement)
                db.execute(f'PRAGMA user_version = {SCHEMA_VERSION}')
            elif version != SCHEMA_VERSION:
                raise Stop(f'Unsupported statistics schema version {version}: {self.path}')
            for query, params in statements:
                db.execute(query, params)

    def recovery(self, run_id, task, attempt, kind, reason, fingerprint, outcome, elapsed):
        self.write((RECOVERY_DDL, ()),
                   ('INSERT OR REPLACE INTO recoveries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    (self.feature, run_id, task, attempt, kind, reason, fingerprint, outcome, elapsed, utc())))

    def stop(self, run_id, task, checkpoint, attempt=None):
        self.write(('INSERT OR IGNORE INTO human_stops VALUES (?, ?, ?, ?, ?, ?)',
                    (self.feature, run_id, task, checkpoint, attempt, utc())))

    def complete(self, run_id, task, attempt, commit, active=None, *, resumed_time=0):
        self.write(("""UPDATE attempts SET phase='complete', phase_utc=?, ended_utc=?, outcome='COMPLETED',
                        git_commit=?, active=COALESCE(?, active, 0) + ?
                       WHERE feature=? AND run_id=? AND task=? AND attempt=? AND git_commit IS NULL""",
                    (utc(), utc(), commit, active, resumed_time, self.feature, run_id, task, attempt)))

    def report(self, completed, total):
        print(f'Completed tasks: {completed}/{total}')
        if not self.path.exists():
            print('No historical execution statistics are available.')
            return
        with closing(sqlite3.connect(self.path.as_uri() + '?mode=ro', uri=True)) as db:
            db.row_factory = sqlite3.Row
            if db.execute('PRAGMA user_version').fetchone()[0] != SCHEMA_VERSION:
                raise Stop(f'Unsupported statistics schema: {self.path}')
            db.execute('BEGIN')
            attempts = db.execute('SELECT * FROM attempts WHERE feature=? ORDER BY started_utc, attempt',
                                  (self.feature,)).fetchall()
            stops = db.execute('SELECT COUNT(*) FROM human_stops WHERE feature=?', (self.feature,)).fetchone()[0]
            usage = db.execute('SELECT * FROM tokens WHERE feature=?', (self.feature,)).fetchall()
            recovery = db.execute('SELECT * FROM recoveries WHERE feature=? ORDER BY recorded_utc',
                                  (self.feature,)).fetchall() if db.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='recoveries'").fetchone() else []
        if recovery:
            print(f'Recovery Agent invocations: {sum(row["kind"] == "agent" for row in recovery)}')
            print(f'Additional measured execution time: {sum(row["elapsed"] for row in recovery):.3f}s')
            for row in recovery:
                print(f'{row["task"]} attempt {row["attempt"]} {row["kind"]} {row["reason"]} '
                      f'{row["fingerprint"] or "-"} {row["outcome"]} {row["elapsed"]:.3f}s')
            for field in TOKEN_FIELDS:
                values = [row['value'] for row in usage if row['role'] == 'recovery' and row['field'] == field]
                if values:
                    print(f'Recovery tokens {field}: {sum(values)}')
        print(f'Total attempts: {len(attempts)} | Retries: {sum(row["retry"] for row in attempts)} | Human stops: {stops}')
        outcomes, task_times, completions = {}, {}, set()
        for row in attempts:
            status = 'UNFINISHED' if row['outcome'] == 'IN_PROGRESS' else row['outcome']
            outcomes[status] = outcomes.get(status, 0) + 1
            key = row['task'], row['run_id']
            task_times[key] = task_times.get(key, 0) + measured(row)
            if status == 'COMPLETED':
                completions.add(key)
            phases = ' '.join(f'{field}={row[field]:.3f}s' for field in PHASE_FIELDS.values()
                              if row[field] is not None)
            print(f'{row["task"]} {row["run_id"]} attempt {row["attempt"]} {row["started_utc"]} '
                  f'{status} phase={row["phase"]} active={measured(row):.3f}s '
                  f'retry={row["retry"]} commit={row["git_commit"] or "-"} {phases}'.rstrip())
        print(f'Total active execution time: {sum(task_times.values()):.3f}s (measured)')
        average = (f'{sum(task_times[key] for key in completions) / len(completions):.3f}s'
                   if completions else 'unavailable')
        print(f'Average completed task duration: {average}')
        for field in PHASE_FIELDS.values():
            print(f'{field.title()} time: {sum(row[field] or 0 for row in attempts):.3f}s')
        print('Outcomes: ' + (', '.join(f'{status}={count}' for status, count in sorted(outcomes.items())) or 'none'))
        for role in ROLE_FIELDS.values():
            rows = [row for row in usage if row['role'] == role]
            reported = {(row['run_id'], row['task'], row['attempt']) for row in rows}
            sessions = sum(row[f'{role}_utc'] is not None for row in attempts)
            totals = {field: sum(row['value'] for row in rows if row['field'] == field)
                      for field in TOKEN_FIELDS if any(row['field'] == field for row in rows)}
            print(f'{role.title()} token reporting coverage: {len(reported)}/{sessions} sessions')
            print(f'{role.title()} tokens: ' + (', '.join(f'{k}={v}' for k, v in totals.items()) or 'unavailable'))


def measured(row):
    if row['active'] is not None:
        return row['active']
    return sum(row[field] or 0 for field in PHASE_FIELDS.values()) + row['retry_delay']


class Attempt:
    def __init__(self, stats, run_id, task, attempt, phase, retry):
        self.stats = stats
        self.started = time.monotonic()
        self.key = (stats.feature, run_id, task, attempt)
        now = utc()
        stats.write(('''INSERT INTO attempts (feature, run_id, task, attempt, started_utc, phase, phase_utc, retry)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)''', (*self.key, now, phase, now, int(retry))))

    def phase(self, name):
        self.update('phase=?, phase_utc=?', name, utc())

    def update(self, columns, *values):
        self.stats.write((f'UPDATE attempts SET {columns} WHERE feature=? AND run_id=? AND task=? AND attempt=?',
                          (*values, *self.key)))

    def measure(self, phase, function, *args, usage_log=None, **kwargs):
        field = PHASE_FIELDS[phase]
        now = utc()
        self.update(f'phase=?, phase_utc=?, {field}_utc=?', phase, now, now)
        start = time.monotonic()
        try:
            return function(*args, **kwargs)
        finally:
            self.update(f'{field}=?', time.monotonic() - start)
            usage = reported_usage(usage_log)
            if usage:
                self.stats.write(*[('INSERT INTO tokens VALUES (?, ?, ?, ?, ?, ?, ?)',
                                    (*self.key, field, name, value)) for name, value in usage.items()])

    def recover(self, function, *args, usage_log, **kwargs):
        self.phase('recovery')
        try:
            return function(*args, **kwargs)
        finally:
            usage = reported_usage(usage_log)
            if usage:
                self.stats.write(*[('INSERT INTO tokens VALUES (?, ?, ?, ?, ?, ?, ?)',
                                    (*self.key, 'recovery', name, value)) for name, value in usage.items()])

    def finish(self, outcome):
        self.update('outcome=?, ended_utc=?, active=?', outcome, utc(), self.elapsed())

    def elapsed(self):
        return time.monotonic() - self.started

    def pause(self, delay):
        self.phase('backoff')
        start = time.monotonic()
        try:
            time.sleep(delay)
        finally:
            self.update('retry_delay=?, active=?', time.monotonic() - start, self.elapsed())
