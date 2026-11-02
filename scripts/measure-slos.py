"""Measure Batch 8 SLOs from deterministic local evaluation and evidence fixtures."""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

from jsonschema import Draft7Validator, FormatChecker

ROOT = Path(__file__).resolve().parents[1]
POLICY = ROOT / "config" / "slo-policy.json"
SCHEMA = ROOT / "config" / "slo-policy-schema.json"


def load(path: Path):
    with path.open() as handle:
        return json.load(handle)


def latency_measurement(steps: list[dict], threshold: float) -> tuple[float, int]:
    def finite_number(value):
        try:
            return not isinstance(value, bool) and isinstance(value, (int, float)) and math.isfinite(value)
        except OverflowError:
            return False

    if not finite_number(threshold) or threshold <= 0:
        raise ValueError("latency threshold must be a finite positive number")
    if not steps or any(not isinstance(step, dict) for step in steps):
        raise ValueError("latency evidence requires step records")
    durations = [step.get("duration_ms") for step in steps]
    if any(not finite_number(value) or value < 0 for value in durations):
        raise ValueError("every latency sample must have a finite non-negative duration_ms")
    within = sum(value <= threshold for value in durations)
    return round(100 * within / len(durations), 4), len(durations)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--evaluation-report", type=Path, default=ROOT / "evals" / "quick-review" / "reports" / "evaluation-report.json")
    parser.add_argument("--bundle-root", type=Path, default=ROOT / "artifacts" / "operational")
    parser.add_argument("--output", type=Path, default=ROOT / "artifacts" / "slo-report.json")
    args = parser.parse_args()
    policy = load(POLICY)
    schema = load(SCHEMA)
    errors = [error.message for error in Draft7Validator(schema, format_checker=FormatChecker()).iter_errors(policy)]
    if errors:
        for error in errors:
            print(f"FAIL: SLO policy: {error}", file=sys.stderr)
        return 1
    expected_burn = {"1h": 14.4, "6h": 6.0, "1d": 3.0, "3d": 1.0}
    if {rule["window"] for rule in policy["burn_rate_rules"]} != set(expected_burn):
        print("FAIL: SLO policy must define all four burn-rate windows", file=sys.stderr)
        return 1
    if any(rule["burn_rate_threshold"] != expected_burn[rule["window"]] for rule in policy["burn_rate_rules"]):
        print("FAIL: SLO policy burn-rate thresholds do not match the required model", file=sys.stderr)
        return 1

    eval_report = load(args.evaluation_report)
    total = eval_report.get("total", len(eval_report.get("results", [])))
    passed = eval_report.get("passed", sum(1 for result in eval_report.get("results", []) if result.get("passed")))
    quick_success = round(100 * passed / total, 4) if total else 0.0
    bundles = sorted(args.bundle_root.glob("*/evidence-bundle.json"))
    bundle_measurements = []
    latency_steps = []
    for path in bundles:
        bundle = load(path)
        manifest = bundle["run_manifest"]
        steps = bundle["steps"]
        latency_steps.extend(steps)
        complete = bool(steps) and all(step["status"] in {"succeeded", "skipped"} for step in steps)
        bundle_measurements.append({
            "pipeline_template": bundle["pipeline_template"],
            "run_id": manifest["run_id"],
            "step_count": len(steps),
            "evidence_completeness_pct": 100.0 if complete else 0.0,
            "external_writes": bundle["controls"]["external_writes"],
        })
    if {item["pipeline_template"] for item in bundle_measurements} != {"full-pipeline", "insights-adaptation-pipeline"}:
        print("FAIL: SLO measurement requires both generalized pipeline bundles", file=sys.stderr)
        return 1

    measurements = []
    for slo in policy["slos"]:
        if slo["slo_name"] == "quick-review.success-rate":
            measured = quick_success
            samples = total
        elif slo["slo_name"] == "quick-review.evidence-validity":
            measured = quick_success
            samples = total
        elif slo["slo_name"] == "pipeline.run-latency":
            try:
                measured, samples = latency_measurement(latency_steps, slo.get("threshold"))
            except ValueError as error:
                print(f"FAIL: latency evidence: {error}", file=sys.stderr)
                return 1
        else:
            target_pipeline = "full-pipeline" if slo["service_name"] == "full-pipeline-evidence" else "insights-adaptation-pipeline"
            measured = next(item["evidence_completeness_pct"] for item in bundle_measurements if item["pipeline_template"] == target_pipeline)
            samples = next(item["step_count"] for item in bundle_measurements if item["pipeline_template"] == target_pipeline)
        measurements.append({
            "slo_name": slo["slo_name"],
            "service_name": slo["service_name"],
            "target": slo["target"],
            "measured": measured,
            "samples": samples,
            "within_target": measured >= slo["target"],
            "error_budget_minutes": slo["error_budget_minutes"],
            "error_budget_consumed_pct": max(0.0, round(100.0 - measured, 4)),
        })
    report = {
        "schema_version": "1.0.0",
        "policy_version": policy["policy_version"],
        "measurement_source": "quick-review-evaluation-report plus generalized operational evidence bundles",
        "measurements": measurements,
        "burn_rate_rules_verified": True,
        "deployment_policy": policy["error_budget_policy"],
        "verdict": "pass" if all(item["within_target"] for item in measurements) else "block",
        "limitations": ["This local report measures deterministic fixture evidence; production SLO ingestion and alert delivery remain deployment responsibilities."],
    }
    args.output.resolve().parent.mkdir(parents=True, exist_ok=True)
    args.output.resolve().write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))
    return 0 if report["verdict"] == "pass" else 1


if __name__ == "__main__":
    raise SystemExit(main())
