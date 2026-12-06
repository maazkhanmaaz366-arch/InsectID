"""
Unified Master Test Runner for InsectID (Phases 1-4).
Runs Unit, Business Rules, Functional, and Integration test modules in a single
process so SharedAppSession avoids local Qdrant lock conflicts.
"""
from __future__ import annotations

import os
import sys
import time
import unittest

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from tests.conftest_helpers import SharedAppSession

MODULES = [
    ("5.1.2 Unit Testing", "tests.test_unit"),
    ("5.1.4 Business Rules Testing", "tests.test_business_rules"),
    ("5.1.3 Functional Testing", "tests.test_functional"),
    ("5.1.5 Integration Testing", "tests.test_integration"),
    ("5.2 / NFR Verification", "tests.test_nfr"),
]


def main() -> int:
    loader = unittest.TestLoader()
    overall_ok = True
    summary = []

    try:
        for label, mod_name in MODULES:
            print(f"\n=== Running {label} ({mod_name}) ===")
            suite = loader.loadTestsFromName(mod_name)
            start = time.perf_counter()
            result = unittest.TextTestRunner(verbosity=2).run(suite)
            elapsed = time.perf_counter() - start
            passed = result.testsRun - len(result.failures) - len(result.errors)
            summary.append((label, result.testsRun, passed, len(result.failures), len(result.errors), elapsed))
            if not result.wasSuccessful():
                overall_ok = False
    finally:
        SharedAppSession.shutdown()

    print("\n================ CONSOLIDATED TEST SUMMARY ================")
    total_run = sum(r[1] for r in summary)
    total_pass = sum(r[2] for r in summary)
    total_fail = sum(r[3] for r in summary)
    total_err = sum(r[4] for r in summary)
    for label, run_c, pass_c, fail_c, err_c, elapsed in summary:
        print(f"{label:30s} | Run: {run_c:2d} | Pass: {pass_c:2d} | Fail: {fail_c:2d} | Err: {err_c:2d} | {elapsed:.2f}s")
    print(f"{'TOTAL':30s} | Run: {total_run:2d} | Pass: {total_pass:2d} | Fail: {total_fail:2d} | Err: {total_err:2d}")
    return 0 if overall_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
