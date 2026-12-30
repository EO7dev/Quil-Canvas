# Verify the actual application generation

**Inferred decision** · Retrospective reconstruction from [E011](../experiences/E011-a-width-proof-could-be-substituted-for-height.md) [E012](../experiences/E012-199-failures-were-two-architectural-problems.md) [E013](../experiences/E013-webpack-success-concealed-a-turbopack-and-custom-config-gap.md) [E021](../experiences/E021-render-proof-was-pending-even-after-correct-write.md) [E027](../experiences/E027-next-retries.md). The alternatives below explain the trade-off. Some were risks considered during this review rather than experiments that ran.

## Pressure

The configured compiler and app state influence what a user sees. Substituting a simpler build can produce a convincing result from a different application. Replaying a write on timeout risks applying it twice.

## Choice and cost

Bind evidence to a generation and property. Wait only for explicit pending evidence, retain a confirmed save if proof is missing, and verify an existing receipt without replaying it. This may leave the user with a saved-unverified result.

## Reopen the decision when the evidence changes

Revisit with traceable reconstruction of cases 16 and 17. Require a deliberately wrong revision and a delayed resource as separate controls.

[Decision index](../DECISION-INDEX.md) · [Task index](../MEMORY.md)
