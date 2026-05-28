# EVALUATION — echo_agent

Golden scenarios (run from `certification.ts`):

1. `upper` mode produces an upper-cased copy of the input.
2. `reverse` mode produces the reverse character sequence.
3. `shout` mode produces upper-cased text suffixed with `!`.
4. `echo/status` round-trips the same `runId` produced by
   `echo/transform`.

Parity gates: each transform must be deterministic across runs and
must preserve string length under `upper` / `reverse`.
