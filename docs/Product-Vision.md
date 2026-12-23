# Quil — Product Vision

**Category:** Integrated Experience Design Environment (IXDE)  
**Date:** 23 December 2026  
**Companion:** [IXDE product and MVP plan](IXDE-Plan.md)

> The IDE gives engineers control over software. The IXDE gives designers control over the experience of that software.

## Vision

A world where the people responsible for a digital product's experience can craft that experience directly in the real product, without translating their intentions into disconnected mockups or relying on an engineer or AI prompt for every refinement.

Quil is an Integrated Experience Design Environment: a workspace for creating, refining and validating real software experiences in collaboration with AI and engineers.

The canvas is the interface. The experience is the object of design. The codebase is the source of truth.

## Why this should exist

Software creation is becoming cheaper and faster with AI. But generation alone does not guarantee intentional, coherent, usable or distinctive experiences. The limiting factor increasingly becomes the ability to make good design decisions and translate them into precise, durable changes.

A traditional design workflow separates the intended experience from its implementation. A prompt-only workflow reduces implementation friction but can make precise refinement, context preservation and review unnecessarily difficult. Neither should be the only way to shape software.

A product is not a collection of static screens. It is a system of experiences that changes with user actions, application state, content, time and context. Design tools should let people shape those experiences as they actually occur.

Quil's thesis is that AI should lower the cost of executing creative decisions without diminishing human control over those decisions.

## Who we serve

Our initial customers are design-conscious software teams building products that evolve over time. The primary users are product designers and design engineers; frontend engineers and founders are collaborators and potential users. The economic buyer may be a founder, design lead or product lead.

The initial beachhead is small teams working on real React applications, with an existing codebase or an agent-created runnable project. The customer problem is recurring refinement, not simply creating a first prototype.

This is a customer hypothesis. Validate it through observed workflows, adoption, repeat use and paid pilots rather than assuming a new category creates demand.

## The new design workflow

1. **Experience.** Open the actual product, navigate, interact and observe its behaviour.
2. **Direct.** Express intent and select the exact area where AI may help. Explore alternatives when the outcome is uncertain.
3. **Refine.** Manipulate the real interface directly when the desired outcome is known. Change appearance, states, interaction feedback and motion in context.
4. **Simulate.** Reproduce relevant data, viewport and application conditions without risking production systems.
5. **Validate.** Review rendered evidence, affected scope, accessibility, consistency and source changes. Reject or reverse unwanted results.
6. **Evolve.** Continue building the same product with engineers and AI. Preserve decisions until a human intentionally changes them.

This is a continuous loop, not a mandatory wizard. The user can enter at any point.

## One product, complementary responsibilities

| Designer — IXDE | Engineer — IDE |
| --- | --- |
| Visual hierarchy, layout, typography and appearance | System architecture and engineering conventions |
| Interaction feedback, presentation states and motion | Business rules, state-transition correctness and domain events |
| User journeys and responsive experiences | Data, APIs, persistence, security and performance |
| Experience review and intentional design decisions | Code review, testing, reliability and integration |

These responsibilities overlap where accessibility, interactions, reusable components and frontend quality require both disciplines. Neither role is eliminated. AI assists both. Designers can propose experience changes; engineers retain responsibility for the correctness and maintainability of the software that ships.

A designer can shape how a failed payment is presented, but cannot redefine payment success or bypass authorization. UI-level events and presentation logic may be authored in Quil; changes to business logic require normal engineering review.

Both environments operate on the same reviewable codebase. Engineering refactors should remain compatible with supported editing patterns; when they invalidate an editing capability, Quil must explain that rather than silently overwrite newer work.

## Product principles

- **Real product first.** Run the application itself. Do not maintain a parallel proprietary representation that must be rebuilt or exported to production.
- **Human intent first.** Creative freedom belongs to the person designing. Give AI greater latitude during exploration and less during precise refinement. Let humans revisit their own decisions.
- **AI for complexity, tools for precision.** Use agents for complex creation and structural changes. Build direct controls for frequent, exact adjustments. Never require a prompt for a simple spacing change.
- **Experience, not screenshots.** Treat relevant application states, interactions, motion, responsive behaviour and realistic content as integral to design, not secondary to visual composition.
- **Intentional scope.** Distinguish instance, page and product changes. Preserve explicit overrides and existing design-system conventions. Never broaden an edit silently.
- **Trust over apparent success.** Preview changes, verify source and rendering separately, make supported edits reversible and disclose uncertainty. A visually plausible result is not proof of correct business behaviour or complete coverage.
- **One coherent workspace.** Keep pages, states, selection, direct tools and agent context connected to the live product. Reveal complexity only when useful. Avoid a new editor or subsystem for every capability.
- **Engineering compatibility.** Produce ordinary, maintainable code with minimal unrelated changes. Preserve existing project conventions. No proprietary production runtime requirement. Respect repository permissions and normal review workflows.
- **Safe by default.** Use trusted local projects, explicit execution consent and reviewed offline scenarios. Do not treat external agents as confined unless that boundary is enforced and verified.

## Long-term direction

Quil should grow from a precise live editor into an environment where a designer can shape the complete presentation experience of an evolving software product, including its structure, component system, states, transitions, interaction patterns and behaviour under realistic conditions.

The goal is not to accumulate the feature inventories of design tools, animation editors, component explorers and IDEs. It is to remove the friction between human intent and the actual experience, using the simplest reliable combination of visual controls, AI assistance and runtime evidence.

Expand only when repeated real-world user needs justify it. Framework adapters, richer motion, broader scenario coverage and collaboration are possible directions, not automatic release commitments.

## What Quil is not

Quil is not a vector illustration tool, a static mockup generator, a generic prompt-to-app builder, a replacement for engineers or a no-code business logic platform. It is not a new frontend framework or a runtime that customers must deploy with their applications.

The initial product is desktop-oriented and local-first. Responsive product previews are part of experience design; a mobile editing application is not required.

## What success means

The primary outcome is that a designer can make a meaningful improvement to a real feature, refine its relevant states and interactions, and deliver a clean, reviewable change to the same codebase without recreating the design elsewhere.

Measure completed experience-refinement tasks, time to first meaningful edit, repeated use, successful state and motion workflows, rejected or unsupported changes, recoverability, engineering rework and design quality as judged in actual use. Do not substitute generated screen counts or an inventory of editor controls for product value.

The MVP is a narrow but complete proof of this vision. Its release requirements, technical sequence, limits and verification criteria live in [IXDE-Plan.md](IXDE-Plan.md). This document describes product intent, not current implementation status. Retain the existing browser/Node and ten-module engine foundation; evolve its contracts deliberately as required.

**Our purpose is to make the experience of software as directly designable as its code is editable.**
