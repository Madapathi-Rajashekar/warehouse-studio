# Workforce planning

## Current model

The Workforce screen estimates process-level full-time equivalents from daily workload. The current process list includes unloading and checking, quality check, putaway, replenishment, picking, packing, retrieval/loading and returns.

For process *p*:

`workload hours = volume per day × minutes per unit ÷ 60`

`productive hours per person = paid shift hours × (1 − break share) × time-on-task productivity × (1 − absence)`

`direct FTE = workload hours ÷ productive hours per person`

An indirect-staff share is added to direct FTE. Peak people at one time and station needs are shown separately from payroll FTE; the measures answer different questions.

## Inputs

Volumes derive from orders, lines per order, inbound and outbound pallets, returns, full-pallet share and the growth factor. Process minutes, shifts, breaks, productivity and absence are editable. Defaults are illustrative assumptions unless explicitly labelled as sourced.

## Use and limitations

Replace every relevant default with time studies, operating history and local shift policy. The model does not schedule individuals, model skills or labour law, optimise breaks, include every support role, or guarantee a staffing level. It is a capacity-planning aid, not a workforce commitment.
