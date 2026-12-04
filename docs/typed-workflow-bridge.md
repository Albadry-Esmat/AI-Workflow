# Typed planning to workflow bridge

Planning exports now preserve task inputs, producers, outputs, conditions, owners, requirements and acceptance criteria. Exporting data does not issue a grant or invoke a host. The shared Feature 001 compiler remains the only workflow compiler.

## Version and ownership

| Artifact | Current version | Owner / purpose |
| --- | --- | --- |
| Planning plan | 2.0.0 | Feature 002: grounded requirements and typed task dataflow |
| Task graph | 2.0.0 | Single shared planning schema: dependency order and complete source-plan digest |
| Workflow bindings | 1.0.0 | Explicit owner-supplied exact model/runtime/tools/paths/gates/retry/token data |
| Compiled workflow | 2.0.0 | Feature 001: full bound input to future verified execution |

Both contract-family indexes are v2.0.0. Explicit v1 schemas remain readable through their declared legacy entries. They are not silently upgraded. A v1 plan can still support historical planning inspection, but must receive explicit v2 request/input/output declarations before workflow export. V1 workflows cannot carry v2 fields or bypass the version check.

The canonical input/output/condition shapes live in the execution workflow schema; the planning schema references those same definitions. This prevents a second interpretation of typed task data.

## What the owner supplies

Each plan task declares an accountable owner, requirement links, independently testable acceptance criteria, file scope, typed inputs and typed outputs. A named input comes from either a declared request value or a named output of an explicit predecessor. Missing producers, undeclared outputs, non-predecessor sources, duplicate names and incompatible types reject readiness. Integer output may supply a numeric input; strings never silently coerce into numbers or booleans.

The binding artifact names every task exactly once. It supplies an explicit provider/model identifier, known runtime, tools, relative paths, mutation flag, gate IDs, bounded attempts and token limit. Bindings cannot widen the plan's file scope. Mutation tools require mutation classification and a gate. These declarations remain claims until the runtime verifies actual availability, identity, lease, approval and scope; the binding owner string is not authenticated approval.

`scripts/planning/workflow-bridge.js` checks the complete evidence set, exact plan revision, recomputed graph and plan digest, then calls `scripts/control-plane/compiler.js`. The exported provenance retains the complete bounded evidence records and their canonical digest, along with the exact binding digest and owner attribution. Changing supporting evidence changes workflow identity even when evidence IDs stay the same.

Keep the plan, evidence set, task graph and binding artifact together in the feature planning folder. Persisting them is an explicit owner action; this bridge does not migrate or dual-write Spec Kit records into `specs/TEMPLATE`.

## Conditions and runtime data

Conditions use a constrained data tree, never JavaScript source. Supported operations are `all`, `any`, `not`, scalar `eq`/`ne`, numeric `gt`/`gte`/`lt`/`lte`, and typed `contains`. Operands are a declared input, a scalar literal, or the length of a declared string/array. Unknown names, operators, fields or type combinations reject. Existing pipeline template condition strings stay non-dispatching data; they are not evaluated or implicitly translated.

The pure task-data helpers reject getters, functions, reserved prototype keys, sparse arrays, custom objects, non-finite numbers, cycles and excessive structure. Named runtime values must exactly match declarations. Limits include one MiB of string/key data, 10,000 JSON nodes, depth 32, and condition bounds of 256 nodes/depth 16. Resolving inputs or evaluating a predicate grants no authority to perform an operation.

## Reproducible examples and current gate

The current plan and valid/invalid binding examples are under `config/planning-contracts/fixtures/`. The bridge tests reconstruct exports from those artifacts, reject substitutions, and exercise typed runtime-value/condition handling. Legacy valid/invalid workflow fixtures are registered separately and cannot pass the latest schema as v2.

V2 workflows may be validated and journaled, but `TASK_STARTED` rejects with `WORKFLOW_DATAFLOW_RUNTIME_NOT_READY` until the scheduler connects dataflow to accepted host receipts. This is an explicit unfinished execution dependency under Feature 001 and completion M3/M4. The bridge does not complete Normal/Flow execution, runtime approval, model/provider activation or final independent acceptance.
