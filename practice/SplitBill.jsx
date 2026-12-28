import React from "react";
import { money } from "./flows";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  LockKeyhole,
  Minus,
  Plus,
  ReceiptText,
  Users,
  Orbit,
  History,
} from "lucide-react";

export function SplitBill({ model, edit, scene }) {
  return (
    <Bill key={scene || "default"} model={model} edit={edit} scene={scene} />
  );
}

function Bill({ model, edit, scene }) {
  const example = scene === "splitReview" || scene === "splitSuccess";
  const [amount, setAmount] = React.useState(example ? "100.00" : "");
  const [people, setPeople] = React.useState("3");
  const [description, setDescription] = React.useState("");
  const [stage, setStage] = React.useState(
    scene === "splitSuccess"
      ? "success"
      : scene === "splitReview"
        ? "review"
        : "form",
  );
  const [submitted, setSubmitted] = React.useState(false);
  const [saveError, setSaveError] = React.useState(false);
  const timer = React.useRef(null);
  const locked = React.useRef(false);
  const form = stage === "form";
  const pending = stage === "pending";
  const success = stage === "success";
  const count = Number(people);
  const validCount =
    /^\d+$/.test(people) && Number.isInteger(count) && count >= 2 && count <= 8;
  const parts = amount.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  const cents = parts
    ? Number(parts[1]) * 100 + Number((parts[2] || "").padEnd(2, "0"))
    : 0;
  const amountError =
    !parts || cents <= 0
      ? "Enter a positive amount with up to two decimal places."
      : cents > 9999900
        ? "Enter an amount of $99,999 or less."
        : validCount && cents < count
          ? "Allow at least $0.01 for each person."
          : "";
  const error =
    amountError || (!validCount ? "Enter a whole number from 2 to 8." : "");
  const total = error ? 0 : cents;
  const shares = Array.from(
    { length: validCount ? count : 0 },
    (_, i) => Math.floor(total / count) + (i < total % count ? 1 : 0),
  );
  const note = description.trim();
  const last = model.lastSplit;

  React.useEffect(() => () => clearTimeout(timer.current), []);

  function review(event) {
    event.preventDefault();
    setSubmitted(true);
    if (error) {
      event.currentTarget.elements
        .namedItem(amountError ? "amount" : "people")
        .focus();
      return;
    }
    setStage("review");
  }

  function confirm() {
    if (locked.current || stage !== "review" || error) return;
    locked.current = true;
    setSaveError(false);
    setStage("pending");
    timer.current = setTimeout(() => {
      try {
        edit({
          lastSplit: { cents, people: count, description: note, shares },
        });
        setStage("success");
      } catch {
        locked.current = false;
        setSaveError(true);
        setStage("review");
      }
    }, 600);
  }

  function reset() {
    locked.current = false;
    setAmount("");
    setPeople("3");
    setDescription("");
    setSubmitted(false);
    setSaveError(false);
    setStage("form");
  }

  function adjust(delta) {
    setPeople(
      String(Math.min(8, Math.max(2, (validCount ? count : 3) + delta))),
    );
  }

  return (
    <div
      className="bill"
      data-quil-layer="Bill workspace"
      id={!form && !success ? "summary" : undefined}
    >
      <section className="bill-panel" data-quil-layer="Bill details">
        {form ? (
          <form onSubmit={review} noValidate data-quil-layer="Split form">
            <div className="bill-title">
              <span className="bill-icon">
                <ReceiptText aria-hidden="true" />
              </span>
              <h2>Bill details</h2>
            </div>
            <div className="bill-field">
              <label htmlFor="amount">Total amount</label>
              <div
                className="bill-money"
                data-error={submitted && !!amountError}
              >
                <span aria-hidden="true">$</span>
                <input
                  id="amount"
                  name="amount"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  aria-label="Total amount in USD"
                  aria-invalid={submitted && !!amountError}
                  aria-describedby={
                    submitted && amountError ? "invalid" : undefined
                  }
                />
                <b>USD</b>
              </div>
            </div>
            <div className="bill-people" data-quil-layer="People counter">
              <div>
                <label htmlFor="people">Number of people</label>
                <small>Including you</small>
              </div>
              <div
                className="bill-counter"
                data-error={submitted && !validCount}
              >
                <button
                  type="button"
                  aria-label="Remove one person"
                  disabled={validCount && count === 2}
                  onClick={() => adjust(-1)}
                >
                  <Minus />
                </button>
                <input
                  id="people"
                  name="people"
                  type="number"
                  inputMode="numeric"
                  min="2"
                  max="8"
                  step="1"
                  value={people}
                  onChange={(e) => setPeople(e.target.value)}
                  aria-invalid={submitted && !validCount}
                  aria-describedby={
                    submitted && !amountError && !validCount
                      ? "invalid"
                      : undefined
                  }
                />
                <button
                  type="button"
                  aria-label="Add one person"
                  disabled={validCount && count === 8}
                  onClick={() => adjust(1)}
                >
                  <Plus />
                </button>
              </div>
            </div>
            <div className="bill-field">
              <label htmlFor="description">
                Description <span>Optional</span>
              </label>
              <input
                id="description"
                placeholder="e.g. Dinner with friends"
                maxLength={80}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            {submitted && error && (
              <p id="invalid" role="alert">
                {error}
              </p>
            )}
            <button className="action bill-primary" id="review" type="submit">
              Review split <ArrowRight aria-hidden="true" />
            </button>
            <div className="bill-notice">
              <LockKeyhole aria-hidden="true" />
              No money will be sent
            </div>
          </form>
        ) : success ? (
          <div
            id="success"
            className="bill-result"
            role="status"
            data-quil-layer="Saved split"
            data-quil-evidence="splitSuccess"
          >
            <span className="bill-done">
              <CheckCircle2 />
            </span>
            <h2>Split saved</h2>
            <p>
              {money(total)} split between {count} people.
            </p>
            <div className="bill-share">
              Your share<strong>{money(shares[0])}</strong>
            </div>
            <p>Saved in this session. No money was sent.</p>
            <button className="action bill-primary" id="reset" onClick={reset}>
              Split another bill <ArrowRight />
            </button>
          </div>
        ) : (
          <div
            className="bill-review"
            data-quil-layer="Review split"
            data-quil-evidence="splitReview"
          >
            <button
              id="back"
              disabled={pending}
              onClick={() => {
                setStage("form");
                setSaveError(false);
              }}
            >
              <ArrowLeft /> Back to details
            </button>
            <h2>Review your split</h2>
            <div className="bill-share">
              Your share<strong>{money(shares[0])}</strong>
            </div>
            <div className="between">
              <span>Bill total</span>
              <b>{money(total)}</b>
            </div>
            <div className="between">
              <span>People</span>
              <b>{count}, including you</b>
            </div>
            {note && (
              <div className="between">
                <span>Description</span>
                <b>{note}</b>
              </div>
            )}
            {saveError && (
              <p role="alert">Couldn’t save this split. Please try again.</p>
            )}
            <button
              className="action bill-primary"
              id="confirm"
              disabled={pending}
              onClick={confirm}
            >
              {pending ? (
                <span id="pending" role="status">
                  Saving split…
                </span>
              ) : (
                <>
                  {saveError ? "Try again" : "Confirm split"} <Check />
                </>
              )}
            </button>
            <div className="bill-notice">
              <LockKeyhole />
              No money will be sent
            </div>
          </div>
        )}
      </section>
      <section
        className="bill-backing"
        data-quil-layer="Lilac receipt backing"
        aria-label="Split breakdown"
      >
        <div className="bill-paper" data-quil-layer="Itemized receipt">
          <div className="bill-brand">
            <Orbit aria-hidden="true" />
            Orbit
          </div>
          <h2>Split breakdown</h2>
          <div className="bill-caption">
            <Users aria-hidden="true" />
            {validCount ? `${count} people` : "2–8 people"}
            <i />
            Equal split
          </div>
          {note && <p className="bill-note">{note}</p>}
          <div
            className="bill-items"
            aria-live="polite"
            aria-atomic="true"
            data-quil-layer="Individual shares"
          >
            {shares.map((share, index) => (
              <div
                className="bill-item"
                key={"person-" + (index + 1)}
                data-share-cents={share}
              >
                <span className="bill-index" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span>{index === 0 ? "You" : `Person ${index + 1}`}</span>
                <i />
                <b>{money(share)}</b>
              </div>
            ))}
            {!validCount && <p>Choose 2 to 8 people to see each share.</p>}
          </div>
          <div className="bill-total" data-quil-layer="Receipt total">
            <span>Total</span>
            <strong>{money(total)}</strong>
          </div>
          {total > 0 && total % count !== 0 && (
            <p className="bill-rounding">
              {total % count === 1
                ? "The first person gets"
                : `The first ${total % count} people get`}{" "}
              an extra cent to match the total.
            </p>
          )}
          <div className="bill-barcode" aria-hidden="true" />
          <div className="bill-stamp">
            {success ? "SPLIT SAVED" : form ? "PREVIEW" : "REVIEW"}
          </div>
        </div>
      </section>
      {form && last && (
        <section className="bill-last" data-quil-layer="Last saved split">
          <span className="bill-icon">
            <History />
          </span>
          <div>
            <h2>Last split</h2>
            <small>
              {last.description ? last.description + " · " : ""}
              {last.people} people
            </small>
          </div>
          <strong>{money(last.cents)}</strong>
        </section>
      )}
    </div>
  );
}
