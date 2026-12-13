"""Codex terminal evidence and controller outcome codes."""
import json
import re
from enum import Enum

from ralph_state import Stop


class Outcome(str, Enum):
    USAGE_LIMIT = 'USAGE_LIMIT'
    RATE_LIMIT = 'RATE_LIMIT'
    AUTH_ERROR = 'AUTH_ERROR'
    NETWORK_ERROR = 'NETWORK_ERROR'
    CLI_ERROR = 'CLI_ERROR'
    IMPLEMENTATION_FAILED = 'IMPLEMENTATION_FAILED'
    VERIFICATION_INFRASTRUCTURE = 'VERIFICATION_INFRASTRUCTURE'
    VALIDATION_FAILED = 'VALIDATION_FAILED'
    REVIEW_FAILED = 'REVIEW_FAILED'
    NEEDS_APPROVAL = 'NEEDS_APPROVAL'
    BLOCKED = 'BLOCKED'
    UNKNOWN_ERROR = 'UNKNOWN_ERROR'
    INVALID_OUTPUT = 'INVALID_OUTPUT'
    INTERRUPTED = 'INTERRUPTED'
    TIMEOUT = 'TIMEOUT'


class Failure(Stop):
    def __init__(self, outcome, detail, *, retryable=False, retry_after=None):
        super().__init__(f'{outcome.value}: {detail}')
        self.outcome = outcome
        self.detail = detail
        self.retryable = retryable
        self.retry_after = retry_after


TRANSIENT = {Outcome.RATE_LIMIT, Outcome.NETWORK_ERROR}


def events(path):
    with path.open(errors='replace') as log:
        for line in log:
            try:
                data = json.loads(line)
            except ValueError:
                continue
            if isinstance(data, dict):
                yield data


def terminal(stdout, stderr, exit_code, timed_out=False):
    failure = None
    for event in events(stdout):
        if event.get('type') == 'turn.failed':
            failure = event.get('error')
        elif event.get('type') in ('turn.started', 'turn.completed'):
            failure = None

    outcome = Outcome.UNKNOWN_ERROR
    retry_after = None
    if isinstance(failure, dict):
        message = failure.get('message')
        source = message.strip().lower() if isinstance(message, str) else ''
        code = failure.get('code') or failure.get('type')
        body = re.match(r'^unexpected status (?:401 unauthorized|429 too many requests):\s*(?=\{)', source)
        if body:
            try:
                payload = json.JSONDecoder().raw_decode(source[body.end():])[0].get('error')
                if isinstance(payload, dict):
                    code = payload.get('code') or payload.get('type') or code
            except ValueError:
                pass
        if code in ('usage_limit_reached', 'insufficient_quota', 'usage_limit_exceeded') or re.match(
                r"^(?:you've hit your usage limit\b|usage limit reached\b|insufficient_quota\b)", source):
            outcome = Outcome.USAGE_LIMIT
        elif code in ('invalid_api_key', 'authentication_error', 'token_expired') or re.match(
                r'^(?:unexpected status 401 unauthorized\b|your access token could not be refreshed because (?:you have since logged out|your refresh token)\b)', source):
            outcome = Outcome.AUTH_ERROR
        elif code == 'rate_limit_exceeded' or re.match(
                r'^(?:rate limit (?:reached|exceeded)\b|unexpected status 429 too many requests\b)', source):
            outcome = Outcome.RATE_LIMIT
        elif code in ('connection_reset', 'dns_error', 'connection_refused') or re.match(
                r'^(?:stream disconnected before completion: )?(?:connection (?:reset|refused)\b|'
                r'(?:temporary failure in name resolution|dns error)\b)', source):
            outcome = Outcome.NETWORK_ERROR
        wait = failure.get('retry_after_seconds')
        if type(wait) in (float, int) and 0 <= wait < float('inf'):
            retry_after = wait
    elif exit_code == 0 and not timed_out:
        return None
    else:
        diagnostic = stderr.read_text(errors='replace')
        if re.search(r'(?im)^(?:error: )?(?:you.ve hit your usage limit|usage limit reached|insufficient_quota)\b',
                     diagnostic):
            outcome = Outcome.USAGE_LIMIT
        elif re.search(r'(?im)^(?:error: )?(?:your access token could not be refreshed|'
                       r'unexpected status 401 unauthorized|not logged in)\b', diagnostic):
            outcome = Outcome.AUTH_ERROR
        elif re.search(r"(?m)^error: (?:unexpected argument '[^'\n]+' found|invalid value '[^'\n]+' for .+)$",
                     diagnostic) and '\nUsage: codex' in diagnostic:
            outcome = Outcome.CLI_ERROR
    if timed_out and outcome == Outcome.UNKNOWN_ERROR:
        outcome = Outcome.TIMEOUT
    return Failure(outcome, f'Codex {"timed out" if timed_out else f"exit {exit_code}"}; see {stdout} and {stderr}',
                   retryable=outcome in TRANSIENT, retry_after=retry_after)


def retry_delay(error, transient_retries, execution):
    if error.outcome not in TRANSIENT:
        return 0
    cap = execution.get('backoff_cap_seconds', 30)
    wait = error.retry_after or 0
    if wait > cap:
        return None
    return max(wait, min(cap, execution.get('backoff_initial_seconds', 2) * 2 ** transient_retries))
