# Keep temporary feedback separate from publication

**Inferred decision** · Retrospective reconstruction from [E008](../experiences/E008-a-valid-css-value-could-still-produce-the-wrong-layout.md) [E009](../experiences/E009-150-preview-changes-should-equal-one-durable-edit.md) [E023](../experiences/E023-numeric-preview.md) [E024](../experiences/E024-latency-clocks.md). The alternatives below explain the trade-off. Some were risks considered during this review rather than experiments that ran.

## Pressure

Writing on every move would invite reload, identity loss and one history entry per intermediate value. Waiting for a complete plan before every numeric frame left the interaction sensitive to host latency.

## Choice and cost

Keep numeric feedback in the validated guest and collapse pending host work. Commit requires the host acknowledgement for the intended sequence. The cost is extra state for cancellation, uncertainty and stale responses.

## Reopen the decision when the evidence changes

Revisit if the guest cannot restore a temporary effect or source planning can diverge from preview. Verify 150 updates, early release, cancellation, a conflicting reply and a protected sibling.

[Decision index](../DECISION-INDEX.md) · [Task index](../MEMORY.md)
