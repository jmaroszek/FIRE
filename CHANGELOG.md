# Changelog

Each entry below is its own commit, so any one of them can be reverted alone
(regenerate `golden_example.json` afterwards with `python engine/tests/test_golden.py`).

## 1.1

### Results that change

- **Tax tables follow the plan year.** 2027 brackets, deductions, contribution limits,
  Social Security figures, and Medicare surcharges are in, next to 2026. A plan uses the
  tables for the year it starts. The IRMAA tiers and Social Security bend points were
  still on 2025 values.
