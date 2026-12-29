# Quil brand and audience strategy

**Design with control. Refine with precision.**

Quil Canvas is a visual workspace for teams building React products with coding agents. You can try different designs in a running app, test how each one behaves and choose which changes reach your code.

**The belief we stand for**

Using AI should never cost you creative control.

**The reputation we want to earn**

“When I open Quil, I know what changed, what I can still change and how to get back.”

This is our working plan for the first 90 days of the demo. The founder owns publishing, pilot conversations and Friday reviews. Start with [the first four weeks](#the-first-four-weeks) and [the demo script](#the-60-second-demo).

## Who we want to reach first

Start with founders and product engineers at small startups maintaining a React product. Look for someone who recently shipped a feature, uses a coding agent and still makes the final call on the interface. A public launch, a redesign walkthrough or a comment about repeated UI revisions gives us a reason to start a conversation.

| Person | Moment to look for | Question to ask | Show first |
| --- | --- | --- | --- |
| Technical founder | A working feature still feels unfinished before a customer demo | “What was the last change you kept asking your agent to redo?” | Make one precise visual edit and inspect the changed file |
| Product engineer | A small request produced a surprisingly large patch | “How did you decide which changes to keep?” | Compare two drafts, inspect scope and undo a merge |
| Designer working in code | A polished screen breaks when data or state changes | “Which state is hardest to get in front of the team?” | Open a review state and test Back on a narrow screen |

Prioritize people who can describe a recent incident and show a real workflow. A compliment on a screenshot is a reason to ask a question. A second visit with their own project is a much stronger signal.

## What makes this defensible

Competitors can copy a comparison panel. Our advantage can grow from the history people have with us. A founder sees us explain a bug honestly, tries the same workflow, trusts us with a small change and later brings a teammate. Each step gives that founder a reason to recommend Quil in their own words.

Build three assets over time.

1. **A recognizable point of view.** Teach people how to judge AI-generated interfaces. Keep returning to one question. *What happens after the first screen looks right?*
2. **A public record of reliability.** Publish reproducible examples, limitations and corrections. Keep the original claim and its correction connected.
3. **Relationships with builders.** Remember what people struggled with, show them the fix and invite them to teach the next person. Ask permission before sharing their work or words.

## How people decide to trust Quil

Treat these as hypotheses about our audience. Test them in conversations and product behaviour. If someone hesitates, ask what they were thinking before assigning a motive.

| Behaviour we might see | Possible explanation | What we should do | Evidence to look for |
| --- | --- | --- | --- |
| A founder watches the demo but will not connect a repo | They fear losing working code | Offer Orbit first. Show the source before, during and after a draft, then undo | They can explain when a write happens and choose to try a test repo |
| A designer wants to adjust the agent’s result immediately | Ownership matters to them | Let them choose a variation and make the final edit themselves | They make an unprompted change and can explain their choice |
| People leave during setup | Too many decisions compete for attention | Give one first task, one example amount and one next action | More people finish the first edit without help |
| People like a post but forget the product | The lesson is memorable while the brand is incidental | Reuse a distinctive visual cue and a named series. Show Quil doing the work | A week later, ask what tool they remember and what it does |
| A prospect asks whether another team uses it | They want evidence from someone facing similar constraints | Share a consented example with the stack, task, result and remaining friction | They bring a comparable task to a pilot |
| A person tries it once and never returns | Curiosity may have ended with the demo | Ask about the next real UI change and offer to help with that task | They return for a different task within seven days |

Never manufacture urgency, scarcity, endorsements or fear of falling behind. Make declining a pilot easy. If users need us to explain a misleading button, fix the button.

## Three promises and the evidence behind them

| Promise | Demonstrate it | Keep the claim honest |
| --- | --- | --- |
| **Control** | Generate three directions, compare two live artboards at a time and select one | State which agent ran. Distinguish fresh generation from replaying saved proposals |
| **Confidence** | Show the code diff, merge target, confirmation and undo | Explain that practice edits write real files. Undo depends on the source remaining unchanged |
| **Craftsmanship** | Check loading, invalid input, recovery, small screens and the final interaction | Name the states and widths tested. A passing render does not establish every workflow works |

### Trust rules for demos and support

- Say **“local editor”** with a clear explanation of what the chosen agent may send to its provider. Discuss credits and permissions before asking someone to generate.
- Start a pilot on a trusted test project. Show the design session branch before editing. Explain that temporary drafts expire when the preview stops.
- Use **“saved”** for a write and **“verified”** for a specific successful check. If verification is pending, say so. Never advise repeating a write just to get a green status.
- Publish provider support with its evidence level. At the time of this plan, live Codex passed the Orbit workflow. Claude Code, Antigravity and OpenCode still need authenticated live verification. Recheck before publishing.
- If a demo fails, explain what happened, what changed on disk, how to recover and when we will follow up. Send the follow-up even if the issue remains open.

Check the [setup guide](README.md), [agent boundaries](docs/Agent-Workspace.md) and [Orbit walkthrough](docs/orbit/README.md) before recording.

## Voice and visual identity

Write like a builder showing a teammate something worth trying. Use “I” for a founder’s experience and “Quil” for product behaviour. Name the action and the consequence. Avoid exaggerated claims, insults about other people’s designs and unmeasured time savings.

| Avoid | Use |
| --- | --- |
| “Ship flawless UI instantly.” | “I tried three layouts and kept the one that explained the extra cent.” |
| “Your code is completely safe.” | “Here’s the branch I’m editing and the diff I’ll review before merging.” |
| “This design is terrible.” | “The error clears the amount. Keeping it would let someone correct one field.” |

Use obsidian, white and periwinkle as the recognizable palette. Keep marketing graphics simple. Give the product most of the frame, use Inter for labels, and reserve periwinkle for the choice or change being discussed. In the product, preserve meaningful status colours with readable text or icons.

For video, open on a real interaction. Keep the pointer visible, zoom into one decision at a time and caption the result for muted viewing. Show a periwinkle selection outline, the change and its evidence in that order. Label sped-up generation and cuts. Remove private links, credentials, personal data and customer code before posting.

## Where to build the audience

**X · @EO7dev** is the founder channel. Publish useful examples, join conversations with people building products and invite critique. Pin the clearest demo with one way to try it.

**Email** is the ongoing relationship. Invite readers to opt in to a weekly field note with one UI problem, a short recording and a technique they can use. Keep cold outreach separate from subscriptions.

**GitHub** is the evidence. Link to a runnable example or a test when making a technical claim. Give interested builders a way to reproduce what they watched.

**Pilot calls** are where we learn. Ask people to show the last change they struggled with. Observe their first attempt quietly. Capture the point where they hesitate and ask what they expected to happen.

## The first four weeks

Publish one main post each weekday. The 20 posts below allocate six to design education, five to AI workflows, four to demonstrations, three to building in public and two to founder opinions. Reuse one recording across the week. If time is tight, publish Monday, Wednesday and Friday first.

| Day | Series | Post to make | Invitation |
| --- | --- | --- | --- |
| 1 | Founder notes | Tell the story of a tiny UI change that took repeated prompts. Use a real example | Ask what readers keep re-prompting |
| 2 | From Almost Right to Exactly Right | Show how hierarchy changes when the total and each person’s share compete | Ask which number they saw first |
| 3 | One Prompt, Three Directions | Show Receipt, Circle and Quick split using the same $100 bill. Label each design | Ask for a choice and the reason |
| 4 | Working with agents | Share the prompt constraints that kept the three designs comparable | Invite readers to reuse the prompt |
| 5 | Building Quil | Show how Back submitted the form again in Quick split and how we caught it | Ask which interaction they would test next |
| 6 | Why This Feels Wrong | Compare an error that erases input with one that keeps it | Ask readers to try an invalid amount |
| 7 | Working with agents | Turn “make it better” into a request with a route, state, constraint and observable result | Invite one real prompt to rewrite |
| 8 | Design Beyond the Happy Path | Record invalid input, review, pending and success in one continuous flow | Offer the Orbit walkthrough |
| 9 | From Almost Right to Exactly Right | Explain where the extra cent goes when three people split $100 | Ask readers to explain the result in one sentence |
| 10 | Building Quil | Show the source before generation and the selected diff after review | Invite a builder to inspect the patch |
| 11 | Why This Feels Wrong | Compare the receipt at 320 px and desktop width. Highlight what moves below the fold | Ask what must remain visible |
| 12 | Working with agents | Show how to keep unrelated changes out of a design session | Share the setup guide |
| 13 | One Prompt, Three Directions | Put $100 in one artboard and $25 in another. Show the independent totals | Invite viewers to reproduce it |
| 14 | Working with agents | Give an agent a testable success state and demonstrate the selector check | Ask for a difficult state |
| 15 | Founder notes | Explain why we chose Receipt and the scrolling trade-off on mobile | Invite a counterargument |
| 16 | Design Beyond the Happy Path | Explain the difference between an empty account and a failed load | Ask what the primary action should be in each |
| 17 | Working with agents | Show when a manual edit is sufficient and when a behaviour change needs code | Ask for a task to demonstrate |
| 18 | From Almost Right to Exactly Right | Merge a selection, inspect the changed files and undo it on a disposable copy | Offer a guided test session |
| 19 | Why This Feels Wrong | Review a consented submission or an Orbit screen using hierarchy, feedback and recovery | Invite another submission |
| 20 | Building Quil | Report real pilot counts, the biggest blocker and the next change. Include zeroes | Invite teams with that specific problem |

### The 60-second demo

| Time | Screen | Voiceover |
| --- | --- | --- |
| 0–6 s | Enter $100 for three people | “Where does the extra cent go?” |
| 6–16 s | Show the request and three Codex drafts | “I asked for three ways to explain the same bill.” |
| 16–29 s | Compare two artboards. Change one total to $25 | “Each version runs independently. I can try both before deciding.” |
| 29–41 s | Enter an invalid amount, correct it and go back from review | “I want to see what happens when someone changes their mind.” |
| 41–54 s | Choose Receipt, inspect the patch and merge into the practice project | “I kept Receipt because I could see every share and the total together.” |
| 54–60 s | Show $33.34, $33.33 and $33.33 | “Which version would you trust to explain your bill?” |

### Ready-to-use copy

**Pinned post**

> I’m building Quil for people who use coding agents and still want the final say on every screen.
>
> I gave Codex one bill-splitting task. It built three versions. I tried each one, caught a broken Back button and picked the one that explained the extra cent.
>
> Here’s the walkthrough.

Attach the recording before posting. Link the setup guide only after confirming the audience can access it.

**Pilot invitation**

> Hey [name], I saw [specific feature they shipped]. How did you test [relevant state] before release?
>
> I’m building Quil so teams can try a few designs in their React app before choosing one. I recorded a short example using a bill-splitting flow. Would you like to see it?

**Friday field note**

> This week’s interaction was [specific task]. We expected [behaviour]. When we tried [edge case], [observed result]. Here’s the change and how you can check it yourself. What would you test next?

## The weekly operating plan

- **Monday, 60 minutes** — Pick one real product decision. Record the workflow, one failed path and the recovery. Save the revision and test evidence.
- **Tuesday, 45 minutes** — Cut a short demo, write captions and draft the remaining posts.
- **Weekdays, 20 minutes** — Join up to five relevant discussions with a useful observation. Contact up to five carefully selected prospects. Refer to something each person actually shipped. Send one relevant follow-up after five working days, then stop unless invited.
- **Wednesday and Thursday** — Reserve two 25-minute pilot slots. Ask permission before recording. Finish with a concrete next task and a date to check in.
- **Friday, 45 minutes** — Send the opt-in note, review outcomes, follow up on promises and choose one change for next week.

## How we decide what is working

Use one private sheet. Record the date, audience, source post or outreach, stated problem, next action, first completed workflow, second task, willingness to pay and permission to quote. Keep contact details and private recordings out of this repository.

| Window | Working target | Decision |
| --- | --- | --- |
| Days 1–30 | 10 qualified conversations and 3 observed first uses. Track 500 relevant followers as a stretch goal | Choose the audience that brings the clearest recurring problem |
| Days 31–60 | 10 active pilot teams | Fix the most frequent obstacle to returning for a second task |
| Days 61–90 | 5 paying teams and 3 approved case studies | Keep the channel producing repeat users and test a specific paid offer |

These are planning targets, not forecasts. A qualified conversation includes a recent UI problem and the team’s current workaround. Count a team as active when it completes a real task in the last 14 days. Count payment only when received.

**Primary measure** — Of the teams that completed a first task at least seven days ago, how many returned for a second distinct task within seven days? Report the count and denominator together. Track assisted and independent sessions separately.

**Run one experiment at a time.** For the first two weeks, alternate two openings on comparable clips. One shows the three designs. The other opens on the failed Back interaction. Keep the invitation the same. Compare qualified conversations per 1,000 impressions and read the actual replies. Small samples give direction. Repeat a promising result before changing the brand.

| What we observe | What to try next |
| --- | --- |
| High reach, few relevant replies | Lead with a specific job and name the audience |
| Positive replies, few demos | Offer a short clip and ask what they want to see |
| Demos, few completed tasks | Watch setup without coaching and remove the first obstacle |
| First uses, few returns | Ask what they did the next time they edited a screen |
| Repeat use, no purchases | Ask who owns the budget, what the task costs today and what a paid pilot would need to deliver |

At day 90, ask three users to describe Quil to a teammate without showing them our tagline. Write down their exact words with permission. If they talk about knowing what changed and feeling comfortable trying another idea, we have evidence that the reputation is starting to stick.
