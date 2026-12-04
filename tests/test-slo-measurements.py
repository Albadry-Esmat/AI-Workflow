"""Behavioral checks for fixture latency evidence; no production SLO claims."""
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("measure_slos", Path(__file__).resolve().parents[1] / "scripts/measure-slos.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class LatencyMeasurementTest(unittest.TestCase):
    def test_threshold_boundary_and_sample_denominator(self):
        self.assertEqual(module.latency_measurement([{"duration_ms": 0}, {"duration_ms": 100}, {"duration_ms": 101}, {"duration_ms": 200}], 100), (50.0, 4))

    def test_slow_steps_cannot_report_a_constant_success(self):
        self.assertEqual(module.latency_measurement([{"duration_ms": 120001}] * 20, 120000), (0.0, 20))

    def test_unknown_or_invalid_samples_are_not_treated_as_fast(self):
        for steps in [[], [{}], [{"duration_ms": -1}], [{"duration_ms": True}], [{"duration_ms": float("nan")}], [{"duration_ms": "0"}], [{"duration_ms": 10**500}]]:
            with self.subTest(steps=steps), self.assertRaises(ValueError):
                module.latency_measurement(steps, 100)

    def test_invalid_threshold_is_rejected(self):
        for threshold in [None, True, 0, -1, float("inf")]:
            with self.subTest(threshold=threshold), self.assertRaises(ValueError):
                module.latency_measurement([{"duration_ms": 0}], threshold)


if __name__ == "__main__":
    unittest.main()
