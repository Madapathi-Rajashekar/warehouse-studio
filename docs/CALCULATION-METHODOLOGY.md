# Calculation methodology

The engine produces planning estimates from the current drawing and editable inputs. Inputs in `src/lib/calc/inputs.ts` carry a unit, default, source note and basis (`sourced` or `assumption`); changing a default marks the value as user supplied. Use measured site and process data for a real decision.

## Space and capacity

- Building area and zone areas use polygon geometry. Union operations prevent overlapping zones and shared aisles from being double counted in union totals.
- Usable area subtracts reserved zones, interior walls, columns, stairs and blocked areas from the building outline.
- Rack positions are derived from rack geometry: bays × levels × pallets per bay × storage faces. Rack aisle geometry is derived from facing rack rows.
- Maximum rack levels are constrained by clear height, load height, beam allowance and sprinkler gap.
- Stock from inbound flow uses Little's law: average stock = daily inbound pallets × working-day dwell time.
- Required positions use stock × growth factor × peak factor ÷ target occupancy, rounded up.
- Capacity use is stock divided by drawn pallet positions; the planning requirement separately uses the target occupancy.

## Workforce and docks

For each process, workload hours = daily volume × minutes per unit ÷ 60. Productive paid hours per person are paid shift hours × (1 − break share) × time-on-task productivity × (1 − absence). FTE is workload hours divided by productive paid hours. Indirect FTE is a configured share of direct FTE.

Door requirement = trucks per day × hours per truck ÷ (arrival window × target door use), rounded up. This is a capacity estimate and does not model appointments, yard constraints, truck variability or local operating rules.

## Throughput

The simulator processes timestamped jobs through configured stages and first-come-first-served queues. Service time is sampled from an exponential distribution by default; an Erlang approximation is used when a lower coefficient of variation is configured. A deterministic seed makes runs repeatable. Results summarise multiple runs as ranges.

## Finance

The finance model adds direct and indirect labour, rent, energy, truck costs, asset write-off, packaging, entered annual costs and an additional configurable share for other costs. It reports annual totals and unit rates. Break-even orders per day are fixed annual cost divided by contribution per order when income per order exceeds variable cost per order.

## Reference methods and values

- Little's law and warehouse planning background: Bartholdi and Hackman, [*Warehouse & Distribution Science*, version 0.98](https://www2.isye.gatech.edu/~jjb/wh/book/editions/wh-sci-0.98.pdf).
- Sprinkler clearance default (18 in): [OSHA 1910.159(c)(10)](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.159). Local fire requirements may differ.
- Euro pallet rack beam planning dimension: 2.70 m for three 0.80 m pallets and four 0.075 m gaps, as recorded in `src/lib/calc/rack.ts`. It is a planning dimension, not a rack specification.
- Truck aisle defaults are indicative starting points; check the selected truck's data sheet and site requirements.
- Labour cost default is an EU transport-and-storage sector average of €30.60 per paid hour, attributed in code to Eurostat 2025. It is a broad sector figure, not a warehouse role wage.
- Energy-use default is attributed in code to the US EIA CBECS warehouse median. The currency price, rent and most process-time values are assumptions or user inputs.

## Validation and limits

Unit tests check geometry, rack capacity and formulas. Simulator tests compare selected cases with the Erlang C queueing formula. These checks validate implementation behaviour for tested cases; they do not validate inputs, local regulations, structural safety or a facility's real performance. EN 15620 is not implemented as a compliance rule set.
