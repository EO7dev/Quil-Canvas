import { fault } from "./transaction.mjs";

// The closed project inventory comes from the host. The rendered page can
// disprove the inventory but cannot grant itself an edit.
export function instanceResolver(session, observation, inventory) {
  const expected = structuredClone(inventory);
  return async () => {
    const response = await session.tailwindWidth(observation, 336);
    if (!response.ok) throw fault(response.error.code, response.error.message);
    const proof = response.value;
    const {
      caller,
      candidate,
      token,
      revision,
      range,
      selected,
      route,
      viewport,
    } = proof;
    if (
      !caller ||
      caller.chain.length !== 1 ||
      caller.chain[0].component !== expected.component ||
      !selected ||
      !route ||
      new URL(route).pathname !== expected.route ||
      !expected.members.includes(selected)
    )
      throw fault("STALE_TARGET");
    const { frame, instance } = observation.target;
    const isolated =
      !caller.repeated &&
      caller.mountedAtCaller === 1 &&
      caller.mountedAtHost === expected.members.length &&
      caller.chain[0].start === expected.callers[selected];
    return {
      identity: {
        ...frame,
        instance,
        selected,
        component: expected.component,
        caller: proof.file + "@" + caller.chain[0].start,
        slot: "root",
        route: expected.route,
        pageOwner: expected.pageOwner,
        theme: expected.theme,
        conditions: [proof.selector, proof.compiler.digest],
        viewport,
        members: { [expected.route]: expected.members },
      },
      range,
      offers: {
        instance: {
          ...candidate,
          expected: token,
          file: proof.file,
          revision,
          affected: [selected],
          reason: isolated
            ? null
            : "Cannot isolate a repeated or unverified invocation.",
          unknown: expected.unknown,
        },
      },
    };
  };
}
