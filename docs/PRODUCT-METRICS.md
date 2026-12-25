# Product metrics

The current application has no analytics or telemetry. The metrics below are proposed measures for future evaluation, not tracked product results.

| Area | Candidate measure | Guardrail |
|---|---|---|
| Activation | Share of first sessions that open the demo and change an input or place an item | Do not collect project contents or personal data by default. |
| Core workflow | Share of sessions that reach a saved comparison or exported report | Distinguish an intentional decision artifact from a click. |
| Usability | Time and completion rate for a scripted layout-to-comparison task | Pair timing with error and confidence feedback. |
| Model quality | Difference between estimates and independently verified reference cases | Define scope, units and acceptable error before measuring. |
| Assumption quality | Share of scenario inputs replaced with measured or sourced values | A filled field is not proof of a valid input. |
| Reliability | Error-free completion of save, reopen and export tasks | Test browser/device variations and storage exhaustion. |

## Measurement plan

Start with moderated usability sessions using synthetic scenarios. Keep data local unless users explicitly opt into a clearly described study. Do not treat more edits, longer sessions or more exports as proof of business value. Establish baselines and decision thresholds before making product claims.
