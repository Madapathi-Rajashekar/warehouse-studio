# Throughput simulation

## Purpose

The Simulate screen tests how a configured sequence of warehouse processes behaves with the selected staffing and load. It complements the static bottleneck calculation with queues, waiting and completion outcomes.

## Model

Jobs arrive over a simulated work horizon and follow a route through receiving, quality check, putaway, replenishment, picking, packing, loading and returns as applicable. Each stage has parallel servers, a mean service time and a first-come-first-served queue. Service time is sampled from an exponential distribution by default. A lower variability option uses an Erlang distribution with a nearby whole-number shape.

Runs are seeded for repeatability. The screen runs multiple replications and presents means and ranges for completed work, order time, on-time work, utilisation, waiting and queue length. A simplified process model does not represent every route, resource interaction or operational exception.

## Validation

Automated tests compare queue waiting times in selected M/M/c cases with Erlang C. These tests are a mathematical cross-check of the queue implementation, not evidence that a specific warehouse's inputs or forecast are accurate.

## Interpretation

Treat outputs as directional. Test different measured service times and staffing values, check the tightest process, and validate the resulting plan with operational experts. A stable random seed supports reproducible comparisons but does not reduce uncertainty in the assumptions.
